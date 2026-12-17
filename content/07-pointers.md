---
title: Pointers: Addresses You Can Hold
part: Part II · Memory and Pointers
focus: ★★★ Core focus
time: 10 h
summary: What a pointer is (a variable holding an address); & and *; NULL and null checks; out-parameters; pointer arithmetic scaled by element size; the array–pointer relationship and where it breaks down; ptrdiff_t and one-past-the-end; const with pointers; pointers to pointers for advancing cursors. Project: a hexdump memory inspector.
---

A **pointer** is a variable whose value is a memory **address**. With pointers a function can modify its caller's variables, walk through arrays, build linked data structures and manage heap memory. Most C bugs are pointer bugs. So this module goes slowly, with a diagram for every idea: **a pointer is a box that holds an arrow.**

## 7.1 Addresses and the & operator

Every object has an address: the number of its first byte. `&x` gives the address of `x`. A pointer variable stores such an address, and its type says what it points *to*:

```c
#include <stdio.h>

int main(void) {
    int x = 42;
    int *p = &x;               /* p is a "pointer to int", holding x's address */
    double d = 2.5;
    double *q = &d;
    printf("x = %d, lives at %p\n", x, (void *)&x);
    printf("p = %p (the same address), sizeof p = %zu\n", (void *)p, sizeof p);
    printf("d lives at %p, q holds %p\n", (void *)&d, (void *)q);
    printf("&p = %p (p itself also has an address)\n", (void *)&p);
    return 0;
}
```

:::mem A pointer is a variable that holds an address
```c
int main(void) {
    int x = 42;
    int *p = &x;
    int y = 7;
    p = &y;
    return 0;
}
```
@ 2 | x is an int box
stack main
  x : int = 42 *
  p : int* -> ?
  y : int = ?
@ 3 | &x is x's address; storing it in p makes p point to x
stack main
  x : int = 42
  p : int* -> main.x *
  y : int = ?
@ 4 | y gets 7
stack main
  x : int = 42
  p : int* -> main.x
  y : int = 7 *
@ 5 | assigning a new address re-aims p; x is not affected at all
stack main
  x : int = 42
  p : int* -> main.y *
  y : int = 7
:::

Declaration syntax: `int *p` reads "`*p` is an `int`". The `*` attaches to the **name**, so `int *a, b;` declares one pointer `a` and one plain `int` `b`. Write one declaration per line. On 64-bit systems every data pointer is 8 bytes, whatever it points to.

:::quiz single
Given `int n = 5; int *pn = &n;`, what is stored in `pn`?
- [ ] 5
- [x] The address of `n`
- [ ] The address of `pn`
- [ ] A copy of `n`
> `pn` holds an address. Reading `*pn` (§7.2) follows that address to get 5.
:::

:::quiz multi
Which statements are true on x86-64?
- [x] `sizeof(int *) == sizeof(double *)`, both 8
- [x] `int *a, b;` declares one pointer and one int
- [ ] A pointer stores a copy of the value it points to
- [x] `&x` has type "pointer to the type of x"
> A pointer stores only an address. The pointed-to type tells the compiler how to interpret the bytes there.
:::

:::exercise Minimum and maximum via out-parameters
A function can only `return` one value. Return two through **out-parameters**: write `void min_max(const int *a, int n, int *mn, int *mx)` that stores the smallest element of `a[0..n-1]` into `*mn` and the largest into `*mx`. Assume `n >= 1`.
```c starter
void min_max(const int *a, int n, int *mn, int *mx) {
    int lo = a[0], hi = a[0];
    mn = &lo;
    mx = &hi;
}
```
```c solution
void min_max(const int *a, int n, int *mn, int *mx) {
    int lo = a[0], hi = a[0];
    for (int i = 1; i < n; i++) {
        if (a[i] < lo)
            lo = a[i];
        if (a[i] > hi)
            hi = a[i];
    }
    *mn = lo;
    *mx = hi;
}
```
```c tests
int main(void) {
    int a[] = {4, -2, 9, 0, 9, -7, 3};
    int lo = 0, hi = 0;
    min_max(a, 7, &lo, &hi);
    CHECK_INT(lo, -7);
    CHECK_INT(hi, 9);
    int one[] = {5};
    min_max(one, 1, &lo, &hi);
    CHECK_INT(lo, 5);
    CHECK_INT(hi, 5);
    return CM_DONE();
}
```
- **L1** `mn` and `mx` are addresses of the caller's variables. The starter re-aimed the local pointer copies, which the caller never sees, and it even pointed them at locals that die on return.
- **L2** Start both extremes at the first element.
- **L3–L8** Scan the rest, updating the running minimum and maximum (two extremum patterns in one pass).
- **L9–L10** **Dereference** to write into the caller's variables: `*mn = lo` stores into whatever `mn` points to.
:::

