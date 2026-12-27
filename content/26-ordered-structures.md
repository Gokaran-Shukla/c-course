---
title: "Balanced Trees, Radix Sorting and Tries"
part: Part VI · Going Further
focus: ★★ Useful
time: 8 h
summary: Sorting numbers digit by digit without comparing them; search trees that keep themselves balanced with rotations and random priorities; tries for words and prefixes; merging sorted runs when the data don't fit in memory; and how to measure one structure against another. Project — an autocomplete engine.
---

Modules 14 to 16 gave you the everyday tools. This module adds the ones you reach for when those are too slow: when the keys are integers, when the input arrives already sorted, when the keys are words, or when there is more data than memory.

## 26.1 Radix sort: sorting without comparing

No method that only *compares* elements can sort n items in fewer than about n log₂ n comparisons. **Radix sort** avoids the limit by never comparing. It looks at the digits of the keys.

Take 32-bit integers and use one byte as a digit. Sort by the lowest byte, then by the next, and so on: four passes. Each pass is a **counting sort**: count how often each byte value occurs, add the counts up to get starting positions, then copy each element to its place. The method works only because each pass is **stable**: elements with the same byte keep the order of the previous pass.

```c
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static void radix_sort(uint32_t *a, size_t n) {
    uint32_t *tmp = malloc(n * sizeof *tmp);
    if (!tmp) return;
    for (int shift = 0; shift < 32; shift += 8) {
        size_t start[257] = {0};
        for (size_t i = 0; i < n; i++) start[((a[i] >> shift) & 255) + 1]++;
        for (int d = 0; d < 256; d++) start[d + 1] += start[d];
        for (size_t i = 0; i < n; i++) tmp[start[(a[i] >> shift) & 255]++] = a[i];
        memcpy(a, tmp, n * sizeof *a);
    }
    free(tmp);
}

int main(void) {
    uint32_t a[] = {70000, 3, 512, 4000000000u, 256, 3, 1};
    size_t n = sizeof a / sizeof a[0];
    radix_sort(a, n);
    for (size_t i = 0; i < n; i++) printf("%u ", a[i]);
    printf("\n");
    return 0;
}
```

The count of value d is stored at position d + 1. After the running sum, `start[d]` holds the number of elements with a *smaller* digit, which is exactly where the first element with digit d belongs.

:::quiz single
Why must every pass of radix sort be stable?
- [x] Otherwise a later pass would destroy the order made by the earlier passes among equal digits
- [ ] Because unstable sorts can't handle duplicates
- [ ] Because stable sorts use less memory
- [ ] Because the counts would be wrong
> 0x0102 and 0x0103 have the same high byte. The last pass must leave them in the order the first pass gave them.
:::

:::exercise Sort signed integers with radix sort
The code above treats keys as unsigned, so negative numbers would come last. Write `void radix_sort_i32(int32_t *a, size_t n)` that sorts signed integers. Hint: flipping the top bit of a two's-complement number turns the signed order into the unsigned order.
```c starter
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

void radix_sort_i32(int32_t *a, size_t n) {
    (void)a; (void)n;
}
```
```c solution
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

static uint32_t key(int32_t x) { return (uint32_t)x ^ 0x80000000u; }

void radix_sort_i32(int32_t *a, size_t n) {
    if (n < 2) return;
    int32_t *tmp = malloc(n * sizeof *tmp);
    if (!tmp) return;
    for (int shift = 0; shift < 32; shift += 8) {
        size_t start[257] = {0};
        for (size_t i = 0; i < n; i++) start[((key(a[i]) >> shift) & 255) + 1]++;
        for (int d = 0; d < 256; d++) start[d + 1] += start[d];
        for (size_t i = 0; i < n; i++) tmp[start[(key(a[i]) >> shift) & 255]++] = a[i];
        memcpy(a, tmp, n * sizeof *a);
    }
    free(tmp);
}
```
```c tests
#include <limits.h>
int main(void) {
    int32_t a[] = {5, -1, 0, INT_MIN, INT_MAX, -70000, 300};
    radix_sort_i32(a, 7);
    CHECK_INT(a[0], INT_MIN);
    CHECK_INT(a[1], -70000);
    CHECK_INT(a[2], -1);
    CHECK_INT(a[3], 0);
    CHECK_INT(a[6], INT_MAX);
    static int32_t b[5000];
    uint32_t s = 7;
    for (int i = 0; i < 5000; i++) { s = s * 1664525u + 1013904223u; b[i] = (int32_t)(s >> 1) - 1000000000; }
    radix_sort_i32(b, 5000);
    int ok = 1;
    for (int i = 1; i < 5000; i++) ok &= b[i - 1] <= b[i];
    CHECK(ok);
    radix_sort_i32(b, 0);
    return CM_DONE();
}
```
- **L5** `INT_MIN` becomes 0 and `INT_MAX` becomes 0xFFFFFFFF, so unsigned order of the keys is signed order of the numbers.
- **L8** Nothing to do for 0 or 1 elements; this also avoids `malloc(0)`.
- **L11–L17** The same four passes as before, with `key` used for the digit only. The elements themselves are moved unchanged.
:::

