---
title: Algorithms and Complexity
part: Part III · Building Real Programs
focus: ★★★ Core
time: 12 h
summary: Reasoning about cost with Big-O notation and measuring it in practice; elementary sorts (insertion sort) and why they matter; divide and conquer with merge sort and quicksort; the standard library's qsort and bsearch with comparators; correct binary search with loop invariants; recursion and backtracking (N-queens); dynamic programming from recursive definition to table (edit distance, coin change). Project: a sorting laboratory that implements, verifies and benchmarks four sorting algorithms.
---

An **algorithm** is a precise procedure for solving a problem. In C, where nothing is hidden behind a library call, you see exactly how many times every loop runs — which makes C the ideal language for learning to *reason* about algorithms. This module teaches the patterns that appear again and again: sorting, searching, divide and conquer, backtracking and dynamic programming.

## 16.1 Complexity and Big-O

We describe how the work an algorithm does **grows** with the input size n, ignoring constant factors: O(n) means "at most proportional to n for large n". The difference between complexity classes dwarfs any constant-factor tuning. Drag the slider and look at the table at n = 10⁶:

:::widget bigo
:::

| Pattern in the code | Typical cost |
|---|---|
| a fixed number of operations | O(1) |
| halve the range each step (binary search) | O(log n) |
| one loop over the input | O(n) |
| split in half, solve both halves, combine in linear time (merge sort) | O(n log n) |
| two nested loops over the input | O(n²) |
| try every subset | O(2ⁿ) |

Count *basic operations* — comparisons, array accesses — as a function of n. You can also measure: the program below counts the inner-loop iterations of two algorithms for the same task ("does the array contain two equal values?"):

```c
#include <stdio.h>
#include <stdlib.h>

static long work;

static int has_dup_quadratic(const int *a, int n) {
    for (int i = 0; i < n; i++)
        for (int j = i + 1; j < n; j++) {
            work++;
            if (a[i] == a[j]) return 1;
        }
    return 0;
}

static int has_dup_counting(const int *a, int n, int maxval) {   /* values in 0..maxval */
    unsigned char *seen = calloc((size_t)maxval + 1, 1);
    if (!seen) return -1;
    int dup = 0;
    for (int i = 0; i < n && !dup; i++) {
        work++;
        if (seen[a[i]]++) dup = 1;
    }
    free(seen);
    return dup;
}

int main(void) {
    for (int n = 1000; n <= 16000; n *= 2) {
        int *a = malloc((size_t)n * sizeof *a);
        if (!a) return 1;
        for (int i = 0; i < n; i++) a[i] = i * 7;              /* all distinct: worst case */
        work = 0; has_dup_quadratic(a, n); long q = work;
        work = 0; has_dup_counting(a, n, 7 * n); long c = work;
        printf("n=%6d  quadratic: %10ld steps   counting: %6ld steps\n", n, q, c);
        free(a);
    }
    return 0;
}
```

Doubling n quadruples the quadratic algorithm's work but only doubles the linear one's.

:::quiz single
An algorithm takes 2 seconds for n = 10 000. Its complexity is O(n²). Roughly how long for n = 100 000?
- [ ] 20 seconds
- [x] 200 seconds
- [ ] 2 000 seconds
- [ ] 4 seconds
> 10× the input → 10² = 100× the time.
:::

:::quiz multi
Which statements about Big-O are true?
- [x] O(n log n) grows faster than O(n) but much slower than O(n²)
- [x] An O(n²) algorithm can be faster than an O(n log n) one for small n
- [x] Big-O describes an upper bound on growth, ignoring constant factors
- [ ] O(2ⁿ) algorithms are practical for n = 100
> 2¹⁰⁰ ≈ 10³⁰ operations — far longer than the age of the universe. Constant factors matter for small inputs, which is why fast sorts switch to insertion sort for tiny subarrays.
:::

:::exercise Pairs with a given sum in a sorted array
Write `int count_pairs(const int *a, int n, int k)` that counts index pairs i < j with `a[i] + a[j] == k` in a **sorted** array of **distinct** values, in O(n) time, using two indices that move towards each other.
```c starter
int count_pairs(const int *a, int n, int k) {
    int count = 0;
    for (int i = 0; i < n; i++)
        for (int j = 0; j < n; j++)
            if (a[i] + a[j] == k) count++;
    return count;
}
```
```c solution
int count_pairs(const int *a, int n, int k) {
    int lo = 0, hi = n - 1, count = 0;
    while (lo < hi) {
        long s = (long)a[lo] + a[hi];
        if (s == k) {
            count++;
            lo++;
            hi--;
        } else if (s < k) {
            lo++;
        } else {
            hi--;
        }
    }
    return count;
}
```
```c tests
#include <limits.h>
int main(void) {
    int a[] = {-4, -1, 0, 2, 3, 5, 6, 9, 11};
    CHECK_INT(count_pairs(a, 9, 5), 4);
    CHECK_INT(count_pairs(a, 9, 100), 0);
    CHECK_INT(count_pairs(a, 9, -5), 1);
    CHECK_INT(count_pairs(a, 0, 0), 0);
    int b[] = {INT_MAX - 1, INT_MAX};
    CHECK_INT(count_pairs(b, 2, -3), 0);
    int c[] = {3};
    CHECK_INT(count_pairs(c, 1, 6), 0);
    return CM_DONE();
}
```
- **L2** Start with the smallest and the largest element.
- **L3** Each step moves at least one index inwards, so the loop runs at most n − 1 times: O(n).
- **L4** Add in `long` so that two large `int`s can't overflow (the `INT_MAX` test).
- **L5–L8** A match. Since values are distinct, neither `a[lo]` nor `a[hi]` can be in another pair summing to k, so move both.
- **L9–L10** Sum too small: the only way to increase it is a bigger left element. (Any pair using `a[lo]` with something below `a[hi]` is even smaller, so `a[lo]` can be discarded.)
- **L11–L12** Sum too large: symmetrically, discard `a[hi]`.
- The starter was O(n²), and also counted `(i, i)` and both orders `(i, j)` and `(j, i)`.
:::

## 16.2 Elementary sorting: insertion sort

**Insertion sort** grows a sorted prefix: take the next element and shift it left past every larger element. It's O(n²) in the worst case (reversed input) but **O(n) on nearly sorted input**, stable, in-place and has a tiny constant factor — so real-world sorts use it for small subarrays (typically below 16–32 elements). Watch it, then compare it with the other algorithms on 64 reversed elements:

