---
title: Arrays: Contiguous Memory
part: Part II · Memory and Pointers
focus: ★★★ Core
time: 8 h
summary: Declaring, initialising and indexing arrays; their contiguous memory layout; sizeof and element counts; no bounds checking and how AddressSanitizer catches overflows; arrays decaying to pointers when passed to functions; multidimensional arrays in row-major order; VLAs; in-place array algorithms (reverse, rotate, deduplicate, prefix sums). Project: Conway's Game of Life on a wrapping grid.
---

An **array** is a fixed number of elements of one type, stored **contiguously**: element `i` sits exactly `i * sizeof(element)` bytes after element 0. This one fact explains why indexing is O(1), why arrays are so cache-friendly, why C cannot check bounds for free, and how arrays relate to pointers (Module 07).

## 6.1 Declaring, initialising and indexing

```c
#include <stdio.h>

int main(void) {
    int primes[5] = {2, 3, 5, 7, 11};          /* five ints, contiguous */
    double temps[4] = {21.5};                  /* the rest become 0.0 */
    int zeros[100] = {0};                      /* all 100 elements zero */
    char vowels[] = {'a', 'e', 'i', 'o', 'u'}; /* size inferred: 5 */
    int sparse[8] = {[2] = 20, [6] = 60};      /* designated initialisers (C99) */

    primes[0] = 1;                             /* indices run from 0 to n-1 */
    printf("primes: ");
    for (int i = 0; i < 5; i++)
        printf("%d ", primes[i]);
    printf("\ntemps[1] = %.1f, zeros[99] = %d, vowels[4] = %c\n", temps[1], zeros[99], vowels[4]);
    printf("sparse: ");
    for (int i = 0; i < 8; i++)
        printf("%d ", sparse[i]);
    size_t n = sizeof primes / sizeof primes[0];
    printf("\nsizeof primes = %zu bytes, %zu elements\n", sizeof primes, n);
    return 0;
}
```

:::cells
int primes[5] = 1 3 5 7 11
base=0x7ffc2010
hl=0
caption: `int primes[5]` in memory: five 4-byte elements back to back. `primes[i]` is at address base + i × 4, so indexing is one multiply-and-add, whatever the size of the array
:::

Rules:

- The size must be known when the array is defined: a constant, or a run-time value for VLAs (§6.4).
- An array **cannot be assigned** (`a = b;` is an error). Copy element by element or with `memcpy`.
- Uninitialised **local** arrays contain garbage. Partially initialised arrays (`= {0}`) are completely zero-filled.
- `sizeof array / sizeof array[0]` gives the element count, **but only where the array itself is in scope**, not inside a function that receives it as a parameter (§6.3).

:::quiz single
After `int a[6] = {4, 5};`, what is `a[3]`?
- [ ] Garbage
- [x] 0
- [ ] 5
- [ ] Compile error
> When an initialiser list is present but short, the remaining elements are zero-initialised.
:::

:::quiz multi
Which statements about `double v[10];` (a local array) are true?
- [x] `sizeof v` is 80 on typical systems
- [x] Valid indices are 0 through 9
- [ ] Its elements are all 0.0
- [ ] `v = other_array;` copies another array into it
> A local array without an initialiser is uninitialised, and arrays are not assignable.
:::

:::exercise Reverse in place
Write `void reverse(int a[], int n)` that reverses the first `n` elements of `a` in place, by swapping `a[i]` with `a[n-1-i]` working inwards from both ends.
```c starter
void reverse(int a[], int n) {
}
```
```c solution
void reverse(int a[], int n) {
    int i = 0, j = n - 1;
    while (i < j) {
        int t = a[i];
        a[i] = a[j];
        a[j] = t;
        i++;
        j--;
    }
}
```
```c tests
int main(void) {
    int a[] = {1, 2, 3, 4, 5};
    reverse(a, 5);
    CHECK(a[0] == 5 && a[1] == 4 && a[2] == 3 && a[3] == 2 && a[4] == 1);
    int b[] = {7, 8, 9, 10};
    reverse(b, 4);
    CHECK(b[0] == 10 && b[1] == 9 && b[2] == 8 && b[3] == 7);
    int c[] = {42};
    reverse(c, 1);  CHECK_INT(c[0], 42);
    reverse(c, 0);  CHECK_INT(c[0], 42);
    return CM_DONE();
}
```
- **L2** Two indices: `i` from the front and `j` from the back. With `n == 0`, `j` is −1, the loop never runs, and nothing is accessed.
- **L3** Continue while they haven't met. When they meet or cross, every pair has been swapped (an odd middle element stays put).
- **L4–L6** The classic three-step swap through a temporary.
- **L7–L8** Move both indices inwards. Only n/2 swaps happen, and no extra array is needed (O(1) extra space).
:::

