---
title: Undefined Behaviour, Security and Testing
part: Part III · Building Real Programs
focus: ★★★ Core
time: 10 h
summary: What undefined behaviour really means and how optimisers exploit it; the catalogue of memory errors and how AddressSanitizer, UBSan and warnings catch them; how buffer overflows become exploits (stack smashing, overwritten flags, integer overflow in size calculations) and the defensive idioms that prevent them; assert, static_assert and design by contract; writing unit tests in plain C; differential and fuzz testing with test oracles. Project: a hardened configuration-file parser with a unit-test suite and a built-in fuzzer.
---

C gives you the machine with no safety net. That's its power — and the reason a single out-of-bounds write can become a remote code execution vulnerability. Professional C programmers survive by **knowing exactly which operations are undefined**, using **tools** that detect errors at run time, and **testing** relentlessly. This module covers all three.

## 17.1 Undefined behaviour

The C standard sorts dubious operations into three categories:

:::figure Three kinds of "not fully defined" behaviour. Only the first two are safe to rely on, and even then only in documented ways
<svg class="dg" viewBox="0 0 680 200" width="680" role="img">
<rect class="boxg" x="10" y="20" width="210" height="165" rx="10"/>
<text x="115" y="45" text-anchor="middle" class="b">Implementation-defined</text>
<text x="115" y="68" text-anchor="middle" class="sm">compiler must choose and</text><text x="115" y="84" text-anchor="middle" class="sm">DOCUMENT a behaviour</text>
<text x="115" y="112" text-anchor="middle" class="sm mono">sizeof(int)</text><text x="115" y="130" text-anchor="middle" class="sm mono">char signedness</text><text x="115" y="148" text-anchor="middle" class="sm mono">-7 &gt;&gt; 1</text>
<text x="115" y="172" text-anchor="middle" class="sm t-good">portable if you check</text>
<rect class="boxw" x="235" y="20" width="210" height="165" rx="10"/>
<text x="340" y="45" text-anchor="middle" class="b">Unspecified</text>
<text x="340" y="68" text-anchor="middle" class="sm">one of several allowed</text><text x="340" y="84" text-anchor="middle" class="sm">outcomes, not documented</text>
<text x="340" y="112" text-anchor="middle" class="sm mono">f() + g(): which first?</text><text x="340" y="130" text-anchor="middle" class="sm mono">order of argument</text><text x="340" y="148" text-anchor="middle" class="sm mono">evaluation</text>
<text x="340" y="172" text-anchor="middle" class="sm t-acc">don't depend on it</text>
<rect class="boxr" x="460" y="20" width="210" height="165" rx="10"/>
<text x="565" y="45" text-anchor="middle" class="b">Undefined (UB)</text>
<text x="565" y="68" text-anchor="middle" class="sm">NO requirements at all —</text><text x="565" y="84" text-anchor="middle" class="sm">for the whole program</text>
<text x="565" y="112" text-anchor="middle" class="sm mono">INT_MAX + 1</text><text x="565" y="130" text-anchor="middle" class="sm mono">a[10] on int a[10]</text><text x="565" y="148" text-anchor="middle" class="sm mono">*NULL, i = i++ + 1</text>
<text x="565" y="172" text-anchor="middle" class="sm t-bad">a bug, always</text>
</svg>
:::

"No requirements" is stronger than it sounds. Compilers **assume UB never happens** and optimise accordingly. For example, since signed overflow is UB, GCC at `-O2` compiles `x + 1 > x` to `1`, and a loop `for (int i = 0; i >= 0; i++)` may become infinite. A null check *after* a dereference may be deleted ("the pointer was dereferenced, so it can't be NULL"). The program doesn't crash — it silently does something you never wrote.

The **UndefinedBehaviorSanitizer** (`-fsanitize=undefined`) inserts run-time checks for many kinds of UB. Run this (the 🛡 Sanitizers box is on):

```c error
#include <stdio.h>
#include <limits.h>

int main(int argc, char **argv) {
    (void)argv;
    int big = INT_MAX;
    int next = big + argc;              /* argc is 1: signed overflow */
    printf("INT_MAX + 1 = %d\n", next);
    return 0;
}
```

| Common UB | Safe alternative |
|---|---|
| signed integer overflow | check before the operation, use wider types or unsigned arithmetic |
| shifting by ≥ the width, or shifting negative values left | mask the shift count, shift unsigned values |
| out-of-bounds access, even just reading | check indices; pass array lengths along with pointers |
| using freed or uninitialised memory | set pointers to NULL after `free`; initialise all variables |
| modifying a variable twice without sequencing (`i = i++`) | one side effect per statement |
| breaking strict aliasing (`*(float *)&int_var`) | `memcpy` into the other type |
| data races between threads (module 19) | mutexes and atomics |

:::quiz single
GCC at -O2 compiles `int f(int x) { return x + 1 > x; }` into `return 1;`. Why is that legal?
- [ ] It's a compiler bug
- [x] Signed overflow is UB, so the compiler may assume `x + 1` never overflows, making the comparison always true
- [ ] Because `int` is 64 bits at -O2
- [ ] Because the comparison is unspecified
> With `unsigned x` the comparison would be false for `UINT_MAX`, and the compiler would have to keep it.
:::

:::quiz multi
Which of these are undefined behaviour in C?
- [x] `int a[4]; int *p = &a[5];` — merely forming a pointer more than one past the end
- [x] `1 << 31` where `int` is 32 bits
- [ ] `UINT_MAX + 1u`
- [x] Reading an uninitialised automatic variable whose address is never taken
- [ ] Converting a pointer to `void *` and back
> Unsigned arithmetic wraps by definition. Pointing *exactly* one past the end is allowed; dereferencing it is not.
:::