:::widget sortviz alg=insertion n=24
:::

```c
#include <stdio.h>

static void insertion_sort(int *a, int n) {
    for (int i = 1; i < n; i++) {
        int x = a[i], j = i;
        while (j > 0 && a[j - 1] > x) {     /* shift larger elements right */
            a[j] = a[j - 1];
            j--;
        }
        a[j] = x;                           /* drop x into the gap */
    }
}

int main(void) {
    int a[] = {31, 41, 59, 26, 53, 58, 97, 93, 23, 84};
    insertion_sort(a, 10);
    for (int i = 0; i < 10; i++) printf("%d ", a[i]);
    putchar('\n');
    return 0;
}
```

:::quiz single
How many comparisons does insertion sort make on an already-sorted array of n elements?
- [ ] 0
- [x] n − 1
- [ ] n log n
- [ ] n(n − 1)/2
> Each new element is compared once with its left neighbour and stays put.
:::

:::quiz multi
Which statements are true of insertion sort?
- [x] It is stable: equal elements keep their relative order
- [x] It sorts in place with O(1) extra memory
- [x] Its running time is proportional to n plus the number of inversions (out-of-order pairs)
- [ ] It is O(n log n) in the worst case
> A reversed array has n(n−1)/2 inversions — the worst case.
:::

:::exercise Sort strings with insertion sort
Write `void sort_strings(const char **v, int n)` that sorts an array of string pointers into ascending `strcmp` order using insertion sort. Move the **pointers**, not the characters.
```c starter
#include <string.h>

void sort_strings(const char **v, int n) {
    for (int i = 1; i < n; i++)
        if (strcmp(v[i - 1], v[i]) > 0) {
            const char *t = v[i]; v[i] = v[i - 1]; v[i - 1] = t;
        }
}
```
```c solution
#include <string.h>

void sort_strings(const char **v, int n) {
    for (int i = 1; i < n; i++) {
        const char *x = v[i];
        int j = i;
        while (j > 0 && strcmp(v[j - 1], x) > 0) {
            v[j] = v[j - 1];
            j--;
        }
        v[j] = x;
    }
}
```
```c tests
#include <string.h>
int main(void) {
    const char *w[] = {"pear", "apple", "fig", "banana", "apple", "cherry", "Zebra"};
    sort_strings(w, 7);
    const char *e[] = {"Zebra", "apple", "apple", "banana", "cherry", "fig", "pear"};
    int ok = 1;
    for (int i = 0; i < 7; i++) if (strcmp(w[i], e[i]) != 0) ok = 0;
    CHECK(ok);
    const char *one[] = {"x"};
    sort_strings(one, 1);
    CHECK_STR(one[0], "x");
    sort_strings(w, 0);
    return CM_DONE();
}
```
- **L5** Save the pointer being inserted — its slot will be overwritten by the shifting.
- **L7** Shift while the element on the left is larger. `strcmp` compares byte values, so uppercase letters (65–90) sort before lowercase (97–122): "Zebra" comes first.
- **L8–L9** Moving a pointer is 8 bytes, whatever the string length — sorting pointers to large records is much faster than moving the records themselves.
- **L11** Insert into the gap. The starter did a single bubble pass, which isn't enough to sort.
:::

## 16.3 Divide and conquer: merge sort

**Merge sort** splits the array in half, sorts each half recursively, then **merges** the two sorted halves in linear time. There are log₂ n levels of splitting, and each level does O(n) merging work: O(n log n) **always**, whatever the input. It's stable, but needs an O(n) temporary buffer.

:::figure Merge sort on 8 elements: split down to single elements (trivially sorted), then merge pairs back up. Each of the log₂ 8 = 3 merge levels touches all 8 elements
<svg class="dg" viewBox="0 0 680 300" width="680" role="img">
<g class="mono sm">
<rect class="box" x="200" y="10" width="280" height="30" rx="4"/><text x="340" y="30" text-anchor="middle">38 27 43 3 9 82 10 1</text>
<rect class="box" x="100" y="65" width="150" height="30" rx="4"/><text x="175" y="85" text-anchor="middle">38 27 43 3</text>
<rect class="box" x="430" y="65" width="150" height="30" rx="4"/><text x="505" y="85" text-anchor="middle">9 82 10 1</text>
<rect class="box" x="60" y="120" width="80" height="30" rx="4"/><text x="100" y="140" text-anchor="middle">38 27</text>
<rect class="box" x="200" y="120" width="80" height="30" rx="4"/><text x="240" y="140" text-anchor="middle">43 3</text>
<rect class="box" x="400" y="120" width="80" height="30" rx="4"/><text x="440" y="140" text-anchor="middle">9 82</text>
<rect class="box" x="540" y="120" width="80" height="30" rx="4"/><text x="580" y="140" text-anchor="middle">10 1</text>
<rect class="boxg" x="60" y="175" width="80" height="30" rx="4"/><text x="100" y="195" text-anchor="middle">27 38</text>
<rect class="boxg" x="200" y="175" width="80" height="30" rx="4"/><text x="240" y="195" text-anchor="middle">3 43</text>
<rect class="boxg" x="400" y="175" width="80" height="30" rx="4"/><text x="440" y="195" text-anchor="middle">9 82</text>
<rect class="boxg" x="540" y="175" width="80" height="30" rx="4"/><text x="580" y="195" text-anchor="middle">1 10</text>
<rect class="boxg" x="100" y="230" width="150" height="30" rx="4"/><text x="175" y="250" text-anchor="middle">3 27 38 43</text>
<rect class="boxg" x="430" y="230" width="150" height="30" rx="4"/><text x="505" y="250" text-anchor="middle">1 9 10 82</text>
<rect class="boxa" x="200" y="270" width="280" height="28" rx="4"/><text x="340" y="289" text-anchor="middle">1 3 9 10 27 38 43 82</text>
</g>
<g class="ln2"><line x1="300" y1="40" x2="175" y2="65"/><line x1="380" y1="40" x2="505" y2="65"/>
<line x1="150" y1="95" x2="100" y2="120"/><line x1="200" y1="95" x2="240" y2="120"/><line x1="480" y1="95" x2="440" y2="120"/><line x1="530" y1="95" x2="580" y2="120"/>
<line x1="100" y1="150" x2="100" y2="175"/><line x1="240" y1="150" x2="240" y2="175"/><line x1="440" y1="150" x2="440" y2="175"/><line x1="580" y1="150" x2="580" y2="175"/>
<line x1="100" y1="205" x2="150" y2="230"/><line x1="240" y1="205" x2="200" y2="230"/><line x1="440" y1="205" x2="480" y2="230"/><line x1="580" y1="205" x2="530" y2="230"/>
<line x1="175" y1="260" x2="280" y2="270"/><line x1="505" y1="260" x2="400" y2="270"/></g>
<text x="660" y="85" text-anchor="end" class="sm t-mut">split</text><text x="660" y="140" text-anchor="end" class="sm t-mut">split</text>
<text x="660" y="195" text-anchor="end" class="sm t-good">merge</text><text x="660" y="250" text-anchor="end" class="sm t-good">merge</text>
</svg>
:::

