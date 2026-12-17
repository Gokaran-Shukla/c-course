---
title: Advanced Pointers: Function Pointers, void * and Multi-level Indirection
part: Part II · Memory and Pointers
focus: ★★★ Core
time: 9 h
summary: Function pointers and callbacks; qsort and bsearch with comparator functions; void * for generic code and its rules; arrays of pointers vs pointers to arrays; dynamic 2-D arrays (jagged vs contiguous); reading complex declarations; restrict and aliasing. Project: a generic, type-erased vector library with sort, filter and for-each callbacks.
---

You now know how pointers to data work. C goes further: pointers can point to **functions** (so behaviour can be passed around like data), to **untyped bytes** (`void *`, the key to generic code), and to other pointers at any depth. These are the techniques behind `qsort`, plug-in architectures, interpreters and every container library written in C.

## 11.1 Function pointers

A function has an address too. A **function pointer** stores it and can call the function through it:

```c
#include <stdio.h>

static int add(int a, int b) { return a + b; }
static int mul(int a, int b) { return a * b; }
static int sub(int a, int b) { return a - b; }

int main(void) {
    int (*op)(int, int) = add;         /* op: pointer to function taking (int,int), returning int */
    printf("op(6, 7) = %d\n", op(6, 7));
    op = mul;                          /* re-aim at another function with the same signature */
    printf("op(6, 7) = %d\n", op(6, 7));

    typedef int (*binop)(int, int);    /* typedef makes these readable */
    binop table[] = {add, sub, mul};   /* a dispatch table */
    const char *names[] = {"add", "sub", "mul"};
    for (int i = 0; i < 3; i++)
        printf("%s(20, 4) = %d\n", names[i], table[i](20, 4));
    return 0;
}
```

:::figure A dispatch table: an array of function pointers turns "which operation?" into an array index
<svg class="dg" viewBox="0 0 640 190" width="640" role="img">
<defs><marker id="ah111" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<text x="20" y="20" class="b mono">binop table[3]</text>
<rect class="boxa" x="20" y="32" width="120" height="40"/><text x="80" y="57" text-anchor="middle" class="mono sm">[0] ●</text>
<rect class="boxa" x="20" y="72" width="120" height="40"/><text x="80" y="97" text-anchor="middle" class="mono sm">[1] ●</text>
<rect class="boxa" x="20" y="112" width="120" height="40"/><text x="80" y="137" text-anchor="middle" class="mono sm">[2] ●</text>
<text x="360" y="20" class="b">.text segment (machine code)</text>
<rect class="boxg" x="360" y="32" width="250" height="40" rx="6"/><text x="485" y="57" text-anchor="middle" class="mono sm">add: lea eax,[rdi+rsi]; ret</text>
<rect class="boxg" x="360" y="80" width="250" height="40" rx="6"/><text x="485" y="105" text-anchor="middle" class="mono sm">sub: mov eax,edi; sub eax,esi; ret</text>
<rect class="boxg" x="360" y="128" width="250" height="40" rx="6"/><text x="485" y="153" text-anchor="middle" class="mono sm">mul: mov eax,edi; imul eax,esi; ret</text>
<line class="lnA" x1="110" y1="52" x2="356" y2="52" marker-end="url(#ah111)"/>
<line class="lnA" x1="110" y1="92" x2="356" y2="100" marker-end="url(#ah111)"/>
<line class="lnA" x1="110" y1="132" x2="356" y2="148" marker-end="url(#ah111)"/>
<text x="20" y="180" class="sm t-mut">table[i](a, b) loads the address and performs an indirect call; the same mechanism underlies C++ virtual functions</text>
</svg>
:::

Syntax: `int (*op)(int, int)` declares a pointer to a function, and the parentheses around `*op` matter. Without them, `int *op(int, int)` declares a *function* returning `int *`. A function's name decays to a pointer to it, so `op = add` and `op = &add` mean the same, as do `op(1, 2)` and `(*op)(1, 2)`.

:::quiz single
What does `double (*f)(double);` declare?
- [ ] A function `f` returning a pointer to double
- [x] A pointer `f` to a function that takes a double and returns a double
- [ ] An array of doubles
- [ ] A double pointer called f
> Read it inside-out: `f` is a pointer (`*f`) to a function `(double)` returning `double`. `f = sqrt;` would work.
:::

