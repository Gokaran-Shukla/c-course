---
title: "Interfaces, Atoms, Exceptions and Big Numbers"
part: Part VI · Going Further
focus: ★★ Useful
time: 8 h
summary: Designing modules with a clear contract and a hidden inside; storing each text once so that equality is one comparison; TRY and CATCH built from setjmp; sets of small numbers as bit vectors; and whole numbers of any length. Project — a big-integer library that computes 100! and powers modulo m.
---

You can write C that works. This module is about C that other people can *use*: modules whose header tells the whole story, and whose inside can change without anybody noticing.

## 28.1 A header is a contract

An **interface** says what a module does. The implementation says how. C lets you separate the two completely with an **opaque type**: the header declares `typedef struct Stack Stack;` but not the members. Users can hold a pointer, and nothing else. They can't depend on what they can't see.

```c
#include <stdio.h>
#include <stdlib.h>

/* ---------- stack.h: all that a user may know ---------- */
typedef struct Stack Stack;
Stack *stack_new(void);                  /* never returns NULL; ends the program if memory is out */
void   stack_push(Stack *s, int x);
int    stack_pop(Stack *s);              /* checked error: s must not be empty */
int    stack_empty(const Stack *s);
void   stack_free(Stack **ps);           /* frees *ps and sets it to NULL */

/* ---------- main.c ---------- */
int main(void) {
    Stack *s = stack_new();
    for (int i = 1; i <= 3; i++) stack_push(s, i * i);
    while (!stack_empty(s)) printf("%d ", stack_pop(s));
    printf("\n");
    stack_free(&s);
    printf("s is %s\n", s ? "dangling" : "NULL");
    return 0;
}

/* ---------- stack.c: free to change ---------- */
struct Stack { int *a; size_t n, cap; };
static void *need(void *p) { if (!p) { fputs("out of memory\n", stderr); exit(EXIT_FAILURE); } return p; }
Stack *stack_new(void) { return need(calloc(1, sizeof(Stack))); }
void stack_push(Stack *s, int x) {
    if (s->n == s->cap) { s->cap = s->cap ? 2 * s->cap : 8; s->a = need(realloc(s->a, s->cap * sizeof *s->a)); }
    s->a[s->n++] = x;
}
int stack_pop(Stack *s) { if (s->n == 0) { fputs("stack_pop: empty\n", stderr); abort(); } return s->a[--s->n]; }
int stack_empty(const Stack *s) { return s->n == 0; }
void stack_free(Stack **ps) { if (*ps) { free((*ps)->a); free(*ps); *ps = NULL; } }
```

A good header answers four questions for each function: What does it do? What must be true before the call? What happens if that isn't so? Who owns the memory? Note `stack_free(&s)`: it takes the *address* of your pointer so that it can clear it. A second call then does no harm.

:::quiz multi
What do you gain from an opaque type?
- [x] You can change the members without recompiling the users' code
- [x] Users can't break an invariant by writing to a member
- [ ] The program runs faster
- [ ] Users can create the object on the stack
> The last point is the price: without the size, the compiler can't place the object in a local variable. Each one costs a `malloc`, and small accesses become function calls.
:::

## 28.2 Atoms: each text only once

Programs such as compilers compare names all day. An **atom** is a text that is stored only once. Ask for the same text twice and you get the same address. Then `a == b` replaces `strcmp`, and pointers can serve as keys. The usual name for this is **interning**.

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct Atom { struct Atom *next; size_t len; char text[]; } Atom;
static Atom *table[256];

static const char *atom(const char *s) {
    size_t len = strlen(s);
    unsigned h = 2166136261u;
    for (size_t i = 0; i < len; i++) h = (h ^ (unsigned char)s[i]) * 16777619u;
    Atom **slot = &table[h % 256];
    for (Atom *a = *slot; a; a = a->next)
        if (a->len == len && memcmp(a->text, s, len) == 0) return a->text;
    Atom *a = malloc(sizeof *a + len + 1);
    if (!a) exit(1);
    a->len = len;
    memcpy(a->text, s, len + 1);
    a->next = *slot;
    *slot = a;
    return a->text;
}
static void atoms_free(void) {
    for (int i = 0; i < 256; i++)
        for (Atom *a = table[i]; a;) { Atom *n = a->next; free(a); a = n; }
}