The heart of merge sort is the **merge** step — and it's useful on its own, for combining sorted files or lists. That's the exercise. Then use the visualiser above with **Merge sort** selected and compare the comparison counts.

:::quiz single
Why does merge sort take O(n log n) even on an already-sorted array?
- [ ] It checks every pair of elements
- [x] It always splits into log₂ n levels and merges all n elements at each level, regardless of order
- [ ] Sorted input is its worst case
- [ ] It uses a heap internally
> Merge sort doesn't adapt to existing order (natural merge sorts such as Timsort do).
:::

:::quiz multi
Which statements about merge sort are true?
- [x] It needs O(n) extra memory for merging arrays
- [x] It is stable if the merge takes from the left half on ties
- [x] It is well suited to sorting linked lists and data larger than memory
- [ ] Its worst case is O(n²)
> Merging only needs sequential access, which suits lists, tapes and files.
:::

:::exercise Merge two sorted arrays
Write `void merge(const int *a, int na, const int *b, int nb, int *out)` that merges two ascending arrays into `out` (which has room for na + nb). On ties take from `a` first (stability).
```c starter
void merge(const int *a, int na, const int *b, int nb, int *out) {
    int i = 0, j = 0, k = 0;
    while (i < na && j < nb)
        out[k++] = a[i] <= b[j] ? a[i++] : b[j++];
}
```
```c solution
void merge(const int *a, int na, const int *b, int nb, int *out) {
    int i = 0, j = 0, k = 0;
    while (i < na && j < nb) {
        if (a[i] <= b[j])
            out[k++] = a[i++];
        else
            out[k++] = b[j++];
    }
    while (i < na)
        out[k++] = a[i++];
    while (j < nb)
        out[k++] = b[j++];
}
```
```c tests
int main(void) {
    int a[] = {1, 4, 4, 9}, b[] = {2, 4, 10, 11, 12}, out[9];
    merge(a, 4, b, 5, out);
    int e[] = {1, 2, 4, 4, 4, 9, 10, 11, 12}, ok = 1;
    for (int i = 0; i < 9; i++) if (out[i] != e[i]) ok = 0;
    CHECK(ok);
    int o2[3];
    merge(a, 0, b, 3, o2);
    CHECK(o2[0] == 2 && o2[1] == 4 && o2[2] == 10);
    merge(a, 3, b, 0, o2);
    CHECK(o2[0] == 1 && o2[1] == 4 && o2[2] == 4);
    return CM_DONE();
}
```
- **L2** One read index per input and one write index into the output.
- **L3–L8** While both inputs have elements, take the smaller front element. `<=` takes from `a` on ties, which is what makes merge sort stable.
- **L9–L12** When one input runs out, copy the rest of the other — it's already sorted and every element is ≥ everything written so far. The starter forgot these tails, so `9`, `10`, `11` and `12` were never written. Only one of the two loops actually does anything.
:::

## 16.4 Quicksort, partitioning and qsort

**Quicksort** picks a **pivot**, **partitions** the array so that smaller elements come before it and larger ones after it, then recursively sorts both sides. Partitioning is in place and very cache-friendly, which makes quicksort the fastest general-purpose sort in practice: **O(n log n) on average**, but O(n²) if the pivots are consistently bad (for example, always the last element of a sorted array). Real implementations choose the pivot randomly or as the median of three, and fall back to heapsort if the recursion gets too deep (introsort).

:::figure Lomuto partition with pivot 50 (the last element). Index i marks the end of the "less than pivot" region; j scans. At the end the pivot is swapped into slot i — its final sorted position
<svg class="dg" viewBox="0 0 680 190" width="680" role="img">
<defs><marker id="ah161" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<text x="20" y="22" class="sm b">during the scan</text>
<g class="mono sm">
<rect class="boxg" x="40" y="35" width="56" height="34"/><text x="68" y="57" text-anchor="middle">12</text>
<rect class="boxg" x="96" y="35" width="56" height="34"/><text x="124" y="57" text-anchor="middle">37</text>
<rect class="boxr" x="152" y="35" width="56" height="34"/><text x="180" y="57" text-anchor="middle">88</text>
<rect class="boxr" x="208" y="35" width="56" height="34"/><text x="236" y="57" text-anchor="middle">71</text>
<rect class="boxw" x="264" y="35" width="56" height="34"/><text x="292" y="57" text-anchor="middle">5</text>
<rect class="boxw" x="320" y="35" width="56" height="34"/><text x="348" y="57" text-anchor="middle">63</text>
<rect class="boxw" x="376" y="35" width="56" height="34"/><text x="404" y="57" text-anchor="middle">29</text>
<rect class="boxa" x="432" y="35" width="56" height="34"/><text x="460" y="57" text-anchor="middle">50</text>
</g>
<line class="lnA" x1="180" y1="95" x2="180" y2="73" marker-end="url(#ah161)"/><text x="180" y="108" text-anchor="middle" class="sm t-acc">i</text>
<line class="lnA" x1="292" y1="95" x2="292" y2="73" marker-end="url(#ah161)"/><text x="292" y="108" text-anchor="middle" class="sm t-acc">j: 5 &lt; 50 → swap a[i], a[j]; i++</text>
<text x="510" y="50" class="sm"><tspan class="t-good">green</tspan> &lt; pivot</text><text x="510" y="68" class="sm"><tspan class="t-bad">red</tspan> ≥ pivot</text><text x="510" y="86" class="sm t-mut">white: not yet seen</text>
<text x="20" y="140" class="sm b">after partitioning</text>
<g class="mono sm">
<rect class="boxg" x="40" y="150" width="56" height="34"/><text x="68" y="172" text-anchor="middle">12</text>
<rect class="boxg" x="96" y="150" width="56" height="34"/><text x="124" y="172" text-anchor="middle">37</text>
<rect class="boxg" x="152" y="150" width="56" height="34"/><text x="180" y="172" text-anchor="middle">5</text>
<rect class="boxg" x="208" y="150" width="56" height="34"/><text x="236" y="172" text-anchor="middle">29</text>
<rect class="boxa" x="264" y="150" width="56" height="34"/><text x="292" y="172" text-anchor="middle">50</text>
<rect class="boxr" x="320" y="150" width="56" height="34"/><text x="348" y="172" text-anchor="middle">63</text>
<rect class="boxr" x="376" y="150" width="56" height="34"/><text x="404" y="172" text-anchor="middle">88</text>
<rect class="boxr" x="432" y="150" width="56" height="34"/><text x="460" y="172" text-anchor="middle">71</text>
</g>
<text x="510" y="172" class="sm t-mut">recurse on each side of 50</text>
</svg>
:::