## 7.2 Dereferencing with *, and NULL

`*p` (the **indirection** or **dereference** operator) means "the object `p` points to". You can read and write through it:

```c
#include <stdio.h>

int main(void) {
    int score = 10;
    int *p = &score;
    *p = 25;                         /* writes into score */
    *p += 5;                         /* score is now 30 */
    int copy = *p;                   /* reads score */
    int *also = p;                   /* two pointers to the same int: aliases */
    *also = 99;
    printf("score=%d copy=%d *p=%d\n", score, copy, *p);
    int *nothing = NULL;             /* points to no object */
    if (nothing != NULL)             /* always check before dereferencing */
        printf("%d\n", *nothing);
    else
        printf("nothing is NULL, so we don't dereference it\n");
    return 0;
}
```

:::mem Writing through a pointer, and aliasing
```c
int main(void) {
    int score = 10;
    int *p = &score;
    *p = 25;
    int *also = p;
    *also = 99;
    int *nothing = NULL;
    return 0;
}
```
@ 3 | p points to score
stack main
  score : int = 10
  p : int* -> main.score *
@ 4 | *p = 25 changes score itself, not p
stack main
  score : int = 25 *
  p : int* -> main.score
@ 5 | copying a pointer copies the ARROW: now two pointers aim at the same int
stack main
  score : int = 25
  p : int* -> main.score
  also : int* -> main.score *
@ 6 | writing through either alias changes the one shared object
stack main
  score : int = 99 *
  p : int* -> main.score
  also : int* -> main.score
@ 7 | NULL points to no object; dereferencing it is undefined (usually a segfault)
stack main
  score : int = 99
  p : int* -> main.score
  also : int* -> main.score
  nothing : int* -> NULL *
:::

`NULL` is a **null pointer constant** (address 0 on mainstream systems). The operating system leaves the first page of the address space unmapped, so dereferencing NULL usually crashes with a **segmentation fault** rather than silently corrupting memory:

```c error
#include <stdio.h>

int length_of(const int *count) {
    return *count;                  /* no NULL check */
}

int main(void) {
    int *missing = NULL;
    printf("%d\n", length_of(missing));   /* SEGV: dereferencing NULL */
    return 0;
}
```

:::warn Three ways a pointer goes bad
1. **NULL**: points to nothing. Check it before use, whenever NULL is a possible value.
2. **Uninitialised (wild)**: `int *p;` holds garbage, and dereferencing it hits random memory. Always initialise pointers, to NULL if nothing else.
3. **Dangling**: it pointed to an object that has died (a returned local, Module 05; or freed memory, Module 09).
:::

:::quiz single
After `int a = 1, b = 2; int *p = &a; int *q = &b; *p = *q; q = p;`, what are `a` and `b`?
- [ ] a = 1, b = 2
- [x] a = 2, b = 2
- [ ] a = 2, b = 1
- [ ] a = 1, b = 1
> `*p = *q` copies b's value (2) into a. `q = p` only re-aims q, and doesn't change any int.
:::

:::quiz multi
Which are undefined behaviour?
- [x] `int *p; *p = 3;`
- [x] `int *p = NULL; int v = *p;`
- [ ] `int *p = NULL; if (p) *p = 3;`
- [x] Using a pointer to a local variable of a function that has returned
> The third one is fine: the `if` prevents the dereference.
:::