## 6.2 No bounds checking

C does **not** check indices. `a[10]` on a 10-element array computes the address `a + 10 * size` and reads or writes whatever lives there. This is a **buffer overflow**, and it is undefined behaviour. Overflows are the root cause of a large share of security vulnerabilities. Writing past a local array can overwrite other variables or the function's **return address**.

```c error
#include <stdio.h>

int main(void) {
    int scores[5] = {90, 85, 77, 92, 68};
    int sum = 0;
    for (int i = 0; i <= 5; i++)        /* BUG: <= reads scores[5], one past the end */
        sum += scores[i];
    printf("sum = %d\n", sum);
    return 0;
}
```

Run this with sanitizers enabled (the default for this block): AddressSanitizer reports `stack-buffer-overflow ... READ of size 4` and points to the line. Without sanitizers, the program might silently print a wrong sum. **That silent wrongness is the danger.**

:::cells
int scores[5] = 90 85 77 92 68 ???
base=0x7ffc3000
hl=5
caption: `scores[5]` is one element past the end. The address exists, but it belongs to something else (another variable, padding, a canary or the return address)
:::

:::tip Defences
1. Loop with `i < n`, never `i <= n`.
2. Pass the length alongside every array, and check indices that come from input.
3. Develop with `-fsanitize=address,undefined`. Ship with `-D_FORTIFY_SOURCE=2 -fstack-protector-strong`.
:::

:::quiz single
What does the C language guarantee when you write `a[100]` on an array of 10 elements?
- [ ] A run-time error message
- [ ] The value 0
- [x] Nothing: it is undefined behaviour
- [ ] Compile error
> The compiler *may* warn when it can see the constant index, but the language guarantees nothing. Tools like ASan add checks at run time.
:::

:::quiz multi
Which loops over `int a[N]` are correct?
- [x] `for (int i = 0; i < N; i++) a[i] = 0;`
- [ ] `for (int i = 1; i <= N; i++) a[i] = 0;`
- [x] `for (int i = N - 1; i >= 0; i--) a[i] = 0;`
- [ ] `for (int i = 0; i <= N; i++) a[i] = 0;`
> Indices 1…N skip `a[0]` and write `a[N]`, which is out of bounds.
:::

:::exercise Linear search
Write `int find_index(const int a[], int n, int target)` returning the index of the **first** element equal to `target`, or −1 if it is absent. Do not read outside `a[0..n-1]` (the tests use exactly-sized arrays and ASan).
```c starter
int find_index(const int a[], int n, int target) {
    for (int i = 0; i <= n; i++)
        if (a[i] == target)
            return i;
    return -1;
}
```
```c solution
int find_index(const int a[], int n, int target) {
    for (int i = 0; i < n; i++) {
        if (a[i] == target)
            return i;
    }
    return -1;
}
```
```c tests
int main(void) {
    int a[] = {5, 3, 9, 3, 1};
    CHECK_INT(find_index(a, 5, 3), 1);
    CHECK_INT(find_index(a, 5, 5), 0);
    CHECK_INT(find_index(a, 5, 1), 4);
    CHECK_INT(find_index(a, 5, 42), -1);
    CHECK_INT(find_index(a, 0, 5), -1);
    return CM_DONE();
}
```
- **L1** `const int a[]` promises that the function won't modify the array. It documents intent, and the compiler enforces it.
- **L2** Strictly `i < n`. The starter's `<=` read `a[5]` when the target was absent, which ASan catches.
- **L3–L4** Return immediately at the first match.
- **L6** The loop finished without a match: −1 is the conventional "not found" index.
:::

## 6.3 Arrays and functions: decay to a pointer

When you pass an array to a function, **only the address of its first element is passed**. In almost every expression, an array name *decays* to a pointer to element 0. So:

- The function can modify the caller's elements: the address is copied, not the data.
- The parameter declarations `int a[]`, `int a[10]` and `int *a` are **identical**. The 10 is ignored.
- Inside the function, `sizeof a` is the size of a **pointer** (8), not of the array. **Always pass the length.**

```c warn
#include <stdio.h>

void show(int a[10]) {                          /* really: int *a */
    printf("inside:  sizeof a = %zu (a pointer!)\n", sizeof a);   /* GCC warns */
    a[0] = 99;                                   /* modifies the caller's array */
}

int main(void) {
    int data[10] = {1, 2, 3};
    printf("outside: sizeof data = %zu\n", sizeof data);
    show(data);
    printf("data[0] after the call = %d\n", data[0]);
    return 0;
}
```