The C library's **`qsort`** sorts an array of anything, given the element size and a **comparator** returning negative, zero or positive (module 11 explained the `void *` interface). `bsearch` searches a sorted array with the same comparator:

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct { char name[16]; int age; double score; } Person;

static int by_score_desc_then_name(const void *pa, const void *pb) {
    const Person *a = pa, *b = pb;
    if (a->score != b->score) return a->score < b->score ? 1 : -1;   /* higher first */
    return strcmp(a->name, b->name);                                 /* tie-break */
}

static int by_name(const void *pa, const void *pb) {
    return strcmp(((const Person *)pa)->name, ((const Person *)pb)->name);
}

int main(void) {
    Person p[] = {{"Ravi", 31, 88.5}, {"Ana", 25, 92.0}, {"Chen", 40, 88.5}, {"Bea", 35, 75.0}};
    size_t n = sizeof p / sizeof p[0];
    qsort(p, n, sizeof p[0], by_score_desc_then_name);
    for (size_t i = 0; i < n; i++) printf("%-5s %5.1f\n", p[i].name, p[i].score);

    qsort(p, n, sizeof p[0], by_name);                 /* bsearch needs the same order */
    Person key = {"Chen", 0, 0};
    Person *found = bsearch(&key, p, n, sizeof p[0], by_name);
    printf("found %s, age %d\n", found ? found->name : "-", found ? found->age : 0);
    return 0;
}
```

:::warn Never write a comparator as `return a - b;`
For `int` keys, `a - b` overflows when the values are far apart (for example `INT_MIN` and 1), which is undefined behaviour and gives the wrong sign. Use `(a > b) - (a < b)`. For doubles, `a - b` truncated to `int` turns 0.3 into 0 ("equal").
:::

:::quiz single
When does quicksort with "last element as pivot" take O(n²) time?
- [ ] On random input
- [x] On already-sorted (or reverse-sorted) input — every partition is maximally unbalanced
- [ ] When n is a power of two
- [ ] Never
> Each partition peels off only the pivot, giving n levels of O(n) work.
:::

:::quiz multi
Which statements about `qsort` are true?
- [x] The comparator receives pointers to the elements, as `const void *`
- [x] The C standard does not guarantee that it is stable
- [x] The C standard does not require it to be quicksort
- [ ] It can only sort arrays of `int`
> If you need stability, add a tie-break on the original index.
:::

:::exercise Quickselect: the k-th smallest
Write `int kth_smallest(int *a, int n, int k)` that returns the k-th smallest element (k = 0 is the minimum) in **average O(n)** time by partitioning — like quicksort, but recursing (or looping) only into the side that contains index k. The array may be reordered.
```c starter
int kth_smallest(int *a, int n, int k) {
    (void)n;
    return a[k];
}
```
```c solution
static void swap(int *x, int *y) { int t = *x; *x = *y; *y = t; }

int kth_smallest(int *a, int n, int k) {
    int lo = 0, hi = n - 1;
    while (lo < hi) {
        swap(&a[lo + (hi - lo) / 2], &a[hi]);
        int pivot = a[hi], i = lo;
        for (int j = lo; j < hi; j++)
            if (a[j] < pivot)
                swap(&a[i++], &a[j]);
        swap(&a[i], &a[hi]);
        if (k == i)
            return a[i];
        if (k < i)
            hi = i - 1;
        else
            lo = i + 1;
    }
    return a[lo];
}
```
```c tests
int main(void) {
    int a[] = {7, 2, 9, 4, 4, 1, 8, 3};
    int sorted[] = {1, 2, 3, 4, 4, 7, 8, 9};
    int ok = 1;
    for (int k = 0; k < 8; k++) {
        int c[8];
        for (int i = 0; i < 8; i++) c[i] = a[i];
        if (kth_smallest(c, 8, k) != sorted[k]) ok = 0;
    }
    CHECK(ok);
    int big[1000];
    for (int i = 0; i < 1000; i++) big[i] = 999 - i;
    CHECK_INT(kth_smallest(big, 1000, 500), 500);
    int one[] = {42};
    CHECK_INT(kth_smallest(one, 1, 0), 42);
    return CM_DONE();
}
```
- **L1** A small swap helper.
- **L4–L5** The answer lies in `a[lo..hi]`; shrink that window until it's a single element.
- **L6** Use the **middle** element as the pivot (swapped to the end for Lomuto). On the reversed 1000-element test, a last-element pivot would degrade to O(n²).
- **L7–L11** Lomuto partition (as in the figure): afterwards everything left of `i` is < pivot, and the pivot sits at its final sorted index `i`.
- **L12–L13** If the pivot landed at index k, it **is** the k-th smallest.
- **L14–L17** Otherwise continue in only one side. On average the window halves each time: n + n/2 + n/4 + … = O(n), compared with O(n log n) for sorting everything.
- **L19** A window of one element holds the answer.
:::

## 16.5 Binary search, done right

Binary search finds a value in a **sorted** array in O(log n) — 20 steps for a million elements. It's famously easy to get subtly wrong (infinite loops, off-by-one errors, overflow in `(lo + hi) / 2`). The robust way is to state a **loop invariant** and keep it true. Here's the most useful variant, **lower_bound**, which finds the first index whose value is ≥ the target (the insertion point, if the value is absent):

:::widget bsearch
:::

:::tip The three rules of a correct binary search
1. Use a **half-open** range `[lo, hi)`, starting with `lo = 0`, `hi = n`.
2. Compute `mid = lo + (hi - lo) / 2` — `(lo + hi) / 2` can overflow for huge arrays.
3. Every branch must **shrink** the range: `lo = mid + 1` or `hi = mid`. When `lo == hi`, that index is the answer.
:::

:::quiz single
At most how many comparisons does binary search need on a sorted array of 1 000 000 elements?
- [ ] 1 000
- [ ] 100
- [x] About 20
- [ ] 6
> 2²⁰ ≈ 1 048 576, and each comparison halves the range.
:::

:::quiz multi
Which statements about binary search are true?
- [x] It requires the array to be sorted by the same order used for comparisons
- [x] `lower_bound` returns n when every element is smaller than the target
- [x] `lo + (hi - lo) / 2` cannot overflow when 0 ≤ lo ≤ hi
- [ ] It's faster than a hash table lookup for large n
> A hash table is O(1) on average, but binary search keeps sorted order, supports range queries and needs no extra memory.
:::

:::exercise lower_bound and count of a value
Implement `int lower_bound(const int *a, int n, int x)` (first index i with a[i] ≥ x, or n) and `int count_equal(const int *a, int n, int x)` (how many times x occurs), both in O(log n). Hint: the count is `lower_bound(x + 1) − lower_bound(x)` — careful with `x == INT_MAX`.
```c starter
int lower_bound(const int *a, int n, int x) {
    int lo = 0, hi = n - 1;
    while (lo < hi) {
        int mid = (lo + hi) / 2;
        if (a[mid] < x) lo = mid; else hi = mid;
    }
    return lo;
}