:::quiz multi
Given `int (*fp)(int) = square;`, which calls are equivalent?
- [x] `fp(3)`
- [x] `(*fp)(3)`
- [x] `square(3)`
- [ ] `*fp(3)`
> `*fp(3)` parses as `*(fp(3))`: call, then dereference the `int` result, which is an error.
:::

:::exercise Apply a function to every element
Write `void map_inplace(double *a, size_t n, double (*f)(double))` that replaces each `a[i]` with `f(a[i])`, and `double fold(const double *a, size_t n, double init, double (*combine)(double, double))` that returns `combine(…combine(combine(init, a[0]), a[1])…, a[n-1])`.
```c starter
#include <stddef.h>

void map_inplace(double *a, size_t n, double (*f)(double)) {
}

double fold(const double *a, size_t n, double init, double (*combine)(double, double)) {
    return init;
}
```
```c solution
#include <stddef.h>

void map_inplace(double *a, size_t n, double (*f)(double)) {
    for (size_t i = 0; i < n; i++)
        a[i] = f(a[i]);
}

double fold(const double *a, size_t n, double init, double (*combine)(double, double)) {
    double acc = init;
    for (size_t i = 0; i < n; i++)
        acc = combine(acc, a[i]);
    return acc;
}
```
```c tests
#include <math.h>
static double twice(double x) { return 2 * x; }
static double plus(double a, double b) { return a + b; }
static double maxd(double a, double b) { return a > b ? a : b; }
int main(void) {
    double v[4] = {1, 4, 9, 16};
    map_inplace(v, 4, sqrt);
    CHECK_DBL(v[3], 4, 1e-12);
    map_inplace(v, 4, twice);
    CHECK_DBL(v[0], 2, 1e-12);
    CHECK_DBL(fold(v, 4, 0, plus), 20, 1e-12);
    CHECK_DBL(fold(v, 4, -1e300, maxd), 8, 1e-12);
    CHECK_DBL(fold(v, 0, 7, plus), 7, 0);
    return CM_DONE();
}
```
- **L3** The third parameter is a function pointer. Any function taking and returning `double` can be passed, including library functions like `sqrt`, as the tests show.
- **L4–L5** Call through the pointer exactly like a normal call.
- **L8–L12** `fold` (also called *reduce*) threads an accumulator through the array: with `plus` it sums the elements, with `maxd` it finds the maximum. The loop is the same; only the function passed in changes the result, which is the essence of a callback.
:::

## 11.2 qsort and bsearch: callbacks in the standard library

`qsort` sorts **any** array. It needs four things: the base pointer, the element count, the element size, and a **comparator** `int cmp(const void *a, const void *b)` that returns a negative value, 0 or a positive value:

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int cmp_int(const void *a, const void *b) {
    int x = *(const int *)a, y = *(const int *)b;
    return (x > y) - (x < y);              /* -1, 0, 1 without overflow (not x - y!) */
}

typedef struct { char name[12]; int score; } Player;

static int by_score_desc(const void *a, const void *b) {
    const Player *p = a, *q = b;
    if (p->score != q->score)
        return q->score - p->score;          /* scores are small, so no overflow risk */
    return strcmp(p->name, q->name);         /* tie-break by name */
}