:::mem Passing an array passes a pointer to its first element
```c
void fill(int *a, int n, int value) {
    for (int i = 0; i < n; i++)
        a[i] = value;
}

int main(void) {
    int data[4] = {1, 2, 3, 4};
    fill(data, 4, 7);
    return 0;
}
```
@ 7 | data is an array of 4 ints in main's frame
stack main
  data : int[4] = 1 | 2 | 3 | 4 *
@ 1 | fill(data, 4, 7): only the ADDRESS of data[0] is copied into the parameter a
stack main
  data : int[4] = 1 | 2 | 3 | 4
stack fill
  a : int* -> main.data[0] *
  n : int = 4
  value : int = 7
@ 3 | a[0] = 7 writes into main's array, through the pointer
stack main
  data : int[4] = 7 | 2 | 3 | 4 *
stack fill
  a : int* -> main.data[0]
  n : int = 4
  value : int = 7
  i : int = 0
@ 3 | after the loop, every element has been set
stack main
  data : int[4] = 7 | 7 | 7 | 7 *
stack fill
  a : int* -> main.data[0]
  n : int = 4
  value : int = 7
  i : int = 3
@ 9 | fill returns: the changes made through the pointer persist
stack main
  data : int[4] = 7 | 7 | 7 | 7
:::

:::quiz single
Inside `void f(int a[100])`, what is `sizeof a` on x86-64?
- [ ] 400
- [ ] 100
- [x] 8
- [ ] 4
> The parameter is really `int *a`, and a pointer is 8 bytes. GCC warns about exactly this (`-Wsizeof-array-argument`).
:::

:::quiz multi
Which statements are true when an `int` array is passed to `void g(int *p, int n)`?
- [x] `g` can change the caller's elements through `p`
- [x] `p[i]` and `*(p + i)` mean the same thing
- [ ] `g` receives a full copy of the array
- [x] `g` cannot find out the array's length by itself
> That's why C APIs always pass a length (or rely on a sentinel such as `'\0'` for strings).
:::

:::exercise Prefix sums
Write `void prefix_sums(const int *in, long *out, int n)` where `out[i] = in[0] + … + in[i]`. Prefix sums make any range sum `in[l..r]` an O(1) subtraction: `out[r] - out[l-1]`.
```c starter
void prefix_sums(const int *in, long *out, int n) {
    for (int i = 0; i < n; i++)
        out[i] = in[i];
}
```
```c solution
void prefix_sums(const int *in, long *out, int n) {
    long running = 0;
    for (int i = 0; i < n; i++) {
        running += in[i];
        out[i] = running;
    }
}
```
```c tests
int main(void) {
    int in[] = {3, 1, 4, 1, 5, 9, 2, 6};
    long out[8];
    prefix_sums(in, out, 8);
    CHECK_INT(out[0], 3);  CHECK_INT(out[3], 9);  CHECK_INT(out[7], 31);
    CHECK_INT(out[6] - out[2], 1 + 5 + 9 + 2);
    int big[3] = {2000000000, 2000000000, 2000000000};
    long o2[3];
    prefix_sums(big, o2, 3);
    CHECK_INT(o2[2], 6000000000L);
    return CM_DONE();
}
```
- **L1** Input as `const int *` (read only) and output as `long *`, wide enough for sums that exceed `int`.
- **L2** The running total, in `long`, so the additions don't overflow (2 × 10⁹ three times is 6 × 10⁹).
- **L3–L6** One pass: add each element to the running total and store the total. O(n) time. The test checks the range trick: `out[6] - out[2]` is the sum of `in[3..6]`.
:::

## 6.4 Multidimensional arrays

`int grid[3][4]` is an array of 3 arrays of 4 ints, stored **row-major**: row 0's four elements, then row 1's, then row 2's. `grid[r][c]` is at offset `(r * 4 + c) * sizeof(int)`.