int count_equal(const int *a, int n, int x) {
    int i = lower_bound(a, n, x), c = 0;
    while (i < n && a[i] == x) { c++; i++; }
    return c;
}
```
```c solution
#include <limits.h>

int lower_bound(const int *a, int n, int x) {
    int lo = 0, hi = n;
    while (lo < hi) {
        int mid = lo + (hi - lo) / 2;
        if (a[mid] < x)
            lo = mid + 1;
        else
            hi = mid;
    }
    return lo;
}

int count_equal(const int *a, int n, int x) {
    int first = lower_bound(a, n, x);
    int last = x == INT_MAX ? n : lower_bound(a, n, x + 1);
    return last - first;
}
```
```c tests
#include <limits.h>
int main(void) {
    int a[] = {1, 3, 3, 3, 5, 8, 8, 13};
    CHECK_INT(lower_bound(a, 8, 3), 1);
    CHECK_INT(lower_bound(a, 8, 4), 4);
    CHECK_INT(lower_bound(a, 8, 0), 0);
    CHECK_INT(lower_bound(a, 8, 14), 8);
    CHECK_INT(count_equal(a, 8, 3), 3);
    CHECK_INT(count_equal(a, 8, 8), 2);
    CHECK_INT(count_equal(a, 8, 7), 0);
    int b[] = {INT_MAX, INT_MAX};
    CHECK_INT(count_equal(b, 2, INT_MAX), 2);
    CHECK_INT(lower_bound(a, 0, 5), 0);
    return CM_DONE();
}
```
- **L4** Half-open range `[lo, hi)` starting at `hi = n`, so "every element is smaller" can return n. The starter's `hi = n - 1` could never return n.
- **L5** Loop while the range is non-empty.
- **L6** Overflow-safe midpoint; always `lo ≤ mid < hi`.
- **L7–L8** `a[mid] < x`: mid and everything before it are too small, so the answer is to the right — **`mid + 1`**. The starter's `lo = mid` loops forever once `hi = lo + 1`.
- **L9–L10** `a[mid] ≥ x`: mid itself might be the answer, and nothing after it can be the *first* such index, so set `hi = mid`. The answer is now somewhere in `[lo, mid]`: if nothing in `[lo, mid)` qualifies, the loop ends with `lo == mid`.
- **L12** Loop ends with `lo == hi`: the first qualifying index.
- **L16–L18** Two binary searches: the first index ≥ x and the first index > x. Their difference counts the occurrences in O(log n), where the starter's scan was O(n) when x repeats. `x + 1` would overflow for `INT_MAX`, but then every element is ≤ x, so the end is n.
:::

## 16.6 Recursion and backtracking

**Backtracking** explores a tree of choices: make a choice, recurse, **undo** the choice and try the next. It solves puzzles and constraint problems (Sudoku, N-queens, subset sums, permutations). Cut off branches that can't lead to a solution early — **pruning** — and exponential searches become feasible.

:::figure The 8-queens problem: place 8 queens so that none share a row, column or diagonal. Backtracking places one queen per row; a column, ↘ diagonal (row − col) or ↗ diagonal (row + col) already in use prunes that branch immediately
<svg class="dg" viewBox="0 0 680 270" width="680" role="img">
<g transform="translate(20,10)">
<g id="q16b">
<rect x="0" y="0" width="248" height="248" class="boxw"/>
</g>
</g>
<g transform="translate(20,10)" class="mono">
<rect x="31" y="0" width="31" height="31" class="box"/><rect x="93" y="0" width="31" height="31" class="box"/><rect x="155" y="0" width="31" height="31" class="box"/><rect x="217" y="0" width="31" height="31" class="box"/>
<rect x="0" y="31" width="31" height="31" class="box"/><rect x="62" y="31" width="31" height="31" class="box"/><rect x="124" y="31" width="31" height="31" class="box"/><rect x="186" y="31" width="31" height="31" class="box"/>
<rect x="31" y="62" width="31" height="31" class="box"/><rect x="93" y="62" width="31" height="31" class="box"/><rect x="155" y="62" width="31" height="31" class="box"/><rect x="217" y="62" width="31" height="31" class="box"/>
<rect x="0" y="93" width="31" height="31" class="box"/><rect x="62" y="93" width="31" height="31" class="box"/><rect x="124" y="93" width="31" height="31" class="box"/><rect x="186" y="93" width="31" height="31" class="box"/>
<rect x="31" y="124" width="31" height="31" class="box"/><rect x="93" y="124" width="31" height="31" class="box"/><rect x="155" y="124" width="31" height="31" class="box"/><rect x="217" y="124" width="31" height="31" class="box"/>
<rect x="0" y="155" width="31" height="31" class="box"/><rect x="62" y="155" width="31" height="31" class="box"/><rect x="124" y="155" width="31" height="31" class="box"/><rect x="186" y="155" width="31" height="31" class="box"/>
<rect x="31" y="186" width="31" height="31" class="box"/><rect x="93" y="186" width="31" height="31" class="box"/><rect x="155" y="186" width="31" height="31" class="box"/><rect x="217" y="186" width="31" height="31" class="box"/>
<rect x="0" y="217" width="31" height="31" class="box"/><rect x="62" y="217" width="31" height="31" class="box"/><rect x="124" y="217" width="31" height="31" class="box"/><rect x="186" y="217" width="31" height="31" class="box"/>
<circle cx="15.5" cy="15.5" r="11" class="boxa"/><text x="15.5" y="20.0" text-anchor="middle" font-size="12">Q</text>
<circle cx="77.5" cy="46.5" r="11" class="boxa"/><text x="77.5" y="51.0" text-anchor="middle" font-size="12">Q</text>
<circle cx="170.5" cy="77.5" r="11" class="boxa"/><text x="170.5" y="82.0" text-anchor="middle" font-size="12">Q</text>
<circle cx="46.5" cy="108.5" r="11" class="boxa"/><text x="46.5" y="113.0" text-anchor="middle" font-size="12">Q</text>
<circle cx="201.5" cy="139.5" r="11" class="boxa"/><text x="201.5" y="144.0" text-anchor="middle" font-size="12">Q</text>
<circle cx="139.5" cy="170.5" r="11" class="boxa"/><text x="139.5" y="175.0" text-anchor="middle" font-size="12">Q</text>
<text x="108.5" y="206.5" text-anchor="middle" font-size="15" class="t-bad b">✗</text>
<text x="232.5" y="206.5" text-anchor="middle" font-size="15" class="t-bad b">✗</text>
</g>
<text x="290" y="40" class="sm b">rows 0–5 placed in columns 0 2 5 1 6 4</text>
<text x="290" y="62" class="sm">row 6: only columns 3 and 7 are unused, but</text>
<text x="290" y="84" class="sm">col 3: ↗ diagonal 6+3 = 9 is taken by row 5 (5+4)</text>
<text x="290" y="106" class="sm">col 7: ↘ diagonal 6−7 = −1 is taken by row 1 (1−2)</text>
<text x="290" y="128" class="sm t-mut">each check is one bit test on three masks: cols, r+c, r−c+n−1</text>
<text x="290" y="160" class="sm t-bad">dead end ✗ → undo row 5's queen and try its next column</text>
<text x="290" y="192" class="sm t-good">8×8 has 92 solutions, found by visiting</text>
<text x="290" y="212" class="sm t-good">only ~2 000 partial boards instead of 8⁸ ≈ 16.7 million</text>
</svg>
:::

:::quiz single
In backtracking, what does "undo the choice" mean in practice?
- [ ] Freeing the recursion stack
- [x] Restoring the shared state (for example clearing the bit or board square) after the recursive call returns, so the next choice starts from a clean state
- [ ] Re-reading the input
- [ ] Sorting the candidates
> If you forget the undo, choices leak into sibling branches.
:::

:::quiz multi
Which statements about recursion in C are true?
- [x] Each call gets its own stack frame with its own local variables
- [x] Deep recursion (say a million levels) can overflow the stack
- [x] Every recursive algorithm can be rewritten with a loop and an explicit stack
- [ ] C compilers are required to optimise tail calls
> GCC and Clang often optimise tail calls at -O2, but the standard doesn't require it.
:::

:::exercise Count N-queens solutions
Write `int nqueens(int n)` (1 ≤ n ≤ 12) that counts all placements of n non-attacking queens on an n × n board. Use backtracking row by row with three bitmasks for used columns and both diagonal directions.
```c starter
int nqueens(int n) {
    int count = 1;
    for (int i = 2; i <= n; i++) count *= i;
    return count;
}
```
```c solution
static int solve(int n, int row, unsigned cols, unsigned d1, unsigned d2) {
    if (row == n)
        return 1;
    int count = 0;
    for (int c = 0; c < n; c++) {
        unsigned a = 1u << (row + c), b = 1u << (row - c + n - 1), m = 1u << c;
        if ((cols & m) || (d1 & a) || (d2 & b))
            continue;
        count += solve(n, row + 1, cols | m, d1 | a, d2 | b);
    }
    return count;
}