int main(void) {
    int v[] = {42, -7, 19, 3, 3, 100};
    size_t n = sizeof v / sizeof v[0];
    qsort(v, n, sizeof v[0], cmp_int);
    for (size_t i = 0; i < n; i++) printf("%d ", v[i]);
    int key = 19;
    int *hit = bsearch(&key, v, n, sizeof v[0], cmp_int);    /* binary search: the array must be sorted */
    printf("\nfound 19 at index %td\n", hit ? hit - v : -1);

    Player ps[] = {{"zoe", 90}, {"amir", 95}, {"bo", 90}, {"cy", 70}};
    qsort(ps, 4, sizeof ps[0], by_score_desc);
    for (int i = 0; i < 4; i++) printf("%s:%d ", ps[i].name, ps[i].score);
    printf("\n");
    return 0;
}
```

:::warn The comparator subtraction trap
`return *(int*)a - *(int*)b;` looks clever but **overflows** for large values of opposite sign (for example INT_MAX and −1), which is undefined behaviour and gives a wrong sort. Use `(x > y) - (x < y)`.
:::

:::quiz single
Why does `qsort` take `const void *` parameters in its comparator?
- [ ] For speed
- [x] So that one generic `qsort` can sort any type; the comparator converts the pointers back to the real element type
- [ ] Because elements are copied into void variables
- [ ] Because C has no templates or generics, so the pointers must be NULL
> `qsort` only knows the element **size**. It moves bytes and lets your callback interpret them.
:::

:::quiz multi
Which comparators correctly sort `double`s in ascending order?
- [x] `return (*(const double*)a > *(const double*)b) - (*(const double*)a < *(const double*)b);`
- [ ] `return (int)(*(const double*)a - *(const double*)b);`
- [x] `double x = *(const double*)a, y = *(const double*)b; return x < y ? -1 : x > y;`
- [ ] `return *(const double*)a > *(const double*)b;`
> Casting the difference to `int` truncates 0.5 to 0 ("equal"). Returning only 0 or 1 never reports "less than".
:::

:::exercise Sort strings by length, then alphabetically
Write a comparator `int by_len_then_alpha(const void *a, const void *b)` for an array of `const char *` (so each element is a **pointer to a string**, and the comparator receives pointers to those pointers). Shorter strings come first; strings of equal length are ordered with `strcmp`.
```c starter
#include <string.h>

int by_len_then_alpha(const void *a, const void *b) {
    return strcmp(a, b);
}
```
```c solution
#include <string.h>

int by_len_then_alpha(const void *a, const void *b) {
    const char *s = *(const char *const *)a;
    const char *t = *(const char *const *)b;
    size_t ls = strlen(s), lt = strlen(t);
    if (ls != lt)
        return ls < lt ? -1 : 1;
    return strcmp(s, t);
}
```
```c tests
#include <stdlib.h>
int main(void) {
    const char *w[] = {"pear", "fig", "banana", "kiwi", "apple", "date"};
    qsort(w, 6, sizeof w[0], by_len_then_alpha);
    CHECK_STR(w[0], "fig");
    CHECK_STR(w[1], "date");
    CHECK_STR(w[2], "kiwi");
    CHECK_STR(w[3], "pear");
    CHECK_STR(w[4], "apple");
    CHECK_STR(w[5], "banana");
    return CM_DONE();
}
```
- **L4–L5** The classic trap: `qsort` passes **the addresses of the elements**. Each element is a `const char *`, so `a` really is a `const char *const *`. Dereference it once to get the string. The starter passed the addresses of the pointers to `strcmp` as if they were strings.
- **L6** Measure both strings.
- **L7–L8** Different lengths: the shorter one sorts first. Comparing explicitly avoids subtracting `size_t` values, which would wrap around.
- **L9** Equal lengths: alphabetical order.
:::

## 11.3 void *: generic pointers

`void *` is "a pointer to something whose type isn't known here". Rules:

- Any object pointer converts to `void *` and back **implicitly** in C, with no casts needed (`malloc` relies on this).
- A `void *` **cannot be dereferenced**, and standard C has **no arithmetic on it** (GCC allows it as an extension). Convert it to `char *` or `unsigned char *` to step through bytes.
- Converting back to the **wrong** type and dereferencing is undefined behaviour. The compiler can't check it, so the programmer must keep track of what type each `void *` points to.

```c
#include <stdio.h>
#include <string.h>

void swap_any(void *a, void *b, size_t size) {   /* swap two objects of any type, byte by byte */
    unsigned char *p = a, *q = b;
    for (size_t i = 0; i < size; i++) {
        unsigned char t = p[i];
        p[i] = q[i];
        q[i] = t;
    }
}