:::figure int grid[3][4]: the logical 2-D view and the actual 1-D memory layout (row-major order)
<svg class="dg" viewBox="0 0 700 250" width="700" role="img">
<g class="mono">
<text x="20" y="20" class="sm t-mut">logical view</text>
<rect class="boxa" x="20" y="30" width="44" height="34"/><text x="42" y="52" text-anchor="middle">0,0</text>
<rect class="boxa" x="64" y="30" width="44" height="34"/><text x="86" y="52" text-anchor="middle">0,1</text>
<rect class="boxa" x="108" y="30" width="44" height="34"/><text x="130" y="52" text-anchor="middle">0,2</text>
<rect class="boxa" x="152" y="30" width="44" height="34"/><text x="174" y="52" text-anchor="middle">0,3</text>
<rect class="boxw" x="20" y="64" width="44" height="34"/><text x="42" y="86" text-anchor="middle">1,0</text>
<rect class="boxw" x="64" y="64" width="44" height="34"/><text x="86" y="86" text-anchor="middle">1,1</text>
<rect class="boxw" x="108" y="64" width="44" height="34"/><text x="130" y="86" text-anchor="middle">1,2</text>
<rect class="boxw" x="152" y="64" width="44" height="34"/><text x="174" y="86" text-anchor="middle">1,3</text>
<rect class="boxg" x="20" y="98" width="44" height="34"/><text x="42" y="120" text-anchor="middle">2,0</text>
<rect class="boxg" x="64" y="98" width="44" height="34"/><text x="86" y="120" text-anchor="middle">2,1</text>
<rect class="boxg" x="108" y="98" width="44" height="34"/><text x="130" y="120" text-anchor="middle">2,2</text>
<rect class="boxg" x="152" y="98" width="44" height="34"/><text x="174" y="120" text-anchor="middle">2,3</text>
<text x="20" y="172" class="sm t-mut">memory (one row after another)</text>
<rect class="boxa" x="20" y="182" width="52" height="34"/><text x="46" y="204" text-anchor="middle" class="sm">0,0</text>
<rect class="boxa" x="72" y="182" width="52" height="34"/><text x="98" y="204" text-anchor="middle" class="sm">0,1</text>
<rect class="boxa" x="124" y="182" width="52" height="34"/><text x="150" y="204" text-anchor="middle" class="sm">0,2</text>
<rect class="boxa" x="176" y="182" width="52" height="34"/><text x="202" y="204" text-anchor="middle" class="sm">0,3</text>
<rect class="boxw" x="228" y="182" width="52" height="34"/><text x="254" y="204" text-anchor="middle" class="sm">1,0</text>
<rect class="boxw" x="280" y="182" width="52" height="34"/><text x="306" y="204" text-anchor="middle" class="sm">1,1</text>
<rect class="boxw" x="332" y="182" width="52" height="34"/><text x="358" y="204" text-anchor="middle" class="sm">1,2</text>
<rect class="boxw" x="384" y="182" width="52" height="34"/><text x="410" y="204" text-anchor="middle" class="sm">1,3</text>
<rect class="boxg" x="436" y="182" width="52" height="34"/><text x="462" y="204" text-anchor="middle" class="sm">2,0</text>
<rect class="boxg" x="488" y="182" width="52" height="34"/><text x="514" y="204" text-anchor="middle" class="sm">2,1</text>
<rect class="boxg" x="540" y="182" width="52" height="34"/><text x="566" y="204" text-anchor="middle" class="sm">2,2</text>
<rect class="boxg" x="592" y="182" width="52" height="34"/><text x="618" y="204" text-anchor="middle" class="sm">2,3</text>
<text x="20" y="236" class="sm t-mut">offset 0</text><text x="228" y="236" class="sm t-mut">offset 16</text><text x="436" y="236" class="sm t-mut">offset 32</text>
</g>
<text x="250" y="60" class="sm">grid[r][c]  →  address = grid + (r·4 + c)·4 bytes</text>
<text x="250" y="86" class="sm">iterate rows in the outer loop and columns in the inner loop:</text>
<text x="250" y="106" class="sm">consecutive memory accesses = cache-friendly (Module 19)</text>
<text x="250" y="132" class="sm t-bad">column-by-column traversal jumps 16 bytes at a time</text>
</svg>
:::

```c
#include <stdio.h>

void print_matrix(int rows, int cols, const int m[rows][cols]) {   /* VLA parameter (C99) */
    for (int r = 0; r < rows; r++) {
        for (int c = 0; c < cols; c++)
            printf("%4d", m[r][c]);
        printf("\n");
    }
}

int main(void) {
    int grid[3][4] = {
        {1, 2, 3, 4},
        {5, 6, 7, 8},
        {9, 10, 11, 12},
    };
    print_matrix(3, 4, grid);
    printf("grid[1][2] = %d; the same element via the flat layout: %d\n",
           grid[1][2], ((int *)grid)[1 * 4 + 2]);
    printf("sizeof grid = %zu, sizeof grid[0] (one row) = %zu\n", sizeof grid, sizeof grid[0]);
    return 0;
}
```