:::exercise Safe division with optional outputs
Write `int div_mod(int a, int b, int *quot, int *rem)`. If `b == 0`, or the division would overflow (`a == INT_MIN && b == -1`), return 0 and write nothing. Otherwise store `a / b` in `*quot` and `a % b` in `*rem` and return 1. **Either output pointer may be NULL**, meaning the caller doesn't want that result.
```c starter
int div_mod(int a, int b, int *quot, int *rem) {
    *quot = a / b;
    *rem = a % b;
    return 1;
}
```
```c solution
#include <limits.h>
#include <stddef.h>

int div_mod(int a, int b, int *quot, int *rem) {
    if (b == 0 || (a == INT_MIN && b == -1))
        return 0;
    if (quot != NULL)
        *quot = a / b;
    if (rem != NULL)
        *rem = a % b;
    return 1;
}
```
```c tests
#include <limits.h>
int main(void) {
    int q = 0, r = 0;
    CHECK_INT(div_mod(17, 5, &q, &r), 1);  CHECK_INT(q, 3);  CHECK_INT(r, 2);
    CHECK_INT(div_mod(-17, 5, &q, &r), 1); CHECK_INT(q, -3); CHECK_INT(r, -2);
    q = r = 77;
    CHECK_INT(div_mod(1, 0, &q, &r), 0);   CHECK_INT(q, 77); CHECK_INT(r, 77);
    CHECK_INT(div_mod(INT_MIN, -1, &q, &r), 0);
    CHECK_INT(div_mod(9, 4, NULL, &r), 1); CHECK_INT(r, 1);
    CHECK_INT(div_mod(9, 4, &q, NULL), 1); CHECK_INT(q, 2);
    return CM_DONE();
}
```
- **L1–L2** `INT_MIN` comes from `<limits.h>` and `NULL` from `<stddef.h>`.
- **L5–L6** Reject the two undefined cases before dividing: division by zero, and `INT_MIN / -1`, whose true result (+2³¹) does not fit in an `int`.
- **L7–L8** Dereference only if the caller supplied a place to store the result. This "optional out-parameter" convention is common in C APIs.
- **L9–L10** The same for the remainder.
- **L11** Success.
:::

## 7.3 Pointer arithmetic

Adding an integer to a pointer moves it by that many **elements**, not bytes: if `p` points to `a[i]`, then `p + k` points to `a[i + k]`. The compiler multiplies by `sizeof(*p)` for you. Try different element types:

:::widget ptrarith type=int
:::

- `p + k`, `p - k`, `p++` and `p--` move by elements.
- `q - p` (two pointers into the **same array**) is the number of elements between them, of type `ptrdiff_t` (print with `%td`).
- `p < q` and the other comparisons are meaningful within the same array.
- A pointer to **one past the last element** is valid for comparisons and arithmetic, but must not be dereferenced. That's what makes `for (p = a; p < a + n; p++)` work.

:::cells
int a[6] = 10 20 30 40 50 ∅
base=0x1000
ptr=begin:0
ptr=end:5
hl=5
caption: The half-open range [begin, end): `end = a + 5` points one past the last element. It is a valid pointer for comparisons, but must never be dereferenced
:::

```c
#include <stdio.h>
#include <stddef.h>

int main(void) {
    int a[5] = {10, 20, 30, 40, 50};
    int *p = a;                       /* same as &a[0] */
    int *q = &a[3];
    printf("*p = %d, *(p + 2) = %d, p[2] = %d\n", *p, *(p + 2), p[2]);
    printf("q - p = %td elements, %td bytes apart\n", q - p, (char *)q - (char *)p);
    int sum = 0;
    for (int *it = a; it < a + 5; it++)    /* pointer-style loop over [a, a+5) */
        sum += *it;
    printf("sum = %d\n", sum);
    char *c = (char *)a;              /* a char pointer steps 1 byte at a time */
    printf("p + 1 = %p, (char*)p + 1 = %p\n", (void *)(p + 1), (void *)(c + 1));
    return 0;
}
```

:::quiz single
`double d[4]; double *p = &d[1];` By how many bytes does `p + 2` differ from `p`?
- [ ] 2
- [ ] 8
- [x] 16
- [ ] 32
> Two elements of 8 bytes each.
:::

:::quiz multi
For `int a[10]; int *p = a;`, which expressions are valid and well defined?
- [x] `p + 10` (one past the end, not dereferenced)
- [ ] `*(p + 10)`
- [x] `(p + 7) - (p + 2)`, which is 5
- [ ] `p + 11`
- [x] `p[9]`
> Forming a pointer beyond one-past-the-end (`p + 11`) is undefined, even without dereferencing it.
:::