:::exercise Overflow-checked addition
Write `int add_checked(int a, int b, int *result)` that stores `a + b` and returns 1 if the sum fits in an `int`, and otherwise returns 0 **without ever evaluating an overflowing expression**. (Hint: if b > 0, overflow happens exactly when a > INT_MAX − b.)
```c starter
int add_checked(int a, int b, int *result) {
    *result = a + b;
    if (b > 0 && *result < a) return 0;
    if (b < 0 && *result > a) return 0;
    return 1;
}
```
```c solution
#include <limits.h>

int add_checked(int a, int b, int *result) {
    if (b > 0 && a > INT_MAX - b)
        return 0;
    if (b < 0 && a < INT_MIN - b)
        return 0;
    *result = a + b;
    return 1;
}
```
```c tests
#include <limits.h>
int main(void) {
    int r = 0;
    CHECK_INT(add_checked(2, 3, &r), 1); CHECK_INT(r, 5);
    CHECK_INT(add_checked(INT_MAX, 1, &r), 0);
    CHECK_INT(add_checked(INT_MIN, -1, &r), 0);
    CHECK_INT(add_checked(INT_MAX, 0, &r), 1); CHECK_INT(r, INT_MAX);
    CHECK_INT(add_checked(INT_MIN, INT_MAX, &r), 1); CHECK_INT(r, -1);
    CHECK_INT(add_checked(-5, INT_MIN + 5, &r), 1); CHECK_INT(r, INT_MIN);
    CHECK_INT(add_checked(INT_MAX, INT_MAX, &r), 0);
    return CM_DONE();
}
```
- **L4–L5** For positive b, `INT_MAX − b` can't overflow (it lies between 0 and INT_MAX − 1), and `a > INT_MAX − b` is exactly the condition `a + b > INT_MAX` — evaluated without forming the sum.
- **L6–L7** For negative b, `INT_MIN − b` is between INT_MIN + 1 and 0, also safe; the test mirrors the first.
- **L8–L9** Only now is the addition known to be safe. The starter computed the overflowing sum **first** and checked afterwards — UBSan reports it, and an optimiser may delete the after-the-fact check completely, because it "can't" be true. (GCC and Clang also offer `__builtin_add_overflow`, which compiles to an add and a check of the CPU's overflow flag.)
:::

## 17.2 Memory errors and sanitizers

Most serious C bugs are memory errors. **AddressSanitizer** (`-fsanitize=address`) surrounds every object with poisoned "red zones", tracks freed memory in a quarantine, and checks every load and store — typically a 2× slowdown, worth it for every debug build and test run. Each of these programs is caught and the report tells you exactly where:

```c error
#include <stdlib.h>

int main(void) {
    int *a = malloc(4 * sizeof *a);
    if (!a) return 1;
    for (int i = 0; i <= 4; i++)        /* <= : writes a[4], one past the end */
        a[i] = i;
    free(a);
    return 0;
}
```

```c error
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
    char *name = malloc(16);
    if (!name) return 1;
    strcpy(name, "Ada");
    free(name);
    printf("hello, %s\n", name);        /* use after free */
    return 0;
}
```

```c warn
#include <stdio.h>

int main(void) {
    int total;                          /* never initialised */
    for (int i = 1; i <= 3; i++)
        printf("adding %d\n", i);
    total = total + 6;                  /* reads garbage */
    printf("%d\n", total);
    return 0;
}
```

| Error | Detected by |
|---|---|
| heap/stack/global buffer overflow | ASan |
| use after free, double free, invalid free | ASan |
| use of stack memory after return | ASan (with `detect_stack_use_after_return=1`) |
| memory leaks | LeakSanitizer (part of ASan on Linux) |
| uninitialised reads | compiler warnings; MemorySanitizer (Clang); Valgrind |
| signed overflow, bad shifts, misaligned access, null deref | UBSan |
| data races | ThreadSanitizer (module 19) |

:::tip Your debug build
`gcc -std=c17 -Wall -Wextra -Wpedantic -Wshadow -Wconversion -g -O1 -fsanitize=address,undefined -fno-omit-frame-pointer` — and treat every warning as an error (`-Werror`) in CI. Sanitizers only find bugs on paths you actually execute, which is why they pair with tests and fuzzing.
:::

:::quiz single
A program with a heap buffer overflow runs "fine" without sanitizers. What does that prove?
- [ ] The overflow is harmless
- [x] Nothing — the write probably hit malloc padding or another object, and may corrupt data or crash later, elsewhere, or on another machine
- [ ] The compiler fixed it
- [ ] The OS prevented the write
> UB includes "appears to work". That's what makes it dangerous.
:::

:::quiz multi
Which statements about AddressSanitizer are true?
- [x] It must be enabled at compile time (and link time)
- [x] It detects errors only on code paths that actually run
- [x] It reports the stack traces of the bad access, of the allocation and (for use-after-free) of the `free`
- [ ] It makes programs safe to ship with memory bugs in them
> It's a debugging tool; its runtime is not designed as a production security hardening.
:::

:::exercise A safe string copy
Write `size_t copy_str(char *dst, size_t size, const char *src)` with the semantics of BSD `strlcpy`: copy at most `size − 1` characters, **always** NUL-terminate when `size > 0`, never write beyond `dst[size − 1]`, and return `strlen(src)` (so the caller can detect truncation by checking `result >= size`).
```c starter
#include <string.h>

size_t copy_str(char *dst, size_t size, const char *src) {
    strncpy(dst, src, size);
    return strlen(dst);
}
```
```c solution
#include <string.h>

size_t copy_str(char *dst, size_t size, const char *src) {
    size_t len = strlen(src);
    if (size > 0) {
        size_t n = len < size - 1 ? len : size - 1;
        memcpy(dst, src, n);
        dst[n] = '\0';
    }
    return len;
}
```
```c tests
#include <string.h>
int main(void) {
    char buf[8];
    memset(buf, 'X', sizeof buf);
    CHECK_UINT(copy_str(buf, sizeof buf, "hi"), 2);
    CHECK_STR(buf, "hi");
    CHECK_UINT(copy_str(buf, sizeof buf, "overflowing"), 11);
    CHECK_STR(buf, "overflo");
    char tiny[1] = {'Z'};
    CHECK_UINT(copy_str(tiny, 1, "abc"), 3);
    CHECK(tiny[0] == '\0');
    char none[1] = {'Q'};
    CHECK_UINT(copy_str(none, 0, "abc"), 3);
    CHECK(none[0] == 'Q');
    return CM_DONE();
}
```
- **L4** Measure the source once: this is the return value whatever happens.
- **L5** A zero-sized buffer can't even hold the terminator, so write nothing at all.
- **L6** Copy the whole string if it fits, otherwise exactly `size − 1` characters.
- **L7–L8** Copy and **always** terminate. The starter used `strncpy`, which does **not** terminate when the source is too long — so `buf` was left without a `'\0'`, and the following `strlen(dst)` ran off the end (ASan reports it). `strncpy` was designed for fixed-width record fields, not for safe copying.
- **L10** Returning the full source length lets callers write `if (copy_str(d, sizeof d, s) >= sizeof d) /* truncated */`.
:::

## 17.3 From bug to exploit

Why do memory bugs matter beyond crashes? Because attackers control input. An overflow that writes attacker-chosen bytes over **adjacent data** changes program logic:

:::mem An 8-byte name field followed by a privilege flag
```c
#include <string.h>

struct User { char name[8]; int is_admin; };

int main(void) {
    struct User u = {"guest", 0};
    const char *input = "AAAAAAAA\x01";
    memcpy(u.name, input, 9);
    return u.is_admin;
}
```
@ 6 | the struct is 12 bytes: name[0..7], then is_admin right after it
stack main
  u : struct User = name="guest" | is_admin=0 *
@ 7 | the attacker controls input: 8 letters, then the byte 0x01
stack main
  u : struct User = name="guest" | is_admin=0
  input : const char* = "AAAAAAAA\x01" *
@ 8 | BUG: 9 bytes copied into an 8-byte field. Byte 9 lands in the low byte of is_admin (little-endian)
stack main
  u : struct User = name="AAAAAAAA" | is_admin=1 *
  input : const char* = "AAAAAAAA\x01"
:::

On the stack, the most valuable target is the **return address**: overwrite it and, when the function returns, the CPU jumps wherever the attacker chose. This is the classic **stack smashing** attack:

:::figure A stack frame (growing downwards; the buffer fills upwards). Writing past buf overwrites the saved frame pointer and then the return address. Modern defences: a canary between buf and the return address, non-executable stacks and randomised addresses — but they make attacks harder, not impossible
<svg class="dg" viewBox="0 0 680 270" width="680" role="img">
<defs><marker id="ah171" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<text x="40" y="20" class="sm t-mut">higher addresses</text>
<rect class="boxw" x="40" y="30" width="230" height="34"/><text x="155" y="52" text-anchor="middle" class="sm">caller's frame</text>
<rect class="boxr" x="40" y="64" width="230" height="34"/><text x="155" y="86" text-anchor="middle" class="sm b">return address</text>
<rect class="box" x="40" y="98" width="230" height="34"/><text x="155" y="120" text-anchor="middle" class="sm">saved frame pointer</text>
<rect class="boxg" x="40" y="132" width="230" height="34"/><text x="155" y="154" text-anchor="middle" class="sm">stack canary (random)</text>
<rect class="boxa" x="40" y="166" width="230" height="64"/><text x="155" y="194" text-anchor="middle" class="sm mono">char buf[64]</text><text x="155" y="214" text-anchor="middle" class="sm t-mut">buf[0] at the bottom</text>
<text x="40" y="252" class="sm t-mut">lower addresses (stack grows ↓)</text>
<line class="lnA" x1="300" y1="226" x2="300" y2="70" marker-end="url(#ah171)"/>
<text x="315" y="160" class="sm t-acc">gets(buf) / strcpy(buf, input)</text>
<text x="315" y="178" class="sm t-acc">writes upwards past buf[63]…</text>
<text x="315" y="100" class="sm t-bad">…overwrites the canary (detected at return →</text>
<text x="315" y="116" class="sm t-bad">"stack smashing detected", abort) and then</text>
<text x="315" y="72" class="sm t-bad">the return address: control-flow hijack</text>
</svg>
:::

Three bug classes cause most C vulnerabilities:

1. **Unbounded copies**: `gets` (removed from C11), `strcpy`, `strcat`, `sprintf`, `scanf("%s")` — use bounded versions and check for truncation.
2. **Format strings**: `printf(user_input)` lets the input's `%x` read the stack and `%n` *write* memory. Always write `printf("%s", user_input)`.
3. **Integer overflow in sizes**: `malloc(count * size)` wraps around to a small number when `count` is attacker-controlled, then a loop writes `count` elements into the tiny buffer.

:::quiz single
Why is `printf(msg)` dangerous when `msg` comes from the user?
- [ ] It's slower than `puts`
- [x] Conversion specifiers in `msg` (`%s`, `%x`, `%n`) make printf read — and with `%n` write — through argument slots that don't exist
- [ ] It can't print non-ASCII characters
- [ ] printf adds a newline
> Compile with `-Wformat=2` (or `-Wformat-security`) to get warnings for non-literal format strings.
:::

:::quiz multi
Which code is vulnerable when `n` comes from an attacker?
- [x] `int *a = malloc(n * sizeof(int)); for (size_t i = 0; i < n; i++) a[i] = 0;` with a 32-bit `size_t`
- [x] `char buf[32]; sprintf(buf, "user=%s", name);`
- [ ] `char buf[32]; snprintf(buf, sizeof buf, "user=%s", name);`
- [x] `char buf[16]; memcpy(buf, src, n);` with no check of n
> `snprintf` truncates safely. With a 32-bit size_t, n = 0x40000001 makes `n * 4` wrap to 4.
:::

:::exercise Overflow-safe array allocation
Write `void *alloc_array(size_t count, size_t elem_size)` that returns a zero-initialised block of `count * elem_size` bytes, or NULL when the multiplication would overflow `size_t` or allocation fails. Don't use `calloc` — check the overflow yourself (if `elem_size != 0` and `count > SIZE_MAX / elem_size`, it overflows), then use `malloc` + `memset`.
```c starter
#include <stdlib.h>
#include <string.h>

void *alloc_array(size_t count, size_t elem_size) {
    size_t bytes = count * elem_size;
    void *p = malloc(bytes);
    if (p) memset(p, 0, bytes);
    return p;
}
```
```c solution
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

void *alloc_array(size_t count, size_t elem_size) {
    if (elem_size != 0 && count > SIZE_MAX / elem_size)
        return NULL;
    size_t bytes = count * elem_size;
    void *p = malloc(bytes ? bytes : 1);
    if (p != NULL)
        memset(p, 0, bytes);
    return p;
}
```
```c tests
#include <stdint.h>
#include <stdlib.h>
int main(void) {
    int *a = alloc_array(10, sizeof(int));
    CHECK(a != NULL);
    int z = 1;
    for (int i = 0; i < 10; i++) if (a[i] != 0) z = 0;
    CHECK(z);
    free(a);
    CHECK(alloc_array(SIZE_MAX / 2 + 2, 2) == NULL);
    CHECK(alloc_array((size_t)1 << 62, 8) == NULL);
    void *e = alloc_array(0, 8);
    CHECK(e != NULL);
    free(e);
    return CM_DONE();
}
```
- **L6–L7** `count * elem_size` overflows exactly when `count > SIZE_MAX / elem_size` (integer division). The division can't overflow, and the guard avoids dividing by zero. The starter multiplied first: `(SIZE_MAX/2 + 2) * 2` wraps around to 2, so it returned a 2-byte block for a request of ~2⁶⁴ bytes — the classic heap overflow setup.
- **L8** Now the multiplication is known to be exact.
- **L9** `malloc(0)` may return NULL or a unique pointer; asking for at least one byte gives callers a consistent non-NULL result for empty arrays.
- **L10–L12** Zero the block (as `calloc` would) and return it. Real `calloc` performs this same overflow check internally — prefer it in practice.
:::

## 17.4 Assertions and design by contract

An **assertion** states something that must be true if the program is correct. `assert(expr)` from `<assert.h>` aborts with the file, line and expression when it's false — and compiles to nothing when `NDEBUG` is defined (typical for release builds). **`static_assert`** (C11) checks a constant expression at **compile** time.

Think of each function as a **contract**: *preconditions* the caller must satisfy, *postconditions* the function guarantees, and *invariants* a data structure always maintains.

```c
#include <assert.h>
#include <stdio.h>
#include <stdint.h>

static_assert(sizeof(uint32_t) == 4, "uint32_t must be 4 bytes");
static_assert(-1 >> 1 == -1, "this code assumes arithmetic right shift");

typedef struct { int data[8]; int len; } Stack;

static void stack_check(const Stack *s) {               /* the invariant */
    assert(s != NULL);
    assert(s->len >= 0 && s->len <= 8);
}

static void push(Stack *s, int v) {
    stack_check(s);
    assert(s->len < 8 && "push on a full stack");        /* precondition */
    s->data[s->len++] = v;
    stack_check(s);
}

static int pop(Stack *s) {
    stack_check(s);
    assert(s->len > 0 && "pop on an empty stack");
    return s->data[--s->len];
}

int main(void) {
    Stack s = {{0}, 0};
    for (int i = 1; i <= 3; i++) push(&s, i * 10);
    int a = pop(&s), b = pop(&s);
    printf("popped %d then %d, %d left\n", a, b, s.len);
    return 0;
}
```

:::warn Assertions are for bugs, not for errors
Use `assert` for conditions that indicate a **programming mistake** (a broken invariant, a violated precondition). Never use it to validate **input** or check `malloc`/`fopen` results: those are expected run-time conditions, and in a release build with `NDEBUG` the check disappears entirely. And never put side effects inside: `assert(x = compute())` stops computing in release builds.
:::

:::quiz single
What happens to `assert(p != NULL)` when compiled with `-DNDEBUG`?
- [ ] It becomes a warning
- [x] It expands to nothing — the check is removed
- [ ] It becomes a `static_assert`
- [ ] It aborts unconditionally
> That's why assertions must never be the only protection against bad input.
:::

:::quiz multi
Which are appropriate uses of `assert`?
- [x] Checking a data structure's internal invariant after an update
- [x] Documenting and checking that a private helper is never called with NULL
- [ ] Checking that a user-supplied file name exists
- [ ] Checking `malloc`'s return value
> Run-time conditions that can legitimately happen need real error handling.
:::

:::exercise Robust integer parsing
Write `int parse_int(const char *s, int *out)` that accepts optional leading whitespace, an optional sign and decimal digits **only** (no trailing characters), within the range of `int`. It returns 1 and stores the value on success, 0 otherwise. Use `strtol` and check all of: no digits, trailing junk, `errno == ERANGE` and the `int` range (`long` may be wider).
```c starter
#include <stdlib.h>

int parse_int(const char *s, int *out) {
    *out = atoi(s);
    return 1;
}
```
```c solution
#include <errno.h>
#include <limits.h>
#include <stdlib.h>

int parse_int(const char *s, int *out) {
    char *end;
    errno = 0;
    long v = strtol(s, &end, 10);
    if (end == s)
        return 0;
    if (*end != '\0')
        return 0;
    if (errno == ERANGE || v < INT_MIN || v > INT_MAX)
        return 0;
    *out = (int)v;
    return 1;
}
```
```c tests
int main(void) {
    int v = 0;
    CHECK_INT(parse_int("42", &v), 1); CHECK_INT(v, 42);
    CHECK_INT(parse_int("  -17", &v), 1); CHECK_INT(v, -17);
    CHECK_INT(parse_int("2147483647", &v), 1); CHECK_INT(v, 2147483647);
    CHECK_INT(parse_int("2147483648", &v), 0);
    CHECK_INT(parse_int("-2147483649", &v), 0);
    CHECK_INT(parse_int("99999999999999999999999", &v), 0);
    CHECK_INT(parse_int("12abc", &v), 0);
    CHECK_INT(parse_int("", &v), 0);
    CHECK_INT(parse_int("-", &v), 0);
    CHECK_INT(v, 2147483647);
    return CM_DONE();
}
```
- **L6–L8** `strtol` reports where it stopped through `end`, and signals out-of-range input only through `errno` — which it never clears, so we must reset it first.
- **L9–L10** `end == s` means no digits were consumed: empty strings, `"-"` and `"abc"`.
- **L11–L12** Anything left over is junk: `"12abc"` is not a number.
- **L13–L14** `ERANGE` means the value didn't fit in a `long`. On 64-bit Linux `long` is wider than `int`, so also check the `int` range explicitly.
- **L15–L16** Only now commit the result. The starter used `atoi`, which returns 0 for garbage (indistinguishable from `"0"`) and has undefined behaviour on overflow.
:::

## 17.5 Unit testing in plain C

You don't need a framework to write good tests — a few macros will do. (This course's exercise checker is exactly such a harness.) A **unit test** calls one function with chosen inputs and checks the outputs, including edge cases: empty, one element, maximum values, invalid input.