To pass a 2-D array, the function must know the **number of columns** (to compute `r * cols`). Either fix it (`int m[][4]`) or use a **variable-length array parameter** with the dimensions passed first, as above.

:::warn Variable-length arrays on the stack
`int buf[n];` with a run-time `n` (a VLA) is allocated on the stack. If `n` is large or comes from untrusted input, it can overflow the stack with no error you can catch. Use VLA **parameters** freely (they are just pointer arithmetic), but prefer `malloc` for big or input-sized buffers. VLAs are optional since C11 (and absent in MSVC).
:::

:::quiz single
For `int m[5][8];`, how many bytes apart are `m[2][0]` and `m[3][0]`?
- [ ] 4
- [ ] 20
- [x] 32
- [ ] 8
> Consecutive rows are 8 ints apart, and 8 × 4 = 32 bytes.
:::

:::quiz multi
Which function declarations can receive `int t[10][6]` directly?
- [x] `void f(int t[][6]);`
- [x] `void f(int rows, int cols, int t[rows][cols]);`
- [ ] `void f(int **t);`
- [x] `void f(int (*t)[6]);`
> `int t[][6]` and `int (*t)[6]` (pointer to an array of 6 ints) are the same thing. An `int **` is a pointer to pointers, which is a different memory layout (Module 11).
:::

:::exercise Matrix multiplication
Write `void matmul(int n, const double a[n][n], const double b[n][n], double c[n][n])` computing c = a × b for square matrices: `c[i][j] = Σₖ a[i][k] · b[k][j]`. Assume `c` does not overlap `a` or `b`.
```c starter
void matmul(int n, const double a[n][n], const double b[n][n], double c[n][n]) {
    for (int i = 0; i < n; i++)
        for (int j = 0; j < n; j++)
            c[i][j] = a[i][j] * b[i][j];
}
```
```c solution
void matmul(int n, const double a[n][n], const double b[n][n], double c[n][n]) {
    for (int i = 0; i < n; i++) {
        for (int j = 0; j < n; j++) {
            double s = 0.0;
            for (int k = 0; k < n; k++)
                s += a[i][k] * b[k][j];
            c[i][j] = s;
        }
    }
}
```
```c tests
int main(void) {
    double a[2][2] = {{1, 2}, {3, 4}}, b[2][2] = {{5, 6}, {7, 8}}, c[2][2];
    matmul(2, a, b, c);
    CHECK_DBL(c[0][0], 19, 1e-12);  CHECK_DBL(c[0][1], 22, 1e-12);
    CHECK_DBL(c[1][0], 43, 1e-12);  CHECK_DBL(c[1][1], 50, 1e-12);
    double id[3][3] = {{1, 0, 0}, {0, 1, 0}, {0, 0, 1}};
    double m[3][3] = {{2, -1, 0}, {4, 3, 1}, {0, 5, 7}}, r[3][3];
    matmul(3, m, id, r);
    CHECK_DBL(r[1][0], 4, 1e-12);  CHECK_DBL(r[2][2], 7, 1e-12);
    matmul(3, m, m, r);
    CHECK_DBL(r[0][0], 0, 1e-12);  CHECK_DBL(r[1][1], 10, 1e-12);  CHECK_DBL(r[2][1], 50, 1e-12);
    return CM_DONE();
}
```
- **L1** VLA parameters: `n` comes first, so the array types can use it. `const` marks the inputs as read-only.
- **L2–L3** Each output cell `c[i][j]`.
- **L4** Accumulate in a local variable (a register) rather than in `c[i][j]` in memory. This is faster, and correct even if the caller forgot to zero `c`.
- **L5–L6** The dot product of row `i` of `a` with column `j` of `b`. That's n³ multiply-adds in total. Module 19 shows how reordering these loops (i-k-j) makes it several times faster thanks to row-major access.
- **L7** Store the finished cell.
:::

## 6.5 In-place array algorithms

Many array problems are solved by moving elements **within the same array** with two indices, without allocating another array. Example: removing all zeros while keeping the order (a "read pointer / write pointer" compaction):

```c
#include <stdio.h>

int remove_zeros(int *a, int n) {
    int w = 0;                       /* next position to write */
    for (int r = 0; r < n; r++)      /* r reads every element */
        if (a[r] != 0)
            a[w++] = a[r];
    return w;                        /* new logical length */
}

int main(void) {
    int a[] = {0, 3, 0, 0, 7, 1, 0, 9};
    int n = remove_zeros(a, 8);
    for (int i = 0; i < n; i++)
        printf("%d ", a[i]);
    printf("(new length %d)\n", n);
    return 0;
}
```