## 26.2 Trees that stay balanced: the treap

A binary search tree is quick only while it is bushy. Insert 1, 2, 3, … in order and it becomes a list. The cure is a **rotation**: a local change that moves a node one level up and keeps the left-to-right order.

:::figure A rotation to the right around y: x moves up, y moves down, and the subtree B changes its parent. The order A < x < B < y < C stays the same
<svg class="dg" viewBox="0 0 560 190" width="560" role="img">
<line x1="130" y1="35" x2="80" y2="85" stroke="currentColor"/><line x1="130" y1="35" x2="180" y2="85" stroke="currentColor"/><line x1="80" y1="85" x2="45" y2="140" stroke="currentColor"/><line x1="80" y1="85" x2="115" y2="140" stroke="currentColor"/>
<circle cx="130" cy="35" r="18" fill="#f2a93b"/><circle cx="80" cy="85" r="18" fill="#4c8bf5"/>
<text x="130" y="40" text-anchor="middle">y</text><text x="80" y="90" text-anchor="middle">x</text><text x="180" y="100" text-anchor="middle" class="sm">C</text><text x="45" y="156" text-anchor="middle" class="sm">A</text><text x="115" y="156" text-anchor="middle" class="sm">B</text>
<text x="280" y="80" text-anchor="middle" class="sm">rotate →</text>
<line x1="420" y1="35" x2="370" y2="85" stroke="currentColor"/><line x1="420" y1="35" x2="470" y2="85" stroke="currentColor"/><line x1="470" y1="85" x2="435" y2="140" stroke="currentColor"/><line x1="470" y1="85" x2="505" y2="140" stroke="currentColor"/>
<circle cx="420" cy="35" r="18" fill="#4c8bf5"/><circle cx="470" cy="85" r="18" fill="#f2a93b"/>
<text x="420" y="40" text-anchor="middle">x</text><text x="470" y="90" text-anchor="middle">y</text><text x="370" y="100" text-anchor="middle" class="sm">A</text><text x="435" y="156" text-anchor="middle" class="sm">B</text><text x="505" y="156" text-anchor="middle" class="sm">C</text>
</svg>
:::

AVL and red-black trees decide with careful rules when to rotate. A **treap** (tree + heap) uses chance instead. Every node gets a random **priority**, and we rotate until each parent has a higher priority than its children. The tree then has the shape it would have had if the keys had arrived in random order, whatever the real order was. Its expected height is proportional to log n.

```c
#include <stdio.h>
#include <stdlib.h>

typedef struct Node { int key; unsigned pri; struct Node *l, *r; } Node;

static unsigned rnd_state = 2463534242u;
static unsigned rnd(void) {                 /* xorshift: small and good enough here */
    rnd_state ^= rnd_state << 13; rnd_state ^= rnd_state >> 17; rnd_state ^= rnd_state << 5;
    return rnd_state;
}
static Node *rot_right(Node *y) { Node *x = y->l; y->l = x->r; x->r = y; return x; }
static Node *rot_left(Node *x)  { Node *y = x->r; x->r = y->l; y->l = x; return y; }

static Node *insert(Node *t, int key) {
    if (!t) {
        t = malloc(sizeof *t);
        if (!t) exit(1);
        *t = (Node){key, rnd(), NULL, NULL};
    } else if (key < t->key) {
        t->l = insert(t->l, key);
        if (t->l->pri > t->pri) t = rot_right(t);
    } else if (key > t->key) {
        t->r = insert(t->r, key);
        if (t->r->pri > t->pri) t = rot_left(t);
    }
    return t;
}
static int height(const Node *t) {
    if (!t) return 0;
    int a = height(t->l), b = height(t->r);
    return 1 + (a > b ? a : b);
}
static void destroy(Node *t) { if (t) { destroy(t->l); destroy(t->r); free(t); } }

int main(void) {
    Node *t = NULL;
    for (int i = 0; i < 4095; i++) t = insert(t, i);      /* the worst order for a plain tree */
    printf("4095 keys in sorted order, height %d (perfect: 12, plain tree: 4095)\n", height(t));
    destroy(t);
    return 0;
}
```