int main(void) {
    char typed[] = "while";                          /* not the same memory as the literal below */
    printf("same text:      %d\n", atom(typed) == atom("while"));
    printf("different text: %d\n", atom("whale") == atom("while"));
    atoms_free();
    return 0;
}
```

The array `text[]` at the end of the struct has no size: a **flexible array member** (10.6). One `malloc` provides the node and its text.

:::quiz single
Two pointers `p` and `q` come from `atom`. When is `p == q`?
- [x] Exactly when the two texts are equal
- [ ] Only when both came from the same call
- [ ] When their hash values are equal
- [ ] Never, since each call allocates memory
> The function looks for an existing copy first. Equal hashes only lead to the same chain; the texts are then compared.
:::

## 28.3 Exceptions with setjmp

Deep inside a parser, an error should end the whole operation. Returning an error code through ten levels is tiring. `setjmp` marks a place, and `longjmp` returns to it from any depth (25.2). Wrapped in macros, that becomes TRY and CATCH:

```c
#include <setjmp.h>
#include <stdio.h>
#include <stdlib.h>

typedef struct Frame { struct Frame *prev; jmp_buf env; } Frame;
static Frame *top;                                   /* innermost active TRY */
static const char *volatile error;

static _Noreturn void raise_error(const char *msg) {
    if (!top) { fprintf(stderr, "uncaught: %s\n", msg); abort(); }
    error = msg;
    Frame *f = top;
    top = f->prev;                                   /* the handler runs outside this TRY */
    longjmp(f->env, 1);
}
#define TRY    do { Frame frame_ = {.prev = top}; top = &frame_; if (setjmp(frame_.env) == 0) {
#define CATCH  top = frame_.prev; } else {
#define ENDTRY } } while (0)

static int divide(int a, int b) { if (b == 0) raise_error("division by zero"); return a / b; }

int main(void) {
    TRY
        printf("%d\n", divide(84, 2));
        printf("%d\n", divide(1, 0));
        printf("never printed\n");
    CATCH
        printf("caught: %s\n", error);
    ENDTRY;
    return 0;
}
```

Know the limits. `longjmp` doesn't free anything, so memory allocated between TRY and the error leaks unless you keep a record of it. Leaving a TRY block with `return` or `break` skips the restore of `top` and breaks the chain. Local variables changed inside TRY and read in CATCH must be `volatile`.

:::quiz multi
Which things go wrong with exceptions made from `setjmp` and `longjmp`?
- [x] Memory allocated in the abandoned functions leaks
- [x] A `return` inside the TRY block leaves a dangling pointer in `top`
- [ ] They work only for one level of function calls
- [x] A changed local variable may have an old value in CATCH if it isn't volatile
> `longjmp` crosses any number of levels. But it only restores registers, including the stack pointer; it knows nothing about ownership.
:::

## 28.4 Sets of small numbers: bit vectors

A set of numbers from 0 to n − 1 needs only one bit per possible member. A million members fit in 125 kB, and the processor works on 64 of them at once: union is OR, intersection is AND, difference is AND NOT.

```c
#include <stdint.h>
#include <stdio.h>
#include <string.h>

enum { N = 1000 };
typedef struct { uint64_t w[(N + 63) / 64]; } Set;

static void add(Set *s, int i)       { s->w[i / 64] |= UINT64_C(1) << (i % 64); }
static int  has(const Set *s, int i) { return (int)(s->w[i / 64] >> (i % 64)) & 1; }
static Set  both(const Set *a, const Set *b) {
    Set r;
    for (size_t i = 0; i < sizeof r.w / 8; i++) r.w[i] = a->w[i] & b->w[i];
    return r;
}
static int size(const Set *s) {
    int n = 0;
    for (size_t i = 0; i < sizeof s->w / 8; i++)
        for (uint64_t x = s->w[i]; x; x &= x - 1) n++;       /* clears the lowest 1 each time */
    return n;
}

int main(void) {
    Set two, three;
    memset(&two, 0, sizeof two);
    memset(&three, 0, sizeof three);
    for (int i = 0; i < N; i += 2) add(&two, i);
    for (int i = 0; i < N; i += 3) add(&three, i);
    Set six = both(&two, &three);
    printf("%d numbers below 1000 are divisible by 6; 12 is %s, 15 is %s\n", size(&six),
           has(&six, 12) ? "in" : "out", has(&six, 15) ? "in" : "out");
    return 0;
}
```

:::exercise Symmetric difference and the next member
Write `void set_xor(uint64_t *r, const uint64_t *a, const uint64_t *b, size_t words)`, which stores the members that are in exactly one of the two sets, and `long set_next(const uint64_t *s, size_t words, long from)`, which returns the smallest member ≥ `from`, or −1. Don't test bit by bit through empty words.
```c starter
#include <stddef.h>
#include <stdint.h>