int main(void) {
    int x = 1, y = 2;
    double d = 1.5, e = -2.25;
    struct { char tag[8]; int n; } s1 = {"left", 1}, s2 = {"right", 2};
    swap_any(&x, &y, sizeof x);
    swap_any(&d, &e, sizeof d);
    swap_any(&s1, &s2, sizeof s1);
    printf("x=%d y=%d d=%g e=%g s1=%s/%d s2=%s/%d\n", x, y, d, e, s1.tag, s1.n, s2.tag, s2.n);
    return 0;
}
```

:::quiz single
Why does `swap_any` convert its `void *` parameters to `unsigned char *`?
- [ ] Because `unsigned char` is faster
- [x] Because a `void *` can't be dereferenced or indexed; a byte pointer can access the object's bytes, and C allows any object to be read and written as bytes
- [ ] Because the objects are strings
- [ ] Because `size` is in bits
> Character types are the one exception to C's strict aliasing rules: they may access the bytes of any object.
:::

:::quiz multi
Which statements about `void *` are true?
- [x] `int *p = malloc(4);` needs no cast in C
- [ ] `*vp` reads the pointed-to value
- [x] `memcpy` and `qsort` take `void *` so they work with any type
- [x] Retrieving a `void *` as the wrong type and dereferencing it is undefined behaviour
> Generic C code trades type safety for flexibility, so document the types in comments and names.
:::

:::exercise Generic linear search
Write `void *find_generic(const void *base, size_t n, size_t size, const void *key, int (*eq)(const void *, const void *))` that returns a pointer to the first element for which `eq(element, key)` returns non-zero, or NULL. Step through the elements with a `const unsigned char *` and the element size. (The result is returned as `void *`, casting away `const`, just like `bsearch` does.)
```c starter
#include <stddef.h>

void *find_generic(const void *base, size_t n, size_t size, const void *key,
                   int (*eq)(const void *, const void *)) {
    return NULL;
}
```
```c solution
#include <stddef.h>

void *find_generic(const void *base, size_t n, size_t size, const void *key,
                   int (*eq)(const void *, const void *)) {
    const unsigned char *p = base;
    for (size_t i = 0; i < n; i++, p += size) {
        if (eq(p, key))
            return (void *)p;
    }
    return NULL;
}
```
```c tests
#include <string.h>
typedef struct { int id; char name[8]; } Rec;
static int eq_int(const void *a, const void *b) { return *(const int *)a == *(const int *)b; }
static int eq_name(const void *a, const void *b) { return strcmp(((const Rec *)a)->name, b) == 0; }
int main(void) {
    int v[] = {5, 8, 13, 21};
    int k = 13;
    CHECK(find_generic(v, 4, sizeof v[0], &k, eq_int) == &v[2]);
    k = 99;
    CHECK(find_generic(v, 4, sizeof v[0], &k, eq_int) == NULL);
    Rec rs[] = {{1, "ann"}, {2, "bob"}, {3, "cy"}};
    Rec *r = find_generic(rs, 3, sizeof rs[0], "bob", eq_name);
    CHECK(r == &rs[1]);
    CHECK_INT(r->id, 2);
    return CM_DONE();
}
```
- **L5** Treat the array as raw bytes, so that pointer arithmetic is in bytes.
- **L6** The comma operator advances both the index and the pointer. `p += size` moves to the next element, whatever its type.
- **L7–L8** Let the callback decide what "equal" means: it knows the real types. Returning the element pointer as `void *` lets the caller assign it to any object pointer type without a cast (`Rec *r = ...`).
- **L10** No match.
:::

## 11.4 Arrays of pointers, pointers to arrays, and 2-D dynamic arrays

Two very different things are both written with `[]` and `*`:

| Declaration | Meaning | `sizeof` (x86-64) |
|---|---|---|
| `int *a[3]` | an array of 3 pointers to int | 24 |
| `int (*p)[3]` | a pointer to an array of 3 ints | 8 |
| `char *argv[]` (parameter) | a pointer to the first of several `char *` | 8 |

For a **dynamic 2-D array** you can choose between two layouts:

:::figure Jagged (array of row pointers) vs contiguous (one block, indexed as r*cols + c)
<svg class="dg" viewBox="0 0 700 230" width="700" role="img">
<defs><marker id="ah112" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<text x="20" y="20" class="b">jagged: int **m</text>
<rect class="boxa" x="20" y="34" width="50" height="34"/><text x="45" y="56" text-anchor="middle" class="mono sm">●</text>
<rect class="boxa" x="20" y="68" width="50" height="34"/><text x="45" y="90" text-anchor="middle" class="mono sm">●</text>
<rect class="boxa" x="20" y="102" width="50" height="34"/><text x="45" y="124" text-anchor="middle" class="mono sm">●</text>
<rect class="boxg" x="120" y="34" width="150" height="30"/><text x="195" y="54" text-anchor="middle" class="mono sm">row 0 (malloc)</text>
<rect class="boxg" x="160" y="78" width="150" height="30"/><text x="235" y="98" text-anchor="middle" class="mono sm">row 1 (malloc)</text>
<rect class="boxg" x="130" y="122" width="150" height="30"/><text x="205" y="142" text-anchor="middle" class="mono sm">row 2 (malloc)</text>
<line class="lnA" x1="50" y1="51" x2="116" y2="49" marker-end="url(#ah112)"/><line class="lnA" x1="50" y1="85" x2="156" y2="92" marker-end="url(#ah112)"/><line class="lnA" x1="50" y1="119" x2="126" y2="136" marker-end="url(#ah112)"/>
<text x="20" y="178" class="sm">rows + 1 allocations; rows can differ in length</text>
<text x="20" y="196" class="sm">m[r][c] = two dependent loads</text>
<text x="20" y="214" class="sm t-bad">rows are scattered in memory (cache misses)</text>
<text x="380" y="20" class="b">contiguous: int *m (or int (*m)[cols])</text>
<rect class="boxg" x="380" y="40" width="100" height="34"/><text x="430" y="62" text-anchor="middle" class="mono sm">row 0</text>
<rect class="boxg" x="480" y="40" width="100" height="34"/><text x="530" y="62" text-anchor="middle" class="mono sm">row 1</text>
<rect class="boxg" x="580" y="40" width="100" height="34"/><text x="630" y="62" text-anchor="middle" class="mono sm">row 2</text>
<text x="380" y="110" class="sm">one malloc, one free</text>
<text x="380" y="128" class="sm">m[r * cols + c]  or, with a pointer to an array, m[r][c]</text>
<text x="380" y="146" class="sm t-good">cache-friendly, which is what numeric code uses</text>
</svg>
:::

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int rows = 3, cols = 4;
    int (*grid)[cols] = malloc(rows * sizeof *grid);      /* pointer to VLA rows: one block */
    if (!grid) return 1;
    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++)
            grid[r][c] = r * 10 + c;                         /* natural 2-D syntax */
    printf("grid[2][3] = %d, sizeof *grid = %zu bytes per row\n", grid[2][3], sizeof *grid);
    free(grid);

    const char *words[] = {"array", "of", "pointers"};      /* an array of 3 pointers */
    printf("sizeof words = %zu, words[2][1] = '%c'\n", sizeof words, words[2][1]);
    return 0;
}
```