:::quiz multi
Which statements about rotations and treaps are true?
- [x] A rotation doesn't change the order in which an in-order walk visits the keys
- [x] A rotation changes only a constant number of pointers
- [ ] A treap never has a height above log₂ n + 1
- [x] The input order doesn't influence the expected height of a treap
> The height is small with very high probability, but it isn't guaranteed. AVL and red-black trees give a guarantee.
:::

:::exercise Delete from a treap
Write `Node *erase(Node *t, int key)`. If the node has at most one child, replace it by that child and free it. Otherwise rotate the child with the *higher* priority up and continue in the subtree where the node went. Return the new root; a missing key changes nothing.
```c starter
#include <stdlib.h>
typedef struct Node { int key; unsigned pri; struct Node *l, *r; } Node;
static Node *rot_right(Node *y) { Node *x = y->l; y->l = x->r; x->r = y; return x; }
static Node *rot_left(Node *x)  { Node *y = x->r; x->r = y->l; y->l = x; return y; }

Node *erase(Node *t, int key) {
    (void)key; (void)rot_right; (void)rot_left;
    return t;
}
```
```c solution
#include <stdlib.h>
typedef struct Node { int key; unsigned pri; struct Node *l, *r; } Node;
static Node *rot_right(Node *y) { Node *x = y->l; y->l = x->r; x->r = y; return x; }
static Node *rot_left(Node *x)  { Node *y = x->r; x->r = y->l; y->l = x; return y; }

Node *erase(Node *t, int key) {
    if (!t) return NULL;
    if (key < t->key) t->l = erase(t->l, key);
    else if (key > t->key) t->r = erase(t->r, key);
    else if (!t->l || !t->r) {
        Node *child = t->l ? t->l : t->r;
        free(t);
        return child;
    } else if (t->l->pri > t->r->pri) {
        t = rot_right(t);
        t->r = erase(t->r, key);
    } else {
        t = rot_left(t);
        t->l = erase(t->l, key);
    }
    return t;
}
```
```c tests
static Node *mk(int k, unsigned p) { Node *n = malloc(sizeof *n); if (!n) exit(1); *n = (Node){k, p, NULL, NULL}; return n; }
static Node *ins(Node *t, int k, unsigned p) {
    if (!t) return mk(k, p);
    if (k < t->key) { t->l = ins(t->l, k, p); if (t->l->pri > t->pri) t = rot_right(t); }
    else if (k > t->key) { t->r = ins(t->r, k, p); if (t->r->pri > t->pri) t = rot_left(t); }
    return t;
}
static int count(Node *t) { return t ? 1 + count(t->l) + count(t->r) : 0; }
static int valid(Node *t, long lo, long hi) {
    if (!t) return 1;
    if (t->key <= lo || t->key >= hi) return 0;
    if ((t->l && t->l->pri > t->pri) || (t->r && t->r->pri > t->pri)) return 0;
    return valid(t->l, lo, t->key) && valid(t->r, t->key, hi);
}
int main(void) {
    Node *t = NULL;
    for (int i = 0; i < 100; i++) t = ins(t, i, (unsigned)(i * 7919 % 1009));
    CHECK_INT(count(t), 100);
    t = erase(t, 1000);
    CHECK_INT(count(t), 100);
    for (int i = 0; i < 100; i += 2) t = erase(t, i);
    CHECK_INT(count(t), 50);
    CHECK(valid(t, -1, 1000));
    for (int i = 1; i < 100; i += 2) t = erase(t, i);
    CHECK(t == NULL);
    return CM_DONE();
}
```
- **L7–L9** Search as in any search tree, and hook the changed subtree back in.
- **L10–L13** With at most one child the node can simply be cut out.
- **L14–L16** The left child has the higher priority, so it must become the parent. After the rotation the node to delete is the right child.
- **L17–L19** The mirror image. Every rotation moves the node one level down, so the recursion ends.
:::