:::exercise Find with a pointer range
Write `int *find_ptr(int *begin, int *end, int value)` that returns a pointer to the first element equal to `value` in the half-open range `[begin, end)`, or `end` if there is none. This is exactly the interface of C++'s `std::find`. Use pointer increments, not indices.
```c starter
int *find_ptr(int *begin, int *end, int value) {
    return begin;
}
```
```c solution
int *find_ptr(int *begin, int *end, int value) {
    for (int *p = begin; p != end; p++) {
        if (*p == value)
            return p;
    }
    return end;
}
```
```c tests
int main(void) {
    int a[] = {4, 8, 15, 16, 23, 42};
    int *e = a + 6;
    CHECK(find_ptr(a, e, 15) == &a[2]);
    CHECK(find_ptr(a, e, 4) == a);
    CHECK(find_ptr(a, e, 99) == e);
    CHECK(find_ptr(a + 3, e, 8) == e);
    CHECK(find_ptr(a, a, 4) == a);
    CHECK_INT(find_ptr(a, e, 42) - a, 5);
    return CM_DONE();
}
```
- **L1** The range is given by two pointers: `begin` points to the first element, `end` one past the last. An empty range has `begin == end`.
- **L2** Walk the pointer itself. `p != end` stops exactly at the boundary and never dereferences `end`.
- **L3–L4** Found: return the pointer. The caller can compute the index with `p - begin`, as the last test does.
- **L6** Returning `end` signals "not found", a sentinel that can't be confused with a real element.
:::

## 7.4 Arrays vs pointers: the same but different

`a[i]` is **defined** as `*(a + i)`. In expressions an array name decays to `&a[0]`, so arrays and pointers are used the same way. But an array **is not** a pointer:

| | `int a[5];` | `int *p = a;` |
|---|---|---|
| `sizeof` | 20 (the whole array) | 8 (the pointer) |
| storage | 5 ints | one address |
| assignable? | no (`a = …` is an error) | yes |
| `&` | `&a` has type `int (*)[5]` (pointer to the whole array) | `&p` has type `int **` |
| string literal | `char s[] = "hi";` is a modifiable **copy** | `char *s = "hi";` points to a **read-only** literal |

```c error
#include <stdio.h>

int main(void) {
    char arr[] = "hello";        /* a 6-byte array initialised from the literal: writable */
    char *ptr = "hello";         /* points into read-only memory */
    arr[0] = 'j';
    printf("%s\n", arr);
    ptr[0] = 'j';                /* undefined behaviour: modifying a string literal (usually SIGSEGV) */
    printf("%s\n", ptr);
    return 0;
}
```

:::tip Declare literal pointers const
Write `const char *ptr = "hello";`. Then `ptr[0] = 'j'` becomes a **compile error** instead of a crash.
:::

:::quiz single
`int a[8]; int *p = a;` Which expression is NOT equal to `a[3]`?
- [ ] `*(a + 3)`
- [ ] `p[3]`
- [ ] `3[a]`
- [x] `*a + 3`
> `*a + 3` is `a[0] + 3`. Unary `*` binds tighter than `+`. (`3[a]` really is legal, because `a[i]` means `*(a + i)` and addition commutes.)
:::

:::quiz multi
Which statements about `char s[] = "abc";` and `const char *t = "abc";` are true?
- [x] `sizeof s` is 4, including the `'\0'`
- [x] `sizeof t` is 8
- [x] `s[0] = 'x';` is fine
- [ ] `t = s;` is an error
- [ ] `s = t;` is fine
> A pointer can be re-aimed (even at a non-const array, adding const is fine), but an array name cannot be assigned.
:::

:::exercise Copy with a pointer walk
Write `void copy_ints(int *dst, const int *src, size_t n)` using the idiom `*dst++ = *src++;`. Postfix `++` applies to the **pointer**, so each step copies one element and advances both pointers. Assume the regions don't overlap.
```c starter
#include <stddef.h>

void copy_ints(int *dst, const int *src, size_t n) {
    *dst = *src;
}
```
```c solution
#include <stddef.h>

void copy_ints(int *dst, const int *src, size_t n) {
    while (n-- > 0)
        *dst++ = *src++;
}
```
```c tests
int main(void) {
    int src[5] = {1, 2, 3, 4, 5}, dst[5] = {0};
    copy_ints(dst, src, 5);
    CHECK(dst[0] == 1 && dst[2] == 3 && dst[4] == 5);
    int d2[3] = {9, 9, 9};
    copy_ints(d2, src + 2, 2);
    CHECK(d2[0] == 3 && d2[1] == 4 && d2[2] == 9);
    copy_ints(d2, src, 0);
    CHECK_INT(d2[0], 3);
    return CM_DONE();
}
```
- **L1** `<stddef.h>` defines `size_t`.
- **L4** `n-- > 0` tests the current count and then decrements it, so the loop runs exactly `n` times. With an unsigned `n`, writing `n-- > 0` (rather than `--n >= 0`, which is always true) is what makes this safe.
- **L5** Precedence: postfix `++` binds tighter than `*`, so `*dst++` means `*(dst++)`: the old `dst` is dereferenced, then the pointer moves on. The parameters are local copies, so advancing them doesn't affect the caller.
:::

