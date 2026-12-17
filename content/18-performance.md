---
title: Performance Engineering
part: Part III · Building Real Programs
focus: ★★☆ Advanced
time: 9 h
summary: Why memory, not arithmetic, usually limits speed — the cache hierarchy, cache lines and spatial and temporal locality; loop order and blocking; measuring correctly with clock_gettime and avoiding benchmarking traps; what the optimiser does at -O2 and how to help it (inlining, restrict, const); data layout (padding, array-of-structs vs struct-of-arrays, hot/cold splitting); branch prediction and branch-free code. Project: optimising a box-blur image filter from O(r²) to O(1) per pixel, with verified identical output.
---

"Premature optimisation is the root of all evil" — but *informed* optimisation is what C is for. The rules of performance on modern hardware are not obvious: a cache miss costs as much as a hundred additions, a mispredicted branch costs twenty, and the compiler already performs most textbook micro-optimisations for you. This module teaches you to **measure first**, and then to fix what matters: memory access patterns, data layout and algorithmic complexity.

## 18.1 The memory hierarchy

The CPU can do several arithmetic operations per nanosecond, but fetching data from main memory takes around 100 ns. Caches — small, fast memories close to the core — hide that latency, **if** your program reuses data that is already in them.

:::figure Approximate access latencies on a modern desktop CPU (log scale). Each step down the hierarchy is roughly 3–10× slower and much larger
<svg class="dg" viewBox="0 0 680 250" width="680" role="img">
<g class="sm">
<text x="150" y="34" text-anchor="end" class="b">register</text><rect class="boxg" x="160" y="20" width="12" height="20"/><text x="180" y="35">~0.3 ns · a few hundred bytes</text>
<text x="150" y="70" text-anchor="end" class="b">L1 cache</text><rect class="boxg" x="160" y="56" width="50" height="20"/><text x="218" y="71">~1 ns (4 cycles) · 32–48 KiB per core</text>
<text x="150" y="106" text-anchor="end" class="b">L2 cache</text><rect class="box" x="160" y="92" width="110" height="20"/><text x="278" y="107">~4 ns · 0.5–2 MiB per core</text>
<text x="150" y="142" text-anchor="end" class="b">L3 cache</text><rect class="boxw" x="160" y="128" width="175" height="20"/><text x="343" y="143">~15 ns · 8–64 MiB shared</text>
<text x="150" y="178" text-anchor="end" class="b">main memory</text><rect class="boxr" x="160" y="164" width="270" height="20"/><text x="438" y="179">~80–100 ns · GBs</text>
<text x="150" y="214" text-anchor="end" class="b">NVMe SSD</text><rect class="boxr" x="160" y="200" width="460" height="20"/><text x="610" y="240" text-anchor="end">~20 000–100 000 ns</text>
</g>
<text x="160" y="245" class="sm t-mut">bar length ∝ log(latency)</text>
</svg>
:::

Data moves between memory and caches in **cache lines** of 64 bytes. Reading one `int` brings its 15 neighbours along for free. So:

- **Spatial locality**: access memory sequentially, and each 64-byte load serves many accesses.
- **Temporal locality**: reuse data soon, while it's still cached.
- Hardware **prefetchers** detect sequential and fixed-stride patterns and load lines before you ask — random access (linked lists, hash tables, tree nodes scattered across the heap) defeats them.

A 2D array `int a[R][C]` is stored row by row (row-major). Traversing it row by row walks memory sequentially; column by column jumps `C × 4` bytes each step. Simulate both, and then try the blocked order with a small cache:

:::widget cachesim rows=8 cols=16
:::

:::quiz single
In the simulator with 64-byte lines (16 ints per line, so one line per row) and a 4-line cache, why does the column-by-column order miss on every access?
- [ ] Columns are not stored in memory
- [x] Each step moves to a different row — a different line — and 8 different lines are needed before returning to the first, but only 4 fit, so each line is evicted before its next element is used
- [ ] The cache is disabled for columns
- [ ] Column order is undefined behaviour
> Row order misses once per line and then hits 15 times.
:::

:::quiz multi
Which access patterns are cache-friendly?
- [x] Iterating over an array from start to end
- [x] Processing a large matrix in small square tiles that fit in the cache
- [ ] Following `next` pointers of a linked list whose nodes were allocated at random times
- [ ] Iterating over the columns of a large row-major matrix in the inner loop
> Tiles (blocking) keep a working set in the cache and reuse it before eviction.
:::