:::quiz single
`int *rows[5];` is…
- [x] an array of 5 pointers to int
- [ ] a pointer to an array of 5 ints
- [ ] a 5-element int array
- [ ] a function returning int*
> `[]` binds tighter than `*`, so `rows` is an array first, and its elements are `int *`.
:::

:::quiz multi
Which statements compare jagged (`int **`) and contiguous 2-D arrays correctly?
- [x] A contiguous array needs one allocation, a jagged one needs rows + 1
- [x] A jagged array allows rows of different lengths
- [x] Contiguous storage is usually faster to traverse
- [ ] A contiguous `int rows[R][C]` can be passed to a function expecting `int **`
> `int[R][C]` decays to `int (*)[C]`, not to `int **`. The memory layouts are different.
:::

:::exercise Contiguous matrix allocation
Write `double *mat_new(int rows, int cols)` returning a zero-filled contiguous matrix (NULL on failure), `double *mat_at(double *m, int cols, int r, int c)` returning a pointer to element (r, c), and `double *mat_transpose(const double *m, int rows, int cols)` returning a **new** cols × rows matrix.
```c starter
#include <stdlib.h>

double *mat_new(int rows, int cols) {
    return malloc(rows * cols);
}

double *mat_at(double *m, int cols, int r, int c) {
    return m + r + c;
}

double *mat_transpose(const double *m, int rows, int cols) {
    return NULL;
}
```
```c solution
#include <stdlib.h>

double *mat_new(int rows, int cols) {
    return calloc((size_t)rows * (size_t)cols, sizeof(double));
}

double *mat_at(double *m, int cols, int r, int c) {
    return m + (size_t)r * (size_t)cols + (size_t)c;
}

double *mat_transpose(const double *m, int rows, int cols) {
    double *t = mat_new(cols, rows);
    if (t == NULL)
        return NULL;
    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++)
            t[(size_t)c * (size_t)rows + (size_t)r] = m[(size_t)r * (size_t)cols + (size_t)c];
    return t;
}
```
```c tests
int main(void) {
    double *m = mat_new(2, 3);
    CHECK(m != NULL);
    CHECK_DBL(*mat_at(m, 3, 1, 2), 0, 0);
    for (int r = 0; r < 2; r++)
        for (int c = 0; c < 3; c++)
            *mat_at(m, 3, r, c) = r * 10 + c;
    double *t = mat_transpose(m, 2, 3);
    CHECK_DBL(*mat_at(t, 2, 2, 1), 12, 0);
    CHECK_DBL(*mat_at(t, 2, 0, 1), 10, 0);
    CHECK_DBL(t[5], 12, 0);
    free(m);
    free(t);
    return CM_DONE();
}
```
- **L4** `calloc(count, size)` allocates rows × cols **doubles** (the starter forgot to multiply by `sizeof(double)`) and zeroes them. `calloc` also checks the multiplication for overflow.
- **L7–L8** Row-major indexing: skip `r` full rows of `cols` elements, then `c` more. Converting to `size_t` avoids `int` overflow for large matrices. The function returns a pointer, so callers can both read and write `*mat_at(...)`.
- **L12–L14** The result has swapped dimensions.
- **L15–L17** Element (r, c) of `m` becomes element (c, r) of `t`, which has `rows` columns.
:::