## 7.5 const and pointers

Read pointer declarations **right to left**:

| Declaration | Read as | Can change `*p`? | Can re-aim `p`? |
|---|---|---|---|
| `int *p` | p is a pointer to int | yes | yes |
| `const int *p` | p is a pointer to an int that is const | **no** | yes |
| `int *const p` | p is a const pointer to int | yes | **no** |
| `const int *const p` | p is a const pointer to a const int | no | no |

`const int *` in a parameter is a **promise**: "this function only reads through this pointer". It documents the interface, lets callers pass const data, and catches accidental writes at compile time.

```c error
#include <stdio.h>

int sum(const int *a, int n) {
    int s = 0;
    for (int i = 0; i < n; i++)
        s += a[i];
    a[0] = 0;                 /* error: assignment of read-only location */
    return s;
}

int main(void) {
    int v[3] = {1, 2, 3};
    printf("%d\n", sum(v, 3));
    return 0;
}
```

:::quiz single
Given `const int *p = &x;`, which statement is a compile error?
- [ ] `p = &y;`
- [x] `*p = 5;`
- [ ] `int v = *p;`
- [ ] `p++;`
> The `int` that `p` points to is read-only *through p*. The pointer itself can still move.
:::

:::quiz multi
Which conversions are allowed without a cast?
- [x] `int *` → `const int *`
- [ ] `const int *` → `int *`
- [x] `int *` → `void *`
- [x] `char *` → `const char *`
> Adding `const` is always safe. Removing it needs a cast, and writing through the result to a genuinely const object is UB.
:::

:::exercise Find a character
Write `const char *find_char(const char *s, char c)` that returns a pointer to the first occurrence of `c` in the NUL-terminated string `s`, or `NULL` if `c` does not occur. (The standard `strchr` behaves like this. Here, searching for `'\0'` returns a pointer to the terminator.)
```c starter
#include <stddef.h>

const char *find_char(const char *s, char c) {
    return NULL;
}
```
```c solution
#include <stddef.h>

const char *find_char(const char *s, char c) {
    for (;; s++) {
        if (*s == c)
            return s;
        if (*s == '\0')
            return NULL;
    }
}
```
```c tests
int main(void) {
    const char *t = "hello, world";
    CHECK(find_char(t, 'h') == t);
    CHECK(find_char(t, 'o') == t + 4);
    CHECK(find_char(t, 'z') == NULL);
    CHECK(find_char(t, '\0') == t + 12);
    CHECK(find_char("", 'a') == NULL);
    return CM_DONE();
}
```
- **L3** Both the input and the result are `const char *`: we only look at the characters, and the caller's const data stays protected.
- **L4** An endless loop that advances `s` itself, one character at a time.
- **L5–L6** The match test comes **first**, so searching for `'\0'` finds the terminator.
- **L7–L8** Reached the end of the string without a match. Every C string ends with `'\0'`, which is how we know where to stop without a length.
:::

## 7.6 Pointers to pointers

A pointer can point to another pointer (`int **pp`). The common use: a function that must **change the caller's pointer**, for example to advance a parsing cursor, or (Module 09) to allocate a new buffer for it.

:::mem A function that advances the caller's pointer
```c
int read_digit(const char **cursor) {
    int d = **cursor - '0';
    (*cursor)++;
    return d;
}

int main(void) {
    const char *text = "42";
    const char *cur = text;
    int a = read_digit(&cur);
    return 0;
}
```
@ 9 | text and cur both point to the start of the string literal "42" (in read-only static memory)
stack main
  text : const char* -> msg[0]
  cur : const char* -> msg[0] *
static
  msg : char[3] = '4' | '2' | '\0'
@ 1 | read_digit receives &cur: a pointer to the pointer
stack main
  text : const char* -> msg[0]
  cur : const char* -> msg[0]
stack read_digit
  cursor : const char** -> main.cur *
static
  msg : char[3] = '4' | '2' | '\0'