:::exercise Cache-friendly matrix multiplication
Write `void matmul(int n, const double *A, const double *B, double *C)` computing C = A × B for n × n row-major matrices (element (i, j) at `[i * n + j]`). Use the **i-k-j** loop order: for each `i` and `k`, take `a = A[i][k]` and add `a * B[k][j]` into `C[i][j]` for all `j`. The innermost loop then walks rows of B and C sequentially. C may contain garbage on entry.
```c starter
void matmul(int n, const double *A, const double *B, double *C) {
    for (int i = 0; i < n; i++)
        for (int j = 0; j < n; j++)
            for (int k = 0; k < n; k++)
                C[i * n + j] += A[i * n + k] * B[k * n + j];
}
```
```c solution
void matmul(int n, const double *A, const double *B, double *C) {
    for (int i = 0; i < n * n; i++)
        C[i] = 0.0;
    for (int i = 0; i < n; i++) {
        double *crow = &C[i * n];
        for (int k = 0; k < n; k++) {
            double a = A[i * n + k];
            const double *brow = &B[k * n];
            for (int j = 0; j < n; j++)
                crow[j] += a * brow[j];
        }
    }
}
```
```c tests
int main(void) {
    double A[] = {1, 2, 3, 4, 5, 6, 7, 8, 9}, B[] = {9, 8, 7, 6, 5, 4, 3, 2, 1};
    double C[9];
    for (int i = 0; i < 9; i++) C[i] = 1e9;
    matmul(3, A, B, C);
    double E[] = {30, 24, 18, 84, 69, 54, 138, 114, 90};
    int ok = 1;
    for (int i = 0; i < 9; i++) if (C[i] != E[i]) ok = 0;
    CHECK(ok);
    double I[4] = {1, 0, 0, 1}, M[4] = {2, 3, 4, 5}, R[4] = {7, 7, 7, 7};
    matmul(2, I, M, R);
    CHECK(R[0] == 2 && R[1] == 3 && R[2] == 4 && R[3] == 5);
    return CM_DONE();
}
```
- **L2–L3** Clear the output first — the starter accumulated into garbage (the tests fill C with 10⁹).
- **L4–L5** For each output row, a pointer to row i of C.
- **L6–L8** For each k, load `A[i][k]` **once** into a register, and point at row k of B.
- **L9–L10** The inner loop reads `brow[0], brow[1], …` and updates `crow[0], crow[1], …` — two sequential streams that the prefetcher loves and the compiler can vectorise (SIMD). In the starter's i-j-k order the inner loop read `B[k][j]` down a **column**, a stride of n × 8 bytes: one cache miss per element for large n. Same arithmetic, typically 5–10× faster for n = 1000.
:::

## 18.2 Measuring correctly

Never guess — measure. Use a **monotonic** clock (not affected by system time changes), repeat the measurement, and make sure the optimiser can't delete the work you're timing:

```c
#define _POSIX_C_SOURCE 199309L
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

static double now_ms(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec * 1e3 + t.tv_nsec / 1e6;
}

enum { N = 2048 };
static int grid[N][N];

int main(void) {
    for (int i = 0; i < N; i++)
        for (int j = 0; j < N; j++) grid[i][j] = (i ^ j) & 7;

    long long sum = 0;
    double t0 = now_ms();
    for (int i = 0; i < N; i++)                 /* row by row: sequential */
        for (int j = 0; j < N; j++) sum += grid[i][j];
    double t1 = now_ms();
    for (int j = 0; j < N; j++)                 /* column by column: stride of 8 KiB */
        for (int i = 0; i < N; i++) sum += grid[i][j];
    double t2 = now_ms();

    printf("row order:    %7.2f ms\n", t1 - t0);
    printf("column order: %7.2f ms  (%.1fx slower)\n", t2 - t1, (t2 - t1) / (t1 - t0));
    printf("checksum %lld (printed so the loops can't be optimised away)\n", sum);
    return 0;
}
```

The exact numbers depend on the machine (and the browser runner compiles with sanitizers, which slow everything down), but column order is consistently several times slower.

:::warn Benchmarking traps
- **Dead-code elimination**: if the result is never used, `-O2` may delete the loop and you measure nothing. Print or otherwise consume results.
- **Too short**: a measurement under ~10 ms is dominated by timer resolution and noise. Repeat the work and take the minimum or the median.
- **Cold vs warm**: the first run pays for page faults and cold caches.
- **Wrong build**: always measure optimised builds (`-O2`), never `-O0` or sanitizer builds.
- **Profile before optimising**: `perf record ./prog` followed by `perf report` (Linux) or `gprof` shows where the time actually goes — it's rarely where you expect.
:::