void set_xor(uint64_t *r, const uint64_t *a, const uint64_t *b, size_t words) {
    for (size_t i = 0; i < words; i++) r[i] = a[i] | b[i];
}

long set_next(const uint64_t *s, size_t words, long from) {
    (void)s; (void)words;
    return from;
}
```
```c solution
#include <stddef.h>
#include <stdint.h>

void set_xor(uint64_t *r, const uint64_t *a, const uint64_t *b, size_t words) {
    for (size_t i = 0; i < words; i++) r[i] = a[i] ^ b[i];
}

long set_next(const uint64_t *s, size_t words, long from) {
    size_t w = (size_t)from / 64;
    if (w >= words) return -1;
    uint64_t x = s[w] & (~UINT64_C(0) << (from % 64));
    while (x == 0) {
        if (++w == words) return -1;
        x = s[w];
    }
    int bit = 0;
    while (!((x >> bit) & 1)) bit++;
    return (long)w * 64 + bit;
}
```
```c tests
int main(void) {
    uint64_t a[4] = {0x5, 0, 0, UINT64_C(1) << 63}, b[4] = {0x6, 0, 0, 0}, r[4];
    set_xor(r, a, b, 4);
    CHECK_UINT(r[0], 0x3);
    CHECK_UINT(r[3], UINT64_C(1) << 63);
    CHECK_INT(set_next(a, 4, 0), 0);
    CHECK_INT(set_next(a, 4, 1), 2);
    CHECK_INT(set_next(a, 4, 3), 255);
    CHECK_INT(set_next(a, 4, 255), 255);
    CHECK_INT(set_next(a, 4, 256), -1);
    CHECK_INT(set_next(b, 4, 3), -1);
    return CM_DONE();
}
```
- **L5** XOR is 1 exactly when the two bits differ.
- **L11** Hide the bits below `from` in the first word.
- **L12–L15** Skip whole empty words, 64 numbers at a time.
- **L16–L18** The word has at least one bit, so the loop ends. GCC's `__builtin_ctzll(x)` finds it in one instruction.
:::

## 28.5 Numbers of any length

`uint64_t` ends at about 1.8 × 10¹⁹, less than 21!. For larger numbers use the method you learned at school, with bigger "digits". Store a number as an array of 32-bit **limbs**, lowest first. A 64-bit variable can hold the product of two limbs plus a carry without overflow, since (2³² − 1)² + 2(2³² − 1) = 2⁶⁴ − 1.

```c
#include <stdint.h>
#include <stdio.h>

enum { LIMBS = 20 };                                 /* 640 bits: enough for 100! */

int main(void) {
    uint32_t x[LIMBS] = {1};
    for (uint32_t k = 2; k <= 100; k++) {            /* x = x * k */
        uint64_t carry = 0;
        for (int i = 0; i < LIMBS; i++) {
            uint64_t t = (uint64_t)x[i] * k + carry;
            x[i] = (uint32_t)t;                      /* the low half stays */
            carry = t >> 32;                         /* the high half moves on */
        }
    }
    uint32_t part[LIMBS * 2];                        /* groups of 9 decimal digits, lowest first */
    int n = 0, nonzero = 1;
    while (nonzero) {
        uint64_t rem = 0;
        nonzero = 0;
        for (int i = LIMBS - 1; i >= 0; i--) {       /* long division by 10^9 */
            uint64_t t = (rem << 32) | x[i];
            x[i] = (uint32_t)(t / 1000000000u);
            rem = t % 1000000000u;
            nonzero |= x[i] != 0;
        }
        part[n++] = (uint32_t)rem;
    }
    printf("100! = %u", part[n - 1]);
    for (int i = n - 2; i >= 0; i--) printf("%09u", part[i]);
    printf("\n");
    return 0;
}
```

Schoolbook multiplication of two n-limb numbers takes n² steps. For thousands of digits, Karatsuba's method replaces four half-size products by three; for millions, libraries such as GMP use Fourier transforms. For real cryptography use a tested library: correct isn't enough there, the time must not depend on the secret either.

:::quiz single
Why are the limbs 32 bits wide although the machine has 64-bit registers?
- [ ] 64-bit limbs would use more memory
- [x] In standard C, the product of two 32-bit numbers fits in `uint64_t`; for 64-bit limbs there is no wider standard type
- [ ] Division works only with 32 bits
- [ ] For compatibility with old files
> Compilers such as GCC offer `unsigned __int128`, and assembly has a widening multiply. That is why GMP can use 64-bit limbs.
:::

## Module project: a big-integer library

:::exercise A small big-integer library
A number has `BN` = 32 limbs, lowest first (1024 bits). Implement `void bn_add(Big *r, const Big *a, const Big *b)`, `void bn_mul(Big *r, const Big *a, const Big *b)` (keep the lowest 1024 bits), `int bn_cmp(const Big *a, const Big *b)` (−1, 0, 1), and `uint32_t bn_mod(const Big *a, uint32_t m)`. `r` may be the same object as `a` or `b`.
```c starter
#include <stdint.h>
#include <string.h>