@ 2 | **cursor follows two arrows: cursor → cur → '4'. So d = '4' - '0' = 4
stack main
  text : const char* -> msg[0]
  cur : const char* -> msg[0]
stack read_digit
  cursor : const char** -> main.cur
  d : int = 4 *
static
  msg : char[3] = '4' | '2' | '\0'
@ 3 | (*cursor)++ advances main's cur itself to the next character
stack main
  text : const char* -> msg[0]
  cur : const char* -> msg[1] *
stack read_digit
  cursor : const char** -> main.cur
  d : int = 4
static
  msg : char[3] = '4' | '2' | '\0'
@ 9 | back in main: a = 4, and cur has moved past the digit it consumed
stack main
  text : const char* -> msg[0]
  cur : const char* -> msg[1]
  a : int = 4 *
static
  msg : char[3] = '4' | '2' | '\0'
:::

Note the parentheses in `(*cursor)++`. Without them, `*cursor++` would advance the local `cursor` (`++` binds tighter than `*`).

:::quiz single
In `void f(int **pp)`, which expression changes the caller's `int *` variable?
- [ ] `pp = NULL;`
- [x] `*pp = NULL;`
- [ ] `**pp = 0;`
- [ ] `pp++;`
> `*pp` is the caller's pointer. `**pp` is the int it points to, and `pp` itself is a local copy.
:::

:::quiz multi
For `int x = 1; int *p = &x; int **pp = &p;`, which are equal to 1?
- [x] `x`
- [x] `*p`
- [x] `**pp`
- [ ] `*pp`
> `*pp` is `p`, which is an address, not 1.
:::

:::exercise Parse an integer and advance the cursor
Write `int parse_int(const char **sp, int *out)`. Starting at `*sp`, skip spaces, read an optional `-` and one or more decimal digits, store the value in `*out`, advance `*sp` past what was consumed and return 1. If there are no digits, return 0 and leave `*sp` unchanged. Ignore overflow (the tests use small values).
```c starter
int parse_int(const char **sp, int *out) {
    *out = **sp - '0';
    return 1;
}
```
```c solution
int parse_int(const char **sp, int *out) {
    const char *s = *sp;
    while (*s == ' ')
        s++;
    int sign = 1;
    if (*s == '-') {
        sign = -1;
        s++;
    }
    if (*s < '0' || *s > '9')
        return 0;
    int value = 0;
    while (*s >= '0' && *s <= '9') {
        value = value * 10 + (*s - '0');
        s++;
    }
    *out = sign * value;
    *sp = s;
    return 1;
}
```
```c tests
int main(void) {
    const char *t = "  12 -305 x";
    const char *cur = t;
    int v = 0;
    CHECK_INT(parse_int(&cur, &v), 1);  CHECK_INT(v, 12);   CHECK(cur == t + 4);
    CHECK_INT(parse_int(&cur, &v), 1);  CHECK_INT(v, -305); CHECK(cur == t + 9);
    CHECK_INT(parse_int(&cur, &v), 0);  CHECK(cur == t + 9);
    const char *m = "-x";
    CHECK_INT(parse_int(&m, &v), 0);
    return CM_DONE();
}
```
- **L2** Work on a **local copy** of the cursor. We only commit the new position (L17) after a successful parse, so a failure leaves `*sp` untouched.
- **L3–L4** Skip leading spaces.
- **L5–L9** An optional minus sign.
- **L10–L11** At least one digit is required. Otherwise fail without moving the caller's cursor: `"-x"` and `"x"` both fail cleanly.
- **L12–L16** Accumulate digits in decimal: shift the value left one decimal place (`* 10`) and add the new digit's value.
- **L17** Store the signed result.
- **L18** Commit: write the advanced pointer back into the **caller's** variable through the double pointer.
- **L19** Success. Calling `parse_int` repeatedly on the same cursor tokenises a whole line of numbers.
:::

## Module project: a hexdump memory inspector

**Goal.** Write `hexdump(const void *addr, size_t n)`, which prints any object's bytes like the Unix `xxd` tool: an offset column, 16 bytes per line in hex (with a gap after 8), and a printable-ASCII column. Use it to look inside an `int`, a `double`, an array, a string and a struct (and see its padding). Then add `find_bytes`, a pointer-based search for a byte pattern in a buffer (like `memmem`).

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <string.h>
#include <ctype.h>
#include <stdint.h>