:::quiz single
Why is `CLOCK_MONOTONIC` preferred over `time()` or `CLOCK_REALTIME` for benchmarks?
- [ ] It's more accurate in absolute calendar terms
- [x] It never jumps backwards or forwards when the system clock is adjusted, and has nanosecond resolution
- [ ] It measures CPU time only
- [ ] It's required by the C standard
> `time()` also has only one-second resolution. For CPU time (excluding waiting), use `CLOCK_PROCESS_CPUTIME_ID` or `clock()`.
:::

:::quiz multi
A loop computes a sum that is never printed. At -O2, the "benchmark" reports 0 ms. Which explanations are plausible?
- [x] The compiler removed the loop because its result is unused
- [x] The compiler computed the sum at compile time (constant folding)
- [ ] The CPU executed the loop in zero time
- [ ] The timer is broken
> Make the result observable — print it, or store it into a `volatile` variable.
:::

:::exercise Elapsed time between two timespecs
Write `double elapsed_ms(struct timespec start, struct timespec end)` returning `end − start` in milliseconds. `tv_nsec` is always in 0…999 999 999, so you must handle the case where `end.tv_nsec < start.tv_nsec` (a "borrow" from the seconds). Compute in integers first, so no precision is lost for large `tv_sec` values.
```c starter
#include <time.h>

double elapsed_ms(struct timespec start, struct timespec end) {
    return (double)(end.tv_sec - start.tv_sec) * 1000 + (end.tv_nsec - start.tv_nsec) / 1000000;
}
```
```c solution
#include <time.h>

double elapsed_ms(struct timespec start, struct timespec end) {
    long long sec = (long long)end.tv_sec - start.tv_sec;
    long long nsec = (long long)end.tv_nsec - start.tv_nsec;
    if (nsec < 0) {
        sec -= 1;
        nsec += 1000000000LL;
    }
    return (double)sec * 1e3 + (double)nsec / 1e6;
}
```
```c tests
#include <time.h>
int main(void) {
    struct timespec a = {10, 900000000}, b = {11, 100000000};
    CHECK_DBL(elapsed_ms(a, b), 200.0, 1e-9);
    struct timespec c = {5, 0}, d = {5, 1500};
    CHECK_DBL(elapsed_ms(c, d), 0.0015, 1e-12);
    struct timespec e = {1700000000, 123456789}, f = {1700000002, 123456789};
    CHECK_DBL(elapsed_ms(e, f), 2000.0, 1e-9);
    CHECK_DBL(elapsed_ms(b, a), -200.0, 1e-9);
    return CM_DONE();
}
```
- **L4–L5** Subtract the seconds and nanoseconds separately in 64-bit integers: exact, whatever the magnitude of `tv_sec` (around 1.7 × 10⁹ for wall-clock times).
- **L6–L9** Normalise a negative nanosecond difference by borrowing one second, so that `nsec` is back in 0…999 999 999 (the usual convention when a function returns a `timespec`). The starter's sum was mathematically fine — its bug was `/ 1000000` in **integer** arithmetic, which truncated 1500 ns to 0 ms.
- **L10** Convert to `double` only at the end, keeping sub-millisecond precision.
:::

## 18.3 What the optimiser does for you

At `-O2`, GCC and Clang perform hundreds of transformations: constant folding, inlining small functions, keeping variables in registers, eliminating common subexpressions, hoisting loop-invariant code, strength reduction (`i * 4` → adds), and **auto-vectorisation** (processing 4–16 elements per instruction with SIMD). `-O3` adds more aggressive inlining and vectorisation; `-march=native` lets it use every instruction your CPU supports.

What this means for you:

- **Don't hand-optimise what the compiler does better.** Writing `x << 3` instead of `x * 8`, or manually unrolling loops, rarely helps and hurts readability. Check on [Compiler Explorer](https://godbolt.org) when in doubt.
- **Help it where it can't prove things.** The biggest obstacle is **aliasing**: if two pointers might point to overlapping memory, every store through one may change what the other reads, which blocks vectorisation. `restrict` (C99) is your promise that they don't overlap:

```c
#include <stdio.h>

/* With restrict, the compiler may load x[i] and store y[i] in vector batches.
   Without it, it must assume that writing y[i] might change x[i+1]. */
static void saxpy(int n, float a, const float *restrict x, float *restrict y) {
    for (int i = 0; i < n; i++)
        y[i] = a * x[i] + y[i];
}

int main(void) {
    float x[8] = {1, 2, 3, 4, 5, 6, 7, 8}, y[8] = {0};
    saxpy(8, 2.0f, x, y);
    for (int i = 0; i < 8; i++) printf("%.0f ", y[i]);
    putchar('\n');
    return 0;
}
```