## 26.3 Tries: one letter per step

A search tree compares whole keys. A **trie** reads the key letter by letter: each node has one branch for each possible next letter. Finding a word of m letters takes m steps, no matter how many words are stored. All words with the same beginning share the same path, so "all words that start with *str*" is a natural question.

```c
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

typedef struct Trie { struct Trie *next[26]; bool word; } Trie;

static Trie *trie_new(void) { Trie *t = calloc(1, sizeof *t); if (!t) exit(1); return t; }

static void trie_add(Trie *t, const char *s) {
    for (; *s; s++) {
        int c = *s - 'a';
        if (!t->next[c]) t->next[c] = trie_new();
        t = t->next[c];
    }
    t->word = true;
}
static void print_all(const Trie *t, char *buf, int len) {
    if (t->word) printf("  %.*s\n", len, buf);
    for (int c = 0; c < 26; c++)
        if (t->next[c]) { buf[len] = (char)('a' + c); print_all(t->next[c], buf, len + 1); }
}
static void trie_free(Trie *t) {
    if (!t) return;
    for (int c = 0; c < 26; c++) trie_free(t->next[c]);
    free(t);
}

int main(void) {
    const char *words[] = {"string", "strong", "stack", "struct", "heap"};
    Trie *t = trie_new();
    for (int i = 0; i < 5; i++) trie_add(t, words[i]);
    char buf[32];
    print_all(t, buf, 0);                       /* alphabetical order for free */
    printf("%zu bytes per node\n", sizeof(Trie));
    trie_free(t);
    return 0;
}
```

The price is memory: 26 pointers in every node, most of them NULL. Real implementations squeeze chains of single children into one node (a *radix tree*) or keep small nodes in sorted arrays. Linux uses such trees to choose the route of network packets.

:::quiz single
A trie holds a million words. How many steps does it take to find out that "zebra" is not in it?
- [ ] About 20, since log₂(1 000 000) ≈ 20
- [x] At most 5
- [ ] A million in the worst case
- [ ] It depends on how full the hash table is
> The number of steps depends on the length of the key only, and the search stops at the first missing branch.
:::

:::exercise Count the words with a prefix
Write `int trie_count_prefix(const Trie *t, const char *p)`: the number of stored words that start with `p`. The empty prefix counts all words.
```c starter
#include <stdbool.h>
#include <stdlib.h>
typedef struct Trie { struct Trie *next[26]; bool word; } Trie;

int trie_count_prefix(const Trie *t, const char *p) {
    (void)p;
    return t->word;
}
```
```c solution
#include <stdbool.h>
#include <stdlib.h>
typedef struct Trie { struct Trie *next[26]; bool word; } Trie;

static int count_all(const Trie *t) {
    if (!t) return 0;
    int n = t->word;
    for (int c = 0; c < 26; c++) n += count_all(t->next[c]);
    return n;
}

int trie_count_prefix(const Trie *t, const char *p) {
    for (; *p && t; p++) t = t->next[*p - 'a'];
    return count_all(t);
}
```
```c tests
static Trie *add(Trie *t, const char *s) {
    if (!t) { t = calloc(1, sizeof *t); if (!t) exit(1); }
    if (*s) t->next[*s - 'a'] = add(t->next[*s - 'a'], s + 1); else t->word = true;
    return t;
}
static void drop(Trie *t) { if (t) { for (int c = 0; c < 26; c++) drop(t->next[c]); free(t); } }
int main(void) {
    Trie *t = NULL;
    const char *w[] = {"car", "card", "care", "cat", "dog", "do"};
    for (int i = 0; i < 6; i++) t = add(t, w[i]);
    CHECK_INT(trie_count_prefix(t, "car"), 3);
    CHECK_INT(trie_count_prefix(t, "ca"), 4);
    CHECK_INT(trie_count_prefix(t, "do"), 2);
    CHECK_INT(trie_count_prefix(t, "x"), 0);
    CHECK_INT(trie_count_prefix(t, "cards"), 0);
    CHECK_INT(trie_count_prefix(t, ""), 6);
    drop(t);
    return CM_DONE();
}
```
- **L5–L10** Count every word in a subtree. A NULL subtree has none.
- **L13** Walk down along the prefix; stop early if the path ends.
- **L14** Everything below this point starts with the prefix. If the path ended, `t` is NULL and the answer is 0.
:::