:::mem Read/write compaction: w only advances when something is kept
```c
int remove_zeros(int *a, int n) {
    int w = 0;
    for (int r = 0; r < n; r++)
        if (a[r] != 0)
            a[w++] = a[r];
    return w;
}
```
@ 2 | start: w = 0
stack main
  a : int[5] = 0 | 3 | 0 | 7 | 1
stack remove_zeros
  w : int = 0 *
  r : int = ?
@ 4 | r = 0: a[0] is 0, so skip it (w stays 0)
stack main
  a : int[5] = 0 | 3 | 0 | 7 | 1
stack remove_zeros
  w : int = 0
  r : int = 0 *
@ 5 | r = 1: keep 3 → a[0] = 3, w = 1
stack main
  a : int[5] = 3 | 3 | 0 | 7 | 1 *
stack remove_zeros
  w : int = 1 *
  r : int = 1 *
@ 5 | r = 3: keep 7 → a[1] = 7, w = 2   (r = 2 was a zero)
stack main
  a : int[5] = 3 | 7 | 0 | 7 | 1 *
stack remove_zeros
  w : int = 2 *
  r : int = 3 *
@ 5 | r = 4: keep 1 → a[2] = 1, w = 3
stack main
  a : int[5] = 3 | 7 | 1 | 7 | 1 *
stack remove_zeros
  w : int = 3 *
  r : int = 4 *
@ 6 | return 3: the first 3 elements are the result; the rest is leftover data
stack main
  a : int[5] = 3 | 7 | 1 | 7 | 1
:::

:::quiz single
In the read/write compaction, why can `a[w++] = a[r]` never overwrite an element that hasn't been read yet?
- [ ] Because the array is copied first
- [x] Because `w <= r` at all times: the write position never overtakes the read position
- [ ] Because zeros are skipped
- [ ] It can, and that's a bug
> `w` increases at most once per iteration, while `r` increases every iteration.
:::

:::quiz multi
Which tasks can be done in place in O(n) with two indices?
- [x] Reversing an array
- [x] Removing duplicates from a **sorted** array
- [x] Partitioning around a pivot (as in quicksort)
- [ ] Sorting an arbitrary array
> General comparison sorting needs Ω(n log n) comparisons (Module 16).
:::

:::exercise Remove duplicates from a sorted array
Write `int dedup_sorted(int *a, int n)` that removes repeated values from the **sorted** array `a` in place, keeping one copy of each in order, and returns the new length. For example `{1,1,2,3,3,3,7}` → `{1,2,3,7}`, length 4.
```c starter
int dedup_sorted(int *a, int n) {
    return n;
}
```
```c solution
int dedup_sorted(int *a, int n) {
    if (n == 0)
        return 0;
    int w = 1;
    for (int r = 1; r < n; r++) {
        if (a[r] != a[w - 1])
            a[w++] = a[r];
    }
    return w;
}
```
```c tests
int main(void) {
    int a[] = {1, 1, 2, 3, 3, 3, 7};
    int n = dedup_sorted(a, 7);
    CHECK_INT(n, 4);
    CHECK(a[0] == 1 && a[1] == 2 && a[2] == 3 && a[3] == 7);
    int b[] = {5, 5, 5};
    CHECK_INT(dedup_sorted(b, 3), 1);  CHECK_INT(b[0], 5);
    int c[] = {-2, 0, 4};
    CHECK_INT(dedup_sorted(c, 3), 3);
    CHECK_INT(dedup_sorted(c, 0), 0);
    return CM_DONE();
}
```
- **L2–L3** An empty array stays empty (and guards against reading `a[0]`).
- **L4** The first element is always kept, so writing resumes at index 1.
- **L5** Read every remaining element.
- **L6–L7** In a sorted array, duplicates are adjacent, so a value is new exactly when it differs from the **last kept** value `a[w - 1]`. Keep it by writing it at `w`.
- **L9** `w` elements were kept.
:::

## 6.6 Copying and filling: memcpy, memmove, memset

`<string.h>` provides fast block operations on raw bytes:

| Function | Does | Watch out |
|---|---|---|
| `memcpy(dst, src, nbytes)` | copies bytes | **source and destination must not overlap** |
| `memmove(dst, src, nbytes)` | copies bytes, overlap allowed | slightly slower |
| `memset(p, byte, nbytes)` | sets every byte to one value | sets **bytes**: `memset(ints, 1, …)` makes each int 0x01010101, not 1 |
| `memcmp(a, b, nbytes)` | compares bytes | don't use it on structs (padding bytes, Module 10) |

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    int src[5] = {1, 2, 3, 4, 5}, dst[5];
    memcpy(dst, src, sizeof src);                 /* the size is in BYTES */
    memmove(src + 1, src, 4 * sizeof src[0]);     /* overlapping shift right by one */
    int z[4];
    memset(z, 0, sizeof z);                       /* zeroing works: all-zero bytes = 0 */
    int ones[2];
    memset(ones, 1, sizeof ones);                 /* each int becomes 0x01010101 */
    printf("dst: %d %d %d %d %d\n", dst[0], dst[1], dst[2], dst[3], dst[4]);
    printf("src after memmove: %d %d %d %d %d\n", src[0], src[1], src[2], src[3], src[4]);
    printf("z[3] = %d, ones[0] = %d (0x%X)\n", z[3], ones[0], (unsigned)ones[0]);
    return 0;
}
```

:::quiz single
Which call correctly shifts `a[0..8]` one position to the right into `a[1..9]`?
- [ ] `memcpy(a + 1, a, 9 * sizeof a[0]);`
- [x] `memmove(a + 1, a, 9 * sizeof a[0]);`
- [ ] `memmove(a + 1, a, 9);`
- [ ] `memset(a + 1, a[0], 9);`
> The regions overlap, so `memmove` is required. The size is in bytes, so multiply by the element size.
:::

:::quiz multi
Which statements are true?
- [x] `memset(arr, 0, sizeof arr)` sets an `int` or `double` array to zeros
- [ ] `memset(arr, 7, sizeof arr)` sets each `int` to 7
- [x] `memcpy` with overlapping regions is undefined behaviour
- [x] The third argument of `memcpy` is a number of bytes
> All-zero bits represent 0 for integers and 0.0 for IEEE doubles, so zeroing with `memset` is safe for those types.
:::

:::exercise Rotate right by k
Write `void rotate_right(int *a, int n, int k)` that rotates the array right by `k` positions (`k` may exceed `n`). For example `{1,2,3,4,5}` rotated by 2 gives `{4,5,1,2,3}`. Use the **three-reversal trick**: reverse the whole array, then reverse the first `k` and the last `n−k` elements separately. O(n) time, O(1) extra space.
```c starter
void rotate_right(int *a, int n, int k) {
}
```
```c solution
static void rev(int *a, int lo, int hi) {
    while (lo < hi) {
        int t = a[lo];
        a[lo] = a[hi];
        a[hi] = t;
        lo++;
        hi--;
    }
}

void rotate_right(int *a, int n, int k) {
    if (n <= 1)
        return;
    k %= n;
    if (k < 0)
        k += n;
    rev(a, 0, n - 1);
    rev(a, 0, k - 1);
    rev(a, k, n - 1);
}
```
```c tests
int main(void) {
    int a[] = {1, 2, 3, 4, 5};
    rotate_right(a, 5, 2);
    CHECK(a[0] == 4 && a[1] == 5 && a[2] == 1 && a[3] == 2 && a[4] == 3);
    int b[] = {1, 2, 3, 4, 5, 6};
    rotate_right(b, 6, 13);
    CHECK(b[0] == 6 && b[1] == 1 && b[5] == 5);
    int c[] = {9, 8};
    rotate_right(c, 2, 0);
    CHECK(c[0] == 9 && c[1] == 8);
    int d[] = {1, 2, 3};
    rotate_right(d, 3, -1);
    CHECK(d[0] == 2 && d[1] == 3 && d[2] == 1);
    return CM_DONE();
}
```
- **L1–L9** A helper that reverses `a[lo..hi]` inclusive (the same swap loop as `reverse`). `static` makes it private to this file.
- **L12–L13** Arrays of 0 or 1 elements are unchanged (and `k %= n` would divide by zero when n = 0).
- **L14–L16** Normalise `k` to 0…n−1. A negative `k` means a left rotation, and adding `n` turns it into the equivalent right rotation.
- **L17** Reverse everything: `1 2 3 4 5` → `5 4 3 2 1`. The last `k` elements (4 5) are now at the front, but backwards.
- **L18** Reverse the first `k`: `4 5 3 2 1`.
- **L19** Reverse the rest: `4 5 1 2 3`. When k = 0, the call `rev(a, 0, -1)` does nothing, and the other two reversals cancel out.
:::

## Module project: Conway's Game of Life

**Goal.** Simulate Conway's Game of Life on a 20 × 40 grid whose edges **wrap around** (a torus), starting with a glider and a small oscillator. Print selected generations as ASCII art (`#` alive, `.` dead), each with its population count.