## 11.5 Reading complex declarations, and restrict

The **clockwise/spiral rule**: start at the name, read right while you can (`[]` "array of", `()` "function returning"), then left (`*` "pointer to"), stepping out one level of parentheses at a time.

| Declaration | Reads as |
|---|---|
| `int *p[10]` | p is an array of 10 pointers to int |
| `int (*p)[10]` | p is a pointer to an array of 10 ints |
| `int (*f)(void)` | f is a pointer to a function returning int |
| `int *(*f)(int)` | f is a pointer to a function taking int, returning a pointer to int |
| `void (*signal(int, void (*)(int)))(int)` | signal is a function taking (int, pointer to function(int) returning void) and returning a pointer to function(int) returning void |
| `char *(*(*x)[5])(void)` | x is a pointer to an array of 5 pointers to functions returning char * |

`typedef` tames these: `typedef void (*handler)(int); handler signal(int sig, handler h);`

**`restrict`** (C99) on a pointer parameter promises that, for the duration of the call, the object it points to is accessed **only** through that pointer, so there is no aliasing. The compiler can then vectorise and reorder memory accesses more aggressively. `memcpy` is declared with `restrict` parameters, which is exactly why overlapping regions are undefined behaviour for it but allowed for `memmove`.

```c
#include <stdio.h>

void add_arrays(int n, double *restrict out, const double *restrict a, const double *restrict b) {
    for (int i = 0; i < n; i++)
        out[i] = a[i] + b[i];       /* the compiler may assume out does not overlap a or b */
}

int main(void) {
    double a[4] = {1, 2, 3, 4}, b[4] = {10, 20, 30, 40}, out[4];
    add_arrays(4, out, a, b);
    printf("%g %g %g %g\n", out[0], out[1], out[2], out[3]);
    return 0;
}
```

:::quiz single
What is `x` in `double (*x[4])(double);`?
- [ ] A pointer to an array of 4 doubles
- [x] An array of 4 pointers to functions taking a double and returning a double
- [ ] A function returning a pointer to 4 doubles
- [ ] A pointer to a function returning an array
> From `x`: `[4]` (array of 4), then `*` (pointers), then `(double)` (to functions taking double), returning `double`. A table like `{sin, cos, tan, sqrt}` fits.
:::

:::quiz multi
Which statements about `restrict` are true?
- [x] It is a promise from the programmer, not something the compiler checks
- [x] Breaking the promise (passing aliased pointers) is undefined behaviour
- [x] It can enable vectorisation of loops
- [ ] It makes the pointer read-only
> `const` makes the pointed-to data read-only through that pointer. `restrict` is about aliasing.
:::