Passing overlapping pointers to a `restrict` parameter is undefined behaviour — it's a contract, not a hint. `memcpy` has `restrict` parameters, which is why overlapping copies need `memmove`.

:::quiz single
Why might the compiler refuse to vectorise `void add(int *a, int *b, int n) { for (...) a[i] += b[i]; }`?
- [ ] Integers can't be vectorised
- [x] `a` and `b` might overlap (for example `b == a + 1`), so processing several elements at once could change the result
- [ ] The loop has a variable bound
- [ ] `+=` is not vectorisable
> Compilers often emit a run-time overlap check and two versions of the loop; `restrict` removes the need.
:::

:::quiz multi
Which of these does the optimiser at -O2 typically do automatically?
- [x] Replace `x * 8` with a shift
- [x] Inline a small `static` function into its caller
- [x] Move a computation that doesn't change inside a loop to before the loop
- [ ] Change an O(n²) algorithm into an O(n log n) one
> Algorithmic improvements are your job; the compiler only improves the constant factor.
:::

:::exercise Population count
Write `int popcount32(uint32_t x)` returning the number of 1 bits. Use Kernighan's trick: `x & (x − 1)` clears the lowest set bit, so the loop runs once per set bit. (In production, `__builtin_popcount` compiles to a single instruction on CPUs that have one.)
```c starter
#include <stdint.h>

int popcount32(uint32_t x) {
    int n = 0;
    for (int i = 0; i < 31; i++)
        n += (x >> i) & 1;
    return n;
}
```
```c solution
#include <stdint.h>

int popcount32(uint32_t x) {
    int n = 0;
    while (x != 0) {
        x &= x - 1;
        n++;
    }
    return n;
}
```
```c tests
#include <stdint.h>
int main(void) {
    CHECK_INT(popcount32(0), 0);
    CHECK_INT(popcount32(1), 1);
    CHECK_INT(popcount32(0xFFu), 8);
    CHECK_INT(popcount32(0x80000000u), 1);
    CHECK_INT(popcount32(0xFFFFFFFFu), 32);
    CHECK_INT(popcount32(0xA5A5A5A5u), 16);
    int ok = 1;
    for (uint32_t v = 0; v < 70000; v++) if (popcount32(v) != __builtin_popcount(v)) ok = 0;
    CHECK(ok);
    return CM_DONE();
}
```
- **L5** Loop while any bit is set — zero iterations for 0, one per set bit otherwise.
- **L6** Subtracting 1 flips the lowest set bit to 0 and all the zeros below it to 1; AND-ing with the original clears exactly that lowest set bit. For example, 1011**1000** & 1011**0111** = 1011**0000**.
- **L7** Count it. The starter's `i < 31` never examined bit 31, so it missed the sign bit (`0x80000000`).
:::

## 18.4 Data layout

How you arrange data in memory often matters more than how you compute with it.

**Padding.** Fields are aligned to their size (module 10), so ordering fields from largest to smallest minimises padding. Smaller structs mean more of them per cache line.

**Array of structs vs struct of arrays.** If a loop only touches one or two fields, an array of large structs (AoS) drags the unused fields through the cache too. A struct of arrays (SoA) stores each field contiguously:

:::figure AoS vs SoA for particles with x, y, z, mass and a 16-byte name (32 bytes each). In AoS a 64-byte cache line holds two particles, so a loop that only updates x gets 2 useful values per line; in SoA the line holds 16 x values
<svg class="dg" viewBox="0 0 680 190" width="680" role="img">
<text x="20" y="22" class="sm b">Array of structs (AoS): Particle p[n]</text>
<g class="mono sm">
<rect class="boxa" x="20" y="32" width="40" height="28"/><text x="40" y="51" text-anchor="middle">x</text>
<rect class="box" x="60" y="32" width="40" height="28"/><text x="80" y="51" text-anchor="middle">y</text>
<rect class="box" x="100" y="32" width="40" height="28"/><text x="120" y="51" text-anchor="middle">z</text>
<rect class="box" x="140" y="32" width="40" height="28"/><text x="160" y="51" text-anchor="middle">m</text>
<rect class="boxw" x="180" y="32" width="120" height="28"/><text x="240" y="51" text-anchor="middle">name[16]</text>
<rect class="boxa" x="300" y="32" width="40" height="28"/><text x="320" y="51" text-anchor="middle">x</text>
<rect class="box" x="340" y="32" width="40" height="28"/><text x="360" y="51" text-anchor="middle">y</text>
<rect class="box" x="380" y="32" width="40" height="28"/><text x="400" y="51" text-anchor="middle">z</text>
<rect class="box" x="420" y="32" width="40" height="28"/><text x="440" y="51" text-anchor="middle">m</text>
<rect class="boxw" x="460" y="32" width="120" height="28"/><text x="520" y="51" text-anchor="middle">name[16]</text>
<text x="600" y="51" class="t-mut">…</text>
</g>
<text x="20" y="78" class="sm t-bad">updating x touches 4 useful bytes out of every 32: 87% of the memory traffic is wasted</text>
<text x="20" y="112" class="sm b">Struct of arrays (SoA): struct { float x[n], y[n], z[n], m[n]; char name[n][16]; }</text>
<g class="mono sm">
<rect class="boxa" x="20" y="122" width="40" height="28"/><text x="40" y="141" text-anchor="middle">x₀</text>
<rect class="boxa" x="60" y="122" width="40" height="28"/><text x="80" y="141" text-anchor="middle">x₁</text>
<rect class="boxa" x="100" y="122" width="40" height="28"/><text x="120" y="141" text-anchor="middle">x₂</text>
<rect class="boxa" x="140" y="122" width="40" height="28"/><text x="160" y="141" text-anchor="middle">x₃</text>
<rect class="boxa" x="180" y="122" width="40" height="28"/><text x="200" y="141" text-anchor="middle">x₄</text>
<rect class="boxa" x="220" y="122" width="40" height="28"/><text x="240" y="141" text-anchor="middle">x₅</text>
<rect class="boxa" x="260" y="122" width="40" height="28"/><text x="280" y="141" text-anchor="middle">x₆</text>
<rect class="boxa" x="300" y="122" width="40" height="28"/><text x="320" y="141" text-anchor="middle">x₇</text>
<text x="350" y="141" class="t-mut">…  then y₀ y₁ y₂ …</text>
</g>
<text x="20" y="172" class="sm t-good">every byte loaded is used; the loop vectorises naturally (8 floats per AVX instruction)</text>
</svg>
:::

**Hot/cold splitting.** Move rarely used fields (names, debug info) out of the main struct into a separate array, so the frequently used ("hot") data stays compact.

**Prefer arrays to pointer-heavy structures.** A vector of 1 000 000 ints is about 4 MB, contiguous and prefetchable. A linked list of the same ints is about 32 MB of 16-byte nodes plus `malloc` overhead, scattered around the heap — and each `next` pointer is a dependent load that can't start until the previous one finishes.

:::quiz single
A game updates the positions of 100 000 entities every frame. Each entity struct is 256 bytes, of which the position is 12 bytes. What is the most effective layout change?
- [ ] Use `-O3`
- [x] Store the positions (and velocities) in their own contiguous arrays (SoA or hot/cold split)
- [ ] Use a linked list of entities
- [ ] Make the struct `packed`
> The update loop then streams 1.2 MB instead of 25.6 MB.
:::

:::quiz multi
Which statements about data layout are true?
- [x] Ordering struct fields by decreasing alignment minimises padding
- [x] Linked structures suffer from dependent loads that defeat prefetching
- [x] SoA layouts suit SIMD vectorisation
- [ ] AoS is always slower than SoA
> AoS is better when each operation uses most fields of one element at a time.
:::

:::exercise Reorder fields to remove padding
The struct below is 24 bytes because of padding. Rewrite `struct Rec` with the **same four fields** so that `sizeof(struct Rec) == 16`, and implement `struct Rec make_rec(int id, double weight, char flag, char grade)`.
```c starter
struct Rec {
    char flag;
    double weight;
    char grade;
    int id;
};

struct Rec make_rec(int id, double weight, char flag, char grade) {
    struct Rec r = {flag, weight, grade, id};
    return r;
}
```
```c solution
struct Rec {
    double weight;
    int id;
    char flag;
    char grade;
};

struct Rec make_rec(int id, double weight, char flag, char grade) {
    struct Rec r = {.weight = weight, .id = id, .flag = flag, .grade = grade};
    return r;
}
```
```c tests
#include <stddef.h>
int main(void) {
    CHECK_UINT(sizeof(struct Rec), 16);
    struct Rec r = make_rec(7, 2.5, 'y', 'A');
    CHECK(r.id == 7 && r.weight == 2.5 && r.flag == 'y' && r.grade == 'A');
    CHECK_UINT(offsetof(struct Rec, weight) % 8, 0);
    struct Rec arr[4];
    CHECK_UINT(sizeof arr, 64);
    return CM_DONE();
}
```
- **L1–L6** Largest alignment first: `weight` at offset 0 (8 bytes), `id` at 8 (4 bytes), `flag` at 12 and `grade` at 13, then 2 bytes of tail padding round the size up to 16, a multiple of the struct's 8-byte alignment. The starter's order needed 7 bytes of padding after `flag`, 3 after `grade` and 4 at the end: 24 bytes, or 33% more memory and cache traffic per record.
- **L9** Designated initialisers make the code independent of field order — a good habit whenever you might reorder a struct.
:::