Rules, applied to all cells simultaneously: a live cell with 2 or 3 live neighbours survives; a dead cell with exactly 3 live neighbours becomes alive; every other cell dies or stays dead.

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <string.h>

#define ROWS 20
#define COLS 40

static int count_neighbours(const unsigned char g[ROWS][COLS], int r, int c) {
    int count = 0;
    for (int dr = -1; dr <= 1; dr++) {
        for (int dc = -1; dc <= 1; dc++) {
            if (dr == 0 && dc == 0)
                continue;
            int rr = (r + dr + ROWS) % ROWS;
            int cc = (c + dc + COLS) % COLS;
            count += g[rr][cc];
        }
    }
    return count;
}

static void step(const unsigned char cur[ROWS][COLS], unsigned char next[ROWS][COLS]) {
    for (int r = 0; r < ROWS; r++) {
        for (int c = 0; c < COLS; c++) {
            int n = count_neighbours(cur, r, c);
            next[r][c] = (unsigned char)(n == 3 || (cur[r][c] && n == 2));
        }
    }
}

static int population(const unsigned char g[ROWS][COLS]) {
    int p = 0;
    for (int r = 0; r < ROWS; r++)
        for (int c = 0; c < COLS; c++)
            p += g[r][c];
    return p;
}

static void show(const unsigned char g[ROWS][COLS], int gen) {
    printf("generation %d, population %d\n", gen, population(g));
    for (int r = 0; r < ROWS; r++) {
        for (int c = 0; c < COLS; c++)
            putchar(g[r][c] ? '#' : '.');
        putchar('\n');
    }
}

int main(void) {
    static unsigned char a[ROWS][COLS], b[ROWS][COLS];
    const int glider[][2] = {{0, 1}, {1, 2}, {2, 0}, {2, 1}, {2, 2}};
    for (int i = 0; i < 5; i++)
        a[1 + glider[i][0]][1 + glider[i][1]] = 1;
    a[10][30] = a[10][31] = a[10][32] = 1;

    unsigned char (*cur)[COLS] = a, (*next)[COLS] = b;
    for (int gen = 0; gen <= 40; gen++) {
        if (gen == 0 || gen == 1 || gen == 40)
            show((const unsigned char (*)[COLS])cur, gen);
        step((const unsigned char (*)[COLS])cur, next);
        unsigned char (*tmp)[COLS] = cur;
        cur = next;
        next = tmp;
    }
    return 0;
}
```
- **L4–L5** The grid dimensions as macros, so the array types and loops agree.
- **L7–L19** `count_neighbours` visits the 8 surrounding offsets (skipping 0,0). Wrap-around: `(r + dr + ROWS) % ROWS` maps −1 to the last row and ROWS to 0. Adding `ROWS` first keeps the operand non-negative, because C's `%` of a negative number is negative (Module 03). Cells are 0 or 1, so adding them counts live neighbours.
- **L21–L28** `step` computes the **next** generation into a separate array. Updating in place would let already-updated cells affect their neighbours' counts, breaking the "simultaneous" rule. The rule compresses into one boolean expression: alive next if exactly 3 neighbours, or alive now with 2. The result (0 or 1) is stored in an `unsigned char`, so one byte per cell.
- **L30–L36** `population` sums the grid.
- **L38–L45** `show` prints a header and the grid with `#` and `.`.
- **L48** Two grids declared `static`: zero-initialised, and stored outside the stack frame (not strictly needed for 800 bytes, but a good habit for big buffers).
- **L49–L51** Place a glider (a 5-cell pattern that moves one cell diagonally every 4 generations) using a table of `{row, col}` offsets.
- **L52** A "blinker": three cells in a row that alternate between horizontal and vertical every generation. Chained assignment sets all three.
- **L54** `cur` and `next` are **pointers to rows** (`unsigned char (*)[COLS]`, Module 11), initialised from the arrays, which decay to pointers to their first rows. Swapping pointers is O(1), much cheaper than copying 800 bytes each generation.
- **L55–L62** Run 40 generations, showing 0, 1 and 40. The casts add `const` to match the parameter type, since C does not convert `T (*)[N]` to `const T (*)[N]` implicitly. After each step, **swap the roles** of the two buffers (double buffering). After 40 generations, the glider has travelled 10 cells diagonally, and because 40 is even, the blinker is back in its starting orientation. The population stays at 8 throughout.
:::