enum { BN = 32 };
typedef struct { uint32_t d[BN]; } Big;

void bn_add(Big *r, const Big *a, const Big *b) {
    for (int i = 0; i < BN; i++) r->d[i] = a->d[i] + b->d[i];
}
void bn_mul(Big *r, const Big *a, const Big *b) {
    for (int i = 0; i < BN; i++) r->d[i] = a->d[i] * b->d[i];
}
int bn_cmp(const Big *a, const Big *b) { return memcmp(a, b, sizeof *a); }
uint32_t bn_mod(const Big *a, uint32_t m) { return a->d[0] % m; }
```
```c solution
#include <stdint.h>
#include <string.h>

enum { BN = 32 };
typedef struct { uint32_t d[BN]; } Big;

void bn_add(Big *r, const Big *a, const Big *b) {
    uint64_t carry = 0;
    for (int i = 0; i < BN; i++) {
        uint64_t t = (uint64_t)a->d[i] + b->d[i] + carry;
        r->d[i] = (uint32_t)t;
        carry = t >> 32;
    }
}
void bn_mul(Big *r, const Big *a, const Big *b) {
    Big t = {{0}};
    for (int i = 0; i < BN; i++) {
        uint64_t carry = 0;
        for (int j = 0; i + j < BN; j++) {
            uint64_t v = (uint64_t)a->d[i] * b->d[j] + t.d[i + j] + carry;
            t.d[i + j] = (uint32_t)v;
            carry = v >> 32;
        }
    }
    *r = t;
}
int bn_cmp(const Big *a, const Big *b) {
    for (int i = BN - 1; i >= 0; i--)
        if (a->d[i] != b->d[i]) return a->d[i] < b->d[i] ? -1 : 1;
    return 0;
}
uint32_t bn_mod(const Big *a, uint32_t m) {
    uint64_t rem = 0;
    for (int i = BN - 1; i >= 0; i--) rem = ((rem << 32) | a->d[i]) % m;
    return (uint32_t)rem;
}
```
```c tests
int main(void) {
    Big one = {{1}}, x = {{0xFFFFFFFFu, 0xFFFFFFFFu}}, y;
    bn_add(&y, &x, &one);
    CHECK_UINT(y.d[0], 0); CHECK_UINT(y.d[1], 0); CHECK_UINT(y.d[2], 1);
    CHECK_INT(bn_cmp(&x, &y), -1);
    CHECK_INT(bn_cmp(&y, &x), 1);
    CHECK_INT(bn_cmp(&x, &x), 0);
    bn_mul(&y, &x, &x);                         /* (2^64-1)^2 = 2^128 - 2^65 + 1 */
    CHECK_UINT(y.d[0], 1); CHECK_UINT(y.d[1], 0); CHECK_UINT(y.d[2], 0xFFFFFFFEu); CHECK_UINT(y.d[3], 0xFFFFFFFFu);
    Big f = one;
    for (uint32_t k = 2; k <= 100; k++) { Big b = {{k}}; bn_mul(&f, &f, &b); }
    CHECK_UINT(bn_mod(&f, 97), 0);
    Big g; bn_add(&g, &f, &one);
    CHECK_UINT(bn_mod(&g, 97), 1);
    Big p = one, three = {{3}};
    for (int i = 0; i < 96; i++) bn_mul(&p, &p, &three);
    CHECK_UINT(bn_mod(&p, 97), 1);              /* Fermat's little theorem */
    return CM_DONE();
}
```
- **L8–L13** Add limb by limb in 64 bits; the upper half is the carry.
- **L16** Work in a temporary, because `r` may be `a` or `b`.
- **L19–L23** Row by row, as on paper. The sum can't overflow: it is at most 2⁶⁴ − 1. Limbs beyond `BN` are dropped.
- **L28–L30** The highest differing limb decides. `memcmp` would compare bytes in the wrong order on a little-endian machine.
- **L33–L35** Long division from the top, keeping only the remainder.
:::