## 18.5 Branches and branch prediction

CPUs execute instructions in a deep pipeline, so at each conditional branch they **predict** the outcome and continue speculatively. A correct prediction is free; a **misprediction** throws away 15–20 cycles of work. Predictable branches (always taken, or a regular pattern) are cheap; branches on random data are expensive.

The classic demonstration: summing the elements ≥ 128 of a random byte array is several times faster when the array is **sorted** first, because the branch becomes predictable (all "no", then all "yes"). Compilers can also turn simple conditionals into **branch-free** code (conditional moves, or SIMD masks):

```c
#include <stdio.h>
#include <stdint.h>

static uint32_t s = 7;
static uint32_t rnd(void) { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return s; }

int main(void) {
    enum { N = 1 << 16 };
    static unsigned char data[N];
    for (int i = 0; i < N; i++) data[i] = (unsigned char)rnd();

    long a = 0, b = 0;
    for (int i = 0; i < N; i++)
        if (data[i] >= 128) a += data[i];          /* branch: unpredictable on random data */
    for (int i = 0; i < N; i++)
        b += data[i] & -(long)(data[i] >= 128);    /* branch-free: mask is 0 or all ones */
    printf("branchy sum %ld, branch-free sum %ld\n", a, b);
    return 0;
}
```

The branch-free version computes a **mask**: `-(long)(cond)` is 0 when false and −1 (all one-bits) when true, so `x & mask` is either 0 or x. Use such tricks only where profiling shows mispredictions matter — at `-O2` the compiler often generates them itself.

:::quiz single
Why can sorting data make a subsequent loop with an `if` much faster, even though the loop does the same work?
- [ ] Sorted data uses less memory
- [x] The branch outcome becomes a long run of the same result, which the branch predictor predicts almost perfectly
- [ ] The compiler removes the `if` for sorted arrays
- [ ] Sorted data is always in the L1 cache
> On random data the predictor is wrong about half the time.
:::

:::quiz multi
Which statements about branch-free code are true?
- [x] Comparisons in C yield 0 or 1, which can be used arithmetically
- [x] It removes mispredictions, at the cost of always computing both alternatives
- [ ] It is always faster than branchy code
- [x] Compilers can emit conditional-move instructions for simple ternaries
> When one outcome dominates, a well-predicted branch beats doing extra work every time.
:::