## 26.4 More data than memory: merging runs

A 100 GB file doesn't fit in 16 GB of memory, but it can still be sorted. Read as much as fits, sort it, write it out: that is a **run**. When all runs are written, open them all and **merge**: look at the first element of each run, output the smallest, read the next one from that run. Each file is read from front to back, which disks do well.

With k runs, choosing the smallest by hand takes k steps per element. A heap (module 15) needs about log₂ k. The program below merges runs held in arrays; with files, only the `advance` step changes.

```c
#include <stdio.h>

typedef struct { const int *p, *end; } Run;

static void sift(Run *h, int n, int i) {
    for (;;) {
        int s = i, l = 2 * i + 1, r = l + 1;
        if (l < n && *h[l].p < *h[s].p) s = l;
        if (r < n && *h[r].p < *h[s].p) s = r;
        if (s == i) return;
        Run t = h[i]; h[i] = h[s]; h[s] = t;
        i = s;
    }
}

int main(void) {
    const int a[] = {1, 4, 9}, b[] = {2, 3, 10, 11}, c[] = {0, 5};
    Run h[] = {{a, a + 3}, {b, b + 4}, {c, c + 2}};
    int n = 3;
    for (int i = n / 2 - 1; i >= 0; i--) sift(h, n, i);
    while (n > 0) {
        printf("%d ", *h[0].p);
        if (++h[0].p == h[0].end) h[0] = h[--n];     /* this run is used up */
        sift(h, n, 0);
    }
    printf("\n");
    return 0;
}
```

Databases must also *search* data on disk. A binary tree would need one slow disk read per level, about 30 for a billion keys. A **B-tree** puts hundreds of keys into one node of the size of a disk block, so that three or four reads are enough. That is the structure behind almost every database index and many file systems.

:::quiz single
A B-tree node holds 500 keys. About how many levels are needed for 100 million keys?
- [ ] 27
- [ ] 10
- [x] 3
- [ ] 1
> 500³ = 125 million. The logarithm has base 500 instead of 2.
:::

## 26.5 Choosing by measurement

Two structures with the same order of growth can differ by a factor of ten in time. The only way to know is to measure on data like yours. Give both programs the same work, repeat it, take the smallest time, and make sure the result is used, or the optimiser removes the whole loop.

```c
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

static double now(void) { struct timespec t; timespec_get(&t, TIME_UTC); return (double)t.tv_sec + 1e-9 * (double)t.tv_nsec; }
static int cmp(const void *x, const void *y) {
    uint32_t a = *(const uint32_t *)x, b = *(const uint32_t *)y;
    return (a > b) - (a < b);
}

int main(void) {
    enum { N = 100000 };
    uint32_t *a = malloc(N * sizeof *a);
    if (!a) return 1;
    uint32_t s = 1;
    for (int i = 0; i < N; i++) a[i] = s = s * 1664525u + 1013904223u;
    double t = now();
    qsort(a, N, sizeof *a, cmp);
    t = now() - t;
    printf("qsort of %d numbers: %.1f ms, smallest %u\n", N, 1000 * t, a[0]);
    free(a);
    return 0;
}
```

| Your data | A good first choice |
|---|---|
| look up by exact key | hash table (15.1) |
| look up, and also "next larger" or ranges | balanced tree (26.2) |
| words and prefixes | trie (26.3) |
| many integers to sort | radix sort (26.1) |
| data on disk | sorted runs, B-tree (26.4) |
| fewer than about 50 items | a plain array |

:::quiz multi
You compare two sorting functions. Which habits make the result trustworthy?
- [x] Give both the same input, and a fresh copy each time
- [x] Use the output afterwards, so that the work can't be optimised away
- [ ] Measure once, since a computer always takes the same time
- [x] Try sorted, reversed and random input as well
> Other programs, caches and clock speed changes make single measurements noisy. Sorting an already sorted array the second time is a classic mistake.
:::

## Module project: autocomplete

