---
title: "Data Structures II: Hashing, Trees, Heaps and Graphs"
part: Part III · Building Real Programs
focus: ★★★ Core
time: 12 h
summary: The structures behind fast lookup and search — hash functions (FNV-1a) and hash tables with separate chaining and with open addressing (linear probing, load factor, resizing); binary search trees with recursive and pointer-to-pointer insertion, traversals and pruned range queries; binary heaps stored in arrays as priority queues; graphs as adjacency lists with breadth-first and depth-first search. Project: a route planner (Dijkstra's algorithm) built from a hash table, a heap and an adjacency list.
---

Module 14's linear structures find an element in O(n). The structures in this module do much better: **hash tables** find a key in O(1) on average, **balanced trees** in O(log n) while keeping keys sorted, and **heaps** give the minimum in O(1) and remove it in O(log n). Graphs then model anything with connections — roads, networks, dependencies.

| Structure | Lookup | Insert | Delete | Ordered iteration | Typical use |
|---|---|---|---|---|---|
| Hash table | **O(1)** avg | **O(1)** avg | **O(1)** avg | ✗ | dictionaries, sets, caches, symbol tables |
| Binary search tree (balanced) | O(log n) | O(log n) | O(log n) | **✓** | ordered maps, range queries |
| Binary heap | min in **O(1)** | O(log n) | min in O(log n) | ✗ | priority queues, scheduling, Dijkstra |
| Graph (adjacency list) | — | O(1) edge | — | — | networks, routes, dependencies |

## 15.1 Hash functions and chained hash tables

A **hash function** turns a key into an integer; the table uses `hash % nbuckets` to pick a **bucket**. Different keys can land in the same bucket — a **collision**. With **separate chaining**, each bucket is a linked list of the entries that hashed there.

:::figure A chained hash table with 8 buckets. hash(key) & 7 picks the bucket; colliding keys share a chain. With a good hash and load factor α = n / buckets ≤ 1, chains stay O(1) long on average
<svg class="dg" viewBox="0 0 680 250" width="680" role="img">
<defs><marker id="ah151" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fM"/></marker></defs>
<g class="mono sm">
<rect class="boxw" x="40" y="10" width="50" height="28"/><text x="65" y="29" text-anchor="middle">0</text>
<rect class="boxw" x="40" y="38" width="50" height="28"/><text x="65" y="57" text-anchor="middle">1</text>
<rect class="boxw" x="40" y="66" width="50" height="28"/><text x="65" y="85" text-anchor="middle">2</text>
<rect class="boxw" x="40" y="94" width="50" height="28"/><text x="65" y="113" text-anchor="middle">3</text>
<rect class="boxw" x="40" y="122" width="50" height="28"/><text x="65" y="141" text-anchor="middle">4</text>
<rect class="boxw" x="40" y="150" width="50" height="28"/><text x="65" y="169" text-anchor="middle">5</text>
<rect class="boxw" x="40" y="178" width="50" height="28"/><text x="65" y="197" text-anchor="middle">6</text>
<rect class="boxw" x="40" y="206" width="50" height="28"/><text x="65" y="225" text-anchor="middle">7</text>
<rect class="box" x="140" y="40" width="130" height="24" rx="4"/><text x="205" y="57" text-anchor="middle">"apple" → 3</text>
<rect class="box" x="140" y="96" width="130" height="24" rx="4"/><text x="205" y="113" text-anchor="middle">"kiwi" → 9</text>
<rect class="boxr" x="320" y="96" width="130" height="24" rx="4"/><text x="385" y="113" text-anchor="middle">"lime" → 4</text>
<rect class="boxr" x="500" y="96" width="130" height="24" rx="4"/><text x="565" y="113" text-anchor="middle">"fig" → 1</text>
<rect class="box" x="140" y="180" width="130" height="24" rx="4"/><text x="205" y="197" text-anchor="middle">"pear" → 7</text>
</g>
<line class="ln2" x1="90" y1="52" x2="136" y2="52" marker-end="url(#ah151)"/>
<line class="ln2" x1="90" y1="108" x2="136" y2="108" marker-end="url(#ah151)"/>
<line class="ln2" x1="270" y1="108" x2="316" y2="108" marker-end="url(#ah151)"/>
<line class="ln2" x1="450" y1="108" x2="496" y2="108" marker-end="url(#ah151)"/>
<line class="ln2" x1="90" y1="192" x2="136" y2="192" marker-end="url(#ah151)"/>
<text x="320" y="150" class="sm t-bad">collisions: kiwi, lime and fig all hash to bucket 3</text>
<text x="320" y="170" class="sm t-mut">empty buckets hold NULL</text>
</svg>
:::

A good general-purpose string hash is **FNV-1a**: start from an "offset basis", and for each byte XOR it in and multiply by a prime. Every input bit influences every output bit, and it's three lines of code:

```c
#include <stdio.h>
#include <stdint.h>

static uint64_t fnv1a(const char *s) {
    uint64_t h = 14695981039346656037u;          /* FNV-1a 64-bit offset basis */
    for (; *s; s++) {
        h ^= (unsigned char)*s;
        h *= 1099511628211u;                      /* FNV prime */
    }
    return h;
}

int main(void) {
    const char *words[] = {"apple", "apply", "kiwi", "lime", "fig", "pear", "Apple"};
    for (int i = 0; i < 7; i++) {
        uint64_t h = fnv1a(words[i]);
        printf("%-6s  %016llx  bucket %2llu of 16\n", words[i], (unsigned long long)h,
               (unsigned long long)(h & 15));
    }
    return 0;
}
```

Notice that `apple` and `apply` (one letter apart) give completely different hashes — the **avalanche** property that spreads keys evenly over buckets. When the load factor α grows past ~1, the table should **resize**: allocate twice as many buckets and re-insert every entry (O(n), but rare — amortised O(1), exactly like the vector in §14.1).

:::quiz single
A table has 1024 buckets and a hash function that always returns 42. What is the cost of looking up a key among n entries?
- [ ] O(1)
- [ ] O(log n)
- [x] O(n) — every key is in the same chain
- [ ] It cannot store more than one key
> Hash-table performance depends entirely on the hash spreading keys evenly.
:::

:::quiz multi
Which statements about chained hash tables are true?
- [x] Average lookup is O(1 + α), where α is the load factor
- [x] Resizing requires recomputing every entry's bucket
- [ ] Iterating over the table visits keys in sorted order
- [x] A table must store (or be able to recompute) each key, to tell colliding keys apart
> Keys are compared with `strcmp` after the bucket is found — the hash only narrows the search.
:::

:::exercise A string-to-int hash map
Implement `int map_put(Map *m, const char *key, int value)` (insert a copy of the key, or update the value if the key exists; return 0, or −1 on allocation failure) and `int *map_get(Map *m, const char *key)` (return a pointer to the stored value, or NULL). The map has 64 buckets of chained `Entry` nodes; use the provided `fnv1a` and bucket `fnv1a(key) & 63`. New entries go at the front of their chain.
```c starter
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

typedef struct Entry { char *key; int value; struct Entry *next; } Entry;
typedef struct { Entry *buckets[64]; size_t count; } Map;

uint64_t fnv1a(const char *s) {
    uint64_t h = 14695981039346656037u;
    for (; *s; s++) { h ^= (unsigned char)*s; h *= 1099511628211u; }
    return h;
}

int map_put(Map *m, const char *key, int value) {
    Entry *e = malloc(sizeof *e);
    e->key = (char *)key;
    e->value = value;
    e->next = m->buckets[0];
    m->buckets[0] = e;
    m->count++;
    return 0;
}

int *map_get(Map *m, const char *key) {
    Entry *e = m->buckets[0];
    return e ? &e->value : NULL;
}
```
```c solution
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

typedef struct Entry { char *key; int value; struct Entry *next; } Entry;
typedef struct { Entry *buckets[64]; size_t count; } Map;

uint64_t fnv1a(const char *s) {
    uint64_t h = 14695981039346656037u;
    for (; *s; s++) { h ^= (unsigned char)*s; h *= 1099511628211u; }
    return h;
}

int *map_get(Map *m, const char *key) {
    for (Entry *e = m->buckets[fnv1a(key) & 63]; e != NULL; e = e->next)
        if (strcmp(e->key, key) == 0)
            return &e->value;
    return NULL;
}

int map_put(Map *m, const char *key, int value) {
    int *existing = map_get(m, key);
    if (existing != NULL) {
        *existing = value;
        return 0;
    }
    Entry *e = malloc(sizeof *e);
    size_t len = strlen(key) + 1;
    char *copy = malloc(len);
    if (e == NULL || copy == NULL) {
        free(e);
        free(copy);
        return -1;
    }
    memcpy(copy, key, len);
    size_t b = fnv1a(key) & 63;
    e->key = copy;
    e->value = value;
    e->next = m->buckets[b];
    m->buckets[b] = e;
    m->count++;
    return 0;
}
```
```c tests
#include <stdio.h>
static void map_free(Map *m) {
    for (int b = 0; b < 64; b++)
        for (Entry *e = m->buckets[b]; e;) { Entry *n = e->next; free(e->key); free(e); e = n; }
}
int main(void) {
    Map m = {{NULL}, 0};
    char key[32];
    for (int i = 0; i < 500; i++) {
        snprintf(key, sizeof key, "key-%d", i);
        CHECK_INT(map_put(&m, key, i * 3), 0);
    }
    CHECK_UINT(m.count, 500);
    int *v = map_get(&m, "key-123");
    CHECK(v != NULL && *v == 369);
    CHECK(map_get(&m, "key-500") == NULL);
    map_put(&m, "key-123", -1);
    CHECK_UINT(m.count, 500);
    CHECK_INT(*map_get(&m, "key-123"), -1);
    snprintf(key, sizeof key, "key-7");
    CHECK_INT(*map_get(&m, key), 21);
    map_free(&m);
    return CM_DONE();
}
```
- **L14–L19** `map_get` first: hash to a bucket, then walk that chain comparing **whole keys** with `strcmp` — different keys share buckets, so a matching hash alone proves nothing. Returning `int *` lets callers both read and update the value, and distinguishes "absent" (NULL) from a stored 0.
- **L22–L26** `put` on an existing key updates in place, so the count and chain are unchanged.
- **L27–L34** Allocate the entry and a private **copy** of the key. The starter stored the caller's pointer — but the test reuses one `key` buffer for all 500 insertions, so every stored "key" would have become the same string. Both allocations are checked; `free(NULL)` is harmless, so one cleanup path handles either failure.
- **L35** Copy the key including its terminator.
- **L36–L41** Link the entry at the front of the **correct** bucket — the starter put everything in bucket 0, degrading the table into one long list.
:::

## 15.2 Open addressing and linear probing

Chaining costs a `malloc` and a pointer per entry, and scatters entries around memory. **Open addressing** stores entries directly in one array. On a collision, **probe** the next slot (`(i + 1) & mask`) until an empty one appears. Lookups follow the same probe sequence until they find the key or an empty slot.

:::cells
int slots[8] = 0 0 18 26 10 0 0 7
base=0x7000
hl=4
caption: Keys 18, 26 and 10 all have home slot key & 7 = 2. 18 took slot 2, 26 probed to 3, 10 probed to 4. Looking up 10 checks slots 2 → 3 → 4. Looking up 34 (home 2) checks 2, 3, 4, then hits empty slot 5: not present
:::

Linear probing is extremely cache-friendly — the probes walk consecutive memory — and is the basis of many of the fastest hash tables in use. Its rules: keep the **load factor below ~0.7** (resize when exceeded, or probe chains get long), and **deletion** needs care: emptying a slot would break the probe chain for keys stored after it, so implementations use a "tombstone" marker or shift later entries back.

:::quiz single
In the table above, key 26 is deleted by simply setting slot 3 to 0 (empty). What happens to a later lookup of 10?
- [ ] It finds 10 in slot 4
- [x] It stops at the now-empty slot 3 and wrongly reports 10 as absent
- [ ] It loops forever
- [ ] It finds 18 instead
> That is why open-addressing deletion uses tombstones or backward-shift deletion.
:::

:::quiz multi
Which statements about linear probing are true?
- [x] Entries live inline in one array, so there's no per-entry `malloc`
- [x] Performance degrades sharply as the load factor approaches 1
- [x] The table can never hold more entries than it has slots
- [ ] Deletion is as simple as in a chained table
> At α = 0.9, an unsuccessful search probes ~50 slots on average.
:::

:::exercise Linear-probing set of integers
Implement `int lp_insert(LPSet *s, unsigned key)` and `int lp_contains(const LPSet *s, unsigned key)` for a 16-slot set where the value 0 marks an empty slot (keys are never 0). Home slot: `key & 15`; probe forward with wrap-around. `lp_insert` returns 1 if inserted, 0 if already present and −1 if the table is full.
```c starter
typedef struct { unsigned slot[16]; int count; } LPSet;

int lp_insert(LPSet *s, unsigned key) {
    s->slot[key & 15] = key;
    s->count++;
    return 1;
}

int lp_contains(const LPSet *s, unsigned key) {
    return s->slot[key & 15] == key;
}
```
```c solution
typedef struct { unsigned slot[16]; int count; } LPSet;

int lp_insert(LPSet *s, unsigned key) {
    unsigned i = key & 15;
    for (int probes = 0; probes < 16; probes++) {
        if (s->slot[i] == key)
            return 0;
        if (s->slot[i] == 0) {
            s->slot[i] = key;
            s->count++;
            return 1;
        }
        i = (i + 1) & 15;
    }
    return -1;
}

int lp_contains(const LPSet *s, unsigned key) {
    unsigned i = key & 15;
    for (int probes = 0; probes < 16; probes++) {
        if (s->slot[i] == key)
            return 1;
        if (s->slot[i] == 0)
            return 0;
        i = (i + 1) & 15;
    }
    return 0;
}
```
```c tests
int main(void) {
    LPSet s = {{0}, 0};
    CHECK_INT(lp_insert(&s, 2), 1);
    CHECK_INT(lp_insert(&s, 18), 1);
    CHECK_INT(lp_insert(&s, 34), 1);
    CHECK_INT(lp_insert(&s, 18), 0);
    CHECK_INT(s.count, 3);
    CHECK(lp_contains(&s, 2) && lp_contains(&s, 18) && lp_contains(&s, 34));
    CHECK(!lp_contains(&s, 50));
    CHECK_INT(lp_insert(&s, 15), 1);
    CHECK_INT(lp_insert(&s, 31), 1);
    CHECK_INT(s.slot[0], 31);
    CHECK(lp_contains(&s, 31));
    for (unsigned k = 100; s.count < 16; k++) lp_insert(&s, k);
    CHECK_INT(lp_insert(&s, 999), -1);
    CHECK(!lp_contains(&s, 999));
    return CM_DONE();
}
```
- **L4** Start at the home slot.
- **L5** At most 16 probes: after visiting every slot, the table is full. This bound also guarantees `lp_contains` terminates on a full table.
- **L6–L7** Found the key along its probe sequence: already present.
- **L8–L12** The first empty slot is where the key belongs. (Duplicates can't hide after an empty slot, because insertion never skips one.)
- **L13** Next slot, wrapping 15 → 0 with the mask — the test with keys 15 and 31 checks the wrap.
- **L18–L27** Lookup follows exactly the same sequence; reaching an empty slot proves absence. The starter only checked the home slot, so it lost 18 and 34, which had been displaced.
:::

## 15.3 Binary search trees

A **binary search tree** (BST) keeps keys sorted: everything in a node's left subtree is smaller, everything in its right subtree is larger. Search, insert and delete follow one path from the root, costing O(height) — O(log n) when the tree is balanced, but O(n) when it degenerates into a chain (for example, inserting keys in sorted order).

:::figure A BST built by inserting 50, 30, 70, 20, 40, 60, 80, 35. Searching for 35 visits 50 → 30 → 40 → 35: one comparison per level
<svg class="dg" viewBox="0 0 680 250" width="680" role="img">
<g>
<line class="ln2" x1="340" y1="40" x2="200" y2="100"/><line class="ln2" x1="340" y1="40" x2="480" y2="100"/>
<line class="ln2" x1="200" y1="100" x2="130" y2="160"/><line class="ln2" x1="200" y1="100" x2="270" y2="160"/>
<line class="ln2" x1="480" y1="100" x2="410" y2="160"/><line class="ln2" x1="480" y1="100" x2="550" y2="160"/>
<line class="ln2" x1="270" y1="160" x2="220" y2="220"/>
<line class="lnA" x1="340" y1="40" x2="200" y2="100" stroke-width="4"/><line class="lnA" x1="200" y1="100" x2="270" y2="160" stroke-width="4"/><line class="lnA" x1="270" y1="160" x2="220" y2="220" stroke-width="4"/>
</g>
<g class="mono">
<circle class="boxa" cx="340" cy="40" r="22"/><text x="340" y="45" text-anchor="middle">50</text>
<circle class="boxa" cx="200" cy="100" r="22"/><text x="200" y="105" text-anchor="middle">30</text>
<circle class="box" cx="480" cy="100" r="22"/><text x="480" y="105" text-anchor="middle">70</text>
<circle class="box" cx="130" cy="160" r="22"/><text x="130" y="165" text-anchor="middle">20</text>
<circle class="boxa" cx="270" cy="160" r="22"/><text x="270" y="165" text-anchor="middle">40</text>
<circle class="box" cx="410" cy="160" r="22"/><text x="410" y="165" text-anchor="middle">60</text>
<circle class="box" cx="550" cy="160" r="22"/><text x="550" y="165" text-anchor="middle">80</text>
<circle class="boxg" cx="220" cy="220" r="22"/><text x="220" y="225" text-anchor="middle">35</text>
</g>
<text x="20" y="40" class="sm t-acc">35 &lt; 50 → left</text>
<text x="20" y="100" class="sm t-acc">35 &gt; 30 → right</text>
<text x="300" y="215" class="sm t-acc">35 &lt; 40 → left → found</text>
<text x="560" y="230" class="sm t-mut">height 4, n = 8</text>
</svg>
:::

Insertion is naturally recursive — and with the pointer-to-pointer idiom from §14.3 it needs no special case for the empty tree:

```c
#include <stdio.h>
#include <stdlib.h>

typedef struct TNode { int key; struct TNode *left, *right; } TNode;

static int insert(TNode **t, int key) {
    while (*t != NULL) {
        if (key == (*t)->key) return 0;                       /* already present */
        t = key < (*t)->key ? &(*t)->left : &(*t)->right;     /* follow the link */
    }
    *t = malloc(sizeof **t);
    if (!*t) return -1;
    **t = (TNode){key, NULL, NULL};
    return 1;
}

static void inorder(const TNode *t) {                         /* left, node, right = sorted */
    if (!t) return;
    inorder(t->left);
    printf("%d ", t->key);
    inorder(t->right);
}

static void destroy(TNode *t) {                               /* postorder: children first */
    if (!t) return;
    destroy(t->left);
    destroy(t->right);
    free(t);
}

int main(void) {
    TNode *root = NULL;
    int keys[] = {50, 30, 70, 20, 40, 60, 80, 35, 40};
    for (int i = 0; i < 9; i++) insert(&root, keys[i]);
    inorder(root);
    putchar('\n');
    destroy(root);
    return 0;
}
```

:::quiz single
Keys 1, 2, 3, …, 1000 are inserted into an (unbalanced) BST in increasing order. What is the height of the tree?
- [ ] About 10
- [ ] About 500
- [x] 1000 — every node is the right child of the previous one
- [ ] 1
> This is why production code uses self-balancing trees (red-black, AVL) or randomises insertion order.
:::

:::quiz multi
Which statements about BSTs are true?
- [x] An inorder traversal visits keys in sorted order
- [x] The smallest key is found by following left links from the root
- [x] Freeing a tree requires a postorder traversal (children before parent)
- [ ] Search is always O(log n)
> Search is O(height), and height ranges from log₂ n (balanced) to n (degenerate).
:::

:::exercise Height and range count
Implement `int bst_height(const TNode *t)` (an empty tree has height 0, a single node 1) and `int bst_count_range(const TNode *t, int lo, int hi)`, which counts keys with lo ≤ key ≤ hi. **Prune**: don't descend into a subtree that can't contain keys in the range.
```c starter
#include <stddef.h>

typedef struct TNode { int key; struct TNode *left, *right; } TNode;

int bst_height(const TNode *t) {
    int h = 0;
    while (t) { h++; t = t->left; }
    return h;
}

int bst_count_range(const TNode *t, int lo, int hi) {
    if (!t) return 0;
    return (t->key >= lo && t->key <= hi);
}
```
```c solution
#include <stddef.h>

typedef struct TNode { int key; struct TNode *left, *right; } TNode;

int bst_height(const TNode *t) {
    if (t == NULL)
        return 0;
    int hl = bst_height(t->left);
    int hr = bst_height(t->right);
    return 1 + (hl > hr ? hl : hr);
}

int bst_count_range(const TNode *t, int lo, int hi) {
    if (t == NULL)
        return 0;
    if (t->key < lo)
        return bst_count_range(t->right, lo, hi);
    if (t->key > hi)
        return bst_count_range(t->left, lo, hi);
    return 1 + bst_count_range(t->left, lo, hi) + bst_count_range(t->right, lo, hi);
}
```
```c tests
#include <stdlib.h>
static void ins(TNode **t, int k) {
    while (*t) t = k < (*t)->key ? &(*t)->left : &(*t)->right;
    *t = calloc(1, sizeof **t); (*t)->key = k;
}
static void destroy(TNode *t) { if (t) { destroy(t->left); destroy(t->right); free(t); } }
int main(void) {
    TNode *r = NULL;
    CHECK_INT(bst_height(r), 0);
    int k[] = {50, 30, 70, 20, 40, 60, 80, 35, 37, 36};
    for (int i = 0; i < 10; i++) ins(&r, k[i]);
    CHECK_INT(bst_height(r), 6);
    CHECK_INT(bst_count_range(r, 35, 60), 6);
    CHECK_INT(bst_count_range(r, 0, 1000), 10);
    CHECK_INT(bst_count_range(r, 81, 90), 0);
    CHECK_INT(bst_count_range(r, 70, 70), 1);
    destroy(r);
    return CM_DONE();
}
```
- **L5–L10** Height is defined recursively: an empty tree has height 0; otherwise 1 plus the taller subtree. The starter only followed left links — but the deepest path (50 → 30 → 40 → 35 → 37 → 36) zig-zags.
- **L13–L14** Empty subtree: nothing to count.
- **L15–L16** **Pruning**: if this key is below the range, so is its entire left subtree — only the right subtree can contribute.
- **L17–L18** Symmetrically, a key above the range rules out the right subtree.
- **L19** In range: count this node and search both sides. On a balanced tree this visits O(log n + k) nodes for k results, instead of all n.
:::

## 15.4 Binary heaps and priority queues

A **binary heap** is a complete binary tree stored **in an array**, with no pointers at all. Node `i` has children `2i + 1` and `2i + 2` and parent `(i − 1) / 2`. A **min-heap** keeps every parent ≤ its children, so the minimum is always `a[0]`.

:::figure The same min-heap as a tree and as an array. Arrows show the index arithmetic: children of i are 2i+1 and 2i+2. Removing the minimum moves the last element to the root and sifts it down
<svg class="dg" viewBox="0 0 680 280" width="680" role="img">
<defs><marker id="ah152" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<line class="ln2" x1="340" y1="30" x2="220" y2="85"/><line class="ln2" x1="340" y1="30" x2="460" y2="85"/>
<line class="ln2" x1="220" y1="85" x2="160" y2="140"/><line class="ln2" x1="220" y1="85" x2="280" y2="140"/>
<line class="ln2" x1="460" y1="85" x2="400" y2="140"/><line class="ln2" x1="460" y1="85" x2="520" y2="140"/>
<line class="ln2" x1="160" y1="140" x2="130" y2="190"/>
<g class="mono sm">
<circle class="boxg" cx="340" cy="30" r="18"/><text x="340" y="35" text-anchor="middle">2</text>
<circle class="box" cx="220" cy="85" r="18"/><text x="220" y="90" text-anchor="middle">5</text>
<circle class="box" cx="460" cy="85" r="18"/><text x="460" y="90" text-anchor="middle">3</text>
<circle class="box" cx="160" cy="140" r="18"/><text x="160" y="145" text-anchor="middle">9</text>
<circle class="box" cx="280" cy="140" r="18"/><text x="280" y="145" text-anchor="middle">6</text>
<circle class="box" cx="400" cy="140" r="18"/><text x="400" y="145" text-anchor="middle">8</text>
<circle class="box" cx="520" cy="140" r="18"/><text x="520" y="145" text-anchor="middle">4</text>
<circle class="box" cx="130" cy="190" r="18"/><text x="130" y="195" text-anchor="middle">12</text>
</g>
<g class="mono sm">
<rect class="boxg" x="100" y="225" width="56" height="30"/><text x="128" y="245" text-anchor="middle">2</text>
<rect class="box" x="156" y="225" width="56" height="30"/><text x="184" y="245" text-anchor="middle">5</text>
<rect class="box" x="212" y="225" width="56" height="30"/><text x="240" y="245" text-anchor="middle">3</text>
<rect class="box" x="268" y="225" width="56" height="30"/><text x="296" y="245" text-anchor="middle">9</text>
<rect class="box" x="324" y="225" width="56" height="30"/><text x="352" y="245" text-anchor="middle">6</text>
<rect class="box" x="380" y="225" width="56" height="30"/><text x="408" y="245" text-anchor="middle">8</text>
<rect class="box" x="436" y="225" width="56" height="30"/><text x="464" y="245" text-anchor="middle">4</text>
<rect class="box" x="492" y="225" width="56" height="30"/><text x="520" y="245" text-anchor="middle">12</text>
<text x="128" y="272" text-anchor="middle" class="t-mut">0</text><text x="184" y="272" text-anchor="middle" class="t-mut">1</text><text x="240" y="272" text-anchor="middle" class="t-mut">2</text><text x="296" y="272" text-anchor="middle" class="t-mut">3</text><text x="352" y="272" text-anchor="middle" class="t-mut">4</text><text x="408" y="272" text-anchor="middle" class="t-mut">5</text><text x="464" y="272" text-anchor="middle" class="t-mut">6</text><text x="520" y="272" text-anchor="middle" class="t-mut">7</text>
</g>
<path class="lnA" d="M184,225 C200,205 280,205 294,222" fill="none" marker-end="url(#ah152)"/>
<path class="lnA" d="M184,225 C210,195 340,195 350,222" fill="none" marker-end="url(#ah152)"/>
<text x="590" y="215" class="sm t-acc">children of 1:</text><text x="590" y="232" class="sm t-acc">3 and 4</text>
</svg>
:::

**Push**: append at the end, then **sift up** — swap with the parent while smaller. **Pop**: take `a[0]`, move the last element to the root, then **sift down** — swap with the smaller child while larger. Both follow one root-to-leaf path: O(log n). A heap is the standard **priority queue** (task schedulers, event simulation, Dijkstra, merging k sorted lists), and repeatedly popping it gives **heapsort**.

```c
#include <stdio.h>

static void sift_up(int *a, int i) {
    while (i > 0 && a[(i - 1) / 2] > a[i]) {
        int p = (i - 1) / 2, t = a[p];
        a[p] = a[i]; a[i] = t;
        i = p;
    }
}

int main(void) {
    int heap[16], n = 0;
    int input[] = {9, 5, 8, 2, 6, 3, 4, 12};
    for (int k = 0; k < 8; k++) {
        heap[n] = input[k];
        sift_up(heap, n++);
    }
    printf("heap array:");
    for (int i = 0; i < n; i++) printf(" %d", heap[i]);
    printf("\nminimum is heap[0] = %d\n", heap[0]);
    return 0;
}
```

:::quiz single
In an array-based heap, where is the parent of the element at index 9?
- [ ] 3
- [x] 4
- [ ] 5
- [ ] 18
> (9 − 1) / 2 = 4 with integer division. Check: the children of 4 are 9 and 10.
:::

:::quiz multi
Which statements about binary min-heaps are true?
- [x] The minimum is always at index 0
- [x] The array is not fully sorted — siblings can be in any order
- [x] Push and pop-min are O(log n)
- [ ] Searching for an arbitrary key is O(log n)
> A heap has no search order — finding an arbitrary key takes O(n).
:::

:::exercise Pop the minimum
Implement `int heap_pop(int *a, int *n, int *out)`: if the heap is empty, return 0; otherwise store the minimum in `*out`, move the last element to the root, decrement `*n`, **sift down** to restore the heap property and return 1.
```c starter
int heap_pop(int *a, int *n, int *out) {
    if (*n == 0) return 0;
    *out = a[0];
    a[0] = a[--*n];
    return 1;
}
```
```c solution
int heap_pop(int *a, int *n, int *out) {
    if (*n == 0)
        return 0;
    *out = a[0];
    a[0] = a[--*n];
    int i = 0;
    for (;;) {
        int l = 2 * i + 1, r = l + 1, m = i;
        if (l < *n && a[l] < a[m]) m = l;
        if (r < *n && a[r] < a[m]) m = r;
        if (m == i)
            break;
        int t = a[i]; a[i] = a[m]; a[m] = t;
        i = m;
    }
    return 1;
}
```
```c tests
int main(void) {
    int a[] = {2, 5, 3, 9, 6, 8, 4, 12}, n = 8, x, prev = -1, ok = 1, cnt = 0;
    while (heap_pop(a, &n, &x)) { if (x < prev) ok = 0; prev = x; cnt++; }
    CHECK(ok);
    CHECK_INT(cnt, 8);
    CHECK_INT(prev, 12);
    int b[] = {1, 1, 1}, m = 3;
    CHECK_INT(heap_pop(b, &m, &x), 1); CHECK_INT(x, 1); CHECK_INT(m, 2);
    int e[1], z = 0;
    CHECK_INT(heap_pop(e, &z, &x), 0);
    return CM_DONE();
}
```
- **L2–L5** Take the minimum and fill the hole at the root with the last element (shrinking the heap). This keeps the tree **complete**, but the new root is probably too big.
- **L6–L8** Sift down from the root: `m` will hold the index of the smallest of the node and its children.
- **L9–L10** Compare with each child that exists (`< *n`).
- **L11–L12** If the node is already smaller than both children, the heap property holds — stop.
- **L13–L14** Otherwise swap with the smaller child (choosing the smaller one keeps that child ≤ its new sibling) and continue from there. The starter skipped this, so the second pop returned 12, not 3 — the test's sorted-output check catches that.
:::

## 15.5 Graphs, BFS and DFS

A **graph** has vertices and edges. The usual representation is an **adjacency list**: for each vertex, the list of its neighbours. It uses O(V + E) memory; an adjacency **matrix** uses O(V²) but answers "is there an edge u–v?" in O(1).

:::figure An undirected graph. Breadth-first search from A explores in rings of equal distance (numbers in brackets); depth-first search dives as far as possible before backtracking
<svg class="dg" viewBox="0 0 680 230" width="680" role="img">
<g>
<line class="ln2" x1="80" y1="110" x2="200" y2="50"/><line class="ln2" x1="80" y1="110" x2="200" y2="170"/>
<line class="ln2" x1="200" y1="50" x2="340" y2="50"/><line class="ln2" x1="200" y1="170" x2="340" y2="170"/>
<line class="ln2" x1="200" y1="50" x2="200" y2="170"/><line class="ln2" x1="340" y1="50" x2="480" y2="110"/>
<line class="ln2" x1="340" y1="170" x2="480" y2="110"/><line class="ln2" x1="480" y1="110" x2="600" y2="110"/>
</g>
<g class="mono">
<circle class="boxa" cx="80" cy="110" r="22"/><text x="80" y="115" text-anchor="middle">A</text>
<circle class="boxg" cx="200" cy="50" r="22"/><text x="200" y="55" text-anchor="middle">B</text>
<circle class="boxg" cx="200" cy="170" r="22"/><text x="200" y="175" text-anchor="middle">C</text>
<circle class="boxw" cx="340" cy="50" r="22"/><text x="340" y="55" text-anchor="middle">D</text>
<circle class="boxw" cx="340" cy="170" r="22"/><text x="340" y="175" text-anchor="middle">E</text>
<circle class="box" cx="480" cy="110" r="22"/><text x="480" y="115" text-anchor="middle">F</text>
<circle class="boxr" cx="600" cy="110" r="22"/><text x="600" y="115" text-anchor="middle">G</text>
</g>
<g class="sm t-acc"><text x="80" y="150" text-anchor="middle">[0]</text><text x="200" y="20" text-anchor="middle">[1]</text><text x="200" y="210" text-anchor="middle">[1]</text><text x="340" y="20" text-anchor="middle">[2]</text><text x="340" y="210" text-anchor="middle">[2]</text><text x="480" y="150" text-anchor="middle">[3]</text><text x="600" y="150" text-anchor="middle">[4]</text></g>
<text x="420" y="205" class="sm t-mut">BFS order: A B C D E F G</text>
<text x="420" y="222" class="sm t-mut">one DFS order: A B D F E C G</text>
</svg>
:::

**BFS** uses a **queue**: visit the start, then all its neighbours, then theirs… In an unweighted graph it finds **shortest paths** (fewest edges). **DFS** uses a **stack** (or recursion): follow one path as deep as possible, then backtrack. It's used for connectivity, cycle detection and topological sorting. Both run in O(V + E) and must mark vertices **visited** — otherwise cycles loop forever.

A compact adjacency-list format is **CSR** (compressed sparse row): all neighbour lists concatenated into one array `adj`, with `start[v]` … `start[v+1] − 1` giving v's slice. It needs just two allocations and is very cache-friendly:

```c
#include <stdio.h>

enum { V = 7 };

int main(void) {
    const char *name = "ABCDEFG";
    /* CSR: neighbours of v are adj[start[v] .. start[v+1]-1] */
    int start[V + 1] = {0, 2, 5, 8, 10, 12, 15, 16};
    int adj[16] = {1, 2,  0, 2, 3,  0, 1, 4,  1, 5,  2, 5,  3, 4, 6,  5};
    int dist[V], queue[V], head = 0, tail = 0;
    for (int v = 0; v < V; v++) dist[v] = -1;           /* -1 = not visited */
    dist[0] = 0;
    queue[tail++] = 0;
    while (head < tail) {
        int u = queue[head++];
        printf("visit %c (distance %d)\n", name[u], dist[u]);
        for (int k = start[u]; k < start[u + 1]; k++) {
            int w = adj[k];
            if (dist[w] == -1) {                        /* first time seen = shortest */
                dist[w] = dist[u] + 1;
                queue[tail++] = w;
            }
        }
    }
    return 0;
}
```

:::quiz single
Why does BFS find shortest paths in an unweighted graph?
- [ ] It tries all paths
- [x] It visits vertices in non-decreasing order of distance, so the first time a vertex is reached is via a shortest path
- [ ] It uses recursion
- [ ] It sorts the edges
> The FIFO queue processes all distance-d vertices before any distance-(d+1) vertex.
:::

:::quiz multi
Which statements are true?
- [x] Without a visited mark, BFS on a graph with a cycle never terminates
- [x] An adjacency matrix for 100 000 vertices needs 10¹⁰ entries — impractical for sparse graphs
- [x] DFS can be written with an explicit stack instead of recursion
- [ ] BFS finds shortest paths in graphs with arbitrary positive edge weights
> For weighted graphs you need Dijkstra's algorithm — the module project.
:::

:::exercise Count connected components
Write `int count_components(int n, const int *start, const int *adj)` for an undirected graph in CSR form with n ≤ 64 vertices: return the number of connected components. Use an explicit-stack DFS (an array of n ints is enough if you mark vertices when you push them).
```c starter
int count_components(int n, const int *start, const int *adj) {
    int isolated = 0;
    for (int v = 0; v < n; v++)
        if (start[v] == start[v + 1]) isolated++;
    return isolated + (n > isolated);
}
```
```c solution
int count_components(int n, const int *start, const int *adj) {
    unsigned char seen[64] = {0};
    int stack[64], comps = 0;
    for (int s = 0; s < n; s++) {
        if (seen[s])
            continue;
        comps++;
        int top = 0;
        stack[top++] = s;
        seen[s] = 1;
        while (top > 0) {
            int u = stack[--top];
            for (int k = start[u]; k < start[u + 1]; k++) {
                int w = adj[k];
                if (!seen[w]) {
                    seen[w] = 1;
                    stack[top++] = w;
                }
            }
        }
    }
    return comps;
}
```
```c tests
int main(void) {
    /* 0-1-2 path, 3-4 edge, 5 isolated, 6-7-8 triangle */
    int start[] = {0, 1, 3, 4, 5, 6, 6, 8, 10, 12};
    int adj[] = {1, 0, 2, 1, 4, 3, 7, 8, 6, 8, 6, 7};
    CHECK_INT(count_components(9, start, adj), 4);
    int s1[] = {0, 0, 0};
    CHECK_INT(count_components(2, s1, adj), 2);
    CHECK_INT(count_components(0, s1, adj), 0);
    int s3[] = {0, 1, 2};
    int a3[] = {1, 0};
    CHECK_INT(count_components(2, s3, a3), 1);
    return CM_DONE();
}
```
- **L2–L3** A visited flag per vertex, and an explicit stack. Since every vertex is pushed at most once (it's marked when pushed), n slots suffice.
- **L4–L7** Try every vertex as a seed. An unseen seed starts a new component.
- **L8–L10** Push the seed and mark it immediately.
- **L11–L19** Iterative DFS: pop a vertex and push each unvisited neighbour, marking it at push time so it can't be pushed twice.
- **L21** After all seeds are processed, every vertex belongs to exactly one counted component. The starter's isolated-vertex heuristic assumed all other vertices form one component — the test graph has three non-trivial components.
:::

## Module project: a route planner with Dijkstra's algorithm

**Goal.** Read a road network from standard input — lines `road FROM TO KM` (undirected), then queries `route FROM TO` — and answer each query with the shortest distance and the full path, or "no route".

The project combines three structures from this module:

1. A **hash table** (open addressing, FNV-1a) mapping city names to vertex numbers, growing as cities appear.
2. An **adjacency list** with dynamic arrays of edges per vertex.
3. A **binary min-heap** of (distance, vertex) pairs driving **Dijkstra's algorithm**: repeatedly settle the unsettled vertex with the smallest tentative distance and relax its edges. This uses the "lazy deletion" variant: stale heap entries are skipped when popped. It runs in O((V + E) log E).

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <limits.h>

#define MAXV 256
#define HCAP 512

typedef struct { int to, km; } Edge;
typedef struct { Edge *e; int n, cap; } EdgeList;
typedef struct { long dist; int v; } HeapItem;

static char names[MAXV][32];
static EdgeList graph[MAXV];
static int nv = 0;
static int htab[HCAP];

static uint64_t fnv1a(const char *s) {
    uint64_t h = 14695981039346656037u;
    for (; *s; s++) { h ^= (unsigned char)*s; h *= 1099511628211u; }
    return h;
}

static int city_id(const char *name, int create) {
    size_t i = fnv1a(name) & (HCAP - 1);
    while (htab[i] != -1) {
        if (strcmp(names[htab[i]], name) == 0) return htab[i];
        i = (i + 1) & (HCAP - 1);
    }
    if (!create || nv == MAXV) return -1;
    snprintf(names[nv], sizeof names[nv], "%s", name);
    htab[i] = nv;
    return nv++;
}

static int add_edge(int a, int b, int km) {
    EdgeList *L = &graph[a];
    if (L->n == L->cap) {
        int nc = L->cap ? 2 * L->cap : 4;
        Edge *p = realloc(L->e, (size_t)nc * sizeof *p);
        if (!p) return -1;
        L->e = p;
        L->cap = nc;
    }
    L->e[L->n++] = (Edge){b, km};
    return 0;
}

typedef struct { HeapItem *a; int n, cap; } Heap;

static int heap_push(Heap *h, long dist, int v) {
    if (h->n == h->cap) {
        int nc = h->cap ? 2 * h->cap : 16;
        HeapItem *p = realloc(h->a, (size_t)nc * sizeof *p);
        if (!p) return -1;
        h->a = p;
        h->cap = nc;
    }
    int i = h->n++;
    h->a[i] = (HeapItem){dist, v};
    while (i > 0 && h->a[(i - 1) / 2].dist > h->a[i].dist) {
        HeapItem t = h->a[(i - 1) / 2];
        h->a[(i - 1) / 2] = h->a[i];
        h->a[i] = t;
        i = (i - 1) / 2;
    }
    return 0;
}

static HeapItem heap_pop(Heap *h) {
    HeapItem top = h->a[0];
    h->a[0] = h->a[--h->n];
    for (int i = 0;;) {
        int l = 2 * i + 1, r = l + 1, m = i;
        if (l < h->n && h->a[l].dist < h->a[m].dist) m = l;
        if (r < h->n && h->a[r].dist < h->a[m].dist) m = r;
        if (m == i) break;
        HeapItem t = h->a[i]; h->a[i] = h->a[m]; h->a[m] = t;
        i = m;
    }
    return top;
}

static void route(int src, int dst) {
    long dist[MAXV];
    int prev[MAXV];
    unsigned char done[MAXV] = {0};
    for (int v = 0; v < nv; v++) { dist[v] = LONG_MAX; prev[v] = -1; }
    Heap h = {NULL, 0, 0};
    dist[src] = 0;
    heap_push(&h, 0, src);
    int settled = 0;
    while (h.n > 0) {
        HeapItem it = heap_pop(&h);
        if (done[it.v]) continue;
        done[it.v] = 1;
        settled++;
        if (it.v == dst) break;
        for (int k = 0; k < graph[it.v].n; k++) {
            Edge e = graph[it.v].e[k];
            long nd = it.dist + e.km;
            if (nd < dist[e.to]) {
                dist[e.to] = nd;
                prev[e.to] = it.v;
                heap_push(&h, nd, e.to);
            }
        }
    }
    free(h.a);
    if (dist[dst] == LONG_MAX) {
        printf("%s -> %s: no route\n", names[src], names[dst]);
        return;
    }
    int path[MAXV], len = 0;
    for (int v = dst; v != -1; v = prev[v]) path[len++] = v;
    printf("%s -> %s: %ld km (settled %d cities)\n  ", names[src], names[dst], dist[dst], settled);
    for (int i = len - 1; i >= 0; i--) printf("%s%s", names[path[i]], i ? " -> " : "\n");
}

int main(void) {
    for (int i = 0; i < HCAP; i++) htab[i] = -1;
    char line[256], a[32], b[32];
    int km, lineno = 0;
    while (fgets(line, sizeof line, stdin)) {
        lineno++;
        if (sscanf(line, "road %31s %31s %d", a, b, &km) == 3 && km > 0) {
            int u = city_id(a, 1), v = city_id(b, 1);
            if (u < 0 || v < 0 || add_edge(u, v, km) || add_edge(v, u, km)) {
                fprintf(stderr, "line %d: out of memory or too many cities\n", lineno);
                break;
            }
        } else if (sscanf(line, "route %31s %31s", a, b) == 2) {
            int u = city_id(a, 0), v = city_id(b, 0);
            if (u < 0 || v < 0) printf("%s -> %s: unknown city\n", a, b);
            else route(u, v);
        } else if (line[0] != '\n' && line[0] != '#') {
            printf("line %d: cannot parse\n", lineno);
        }
    }
    printf("%d cities loaded\n", nv);
    for (int v = 0; v < nv; v++) free(graph[v].e);
    return 0;
}
```

```stdin
# a small road network (km)
road Delhi Agra 233
road Delhi Jaipur 281
road Agra Jaipur 240
road Agra Lucknow 335
road Delhi Lucknow 555
road Jaipur Ahmedabad 675
road Lucknow Varanasi 320
road Agra Gwalior 120
road Gwalior Bhopal 423
road Ahmedabad Mumbai 524
road Bhopal Mumbai 776
road Port_Blair Havelock 70
route Delhi Varanasi
route Jaipur Mumbai
route Varanasi Bhopal
route Delhi Havelock
route Delhi Atlantis
route Agra Agra
```
- **L7–L8** Limits: up to 256 cities, and a 512-slot hash table — kept at most half full, so probe chains stay short.
- **L10–L12** An edge (target and length), a growable edge list per vertex, and a heap entry (tentative distance plus vertex).
- **L14–L17** Global state: city names indexed by id, adjacency lists, the city count, and the open-addressing table mapping name → id (−1 = empty).
- **L19–L23** FNV-1a, as in §15.1.
- **L25–L35** `city_id` probes linearly from the name's home slot. If it finds the name, it returns the id. If it reaches an empty slot, the name is new: when `create` is set (and there's room) it gets the next id **at that empty slot** — exactly where future lookups will search.
- **L37–L48** Append an edge with the familiar doubling growth.
- **L50** The heap is itself a growable array.
- **L52–L69** `heap_push`: grow if needed, append, sift up (§15.4).
- **L71–L83** `heap_pop`: take the root, move the last item up, sift down (the exercise from §15.4, using `.dist` as the key). Callers only pop a non-empty heap.
- **L85–L90** Dijkstra state: the best known distance to each city (∞ initially), its predecessor on that best path, and whether it has been **settled** (its distance is final).
- **L91–L93** Start with the source at distance 0 in the heap.
- **L95–L96** Pop the closest unsettled candidate. **Lazy deletion**: a city can be in the heap several times with older, larger distances; any entry popped after the city is settled is stale, so skip it.
- **L97–L99** Settle it. Because all edge lengths are positive, no later path can be shorter — that's the key invariant of Dijkstra. Once the destination is settled we can stop early.
- **L100–L108** **Relax** every outgoing edge: if going through this city gives a neighbour a shorter distance, record it, remember the predecessor and push the new candidate.
- **L110–L114** Free the heap. If the destination was never reached, it's in another connected component (the island roads).
- **L115–L118** Rebuild the path by following predecessor links back from the destination, then print it reversed. `settled` shows how early termination limits the work.
- **L122–L125** Mark every hash slot empty, then read line by line.
- **L127–L132** A road line: look up or create both cities and add the edge in both directions (the roads are undirected). `%31s` bounds each name to the 32-byte buffers.
- **L133–L136** A route query: look up existing cities only, so a typo isn't silently added as a new city.
- **L137–L139** Report anything else, ignoring blank lines and comments.
- **L141–L142** Report and free each adjacency list.
:::