:::exercise A tiny command dispatcher
Build a dispatch table. Write `double dispatch(const char *cmd, double a, double b, int *ok)` that looks up `cmd` among `"add"`, `"sub"`, `"mul"`, `"div"`, `"pow"` in a **static array of structs** `{const char *name; double (*fn)(double, double);}`, calls the matching function and sets `*ok = 1`. For an unknown command, set `*ok = 0` and return 0. Division by zero should return `INFINITY` with the right sign, or NaN for 0/0. IEEE floating-point division already does exactly that.
```c starter
double dispatch(const char *cmd, double a, double b, int *ok) {
    *ok = 0;
    return 0;
}
```
```c solution
#include <string.h>
#include <math.h>

static double op_add(double a, double b) { return a + b; }
static double op_sub(double a, double b) { return a - b; }
static double op_mul(double a, double b) { return a * b; }
static double op_div(double a, double b) { return a / b; }

double dispatch(const char *cmd, double a, double b, int *ok) {
    static const struct {
        const char *name;
        double (*fn)(double, double);
    } table[] = {
        {"add", op_add}, {"sub", op_sub}, {"mul", op_mul}, {"div", op_div}, {"pow", pow},
    };
    for (size_t i = 0; i < sizeof table / sizeof table[0]; i++) {
        if (strcmp(cmd, table[i].name) == 0) {
            *ok = 1;
            return table[i].fn(a, b);
        }
    }
    *ok = 0;
    return 0.0;
}
```
```c tests
#include <math.h>
int main(void) {
    int ok = -1;
    CHECK_DBL(dispatch("add", 2, 3, &ok), 5, 0);   CHECK_INT(ok, 1);
    CHECK_DBL(dispatch("sub", 2, 3, &ok), -1, 0);
    CHECK_DBL(dispatch("mul", 2.5, 4, &ok), 10, 0);
    CHECK_DBL(dispatch("pow", 2, 10, &ok), 1024, 1e-9);
    CHECK(isinf(dispatch("div", -1, 0, &ok)) && dispatch("div", -1, 0, &ok) < 0);
    CHECK(isnan(dispatch("div", 0, 0, &ok)));
    dispatch("mod", 1, 2, &ok);                    CHECK_INT(ok, 0);
    return CM_DONE();
}
```
- **L1–L2** `strcmp` and `pow`.
- **L4–L7** Small functions with the common signature `double (double, double)`. `static` keeps them private to the file.
- **L10–L15** A `static const` table of name/function pairs, built at compile time, read-only and unique. Standard library functions with the same signature (like `pow`) fit straight in. Adding a command means adding one line.
- **L16–L21** Linear lookup by name. On a match, report success and call the function through the pointer stored in the table.
- **L22–L23** Unknown command. (For hundreds of commands you'd sort the table and use `bsearch`, or a hash table.)
:::

## Module project: a generic vector library

**Goal.** Write a type-erased dynamic array, `struct vec { void *data; size_t len, cap, elem_size; }`, with:

- `vec_init`, `vec_push` (copies `elem_size` bytes from a pointer), `vec_get`, `vec_free`;
- `vec_sort(v, cmp)` (through `qsort`), `vec_foreach(v, fn, ctx)`, `vec_filter(v, pred, ctx)` (compacts in place);

Then use the same code for a vector of `int`s **and** a vector of `struct employee`, including a callback that takes a **context pointer** (how C emulates closures).

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    void *data;
    size_t len, cap, elem_size;
} vec;

static void vec_init(vec *v, size_t elem_size) {
    v->data = NULL;
    v->len = v->cap = 0;
    v->elem_size = elem_size;
}

static void vec_free(vec *v) {
    free(v->data);
    vec_init(v, v->elem_size);
}

static void *vec_get(const vec *v, size_t i) {
    return i < v->len ? (char *)v->data + i * v->elem_size : NULL;
}

static int vec_push(vec *v, const void *elem) {
    if (v->len == v->cap) {
        size_t nc = v->cap ? v->cap * 2 : 8;
        void *tmp = realloc(v->data, nc * v->elem_size);
        if (!tmp) return 0;
        v->data = tmp;
        v->cap = nc;
    }
    memcpy((char *)v->data + v->len * v->elem_size, elem, v->elem_size);
    v->len++;
    return 1;
}

static void vec_sort(vec *v, int (*cmp)(const void *, const void *)) {
    if (v->len > 1)
        qsort(v->data, v->len, v->elem_size, cmp);
}

static void vec_foreach(vec *v, void (*fn)(void *elem, void *ctx), void *ctx) {
    for (size_t i = 0; i < v->len; i++)
        fn(vec_get(v, i), ctx);
}

static void vec_filter(vec *v, int (*keep)(const void *elem, void *ctx), void *ctx) {
    size_t w = 0;
    for (size_t r = 0; r < v->len; r++) {
        char *src = (char *)v->data + r * v->elem_size;
        if (keep(src, ctx)) {
            if (w != r)
                memcpy((char *)v->data + w * v->elem_size, src, v->elem_size);
            w++;
        }
    }
    v->len = w;
}