You type "st" and the program offers the most frequent words that start with it. A trie finds the prefix; each word node stores a count; a walk over the subtree keeps the best three.

:::exercise Autocomplete with a trie
Implement `void ac_add(Ac *t, const char *word)`, which counts one more use of a lowercase word, and `int ac_suggest(const Ac *t, const char *prefix, char out[3][32])`, which writes the (at most) three most frequent words with that prefix, most frequent first, ties in alphabetical order, and returns how many there are. Words are shorter than 32 letters. Memory is released by the given `ac_free`.
```c starter
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct Ac { struct Ac *next[26]; int count; } Ac;

void ac_free(Ac *t) {
    for (int c = 0; c < 26; c++) if (t->next[c]) { ac_free(t->next[c]); }
    free(t);
}

void ac_add(Ac *t, const char *word) {
    (void)t; (void)word;
}

int ac_suggest(const Ac *t, const char *prefix, char out[3][32]) {
    (void)t; (void)prefix; (void)out;
    return 0;
}
```
```c solution
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct Ac { struct Ac *next[26]; int count; } Ac;

void ac_free(Ac *t) {
    for (int c = 0; c < 26; c++) if (t->next[c]) { ac_free(t->next[c]); }
    free(t);
}

void ac_add(Ac *t, const char *word) {
    for (; *word; word++) {
        int c = *word - 'a';
        if (!t->next[c]) {
            t->next[c] = calloc(1, sizeof *t);
            if (!t->next[c]) exit(1);
        }
        t = t->next[c];
    }
    t->count++;
}

typedef struct { char (*out)[32]; int best[3]; int n; } Top;

static void consider(Top *top, const char *word, int count) {
    int i = top->n;
    while (i > 0 && top->best[i - 1] < count) i--;
    if (i == 3) return;
    int last = top->n < 3 ? top->n++ : 2;
    for (int k = last; k > i; k--) {
        top->best[k] = top->best[k - 1];
        memcpy(top->out[k], top->out[k - 1], 32);
    }
    top->best[i] = count;
    snprintf(top->out[i], 32, "%s", word);
}

static void walk(const Ac *t, char *buf, int len, Top *top) {
    if (t->count) { buf[len] = '\0'; consider(top, buf, t->count); }
    for (int c = 0; c < 26 && len < 31; c++)
        if (t->next[c]) { buf[len] = (char)('a' + c); walk(t->next[c], buf, len + 1, top); }
}

int ac_suggest(const Ac *t, const char *prefix, char out[3][32]) {
    char buf[32];
    int len = 0;
    for (; *prefix; prefix++) {
        t = t->next[*prefix - 'a'];
        if (!t || len == 31) return 0;
        buf[len++] = *prefix;
    }
    Top top = {out, {0}, 0};
    walk(t, buf, len, &top);
    return top.n;
}
```
```c tests
static void many(Ac *t, const char *w, int n) { while (n--) ac_add(t, w); }
int main(void) {
    Ac *t = calloc(1, sizeof *t);
    if (!t) return 1;
    many(t, "stack", 5); many(t, "string", 9); many(t, "struct", 5); many(t, "static", 7); many(t, "heap", 20); many(t, "st", 1);
    char out[3][32];
    CHECK_INT(ac_suggest(t, "st", out), 3);
    CHECK_STR(out[0], "string");
    CHECK_STR(out[1], "static");
    CHECK_STR(out[2], "stack");
    CHECK_INT(ac_suggest(t, "he", out), 1);
    CHECK_STR(out[0], "heap");
    CHECK_INT(ac_suggest(t, "zz", out), 0);
    CHECK_INT(ac_suggest(t, "", out), 3);
    CHECK_STR(out[0], "heap");
    ac_free(t);
    return CM_DONE();
}
```
- **L12–L22** Walk down, create missing nodes, and count the use at the last one.
- **L24** The three best so far: words in the caller's array, counts beside them.
- **L26–L37** Insert into a sorted list of at most three. The comparison `<` keeps earlier words in front on a tie, and the walk goes in alphabetical order, so ties come out alphabetically.
- **L39–L43** Every node below the prefix that ends a word is a candidate. The buffer holds the path from the root.
- **L45–L56** Follow the prefix first. If it isn't in the trie, there is nothing to suggest.
:::