static void hexdump(const char *label, const void *addr, size_t n) {
    const unsigned char *p = addr;
    printf("%s (%zu bytes at %p)\n", label, n, addr);
    for (size_t off = 0; off < n; off += 16) {
        printf("  %04zx  ", off);
        for (size_t i = 0; i < 16; i++) {
            if (off + i < n)
                printf("%02x ", p[off + i]);
            else
                printf("   ");
            if (i == 7)
                putchar(' ');
        }
        printf(" |");
        for (size_t i = 0; i < 16 && off + i < n; i++) {
            unsigned char c = p[off + i];
            putchar(isprint(c) ? c : '.');
        }
        printf("|\n");
    }
}

static const void *find_bytes(const void *hay, size_t hlen, const void *needle, size_t nlen) {
    const unsigned char *h = hay, *end;
    if (nlen == 0)
        return hay;
    if (nlen > hlen)
        return NULL;
    end = h + (hlen - nlen) + 1;
    for (; h < end; h++) {
        if (*h == *(const unsigned char *)needle && memcmp(h, needle, nlen) == 0)
            return h;
    }
    return NULL;
}

struct record {
    char tag;
    int32_t id;
    double score;
};

int main(void) {
    int32_t i = 0x11223344;
    double d = -1.5;
    int16_t arr[5] = {1, 2, 3, -1, 256};
    char text[] = "C pointers rock!";
    struct record r;
    memset(&r, 0xAA, sizeof r);
    r.tag = 'Z';
    r.id = 7;
    r.score = 0.25;

    hexdump("int32 0x11223344", &i, sizeof i);
    hexdump("double -1.5", &d, sizeof d);
    hexdump("int16_t arr[5]", arr, sizeof arr);
    hexdump("char text[]", text, sizeof text);
    hexdump("struct record", &r, sizeof r);

    const char *hit = find_bytes(text, strlen(text), "rock", 4);
    if (hit != NULL)
        printf("\"rock\" found at offset %td\n", hit - text);
    unsigned char pattern[] = {0x44, 0x33};
    const unsigned char *b = find_bytes(&i, sizeof i, pattern, sizeof pattern);
    printf("bytes 44 33 found at offset %td of the int\n", b ? b - (const unsigned char *)&i : -1);
    return 0;
}
```
- **L6–L7** `hexdump` accepts `const void *`, a pointer to bytes of *any* type. Any object pointer converts to `void *` implicitly. A `void *` cannot be dereferenced, so we copy it into a `const unsigned char *`, the type that lets us read raw bytes one at a time. (Accessing any object through a character type is explicitly allowed by C's aliasing rules.)
- **L8** A header with the size and the address (`%p` takes a `void *`).
- **L9–L10** One output line per 16 bytes. `%04zx` prints the offset (a `size_t`) in hex, zero-padded.
- **L11–L18** The hex columns. `p[off + i]` is pointer indexing: the byte at that offset. Past the end of the object, print blanks so that the ASCII column stays aligned. An extra space after the 8th byte improves readability.
- **L19–L24** The ASCII column: printable bytes as themselves, everything else as `.`. Passing an `unsigned char` keeps `isprint` within its defined domain (Module 02).
- **L28–L40** `find_bytes`, a pointer-based substring search. An empty needle matches at the start. A needle longer than the haystack can't match. `end` is one past the last valid **starting** position, so `memcmp` never reads beyond the buffer. The loop pre-checks the first byte (cheap) before calling `memcmp` for the full pattern, and returns a pointer into the haystack. The caller turns it into an offset with pointer subtraction.
- **L42–L46** A struct with a 1-byte field, a 4-byte field and an 8-byte field, so it has padding (Module 10).
- **L49–L52** Sample objects. `int16_t` values show two-byte little-endian storage: 256 is stored as `00 01`, and −1 as `ff ff`.
- **L53–L57** Fill the whole struct with the marker byte `0xAA` before setting the fields, so the **padding bytes** show up clearly in the dump: 3 bytes after `tag` stay `aa`.
- **L59–L63** Dump each object. The string's dump ends with `00`, its terminator. The double −1.5 shows as `00 00 00 00 00 00 f8 bf`: sign 1, biased exponent 1023 (0x3FF), fraction 0.5, stored little-endian.
- **L65–L70** Search a string and an integer's bytes. Little-endian storage of 0x11223344 is `44 33 22 11`, so the pattern `44 33` is found at offset 0. `%td` prints a `ptrdiff_t`.
:::