typedef struct { char name[16]; int age; double salary; } employee;

static int cmp_int(const void *a, const void *b) {
    int x = *(const int *)a, y = *(const int *)b;
    return (x > y) - (x < y);
}
static int by_salary(const void *a, const void *b) {
    double x = ((const employee *)a)->salary, y = ((const employee *)b)->salary;
    return (x < y) - (x > y);
}
static void print_int(void *e, void *ctx) { (void)ctx; printf("%d ", *(int *)e); }
static void sum_int(void *e, void *ctx) { *(long *)ctx += *(int *)e; }
static int is_even(const void *e, void *ctx) { (void)ctx; return *(const int *)e % 2 == 0; }
static void raise_pct(void *e, void *ctx) { ((employee *)e)->salary *= 1.0 + *(double *)ctx / 100.0; }
static int older_than(const void *e, void *ctx) { return ((const employee *)e)->age > *(int *)ctx; }
static void print_emp(void *e, void *ctx) {
    const employee *p = e;
    printf("  %-8s %2d %10.2f\n", p->name, p->age, p->salary);
    (*(int *)ctx)++;
}

int main(void) {
    vec ints;
    vec_init(&ints, sizeof(int));
    for (int i = 20; i >= 1; i--) {
        int x = (i * 37) % 23;
        vec_push(&ints, &x);
    }
    vec_sort(&ints, cmp_int);
    vec_foreach(&ints, print_int, NULL);
    long total = 0;
    vec_foreach(&ints, sum_int, &total);
    vec_filter(&ints, is_even, NULL);
    printf("\nsum = %ld; evens: ", total);
    vec_foreach(&ints, print_int, NULL);
    printf("(%zu left)\n", ints.len);
    vec_free(&ints);

    vec staff;
    vec_init(&staff, sizeof(employee));
    employee e[] = {{"Ada", 36, 98000}, {"Linus", 29, 87000}, {"Grace", 45, 120500}, {"Ken", 52, 99000}};
    for (size_t i = 0; i < sizeof e / sizeof e[0]; i++)
        vec_push(&staff, &e[i]);
    double pct = 10.0;
    vec_foreach(&staff, raise_pct, &pct);
    vec_sort(&staff, by_salary);
    int min_age = 35, printed = 0;
    vec_filter(&staff, older_than, &min_age);
    vec_foreach(&staff, print_emp, &printed);
    printf("printed %d employees older than %d\n", printed, min_age);
    vec_free(&staff);
    return 0;
}
```
- **L5–L8** The vector stores **bytes**: `elem_size` says how many make up one element. Nothing else in the library knows the element type.
- **L10–L19** Init and free. Freeing resets the vector to empty, so it can be reused or freed twice safely.
- **L21–L23** `vec_get` does pointer arithmetic on `char *`, so the offset is in bytes (standard C has no arithmetic on `void *`). Out-of-range indices return NULL instead of reading out of bounds.
- **L25–L36** `vec_push` grows by doubling (with a temporary for `realloc`), then **copies** `elem_size` bytes from the caller's object into the next slot. The vector holds copies, not pointers to the caller's data.
- **L38–L41** Sorting delegates to `qsort`, which needs exactly what we have: base, count, size and comparator.
- **L43–L46** `vec_foreach` calls a callback on each element and passes through an opaque `ctx` pointer. Because C has no closures, the context pointer is how a callback gets extra data or state (a running total, a percentage, a counter).
- **L48–L59** `vec_filter` uses the read/write compaction from Module 06, on bytes: kept elements are copied down (skipping the copy when they are already in place), and the length shrinks.
- **L61** An employee record type, defined by the *user* of the library, not by the library.
- **L63–L80** Callbacks. Each one converts the `void *` back to its real type. `(void)ctx;` silences the "unused parameter" warning. `sum_int` and `print_emp` mutate state through `ctx`, and `raise_pct` and `older_than` read their parameter from it.
- **L83–L97** Integers: push 20 pseudo-random values, sort them, print them, sum them through a context pointer, keep only the evens and print again. Then free.
- **L99–L111** Employees, **with the same library code**: push copies of the records, give everyone a 10% raise via `ctx`, sort by salary descending, keep those older than 35, and print them while counting through `ctx`.
:::