int nqueens(int n) {
    return solve(n, 0, 0, 0, 0);
}
```
```c tests
int main(void) {
    int expect[] = {0, 1, 0, 0, 2, 10, 4, 40, 92, 352, 724};
    int ok = 1;
    for (int n = 1; n <= 10; n++) if (nqueens(n) != expect[n]) ok = 0;
    CHECK(ok);
    CHECK_INT(nqueens(8), 92);
    CHECK_INT(nqueens(12), 14200);
    return CM_DONE();
}
```
- **L1** The state is passed **by value**: the row to fill and three bitmasks. Because each call gets its own copies, "undoing" a choice is automatic — the caller's masks are unchanged when the call returns.
- **L2–L3** All rows filled: one complete solution.
- **L5** Try every column in this row.
- **L6** The masks for this square: squares on the same ↗ diagonal share `row + c`; squares on the same ↘ diagonal share `row − c`, shifted by n − 1 to be non-negative. For n ≤ 12 these indices stay below 23, so a 32-bit mask is enough.
- **L7–L8** Prune: if the column or either diagonal is attacked, skip this square without recursing.
- **L9** Place the queen by OR-ing the bits in, and count the solutions of the remaining rows.
- **L15** Start at row 0 with an empty board. The starter returned n!, the number of ways to place queens with distinct columns ignoring diagonals.
:::

## 16.7 Dynamic programming

Some recursive problems recompute the same subproblems over and over (the naive Fibonacci recursion makes O(φⁿ) calls). **Dynamic programming** stores each subproblem's answer in a table and fills the table in an order where every entry depends only on entries already computed. The recipe:

1. **Define** the subproblem precisely, for example D[i][j] = the edit distance between the first i letters of A and the first j letters of B.
2. Write the **recurrence**: D[i][j] = min(D[i−1][j−1] + (A[i] ≠ B[j]), D[i−1][j] + 1, D[i][j−1] + 1).
3. Set the **base cases**: D[i][0] = i, D[0][j] = j.
4. Choose a **fill order** (row by row here), and read off the answer D[|A|][|B|].

Fill the edit-distance table step by step:

:::widget editdist a=kitten b=sitting
:::

Since each row only depends on the previous row, the table can shrink to **two rows** — O(min(m, n)) memory instead of O(mn). Spell checkers, `diff`, DNA sequence alignment and speech recognition all use this recurrence or close relatives.

:::quiz single
What turns a recursive solution with overlapping subproblems into an efficient one?
- [ ] Making it tail-recursive
- [x] Storing each subproblem's result (memoisation or a table) so that it is computed only once
- [ ] Using a faster compiler
- [ ] Sorting the input first
> Fibonacci with a table is O(n) instead of exponential.
:::

:::quiz multi
For the edit distance of strings of lengths m and n, which statements are true?
- [x] The full table has (m+1)(n+1) entries and takes O(mn) time to fill
- [x] Two rows of the table are enough to compute the distance
- [x] Reconstructing the actual edits needs the full table (or a cleverer algorithm)
- [ ] The distance can exceed max(m, n)
> At most max(m, n) edits: replace the overlapping part and insert or delete the rest.
:::

:::exercise Minimum number of coins
Write `int min_coins(const int *coins, int k, int amount)` that returns the minimum number of coins (each denomination usable any number of times) that sum to `amount` (0 ≤ amount ≤ 10 000), or −1 if it's impossible. Use a DP table `best[0..amount]`. Note that the greedy "largest coin first" approach fails for denominations such as {1, 3, 4} and amount 6.
```c starter
int min_coins(const int *coins, int k, int amount) {
    int count = 0;
    for (int i = k - 1; i >= 0; i--)
        while (amount >= coins[i]) { amount -= coins[i]; count++; }
    return amount == 0 ? count : -1;
}
```
```c solution
#include <stdlib.h>