```c
#include <stdio.h>
#include <string.h>

static int tests_run, tests_failed;

#define EXPECT(cond) do {                                                   \
        tests_run++;                                                        \
        if (!(cond)) {                                                      \
            tests_failed++;                                                 \
            fprintf(stderr, "%s:%d: FAILED: %s\n", __FILE__, __LINE__, #cond); \
        }                                                                   \
    } while (0)

/* --- code under test --- */
static int count_words(const char *s) {
    int n = 0, in = 0;
    for (; *s; s++) {
        int space = (*s == ' ' || *s == '\t' || *s == '\n');
        if (!space && !in) n++;
        in = !space;
    }
    return n;
}

/* --- tests --- */
static void test_count_words(void) {
    EXPECT(count_words("") == 0);
    EXPECT(count_words("one") == 1);
    EXPECT(count_words("  two   words  ") == 2);
    EXPECT(count_words("tab\tand\nnewline") == 3);
    EXPECT(count_words("   ") == 0);
}

int main(void) {
    test_count_words();
    printf("%d tests, %d failed\n", tests_run, tests_failed);
    return tests_failed != 0;
}
```

The `do { … } while (0)` wrapper makes the macro behave as a single statement (module 12), and `#cond` turns the expression into a string for the message. A non-zero exit status lets build systems and CI detect failures.