:::exercise Branch-free min, max and clamp
Implement `int min_bf(int a, int b)`, `int max_bf(int a, int b)` and `int clamp_bf(int x, int lo, int hi)` **without** `if`, `?:`, `&&` or `||`, using the mask trick: `m = -(a < b)` is all one-bits when a < b, and `b ^ ((a ^ b) & m)` selects a or b.
```c starter
int min_bf(int a, int b) { return a < b ? a : b; }
int max_bf(int a, int b) { return a < b ? a : b; }
int clamp_bf(int x, int lo, int hi) { return min_bf(max_bf(x, lo), hi); }
```
```c solution
int min_bf(int a, int b) {
    int m = -(a < b);
    return b ^ ((a ^ b) & m);
}

int max_bf(int a, int b) {
    int m = -(a < b);
    return a ^ ((a ^ b) & m);
}

int clamp_bf(int x, int lo, int hi) {
    return min_bf(max_bf(x, lo), hi);
}
```
```c tests
#include <limits.h>
int main(void) {
    CHECK_INT(min_bf(3, 9), 3); CHECK_INT(min_bf(9, 3), 3); CHECK_INT(min_bf(-4, -4), -4);
    CHECK_INT(max_bf(3, 9), 9); CHECK_INT(max_bf(9, 3), 9);
    CHECK_INT(min_bf(INT_MIN, INT_MAX), INT_MIN); CHECK_INT(max_bf(INT_MIN, INT_MAX), INT_MAX);
    CHECK_INT(clamp_bf(50, 0, 10), 10);
    CHECK_INT(clamp_bf(-5, 0, 10), 0);
    CHECK_INT(clamp_bf(7, 0, 10), 7);
    return CM_DONE();
}
```
- **L2** `a < b` is 0 or 1; negating gives 0 or −1 (all bits set in two's complement).
- **L3** When the mask is all ones, `(a ^ b) & m` is `a ^ b`, and `b ^ a ^ b == a`. When the mask is 0, the result is `b`. XOR never overflows, so this is safe for `INT_MIN` and `INT_MAX`, unlike tricks based on `a − b`.
- **L8** The same mask selects the other operand: `a ^ (a ^ b) == b` when a < b. The starter's `max_bf` was a copy-paste of `min_bf`.
- **L12** Clamping is max then min.
:::

## Module project: a fast box blur

**Goal.** A **box blur** replaces each pixel of a grayscale image with the average of the (2r + 1) × (2r + 1) square around it (clamping coordinates at the borders). Implement it three ways and verify they produce **bit-identical** output:

1. **Naive**: sum the whole window for every pixel — O(r²) per pixel.
2. **Separable**: a box filter is a horizontal box followed by a vertical box, so sum 2r + 1 values horizontally into an integer buffer, then 2r + 1 of those vertically — O(r) per pixel.
3. **Sliding window**: in each pass, update a running sum by adding the pixel entering the window and subtracting the one leaving it — **O(1) per pixel**, whatever the radius.

Report the time and the number of additions for each, for a 512 × 512 image and r = 1, 4 and 10.

:::answer Full solution with line-by-line explanation
```c
#define _POSIX_C_SOURCE 199309L
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <time.h>

enum { W = 512, H = 512 };
static long long adds;

static double now_ms(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec * 1e3 + t.tv_nsec / 1e6;
}

static inline int clampi(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }

static void blur_naive(const uint8_t *in, uint8_t *out, int r) {
    int area = (2 * r + 1) * (2 * r + 1);
    for (int y = 0; y < H; y++)
        for (int x = 0; x < W; x++) {
            int sum = 0;
            for (int dy = -r; dy <= r; dy++) {
                const uint8_t *row = in + clampi(y + dy, 0, H - 1) * W;
                for (int dx = -r; dx <= r; dx++) {
                    sum += row[clampi(x + dx, 0, W - 1)];
                    adds++;
                }
            }
            out[y * W + x] = (uint8_t)((sum + area / 2) / area);
        }
}

static void blur_separable(const uint8_t *in, uint8_t *out, int r, int *tmp) {
    int area = (2 * r + 1) * (2 * r + 1);
    for (int y = 0; y < H; y++)
        for (int x = 0; x < W; x++) {
            int s = 0;
            for (int dx = -r; dx <= r; dx++) { s += in[y * W + clampi(x + dx, 0, W - 1)]; adds++; }
            tmp[y * W + x] = s;
        }
    for (int y = 0; y < H; y++)
        for (int x = 0; x < W; x++) {
            int s = 0;
            for (int dy = -r; dy <= r; dy++) { s += tmp[clampi(y + dy, 0, H - 1) * W + x]; adds++; }
            out[y * W + x] = (uint8_t)((s + area / 2) / area);
        }
}

static void blur_sliding(const uint8_t *in, uint8_t *out, int r, int *tmp, int *col) {
    int area = (2 * r + 1) * (2 * r + 1);
    for (int y = 0; y < H; y++) {
        const uint8_t *row = in + y * W;
        int s = 0;
        for (int dx = -r; dx <= r; dx++) s += row[clampi(dx, 0, W - 1)];
        adds += 2 * r + 1;
        for (int x = 0; x < W; x++) {
            tmp[y * W + x] = s;
            s += row[clampi(x + r + 1, 0, W - 1)] - row[clampi(x - r, 0, W - 1)];
            adds += 2;
        }
    }
    for (int x = 0; x < W; x++) col[x] = 0;
    for (int dy = -r; dy <= r; dy++) {
        const int *t = tmp + clampi(dy, 0, H - 1) * W;
        for (int x = 0; x < W; x++) col[x] += t[x];
        adds += W;
    }
    for (int y = 0; y < H; y++) {
        const int *add = tmp + clampi(y + r + 1, 0, H - 1) * W;
        const int *sub = tmp + clampi(y - r, 0, H - 1) * W;
        uint8_t *o = out + y * W;
        for (int x = 0; x < W; x++) {
            o[x] = (uint8_t)((col[x] + area / 2) / area);
            col[x] += add[x] - sub[x];
        }
        adds += 2 * W;
    }
}

static uint64_t fnv(const uint8_t *p, size_t n) {
    uint64_t h = 14695981039346656037u;
    for (size_t i = 0; i < n; i++) { h ^= p[i]; h *= 1099511628211u; }
    return h;
}

int main(void) {
    uint8_t *img = malloc(W * H), *a = malloc(W * H), *b = malloc(W * H), *c = malloc(W * H);
    int *tmp = malloc(W * H * sizeof *tmp), *col = malloc(W * sizeof *col);
    if (!img || !a || !b || !c || !tmp || !col) return 1;
    uint32_t s = 1;
    for (int y = 0; y < H; y++)
        for (int x = 0; x < W; x++) {
            s = s * 1664525u + 1013904223u;
            int v = ((x / 32 + y / 32) % 2) * 160 + (int)(s >> 26);
            img[y * W + x] = (uint8_t)v;
        }
    int radii[] = {1, 4, 10};
    for (int k = 0; k < 3; k++) {
        int r = radii[k];
        double t0 = now_ms(); adds = 0; blur_naive(img, a, r);
        double t1 = now_ms(); long long an = adds; adds = 0; blur_separable(img, b, r, tmp);
        double t2 = now_ms(); long long as = adds; adds = 0; blur_sliding(img, c, r, tmp, col);
        double t3 = now_ms(); long long aw = adds;
        int same = memcmp(a, b, W * H) == 0 && memcmp(a, c, W * H) == 0;
        printf("r=%2d  naive %8.1f ms %11lld adds | separable %7.1f ms %10lld adds | sliding %6.1f ms %9lld adds | %s %016llx\n",
               r, t1 - t0, an, t2 - t1, as, t3 - t2, aw, same ? "identical" : "MISMATCH",
               (unsigned long long)fnv(c, W * H));
    }
    free(img); free(a); free(b); free(c); free(tmp); free(col);
    return 0;
}
```
- **L1** Request POSIX declarations (`clock_gettime`), which strict `-std=c17` hides.
- **L8–L9** Image size and the global counter of additions — a machine-independent cost measure to put next to the timings.
- **L11–L15** The monotonic millisecond clock from §18.2.
- **L17** Clamp a coordinate into the image: the border pixels are repeated outwards.
- **L19–L33** The naive filter: for every pixel, sum all (2r + 1)² clamped neighbours. Rounded division `(sum + area/2) / area` gives the nearest integer average. Hoisting the row pointer out of the inner loop (L25) saves a multiplication per pixel, but the cost is still dominated by the r² inner loop: 21 million additions at r = 4, 115 million at r = 10.
- **L35–L49** Separable: the first pass stores each pixel's horizontal window sum in an `int` buffer — no division yet, so no rounding is introduced. The second pass sums 2r + 1 of those vertically, giving exactly the same total as the naive double loop. That's why the output is bit-identical: the order of integer additions doesn't matter. Cost: 2(2r + 1) additions per pixel.
- **L51–L63** Sliding window, horizontal pass. Initialise the running sum for x = 0 by summing the window directly (clamping replicates the left border), then for each x, store the sum and **slide**: add the pixel entering on the right (`x + r + 1`) and subtract the one leaving on the left (`x − r`). Two operations per pixel, whatever the radius.
- **L64–L69** The vertical pass slides a whole row at once: `col[x]` holds the vertical window sum for column x. Initialise it for y = 0 by summing rows −r … r (clamped).
- **L70–L79** For each output row, write the rounded averages, then slide every column's window down one row — adding row `y + r + 1`, subtracting row `y − r`. The inner loops run over contiguous memory, so they're cache-friendly and vectorisable.
- **L82–L86** A checksum of the output, so that anyone can confirm the same result.
- **L89–L91** Allocate the input, three outputs and the work buffers, and check every allocation.
- **L92–L98** A deterministic test image: a checkerboard of 32-pixel squares plus noise from a linear congruential generator. Edges and noise make blur errors visible in the checksum.
- **L99–L110** For each radius, time all three versions, compare the outputs byte for byte, and print time, additions and the verdict.
- **L111** Free everything.

The additions per pixel come out at about 9 vs 6 vs 4 (r = 1), 81 vs 18 vs 4 (r = 4) and 441 vs 42 vs 4 (r = 10). The naive version's cost grows as r², the separable one's as r, and the sliding one's stays flat. In an optimised (`-O2`) build at r = 10 the sliding blur is typically about 100× faster than the naive one, and the gap keeps widening as r grows. This is the general lesson: **algorithmic improvements beat micro-optimisation** — and when you change the algorithm, verify against the simple version.
:::