int min_coins(const int *coins, int k, int amount) {
    int *best = malloc(((size_t)amount + 1) * sizeof *best);
    if (best == NULL)
        return -1;
    best[0] = 0;
    for (int v = 1; v <= amount; v++) {
        best[v] = -1;
        for (int i = 0; i < k; i++) {
            int c = coins[i];
            if (c <= v && best[v - c] >= 0 && (best[v] < 0 || best[v - c] + 1 < best[v]))
                best[v] = best[v - c] + 1;
        }
    }
    int result = best[amount];
    free(best);
    return result;
}
```
```c tests
int main(void) {
    int a[] = {1, 3, 4};
    CHECK_INT(min_coins(a, 3, 6), 2);
    CHECK_INT(min_coins(a, 3, 0), 0);
    int b[] = {1, 2, 5, 10, 20, 50};
    CHECK_INT(min_coins(b, 6, 93), 5);
    int c[] = {5, 7};
    CHECK_INT(min_coins(c, 2, 3), -1);
    CHECK_INT(min_coins(c, 2, 24), 4);
    CHECK_INT(min_coins(c, 2, 10000), 1430);
    return CM_DONE();
}
```
- **L4–L6** One table entry for every amount from 0 to `amount`.
- **L7** Base case: zero coins make 0.
- **L8–L9** Fill amounts in increasing order; −1 means "not yet reachable".
- **L10–L14** Recurrence: the best way to make v ends with **some** coin c. If `v − c` is reachable, then using c gives `best[v − c] + 1` coins; keep the minimum over all coins. Every `best[v − c]` was computed earlier in the loop — that's what makes the fill order valid.
- **L16–L18** Read the answer, free the table and return. O(amount × k) time. The starter's greedy algorithm gave 3 coins (4 + 1 + 1) for 6, where 3 + 3 needs only 2, and failed on {5, 7} with 24 = 7 + 7 + 5 + 5.
:::

## Module project: a sorting laboratory

**Goal.** Implement insertion sort, merge sort, quicksort (median-of-three pivot, with insertion sort for small ranges) and heapsort; verify each against `qsort` on several input shapes (random, sorted, reversed, few distinct values); and report the number of **comparisons** each one makes, together with n log₂ n for reference. All the algorithms count comparisons through one shared instrumented function, and a deterministic pseudo-random generator makes the results reproducible.

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <math.h>

static long long ncmp;

static int less(int a, int b) {
    ncmp++;
    return a < b;
}

static void swap(int *a, int *b) { int t = *a; *a = *b; *b = t; }

static void insertion(int *a, int lo, int hi) {
    for (int i = lo + 1; i <= hi; i++) {
        int x = a[i], j = i;
        while (j > lo && less(x, a[j - 1])) { a[j] = a[j - 1]; j--; }
        a[j] = x;
    }
}

static void merge_rec(int *a, int *tmp, int lo, int hi) {
    if (hi - lo < 1) return;
    int mid = lo + (hi - lo) / 2;
    merge_rec(a, tmp, lo, mid);
    merge_rec(a, tmp, mid + 1, hi);
    if (!less(a[mid + 1], a[mid])) return;
    memcpy(tmp + lo, a + lo, (size_t)(hi - lo + 1) * sizeof *a);
    int i = lo, j = mid + 1;
    for (int k = lo; k <= hi; k++) {
        if (i > mid) a[k] = tmp[j++];
        else if (j > hi) a[k] = tmp[i++];
        else if (less(tmp[j], tmp[i])) a[k] = tmp[j++];
        else a[k] = tmp[i++];
    }
}

static int merge_sort(int *a, int n) {
    int *tmp = malloc((size_t)n * sizeof *tmp);
    if (!tmp) return -1;
    merge_rec(a, tmp, 0, n - 1);
    free(tmp);
    return 0;
}

static void quick(int *a, int lo, int hi) {
    while (hi - lo > 16) {
        int mid = lo + (hi - lo) / 2;
        if (less(a[mid], a[lo])) swap(&a[mid], &a[lo]);
        if (less(a[hi], a[lo])) swap(&a[hi], &a[lo]);
        if (less(a[hi], a[mid])) swap(&a[hi], &a[mid]);
        int pivot = a[mid], i = lo, j = hi;
        while (i <= j) {
            while (less(a[i], pivot)) i++;
            while (less(pivot, a[j])) j--;
            if (i <= j) { swap(&a[i], &a[j]); i++; j--; }
        }
        if (j - lo < hi - i) { quick(a, lo, j); lo = i; }
        else { quick(a, i, hi); hi = j; }
    }
    insertion(a, lo, hi);
}

static void sift_down(int *a, int i, int n) {
    for (;;) {
        int l = 2 * i + 1, m = i;
        if (l < n && less(a[m], a[l])) m = l;
        if (l + 1 < n && less(a[m], a[l + 1])) m = l + 1;
        if (m == i) return;
        swap(&a[i], &a[m]);
        i = m;
    }
}

static void heap_sort(int *a, int n) {
    for (int i = n / 2 - 1; i >= 0; i--) sift_down(a, i, n);
    for (int end = n - 1; end > 0; end--) {
        swap(&a[0], &a[end]);
        sift_down(a, 0, end);
    }
}

static uint32_t rng = 2463534242u;
static uint32_t xorshift32(void) {
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return rng;
}

static void fill(int *a, int n, int shape) {
    for (int i = 0; i < n; i++) {
        switch (shape) {
        case 0: a[i] = (int)(xorshift32() % 1000000); break;
        case 1: a[i] = i; break;
        case 2: a[i] = n - i; break;
        default: a[i] = (int)(xorshift32() % 4); break;
        }
    }
}

static int cmp_int(const void *x, const void *y) {
    int a = *(const int *)x, b = *(const int *)y;
    return (a > b) - (a < b);
}

int main(void) {
    const char *shapes[] = {"random", "sorted", "reversed", "4 distinct"};
    const char *algs[] = {"insertion", "merge", "quick", "heap"};
    int sizes[] = {1000, 20000};
    int all_ok = 1;
    for (int s = 0; s < 2; s++) {
        int n = sizes[s];
        int *orig = malloc((size_t)n * sizeof *orig);
        int *ref = malloc((size_t)n * sizeof *ref);
        int *work = malloc((size_t)n * sizeof *work);
        if (!orig || !ref || !work) { free(orig); free(ref); free(work); return 1; }
        printf("\nn = %d   (n log2 n = %.0f)\n%-11s", n, n * log2(n), "");
        for (int a = 0; a < 4; a++) printf("%14s", algs[a]);
        putchar('\n');
        for (int sh = 0; sh < 4; sh++) {
            fill(orig, n, sh);
            memcpy(ref, orig, (size_t)n * sizeof *ref);
            qsort(ref, (size_t)n, sizeof *ref, cmp_int);
            printf("%-11s", shapes[sh]);
            for (int a = 0; a < 4; a++) {
                if (a == 0 && n > 1000 && (sh == 0 || sh == 2 || sh == 3)) { printf("%14s", "(skipped)"); continue; }
                memcpy(work, orig, (size_t)n * sizeof *work);
                ncmp = 0;
                if (a == 0) insertion(work, 0, n - 1);
                else if (a == 1) { if (merge_sort(work, n)) return 1; }
                else if (a == 2) quick(work, 0, n - 1);
                else heap_sort(work, n);
                int ok = memcmp(work, ref, (size_t)n * sizeof *work) == 0;
                all_ok &= ok;
                printf("%13lld%s", ncmp, ok ? " " : "!");
            }
            putchar('\n');
        }
        free(orig); free(ref); free(work);
    }
    printf("\nall results match qsort: %s\n", all_ok ? "yes" : "NO");
    return all_ok ? 0 : 1;
}
```
- **L7–L12** The single instrumented comparison: every algorithm compares **only** through `less`, so `ncmp` counts exactly. Using only `<` is also the convention of the C++ STL.
- **L14** A swap helper.
- **L16–L22** Insertion sort on the inclusive range `[lo, hi]`, so that quicksort can reuse it for small ranges.
- **L24–L38** Top-down merge sort. L29 is a classic optimisation: if the last element of the left half ≤ the first of the right half, the range is already in order and the merge is skipped — this makes sorted input O(n). Otherwise copy the range into `tmp` and merge back. The four-way `if` handles an exhausted left half, an exhausted right half, and the two comparison cases; taking from the left on ties (`less(tmp[j], tmp[i])` must be strictly true to take from the right) keeps it stable.
- **L40–L46** Allocate the merge buffer once for the whole sort rather than in every call.
- **L48–L64** Quicksort, tuned the way real libraries do it.
  - L49: ranges of 16 or fewer elements are left for insertion sort (L63), which is faster on tiny inputs.
  - L50–L54: **median of three** — sort `a[lo]`, `a[mid]` and `a[hi]`, and use the middle one as the pivot. Sorted and reversed inputs become best cases instead of O(n²).
  - L55–L59: **Hoare-style partitioning** with two indices moving inwards. Elements equal to the pivot stop both scans and get swapped, which splits runs of duplicates evenly (the "4 distinct" input would otherwise go quadratic).
  - L60–L61: recurse into the **smaller** side and loop on the larger one, which bounds the stack depth by O(log n) even in bad cases.