:::quiz single
Why do test macros print `__FILE__` and `__LINE__`?
- [ ] They are required by the C standard
- [x] So that each failure points straight at the failing check in the source
- [ ] To make the tests run faster
- [ ] To disable the check in release builds
> They expand to the location of the macro *use*, not the definition.
:::

:::quiz multi
Which inputs belong in a good unit-test suite for a string function?
- [x] The empty string
- [x] A single character
- [x] Strings with leading, trailing and repeated separators
- [x] Very long strings and non-ASCII bytes
> Bugs cluster at boundaries.
:::

:::exercise Comparing floating-point results
Tests on floating-point code must not use `==`. Write `int nearly_equal(double a, double b, double rel_tol, double abs_tol)` that returns 1 when `|a − b| ≤ max(rel_tol · max(|a|, |b|), abs_tol)` (the rule Python's `math.isclose` uses), handling infinities (equal infinities are close) and returning 0 if either value is NaN.
```c starter
int nearly_equal(double a, double b, double rel_tol, double abs_tol) {
    (void)rel_tol; (void)abs_tol;
    return a == b;
}
```
```c solution
#include <math.h>

int nearly_equal(double a, double b, double rel_tol, double abs_tol) {
    if (isnan(a) || isnan(b))
        return 0;
    if (a == b)
        return 1;
    if (isinf(a) || isinf(b))
        return 0;
    double diff = fabs(a - b);
    double scale = fmax(fabs(a), fabs(b));
    return diff <= fmax(rel_tol * scale, abs_tol);
}
```
```c tests
#include <math.h>
int main(void) {
    CHECK_INT(nearly_equal(0.1 + 0.2, 0.3, 1e-9, 0), 1);
    CHECK_INT(nearly_equal(1e10, 1e10 + 1, 1e-9, 0), 1);
    CHECK_INT(nearly_equal(1.0, 1.1, 1e-9, 0), 0);
    CHECK_INT(nearly_equal(1e-12, 0.0, 1e-9, 0), 0);
    CHECK_INT(nearly_equal(1e-12, 0.0, 1e-9, 1e-9), 1);
    CHECK_INT(nearly_equal(INFINITY, INFINITY, 1e-9, 0), 1);
    CHECK_INT(nearly_equal(INFINITY, 1e308, 1e-9, 0), 0);
    CHECK_INT(nearly_equal(NAN, NAN, 1e-9, 1), 0);
    return CM_DONE();
}
```
- **L4–L5** NaN is never close to anything, not even itself.
- **L6–L7** Exact equality (this also makes `INFINITY` close to `INFINITY`, where `∞ − ∞` would give NaN).
- **L8–L9** One infinite and one finite (or opposite infinities): never close.
- **L10–L12** The relative tolerance scales with the magnitudes — `1e10` and `1e10 + 1` differ by 1, which is tiny relative to 10¹⁰. The absolute tolerance handles comparisons with zero, where any relative tolerance is meaningless (1e−12 vs 0 is only "close" with `abs_tol`). The starter's `==` fails even for `0.1 + 0.2` vs `0.3`.
:::

## 17.6 Differential testing and fuzzing

Hand-written tests only check cases you thought of. **Fuzzing** feeds a function huge numbers of random or mutated inputs and watches for crashes (with sanitizers on, every memory error becomes a crash) or broken **invariants**. Tools such as libFuzzer and AFL++ guide the mutation by code coverage, but even a plain random loop finds many bugs. To know whether an output is *correct*, you need a **test oracle**:

| Oracle | Example |
|---|---|
| a simple, slow reference implementation (**differential testing**) | compare your fast sort with `qsort`; your hash map with a linear search |
| a round-trip property | `decode(encode(x)) == x`; `parse(print(x)) == x` |
| an invariant of the output | the result is sorted and is a permutation of the input |
| "doesn't crash" under ASan/UBSan | every input, however malformed |

```c
#include <stdio.h>
#include <string.h>
#include <stdint.h>

static uint32_t seed = 12345;
static uint32_t rnd(void) { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return seed; }

/* "fast" implementation under test — with a subtle bug */
static size_t my_strlen_fast(const char *s) {
    size_t n = 0;
    while (s[n] && s[n + 1]) n += 2;        /* bug: wrong when the string has odd length */
    return n;
}

int main(void) {
    char buf[32];
    for (int iter = 0; iter < 100000; iter++) {
        size_t len = rnd() % 31;
        for (size_t i = 0; i < len; i++) buf[i] = (char)('a' + rnd() % 26);
        buf[len] = '\0';
        if (my_strlen_fast(buf) != strlen(buf)) {           /* strlen is the oracle */
            printf("iteration %d: mismatch for \"%s\": got %zu, expected %zu\n",
                   iter, buf, my_strlen_fast(buf), strlen(buf));
            return 0;
        }
    }
    puts("no mismatch found");
    return 0;
}
```

:::quiz single
What does a fuzzer need in order to find a *logic* bug (not a crash)?
- [ ] More iterations
- [x] An oracle that can tell whether each output is correct
- [ ] Optimisation flags
- [ ] A debugger
> Without an oracle, a fuzzer only finds crashes, hangs and sanitizer reports.
:::

:::quiz multi
Which statements about fuzzing are true?
- [x] Combining it with sanitizers turns silent memory corruption into immediate crashes
- [x] A failing input should be saved and added to the regular test suite
- [x] Coverage-guided fuzzers mutate inputs that reach new code
- [ ] A fuzzer that runs for an hour without failures proves the code correct
> Testing can show the presence of bugs, never their absence.
:::

:::exercise A test oracle for sorting
Write `int is_sorted_permutation(const int *orig, const int *out, int n)` that returns 1 if `out` is in non-decreasing order **and** contains exactly the same multiset of values as `orig` (n ≤ 10 000). Don't modify the inputs: sort a private copy of `orig` with `qsort` and compare.
```c starter
int is_sorted_permutation(const int *orig, const int *out, int n) {
    (void)orig;
    for (int i = 1; i < n; i++)
        if (out[i - 1] > out[i]) return 0;
    return 1;
}
```
```c solution
#include <stdlib.h>
#include <string.h>

static int cmp_int(const void *a, const void *b) {
    int x = *(const int *)a, y = *(const int *)b;
    return (x > y) - (x < y);
}

int is_sorted_permutation(const int *orig, const int *out, int n) {
    for (int i = 1; i < n; i++)
        if (out[i - 1] > out[i])
            return 0;
    if (n == 0)
        return 1;
    int *copy = malloc((size_t)n * sizeof *copy);
    if (copy == NULL)
        return 0;
    memcpy(copy, orig, (size_t)n * sizeof *copy);
    qsort(copy, (size_t)n, sizeof *copy, cmp_int);
    int same = memcmp(copy, out, (size_t)n * sizeof *copy) == 0;
    free(copy);
    return same;
}
```
```c tests
#include <limits.h>
int main(void) {
    int o[] = {3, 1, 2, 3, INT_MIN};
    int good[] = {INT_MIN, 1, 2, 3, 3};
    int lost[] = {INT_MIN, 1, 2, 3, 4};
    int unsorted[] = {1, INT_MIN, 2, 3, 3};
    CHECK_INT(is_sorted_permutation(o, good, 5), 1);
    CHECK_INT(is_sorted_permutation(o, lost, 5), 0);
    CHECK_INT(is_sorted_permutation(o, unsorted, 5), 0);
    CHECK(o[0] == 3 && o[4] == INT_MIN);
    CHECK_INT(is_sorted_permutation(o, good, 0), 1);
    return CM_DONE();
}
```
- **L4–L7** An overflow-safe comparator — `x - y` would overflow with `INT_MIN` in the test data.
- **L10–L12** First the cheap check: adjacent pairs in order.
- **L13–L14** An empty array is trivially fine (and avoids `malloc(0)`).
- **L15–L18** A private copy, because the oracle must not modify the data it checks.
- **L19–L20** Sorting the original gives the unique sorted arrangement of its multiset, so `out` is correct exactly when it equals that byte for byte. The starter only checked the order, so a "sort" that replaced a value (the `lost` array) passed — the most common way buggy sorts fail.
- **L21–L22** Free the copy and report.
:::

## Module project: a hardened config parser with tests and a fuzzer

**Goal.** Write a parser for a small INI-style configuration format, designed to be safe on **any** input, and prove it with tests:

```text
# comment
[server]
port = 8080
name = "My Server"
```

Requirements:
1. Entries are stored as `section.key → value` (with keys and values up to fixed maximum lengths).
2. Every error (overlong line or key, missing `=`, bad section header, duplicate key, too many entries) is reported with its line number, and never causes undefined behaviour.
3. A **unit-test suite** checks valid and invalid inputs.
4. A **fuzzer** generates 20 000 random inputs mixing valid fragments and garbage bytes, and checks invariants: no sanitizer reports (the parser must survive everything), entry counts never exceed the limit, and a **round-trip property** — serialising the parsed entries and re-parsing them gives the same entries.

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <string.h>
#include <ctype.h>
#include <stdint.h>

#define MAX_ENTRIES 64
#define MAX_NAME 32
#define MAX_VALUE 64
#define MAX_LINE 160

typedef struct { char key[MAX_NAME * 2 + 2]; char value[MAX_VALUE]; } Entry;
typedef struct { Entry e[MAX_ENTRIES]; int n; int err_line; char err[64]; } Config;

static int fail(Config *c, int line, const char *msg) {
    c->err_line = line;
    snprintf(c->err, sizeof c->err, "%s", msg);
    return -1;
}

static char *trim(char *s) {
    while (isspace((unsigned char)*s)) s++;
    size_t n = strlen(s);
    while (n > 0 && isspace((unsigned char)s[n - 1])) s[--n] = '\0';
    return s;
}

static int valid_name(const char *s) {
    if (*s == '\0' || strlen(s) >= MAX_NAME) return 0;
    for (; *s; s++)
        if (!isalnum((unsigned char)*s) && *s != '_') return 0;
    return 1;
}

static const char *cfg_get(const Config *c, const char *key) {
    for (int i = 0; i < c->n; i++)
        if (strcmp(c->e[i].key, key) == 0) return c->e[i].value;
    return NULL;
}

static int cfg_parse(Config *c, const char *text, size_t len) {
    char section[MAX_NAME] = "", line[MAX_LINE];
    c->n = 0; c->err_line = 0; c->err[0] = '\0';
    size_t pos = 0;
    for (int lineno = 1; pos < len; lineno++) {
        size_t start = pos;
        while (pos < len && text[pos] != '\n') pos++;
        size_t ll = pos - start;
        if (pos < len) pos++;
        if (ll >= MAX_LINE) return fail(c, lineno, "line too long");
        memcpy(line, text + start, ll);
        line[ll] = '\0';
        if (memchr(line, '\0', ll)) return fail(c, lineno, "NUL byte in line");
        char *s = trim(line);
        if (*s == '\0' || *s == '#') continue;
        if (*s == '[') {
            char *close = strchr(s, ']');
            if (!close || close[1] != '\0') return fail(c, lineno, "bad section header");
            *close = '\0';
            char *name = trim(s + 1);
            if (!valid_name(name)) return fail(c, lineno, "bad section name");
            strcpy(section, name);
            continue;
        }
        char *eq = strchr(s, '=');
        if (!eq) return fail(c, lineno, "expected key = value");
        *eq = '\0';
        char *key = trim(s), *val = trim(eq + 1);
        if (!valid_name(key)) return fail(c, lineno, "bad key");
        size_t vl = strlen(val);
        if (vl >= 2 && val[0] == '"' && val[vl - 1] == '"') { val[vl - 1] = '\0'; val++; vl -= 2; }
        if (vl >= MAX_VALUE) return fail(c, lineno, "value too long");
        if (c->n == MAX_ENTRIES) return fail(c, lineno, "too many entries");
        Entry *e = &c->e[c->n];
        snprintf(e->key, sizeof e->key, "%s%s%s", section, *section ? "." : "", key);
        if (cfg_get(c, e->key)) return fail(c, lineno, "duplicate key");
        memcpy(e->value, val, vl + 1);
        c->n++;
    }
    return 0;
}

static size_t cfg_write(const Config *c, char *out, size_t cap) {
    size_t used = 0;
    char cur[MAX_NAME] = "";
    for (int i = 0; i < c->n; i++) {
        const char *k = c->e[i].key, *dot = strchr(k, '.');
        char sec[MAX_NAME] = "";
        if (dot) { memcpy(sec, k, (size_t)(dot - k)); sec[dot - k] = '\0'; k = dot + 1; }
        int w = 0;
        if (strcmp(sec, cur) != 0) {
            w = snprintf(out + used, cap - used, "[%s]\n", sec);
            if (w < 0 || (size_t)w >= cap - used) return 0;
            used += (size_t)w;
            strcpy(cur, sec);
        }
        w = snprintf(out + used, cap - used, "%s = \"%s\"\n", k, c->e[i].value);
        if (w < 0 || (size_t)w >= cap - used) return 0;
        used += (size_t)w;
    }
    return used;
}

static int run, failed;
#define EXPECT(cond) do { run++; if (!(cond)) { failed++; printf("FAIL line %d: %s\n", __LINE__, #cond); } } while (0)

static int parse_str(Config *c, const char *s) { return cfg_parse(c, s, strlen(s)); }

static void unit_tests(void) {
    static Config c;
    EXPECT(parse_str(&c, "# c\nname = top\n[server]\nport = 8080\n  host=\"a b\"  \n") == 0);
    EXPECT(c.n == 3);
    EXPECT(strcmp(cfg_get(&c, "name"), "top") == 0);
    EXPECT(strcmp(cfg_get(&c, "server.port"), "8080") == 0);
    EXPECT(strcmp(cfg_get(&c, "server.host"), "a b") == 0);
    EXPECT(cfg_get(&c, "server.missing") == NULL);
    EXPECT(parse_str(&c, "[a]\nx=1\nx=2\n") == -1 && c.err_line == 3);
    EXPECT(parse_str(&c, "[bad section\n") == -1 && c.err_line == 1);
    EXPECT(parse_str(&c, "novalue\n") == -1);
    EXPECT(parse_str(&c, "bad key = 1\n") == -1);
    EXPECT(parse_str(&c, "") == 0 && c.n == 0);
    char big[400];
    memset(big, 'x', sizeof big - 1);
    big[sizeof big - 1] = '\0';
    EXPECT(parse_str(&c, big) == -1 && strcmp(c.err, "line too long") == 0);
    EXPECT(cfg_parse(&c, "a=1\0b=2", 7) == -1 && strcmp(c.err, "NUL byte in line") == 0);
}

static uint64_t rs = 88172645463325252u;
static uint64_t rnd(void) { rs ^= rs << 13; rs ^= rs >> 7; rs ^= rs << 17; return rs; }

static void fuzz(int iterations) {
    static const char *frag[] = {"[s]\n", "[t_2]\n", "k = v\n", "key=\"quoted value\"\n", "# note\n", "\n",
                                 "x=1\n", "=\n", "[\n", "]\n", "a b = c\n", "\"\"\n", "y = \"\n"};
    static Config c, c2;
    static char in[2048], out[8192];
    int parsed_ok = 0, roundtrips = 0;
    for (int it = 0; it < iterations; it++) {
        size_t len = 0;
        int pieces = (int)(rnd() % 12);
        for (int p = 0; p < pieces; p++) {
            if (rnd() % 4 == 0) {
                size_t junk = rnd() % 8;
                for (size_t j = 0; j < junk && len < sizeof in; j++) in[len++] = (char)(rnd() % 256);
            } else {
                const char *f = frag[rnd() % (sizeof frag / sizeof frag[0])];
                size_t fl = strlen(f);
                if (len + fl > sizeof in) break;
                memcpy(in + len, f, fl);
                len += fl;
            }
        }
        if (cfg_parse(&c, in, len) != 0) continue;
        parsed_ok++;
        EXPECT(c.n <= MAX_ENTRIES);
        size_t ol = cfg_write(&c, out, sizeof out);
        if (ol == 0 && c.n > 0) continue;
        EXPECT(cfg_parse(&c2, out, ol) == 0);
        int same = c2.n == c.n;
        for (int i = 0; same && i < c.n; i++)
            same = strcmp(c.e[i].key, c2.e[i].key) == 0 && strcmp(c.e[i].value, c2.e[i].value) == 0;
        EXPECT(same);
        roundtrips += same;
    }
    printf("fuzz: %d inputs, %d parsed successfully, %d round-trips verified\n", iterations, parsed_ok, roundtrips);
}

int main(void) {
    unit_tests();
    fuzz(20000);
    printf("%d checks, %d failed\n", run, failed);
    return failed != 0;
}
```
- **L6–L9** All limits are explicit constants. Fixed-size storage means the parser never calls `malloc` — one less class of bugs.
- **L11–L12** An entry holds the full `section.key` name (two names plus the dot and terminator) and its value. The config holds the entries and the first error with its line number.
- **L14–L18** A single error helper: record the line and message, and return −1 so callers can write `return fail(...)`.
- **L20–L25** Trim whitespace in place. The `(unsigned char)` casts matter: passing a negative `char` (any byte ≥ 0x80, which the fuzzer generates) to `isspace` is undefined behaviour.
- **L27–L32** Names must be non-empty, shorter than `MAX_NAME` and made only of letters, digits and `_`. Whitelisting what's allowed is far safer than blacklisting what isn't.
- **L34–L38** Linear lookup — fine for at most 64 entries.
- **L40–L43** The parser takes a pointer **and a length**, so it can handle input containing NUL bytes (it doesn't assume a C string). It resets all output state first.
- **L44–L48** Split off one line by scanning to `'\n'` or the end of input, and step past the newline.
- **L49–L51** Reject overlong lines **before** copying — this check is what makes the `memcpy` into the fixed `line` buffer safe.
- **L52** An embedded NUL would silently truncate the line as a C string; reject it explicitly.
- **L53–L54** Trim, then skip blank lines and comments.
- **L55–L63** A section header must be `[name]` with nothing after `]`. The name is validated before the `strcpy`, so it's guaranteed to fit in `section`.
- **L64–L68** Otherwise the line must be `key = value`. Splitting at the first `=` allows `=` inside values; the key is validated.
- **L69–L70** Strip one pair of surrounding double quotes. The `vl >= 2` guard means a lone `"` is treated as a literal value instead of reading `val[-1]`.
- **L71–L72** Enforce the value length and the entry limit before writing anything.
- **L73–L75** Build the full key with a bounded `snprintf` (its buffer is sized for the longest possible section and key), and reject duplicates.
- **L76–L77** Copy the value (its length was checked at L71) and commit the entry.
- **L82–L101** `cfg_write` serialises the entries back to text, emitting a `[section]` header whenever the section changes and always quoting values. Each `snprintf` is checked for truncation — the function returns 0 if the output buffer is too small instead of writing past it.
- **L103–L104** A minimal test harness (§17.5).
- **L106** A helper to parse a C string.
- **L108–L126** Unit tests:
  - a valid file with comments, a top-level key, a section and quoted and spaced values;
  - lookups of present and missing keys;
  - each error kind, including the reported line number of a duplicate;
  - empty input;
  - a 399-character line;
  - an input containing an embedded NUL, passed with an explicit length, which must be rejected rather than silently truncated.
- **L128–L129** A 64-bit xorshift generator: deterministic, so any failure is reproducible.
- **L131–L133** The fuzzer's building blocks: well-formed fragments, deliberately broken ones (`=`, `[`, a lone quote) and, below, raw random bytes. Mixing valid structure with garbage reaches much deeper into the parser than pure random bytes would.
- **L137–L151** Build a random input of up to 11 pieces, a quarter of them random byte strings (including NULs, newlines and bytes ≥ 0x80), without overflowing the input buffer.
- **L152–L154** Inputs that fail to parse only need to be survived — ASan and UBSan watch every access. For successful parses, check the entry-count invariant.
- **L155–L162** The round-trip property: serialise, re-parse, and require identical keys and values in the same order.
- **L164** A summary of what the fuzzer exercised.
- **L167–L171** Run the unit tests and the fuzzer; the exit status reflects the result, ready for CI.

Running it prints `fuzz: 20000 inputs, 3321 parsed successfully, 3321 round-trips verified` and `9976 checks, 0 failed`, with zero sanitizer reports. Try deleting the `(unsigned char)` casts or the `vl >= 2` guard and run again: the fuzzer finds the bug within seconds.
:::