- **L66–L75** Sift down for a **max**-heap (the larger child moves up).
- **L77–L83** Heapsort: build a max-heap bottom-up in O(n), then repeatedly swap the maximum to the end and restore the heap on the shrunk prefix. O(n log n) guaranteed, in place, but not stable — and its scattered memory accesses make it slower than quicksort in practice.
- **L85–L91** Marsaglia's xorshift32 generator: tiny, fast and deterministic, so every run sorts the same arrays and prints the same counts.
- **L93–L102** Generate the four input shapes.
- **L104–L107** The reference comparator for `qsort`, in the overflow-safe form.
- **L109–L113** The test matrix: two sizes, four shapes, four algorithms. `all_ok` accumulates the verification results.
- **L115–L119** Allocate the original input, the reference result and a work copy, freeing all three if any allocation fails.
- **L120–L122** Print the table header, with n log₂ n for comparison.
- **L123–L127** For each shape, generate the input and sort a copy with `qsort` as ground truth.
- **L128–L139** For each algorithm, copy the original, reset the counter, sort and compare the result byte for byte with `qsort`'s. Insertion sort is skipped for large unsorted inputs, where its ~10⁸ comparisons would dominate the run time. A `!` after a count would flag a wrong result.
- **L144–L145** The overall verdict, also reflected in the exit status.

Output (it's deterministic, because the generator is seeded):

```text
n = 20000   (n log2 n = 285754)
                insertion         merge         quick          heap
random          (skipped)       273089        320968        510713
sorted              19999         19999        242057        529074
reversed        (skipped)       159215        242067        493307
4 distinct      (skipped)       245943        240317        397001
```

Merge sort makes the fewest comparisons on random data — close to the theoretical minimum of log₂(n!) ≈ n log₂ n − 1.44 n. Quicksort makes ~17 % more, but in wall-clock time it's usually the fastest: its inner loop is tighter, it doesn't copy into a buffer and its memory accesses are sequential. Heapsort makes the most, and its jumps around the array are cache-unfriendly. Insertion sort costs n − 1 comparisons on sorted input and n(n − 1)/2 = 499 500 on reversed input at n = 1000 — exactly as predicted.
:::
