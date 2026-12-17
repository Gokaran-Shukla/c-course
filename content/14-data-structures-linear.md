---
title: "Data Structures I: Linear Structures"
part: Part III · Building Real Programs
focus: ★★★ Core
time: 10 h
summary: Building the fundamental linear containers by hand — the growable dynamic array (amortised O(1) push), singly linked lists (traversal, reversal, the pointer-to-pointer idiom for insertion and deletion), doubly linked circular lists with a sentinel, stacks and their applications, queues and power-of-two ring buffers — with ownership rules and complexity for every operation. Project: a line editor with unlimited undo.
---

C gives you no containers. Every list, queue and table is something you build from `malloc`, structs and pointers — which is exactly why C programmers understand data structures so deeply. This module builds the **linear** structures; module 15 does trees, heaps, hash tables and graphs.

| Structure | Access i-th | Push/pop at end | Insert/remove at front | Insert/remove in the middle (given position) | Memory |
|---|---|---|---|---|---|
| Dynamic array | **O(1)** | **O(1)** amortised | O(n) | O(n) | contiguous, cache-friendly |
| Singly linked list | O(n) | O(n) (O(1) with tail ptr) | **O(1)** | **O(1)** after the node | one malloc per node + pointer |
| Doubly linked list | O(n) | **O(1)** | **O(1)** | **O(1)** at the node itself | two pointers per node |
| Ring buffer | O(1) | **O(1)** | **O(1)** | O(n) | fixed contiguous array |

## 14.1 The dynamic array (vector)

A **dynamic array** stores elements contiguously in a heap block and keeps two numbers: `len` (elements in use) and `cap` (elements allocated). When `len == cap`, it allocates a bigger block — **twice as big** — and copies.

:::figure Geometric growth: each reallocation doubles the capacity, so the copies form the series 1 + 2 + 4 + … < 2n — on average fewer than two copies per element
<svg class="dg" viewBox="0 0 680 230" width="680" role="img">
<text x="20" y="30" class="sm b">cap 1</text>
<rect class="boxg" x="90" y="15" width="30" height="24"/>
<text x="20" y="72" class="sm b">cap 2</text>
<rect class="boxg" x="90" y="57" width="30" height="24"/><rect class="boxa" x="120" y="57" width="30" height="24"/>
<text x="20" y="114" class="sm b">cap 4</text>
<rect class="boxg" x="90" y="99" width="30" height="24"/><rect class="boxg" x="120" y="99" width="30" height="24"/><rect class="boxa" x="150" y="99" width="30" height="24"/><rect class="boxw" x="180" y="99" width="30" height="24"/>
<text x="20" y="156" class="sm b">cap 8</text>
<rect class="boxg" x="90" y="141" width="30" height="24"/><rect class="boxg" x="120" y="141" width="30" height="24"/><rect class="boxg" x="150" y="141" width="30" height="24"/><rect class="boxg" x="180" y="141" width="30" height="24"/><rect class="boxa" x="210" y="141" width="30" height="24"/><rect class="boxw" x="240" y="141" width="30" height="24"/><rect class="boxw" x="270" y="141" width="30" height="24"/><rect class="boxw" x="300" y="141" width="30" height="24"/>
<text x="360" y="30" class="sm">push #1 → allocate 1</text>
<text x="360" y="72" class="sm">push #2 → full: copy 1, add 1</text>
<text x="360" y="114" class="sm">push #3 → full: copy 2, add 1</text>
<text x="360" y="156" class="sm">push #5 → full: copy 4, add 1</text>
<rect class="boxg" x="90" y="190" width="18" height="14"/><text x="114" y="202" class="sm">copied from the old block</text>
<rect class="boxa" x="290" y="190" width="18" height="14"/><text x="314" y="202" class="sm">newly pushed</text>
<rect class="boxw" x="430" y="190" width="18" height="14"/><text x="454" y="202" class="sm">spare capacity</text>
</svg>
:::

Growing by a **constant** (`cap + 10`) makes n pushes cost O(n²) copies; growing by a **factor** makes them O(n) in total — **amortised O(1)** per push. The growth step must use a temporary for `realloc` (module 9) so a failure doesn't leak the old block:

```c
#include <stdio.h>
#include <stdlib.h>

typedef struct {
    double *data;
    size_t len, cap;
} DVec;

static int dv_push(DVec *v, double x) {
    if (v->len == v->cap) {
        size_t ncap = v->cap ? v->cap * 2 : 4;
        double *p = realloc(v->data, ncap * sizeof *p);
        if (!p) return -1;                 /* old block still valid and owned */
        v->data = p;
        v->cap = ncap;
        printf("  grew to %zu\n", ncap);
    }
    v->data[v->len++] = x;
    return 0;
}

int main(void) {
    DVec v = {0};                          /* {NULL, 0, 0}: a valid empty vector */
    for (int i = 1; i <= 20; i++)
        if (dv_push(&v, i * 0.5) != 0) { free(v.data); return 1; }
    double sum = 0;
    for (size_t i = 0; i < v.len; i++) sum += v.data[i];
    printf("len=%zu cap=%zu sum=%.1f\n", v.len, v.cap, sum);
    free(v.data);
    return 0;
}
```

:::quiz single
A vector starts empty and doubles from 4. How many reallocations happen during 100 pushes?
- [ ] 100
- [ ] 25
- [x] 6 (capacities 4, 8, 16, 32, 64, 128)
- [ ] 7
> Doubling means only ⌈log₂(n/4)⌉ + 1 reallocations.
:::

:::quiz multi
Which statements about dynamic arrays are true?
- [x] Pointers into the array (`&v.data[3]`) may become invalid after a push
- [x] Growing by a constant amount gives O(n²) total copying for n pushes
- [x] Contiguous storage makes iteration cache-friendly
- [ ] Inserting at the front is O(1)
> A push may `realloc` and **move** the whole block — the classic dangling-pointer trap in vectors.
:::

:::exercise An int vector with push and pop
Implement `int iv_push(IntVec *v, int x)` (start with capacity 4 and double; return 0, or −1 if allocation fails, leaving the vector unchanged) and `int iv_pop(IntVec *v, int *out)` (store the last element and return 1, or return 0 if empty). A zero-initialised `IntVec` is a valid empty vector.
```c starter
#include <stdlib.h>

typedef struct { int *data; size_t len, cap; } IntVec;

int iv_push(IntVec *v, int x) {
    v->data[v->len++] = x;
    return 0;
}

int iv_pop(IntVec *v, int *out) {
    *out = v->data[v->len];
    return 1;
}
```
```c solution
#include <stdlib.h>

typedef struct { int *data; size_t len, cap; } IntVec;

int iv_push(IntVec *v, int x) {
    if (v->len == v->cap) {
        size_t ncap = v->cap ? 2 * v->cap : 4;
        int *p = realloc(v->data, ncap * sizeof *p);
        if (p == NULL)
            return -1;
        v->data = p;
        v->cap = ncap;
    }
    v->data[v->len++] = x;
    return 0;
}

int iv_pop(IntVec *v, int *out) {
    if (v->len == 0)
        return 0;
    *out = v->data[--v->len];
    return 1;
}
```
```c tests
#include <stdlib.h>
int main(void) {
    IntVec v = {0};
    for (int i = 0; i < 5; i++) CHECK_INT(iv_push(&v, i * i), 0);
    CHECK_UINT(v.len, 5);
    CHECK_UINT(v.cap, 8);
    for (int i = 5; i < 100; i++) iv_push(&v, i * i);
    CHECK_UINT(v.cap, 128);
    int x = -1;
    CHECK_INT(iv_pop(&v, &x), 1);
    CHECK_INT(x, 99 * 99);
    CHECK_UINT(v.len, 99);
    while (iv_pop(&v, &x)) {}
    CHECK_INT(x, 0);
    CHECK_INT(iv_pop(&v, &x), 0);
    free(v.data);
    return CM_DONE();
}
```
- **L5–L6** Grow only when full. `v->cap ? 2 * v->cap : 4` handles the empty vector (cap 0) — doubling zero would stay zero forever.
- **L7–L9** `realloc(NULL, n)` behaves like `malloc`, so the first growth needs no special case. On failure we return before touching `v`, so the old data is still there and still owned.
- **L10–L11** Commit the new block and capacity.
- **L13** Store, then increment. The starter wrote through a NULL pointer on the first push.
- **L18–L19** An empty vector has nothing to pop.
- **L20** **Pre**-decrement: the last element is at index `len − 1`. The starter read `data[len]`, one past the end.
:::

## 14.2 Singly linked lists

A **linked list** stores each element in its own heap node, and each node points to the next. Insertion at the front is O(1) and never moves existing elements — but finding the i-th element means walking i pointers. Step through how three `push_front` calls build a list:

:::mem Building a linked list with push_front
```c
#include <stdlib.h>

typedef struct Node { int val; struct Node *next; } Node;

static Node *push_front(Node *head, int v) {
    Node *n = malloc(sizeof *n);
    n->val = v;
    n->next = head;
    return n;
}

int main(void) {
    Node *head = NULL;
    head = push_front(head, 30);
    head = push_front(head, 20);
    head = push_front(head, 10);
    while (head) { Node *nx = head->next; free(head); head = nx; }
    return 0;
}
```
@ 13 | an empty list is simply a NULL head pointer
stack main
  head : Node* = NULL *
@ 7 | first call: malloc a node; its fields are garbage until we set them
stack main
  head : Node* = NULL
stack push_front
  head : Node* = NULL
  v : int = 30
  n : Node* -> #n1 *
heap
  #n1 : Node = val=30 | next=? *
@ 8 | the new node points at the OLD head (NULL: it is the last node)
stack main
  head : Node* = NULL
stack push_front
  head : Node* = NULL
  v : int = 30
  n : Node* -> #n1
heap
  #n1 : Node = val=30 | next->NULL *
@ 14 | push_front returns the new node; main stores it as the head. The frame is gone, the node lives on
stack main
  head : Node* -> #n1 *
heap
  #n1 : Node = val=30 | next->NULL
@ 15 | the second node is linked in front of the first
stack main
  head : Node* -> #n2 *
heap
  #n2 : Node = val=20 | next->#n1 *
  #n1 : Node = val=30 | next->NULL
@ 16 | and the third: head → 10 → 20 → 30 → NULL
stack main
  head : Node* -> #n3 *
heap
  #n3 : Node = val=10 | next->#n2 *
  #n2 : Node = val=20 | next->#n1
  #n1 : Node = val=30 | next->NULL
@ 17 | freeing must save head->next BEFORE free(head) — afterwards the node may not be read
stack main
  head : Node* = NULL *
heap
  #n3 (freed) : Node = ? | ?
  #n2 (freed) : Node = ? | ?
  #n1 (freed) : Node = ? | ?
:::

The standard traversal is `for (Node *p = head; p != NULL; p = p->next)`. **Ownership rule:** whoever holds the head owns every node and must free them all exactly once.

:::quiz single
What is wrong with `for (Node *p = head; p; p = p->next) free(p);`?
- [ ] Nothing
- [x] After `free(p)`, the loop reads `p->next` from freed memory (use-after-free)
- [ ] It frees the last node twice
- [ ] It skips the first node
> Save the next pointer first: `Node *nx = p->next; free(p); p = nx;`
:::

:::quiz multi
Which operations are O(1) on a singly linked list with only a head pointer?
- [x] Insert at the front
- [x] Remove the first node
- [ ] Append at the end
- [ ] Access the 5th-from-last element
- [x] Insert after a node you already hold a pointer to
> Appending needs a walk to the end — keep a `tail` pointer if you append often.
:::

:::exercise Reverse a list in place
Write `Node *list_reverse(Node *head)` that reverses a singly linked list **without allocating**, by re-pointing each `next`, and returns the new head.
```c starter
#include <stddef.h>

typedef struct Node { int val; struct Node *next; } Node;

Node *list_reverse(Node *head) {
    return head;
}
```
```c solution
#include <stddef.h>

typedef struct Node { int val; struct Node *next; } Node;

Node *list_reverse(Node *head) {
    Node *prev = NULL;
    while (head != NULL) {
        Node *next = head->next;
        head->next = prev;
        prev = head;
        head = next;
    }
    return prev;
}
```
```c tests
#include <stdlib.h>
static Node *build(const int *a, int n) {
    Node *h = NULL;
    for (int i = n - 1; i >= 0; i--) {
        Node *x = malloc(sizeof *x); x->val = a[i]; x->next = h; h = x;
    }
    return h;
}
static void destroy(Node *h) { while (h) { Node *n = h->next; free(h); h = n; } }
int main(void) {
    int a[] = {1, 2, 3, 4, 5};
    Node *h = list_reverse(build(a, 5));
    int expect = 5, ok = 1, count = 0;
    for (Node *p = h; p; p = p->next, count++) if (p->val != expect--) ok = 0;
    CHECK(ok);
    CHECK_INT(count, 5);
    destroy(h);
    CHECK(list_reverse(NULL) == NULL);
    Node *one = build(a, 1);
    one = list_reverse(one);
    CHECK(one->val == 1 && one->next == NULL);
    destroy(one);
    return CM_DONE();
}
```
- **L6** `prev` is the head of the already-reversed part, initially empty.
- **L7** Walk until the unreversed part is empty.
- **L8** Save the rest of the list **before** overwriting `next` — otherwise it's lost.
- **L9** Flip this node's arrow to point backwards.
- **L10–L11** Advance both: this node joins the reversed part, and we move on to the saved rest.
- **L13** When the loop ends, `prev` points at the old last node — the new head. O(n) time, O(1) extra space.
:::

## 14.3 The pointer-to-pointer idiom

Deleting or inserting in a singly linked list usually needs special cases: "is it the head?" The elegant solution, praised by Linus Torvalds as "good taste", is to walk with a **pointer to the link** (`Node **pp`) rather than a pointer to the node. A link is either the `head` variable itself or some node's `next` field — and `*pp = …` rewrites whichever one it is.

:::figure `Node **pp` points at a LINK — first the head variable, then each node's next field. Removing the node that `*pp` points at is always `*pp = (*pp)->next`, with no special case for the head
<svg class="dg" viewBox="0 0 680 170" width="680" role="img">
<defs><marker id="ah141" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker>
<marker id="ah142" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fM"/></marker></defs>
<rect class="boxw" x="20" y="70" width="80" height="34" rx="4"/><text x="60" y="92" text-anchor="middle" class="mono sm">head</text>
<rect class="box" x="160" y="70" width="60" height="34"/><text x="190" y="92" text-anchor="middle" class="mono">10</text><rect class="boxw" x="220" y="70" width="50" height="34"/><text x="245" y="92" text-anchor="middle" class="mono sm">next</text>
<rect class="boxr" x="330" y="70" width="60" height="34"/><text x="360" y="92" text-anchor="middle" class="mono">20</text><rect class="boxw" x="390" y="70" width="50" height="34"/><text x="415" y="92" text-anchor="middle" class="mono sm">next</text>
<rect class="box" x="500" y="70" width="60" height="34"/><text x="530" y="92" text-anchor="middle" class="mono">30</text><rect class="boxw" x="560" y="70" width="50" height="34"/><text x="585" y="92" text-anchor="middle" class="mono sm">NULL</text>
<line class="ln2" x1="100" y1="87" x2="156" y2="87" marker-end="url(#ah142)"/>
<line class="ln2" x1="270" y1="87" x2="326" y2="87" marker-end="url(#ah142)"/>
<line class="ln2" x1="440" y1="87" x2="496" y2="87" marker-end="url(#ah142)"/>
<path class="lnA" d="M245,70 C260,20 470,20 500,68" fill="none" marker-end="url(#ah141)"/>
<text x="372" y="30" text-anchor="middle" class="sm t-acc">*pp = (*pp)->next  — unlinks 20</text>
<rect class="boxa" x="200" y="130" width="90" height="30" rx="4"/><text x="245" y="150" text-anchor="middle" class="mono sm">pp</text>
<line class="lnA" x1="245" y1="130" x2="245" y2="108" marker-end="url(#ah141)"/>
<text x="300" y="150" class="sm t-mut">pp == &amp;node10.next, so *pp is the link that points at 20</text>
</svg>
:::

```c
#include <stdio.h>
#include <stdlib.h>

typedef struct Node { int val; struct Node *next; } Node;

/* insert v keeping the list sorted — no special case for an empty list or a new head */
static void insert_sorted(Node **pp, int v) {
    while (*pp != NULL && (*pp)->val < v)
        pp = &(*pp)->next;                 /* advance to the next LINK */
    Node *n = malloc(sizeof *n);
    if (!n) return;
    n->val = v;
    n->next = *pp;
    *pp = n;                               /* rewrite the link: head or some next field */
}

int main(void) {
    Node *head = NULL;
    int data[] = {42, 7, 19, 3, 88, 19};
    for (int i = 0; i < 6; i++) insert_sorted(&head, data[i]);
    for (Node *p = head; p; p = p->next) printf("%d ", p->val);
    putchar('\n');
    while (head) { Node *nx = head->next; free(head); head = nx; }
    return 0;
}
```

:::quiz single
In `insert_sorted(&head, 1)` on the list 3 → 7, what does `*pp = n` modify?
- [x] The variable `head` in main
- [ ] The `next` field of node 3
- [ ] The local copy of the pointer only
- [ ] Nothing — it is a no-op
> The loop never advances (3 is not < 1), so `pp` still equals `&head`.
:::

:::quiz multi
Why does the `Node **` idiom remove special cases?
- [x] The head pointer and every `next` field are all of type `Node *`, so one pointer type can address any of them
- [x] Writing through `*pp` updates whichever link we stopped at
- [ ] It makes the list doubly linked
- [ ] It avoids the need to free nodes
> Without it, you need separate code for "remove the head" and "remove after prev".
:::

:::exercise Remove all occurrences
Write `int list_remove_all(Node **head, int v)` that unlinks and frees **every** node whose value is `v` (including the head, consecutive ones and the last one) and returns how many were removed. Use the pointer-to-pointer idiom.
```c starter
#include <stdlib.h>

typedef struct Node { int val; struct Node *next; } Node;

int list_remove_all(Node **head, int v) {
    int removed = 0;
    for (Node *p = *head; p && p->next; p = p->next)
        if (p->next->val == v) {
            Node *dead = p->next;
            p->next = dead->next;
            free(dead);
            removed++;
        }
    return removed;
}
```
```c solution
#include <stdlib.h>

typedef struct Node { int val; struct Node *next; } Node;

int list_remove_all(Node **head, int v) {
    int removed = 0;
    Node **pp = head;
    while (*pp != NULL) {
        if ((*pp)->val == v) {
            Node *dead = *pp;
            *pp = dead->next;
            free(dead);
            removed++;
        } else {
            pp = &(*pp)->next;
        }
    }
    return removed;
}
```
```c tests
#include <stdlib.h>
static Node *build(const int *a, int n) {
    Node *h = NULL;
    for (int i = n - 1; i >= 0; i--) { Node *x = malloc(sizeof *x); x->val = a[i]; x->next = h; h = x; }
    return h;
}
static int same(Node *h, const int *a, int n) {
    for (int i = 0; i < n; i++, h = h->next) if (!h || h->val != a[i]) return 0;
    return h == NULL;
}
static void destroy(Node *h) { while (h) { Node *n = h->next; free(h); h = n; } }
int main(void) {
    int a[] = {5, 5, 1, 5, 5, 2, 5};
    Node *h = build(a, 7);
    CHECK_INT(list_remove_all(&h, 5), 5);
    int r[] = {1, 2};
    CHECK(same(h, r, 2));
    CHECK_INT(list_remove_all(&h, 9), 0);
    CHECK_INT(list_remove_all(&h, 1), 1);
    CHECK_INT(list_remove_all(&h, 2), 1);
    CHECK(h == NULL);
    destroy(h);
    return CM_DONE();
}
```
- **L7** Start at the first link: the caller's head variable.
- **L8** Continue while the link points at a node.
- **L9–L13** Match: remember the node, make the link skip it (this rewrites `head` itself if we're at the start), free it. **Don't advance** — the link now points at the following node, which might also match (consecutive 5s).
- **L14–L15** No match: move on to this node's `next` link.
- **L18** The starter never examined the head and skipped a node after each removal — both are special cases that the `**` idiom eliminates.
:::

## 14.4 Doubly linked circular lists with a sentinel

Give each node a `prev` pointer as well and you can delete any node in O(1) from the node alone, and walk in both directions. The most robust form is **circular with a sentinel**: a dummy node that is always present, so the list is never "empty" in the pointer sense and every insertion and removal is the same four pointer assignments. (The Linux kernel's `list_head` works this way.)

:::figure A circular doubly linked list with a sentinel node S. Empty list: S.next == S.prev == &S. Every real node always has a real prev and next — no NULL checks anywhere
<svg class="dg" viewBox="0 0 680 222" width="680" role="img">
<defs><marker id="ah143" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker>
<marker id="ah144" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fM"/></marker></defs>
<rect class="boxw" x="20" y="80" width="90" height="44" rx="6"/><text x="65" y="107" text-anchor="middle" class="b">S</text>
<rect class="box" x="190" y="80" width="90" height="44" rx="6"/><text x="235" y="107" text-anchor="middle" class="mono">A</text>
<rect class="box" x="360" y="80" width="90" height="44" rx="6"/><text x="405" y="107" text-anchor="middle" class="mono">B</text>
<rect class="box" x="530" y="80" width="90" height="44" rx="6"/><text x="575" y="107" text-anchor="middle" class="mono">C</text>
<line class="lnA" x1="110" y1="92" x2="186" y2="92" marker-end="url(#ah143)"/>
<line class="lnA" x1="280" y1="92" x2="356" y2="92" marker-end="url(#ah143)"/>
<line class="lnA" x1="450" y1="92" x2="526" y2="92" marker-end="url(#ah143)"/>
<line class="ln2" x1="190" y1="114" x2="114" y2="114" marker-end="url(#ah144)"/>
<line class="ln2" x1="360" y1="114" x2="284" y2="114" marker-end="url(#ah144)"/>
<line class="ln2" x1="530" y1="114" x2="454" y2="114" marker-end="url(#ah144)"/>
<path class="lnA" d="M575,80 C575,20 65,20 65,76" fill="none" marker-end="url(#ah143)"/>
<path class="ln2" d="M65,124 C65,190 575,190 575,128" fill="none" marker-end="url(#ah144)"/>
<text x="320" y="14" text-anchor="middle" class="sm t-acc">C.next = &amp;S (wraps around)</text>
<text x="320" y="214" text-anchor="middle" class="sm t-mut">S.prev = &amp;C — so the LAST element is S.prev: O(1) append</text>
<text x="150" y="76" text-anchor="middle" class="sm t-acc">next</text><text x="150" y="134" text-anchor="middle" class="sm t-mut">prev</text>
</svg>
:::

```c
#include <stdio.h>

typedef struct DNode { struct DNode *prev, *next; int val; } DNode;

static void link_before(DNode *pos, DNode *n) {      /* insert n just before pos */
    n->prev = pos->prev;
    n->next = pos;
    pos->prev->next = n;
    pos->prev = n;
}

int main(void) {
    DNode s = {&s, &s, 0};                             /* sentinel: empty list points at itself */
    DNode nodes[4] = {{0, 0, 1}, {0, 0, 2}, {0, 0, 3}, {0, 0, 4}};
    for (int i = 0; i < 4; i++) link_before(&s, &nodes[i]);   /* before the sentinel = at the end */
    printf("forward: ");
    for (DNode *p = s.next; p != &s; p = p->next) printf("%d ", p->val);
    printf("\nbackward: ");
    for (DNode *p = s.prev; p != &s; p = p->prev) printf("%d ", p->val);
    putchar('\n');
    return 0;
}
```

The nodes here live in an array, not on the heap — a linked structure only needs stable addresses. This is an **intrusive** list: the links live inside the element.

:::quiz single
In a circular sentinel list, how do you test whether the list is empty?
- [ ] `s.next == NULL`
- [x] `s.next == &s`
- [ ] `s.val == 0`
- [ ] `s.prev == NULL`
> With a sentinel, no pointer is ever NULL.
:::

:::quiz multi
Which statements about doubly linked lists are true?
- [x] A node can be unlinked in O(1) given only a pointer to it
- [x] Each node costs one more pointer of memory than in a singly linked list
- [x] With a sentinel, insertion at the front and at the back use the same function
- [ ] They give O(1) access to the i-th element
> Indexing is still a walk of up to n/2 steps (from the nearer end).
:::

:::exercise Insert after and unlink
Implement `void dl_insert_after(DNode *pos, DNode *n)` (insert `n` immediately after `pos`) and `void dl_unlink(DNode *n)` (remove `n` from its list and make it point at itself, so a double unlink is harmless). Both must keep the `prev` links correct.
```c starter
typedef struct DNode { struct DNode *prev, *next; int val; } DNode;

void dl_insert_after(DNode *pos, DNode *n) {
    n->next = pos->next;
    pos->next = n;
}

void dl_unlink(DNode *n) {
    n->prev->next = n->next;
}
```
```c solution
typedef struct DNode { struct DNode *prev, *next; int val; } DNode;

void dl_insert_after(DNode *pos, DNode *n) {
    n->prev = pos;
    n->next = pos->next;
    pos->next->prev = n;
    pos->next = n;
}

void dl_unlink(DNode *n) {
    n->prev->next = n->next;
    n->next->prev = n->prev;
    n->next = n;
    n->prev = n;
}
```
```c tests
static int fwd(DNode *s, int *out) { int k = 0; for (DNode *p = s->next; p != s; p = p->next) out[k++] = p->val; return k; }
static int bwd(DNode *s, int *out) { int k = 0; for (DNode *p = s->prev; p != s; p = p->prev) out[k++] = p->val; return k; }
int main(void) {
    DNode s = {&s, &s, 0}, a = {0, 0, 1}, b = {0, 0, 2}, c = {0, 0, 3};
    dl_insert_after(&s, &a);
    dl_insert_after(&a, &c);
    dl_insert_after(&a, &b);
    int o[8];
    CHECK_INT(fwd(&s, o), 3); CHECK(o[0] == 1 && o[1] == 2 && o[2] == 3);
    CHECK_INT(bwd(&s, o), 3); CHECK(o[0] == 3 && o[1] == 2 && o[2] == 1);
    dl_unlink(&b);
    CHECK_INT(bwd(&s, o), 2); CHECK(o[0] == 3 && o[1] == 1);
    dl_unlink(&b);
    CHECK(b.next == &b && b.prev == &b);
    dl_unlink(&a); dl_unlink(&c);
    CHECK(s.next == &s && s.prev == &s);
    return CM_DONE();
}
```
- **L4–L5** First set the new node's own links: its predecessor is `pos`, its successor is `pos`'s old successor. Nothing in the list has changed yet.
- **L6** The old successor's `prev` must now point back at `n` — the starter forgot this, so backward traversal skipped the new node.
- **L7** Finally `pos->next = n`. Order matters: if we overwrote `pos->next` first, we would lose the old successor.
- **L10–L11** Make the neighbours point at each other, bypassing `n` — both directions.
- **L12–L13** Self-loop the removed node. A second `dl_unlink` then only rewires `n` to itself, instead of corrupting the list through stale pointers.
:::

## 14.5 Stacks

A **stack** is last-in-first-out (LIFO): `push` adds on top, `pop` removes the top. Implement it with a dynamic array (push/pop at the end) — it's just a vector with a restricted interface. Stacks appear everywhere: the call stack, undo histories, depth-first search, expression evaluation and matching brackets.

:::figure Checking ([]{}) with a stack: opening brackets are pushed; each closing bracket must match the top, which is popped. At the end the stack must be empty
<svg class="dg" viewBox="0 0 680 160" width="680" role="img">
<text x="20" y="24" class="sm b">input:</text>
<text x="80" y="24" class="mono">(  [  ]  {  }  )</text>
<g class="sm mono">
<rect class="boxa" x="20" y="110" width="60" height="24"/><text x="50" y="127" text-anchor="middle">(</text><text x="50" y="152" text-anchor="middle" class="t-mut">read (</text>
<rect class="boxa" x="120" y="110" width="60" height="24"/><text x="150" y="127" text-anchor="middle">(</text><rect class="boxg" x="120" y="86" width="60" height="24"/><text x="150" y="103" text-anchor="middle">[</text><text x="150" y="152" text-anchor="middle" class="t-mut">read [</text>
<rect class="boxa" x="220" y="110" width="60" height="24"/><text x="250" y="127" text-anchor="middle">(</text><text x="250" y="152" text-anchor="middle" class="t-good">] matches [ → pop</text>
<rect class="boxa" x="340" y="110" width="60" height="24"/><text x="370" y="127" text-anchor="middle">(</text><rect class="boxg" x="340" y="86" width="60" height="24"/><text x="370" y="103" text-anchor="middle">{</text><text x="370" y="152" text-anchor="middle" class="t-mut">read {</text>
<rect class="boxa" x="450" y="110" width="60" height="24"/><text x="480" y="127" text-anchor="middle">(</text><text x="480" y="152" text-anchor="middle" class="t-good">} matches → pop</text>
<rect class="boxw" x="580" y="110" width="60" height="24"/><text x="610" y="127" text-anchor="middle">empty</text><text x="610" y="152" text-anchor="middle" class="t-good">) → pop: OK</text>
</g>
<text x="20" y="60" class="sm t-mut">stack after each step (top drawn uppermost):</text>
</svg>
:::

:::quiz single
Which order does a stack return the pushes 1, 2, 3?
- [ ] 1, 2, 3
- [x] 3, 2, 1
- [ ] 2, 3, 1
- [ ] It depends on the implementation
> Last in, first out.
:::

:::quiz multi
Which problems are naturally solved with a stack?
- [x] Matching nested brackets
- [x] Undo in an editor
- [x] Evaluating postfix (RPN) expressions such as `3 4 + 2 *`
- [ ] Serving customers in arrival order
> Arrival order (first-in-first-out) is a queue.
:::

:::exercise Balanced brackets
Write `int balanced(const char *s)` that returns 1 if every `(`, `[` and `{` in `s` is closed by the matching bracket in the correct nesting order, and 0 otherwise. Other characters are ignored. Use an array as a stack (`strlen(s)` entries are always enough; use a VLA or `malloc`).
```c starter
int balanced(const char *s) {
    int depth = 0;
    for (; *s; s++) {
        if (*s == '(' || *s == '[' || *s == '{') depth++;
        if (*s == ')' || *s == ']' || *s == '}') depth--;
    }
    return depth == 0;
}
```
```c solution
#include <stdlib.h>
#include <string.h>

int balanced(const char *s) {
    size_t n = strlen(s);
    char *stack = malloc(n + 1);
    if (stack == NULL)
        return 0;
    size_t top = 0;
    int ok = 1;
    for (; *s && ok; s++) {
        char c = *s;
        if (c == '(' || c == '[' || c == '{') {
            stack[top++] = c;
        } else if (c == ')' || c == ']' || c == '}') {
            char want = c == ')' ? '(' : c == ']' ? '[' : '{';
            if (top == 0 || stack[top - 1] != want)
                ok = 0;
            else
                top--;
        }
    }
    free(stack);
    return ok && top == 0;
}
```
```c tests
int main(void) {
    CHECK_INT(balanced(""), 1);
    CHECK_INT(balanced("f(a[i], {x: g(y)})"), 1);
    CHECK_INT(balanced("([)]"), 0);
    CHECK_INT(balanced(")("), 0);
    CHECK_INT(balanced("((("), 0);
    CHECK_INT(balanced("{[()()]}[]"), 1);
    CHECK_INT(balanced("]"), 0);
    return CM_DONE();
}
```
- **L5–L8** The deepest possible nesting is the string length, so that many bytes always suffice (+1 avoids `malloc(0)`).
- **L9–L10** `top` is the number of items on the stack; `ok` records the first mismatch.
- **L11** Stop early once a mismatch is found.
- **L13–L14** Opening bracket: push it.
- **L15–L16** Closing bracket: compute which opener it needs.
- **L17–L20** It must match the **top** of the stack — `([)]` fails here, which the starter's single counter can't detect (it also accepted `)(`). An empty stack means an unmatched closer.
- **L23–L24** Free the stack, and require nothing left open.
:::

## 14.6 Queues and ring buffers

A **queue** is first-in-first-out (FIFO): enqueue at the back, dequeue from the front. Using a plain array would make dequeue O(n) (shifting everything). A **ring buffer** (circular buffer) instead lets the front and back indices chase each other around a fixed array:

:::figure A ring buffer of capacity 8. Elements live between head (next to read) and tail (next to write), wrapping around the end. With a power-of-two capacity, the slot is simply index & 7
<svg class="dg" viewBox="0 0 680 220" width="680" role="img">
<defs><marker id="ah145" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<g class="mono sm">
<rect class="boxg" x="40" y="80" width="60" height="40"/><text x="70" y="105" text-anchor="middle">g</text><text x="70" y="140" text-anchor="middle" class="t-mut">0</text>
<rect class="boxg" x="100" y="80" width="60" height="40"/><text x="130" y="105" text-anchor="middle">h</text><text x="130" y="140" text-anchor="middle" class="t-mut">1</text>
<rect class="boxw" x="160" y="80" width="60" height="40"/><text x="190" y="140" text-anchor="middle" class="t-mut">2</text>
<rect class="boxw" x="220" y="80" width="60" height="40"/><text x="250" y="140" text-anchor="middle" class="t-mut">3</text>
<rect class="boxw" x="280" y="80" width="60" height="40"/><text x="310" y="140" text-anchor="middle" class="t-mut">4</text>
<rect class="boxg" x="340" y="80" width="60" height="40"/><text x="370" y="105" text-anchor="middle">d</text><text x="370" y="140" text-anchor="middle" class="t-mut">5</text>
<rect class="boxg" x="400" y="80" width="60" height="40"/><text x="430" y="105" text-anchor="middle">e</text><text x="430" y="140" text-anchor="middle" class="t-mut">6</text>
<rect class="boxg" x="460" y="80" width="60" height="40"/><text x="490" y="105" text-anchor="middle">f</text><text x="490" y="140" text-anchor="middle" class="t-mut">7</text>
</g>
<line class="lnA" x1="370" y1="40" x2="370" y2="76" marker-end="url(#ah145)"/><text x="370" y="32" text-anchor="middle" class="sm t-acc">head = 13 → slot 13 &amp; 7 = 5</text>
<line class="lnA" x1="190" y1="180" x2="190" y2="124" marker-end="url(#ah145)"/><text x="190" y="196" text-anchor="middle" class="sm t-acc">tail = 18 → slot 18 &amp; 7 = 2</text>
<text x="540" y="96" class="sm">count = tail − head = 5</text>
<text x="540" y="116" class="sm">order: d e f g h</text>
<text x="540" y="136" class="sm t-mut">full when count == 8</text>
<path class="lnA" d="M500,124 C540,175 60,175 70,124" fill="none" marker-end="url(#ah145)" opacity="0.5"/>
<text x="290" y="215" text-anchor="middle" class="sm t-mut">the queue wraps from slot 7 back to slot 0</text>
</svg>
:::

The cleanest implementation keeps `head` and `tail` as **free-running unsigned counters** that only ever increase. The number of elements is `tail - head` (correct even after the counters wrap past `UINT_MAX`, because unsigned arithmetic is modular), and the slot is `counter & (CAP - 1)`. This avoids the classic ambiguity of "head == tail: empty or full?".

:::cells
int ring[8] = g h _ _ _ d e f
base=0x5000
hl=5
caption: The same state as an array: the oldest element (head) is in slot 5; the next write (tail) goes to slot 2
:::

:::quiz single
Why must the capacity be a power of two to use `i & (CAP - 1)` instead of `i % CAP`?
- [ ] Because `%` is undefined for unsigned numbers
- [x] Because only for a power of two is `CAP − 1` a mask of all-ones low bits, making `&` equal to the remainder
- [ ] Because ring buffers must be at least 8 elements
- [ ] Because `&` handles negative numbers
> For CAP = 8, `i & 7` keeps the low 3 bits = `i % 8`. For CAP = 6 it does not work.
:::

:::quiz multi
Which statements about this counter-based ring buffer are true?
- [x] Enqueue and dequeue are O(1) and never move data
- [x] `tail - head` gives the count even after the unsigned counters overflow and wrap
- [x] It can use all CAP slots (no "wasted slot" to distinguish full from empty)
- [ ] It grows automatically when full
> A ring buffer has fixed capacity — the producer must handle "full" (block, drop or overwrite).
:::

:::exercise An 8-slot ring-buffer queue
Implement `int q_push(Q8 *q, int x)` (return 0, or −1 if the queue already holds 8 elements) and `int q_pop(Q8 *q, int *out)` (return 1 and the oldest element, or 0 if empty) using free-running `unsigned` counters `head` and `tail` and the mask `& 7`.
```c starter
typedef struct { int buf[8]; unsigned head, tail; } Q8;

int q_push(Q8 *q, int x) {
    q->buf[q->tail++ & 7] = x;
    return 0;
}

int q_pop(Q8 *q, int *out) {
    *out = q->buf[q->head++ & 7];
    return 1;
}
```
```c solution
typedef struct { int buf[8]; unsigned head, tail; } Q8;

int q_push(Q8 *q, int x) {
    if (q->tail - q->head == 8)
        return -1;
    q->buf[q->tail & 7] = x;
    q->tail++;
    return 0;
}

int q_pop(Q8 *q, int *out) {
    if (q->tail == q->head)
        return 0;
    *out = q->buf[q->head & 7];
    q->head++;
    return 1;
}
```
```c tests
#include <limits.h>
int main(void) {
    Q8 q = {{0}, 0, 0};
    int x;
    CHECK_INT(q_pop(&q, &x), 0);
    for (int i = 1; i <= 8; i++) CHECK_INT(q_push(&q, i), 0);
    CHECK_INT(q_push(&q, 9), -1);
    CHECK_INT(q_pop(&q, &x), 1); CHECK_INT(x, 1);
    CHECK_INT(q_push(&q, 9), 0);
    int sum = 0;
    while (q_pop(&q, &x)) sum += x;
    CHECK_INT(sum, 44);
    Q8 w = {{0}, UINT_MAX - 2, UINT_MAX - 2};
    for (int i = 0; i < 6; i++) q_push(&w, i * 10);
    CHECK_UINT(w.tail - w.head, 6);
    CHECK_INT(q_pop(&w, &x), 1); CHECK_INT(x, 0);
    CHECK_INT(q_pop(&w, &x), 1); CHECK_INT(x, 10);
    return CM_DONE();
}
```
- **L4–L5** Full check: the count is `tail − head`. With unsigned counters this stays correct when `tail` wraps past `UINT_MAX` to 0 while `head` hasn't yet — the last test starts the counters near the maximum to prove it.
- **L6–L7** Write into the slot, then advance the counter. The starter never checked for full, so a 9th push silently overwrote the oldest element.
- **L12–L13** Empty when the counters are equal.
- **L14–L16** Read the oldest element and advance `head`. The starter "popped" garbage from an empty queue.
:::

## Module project: a line editor with unlimited undo

**Goal.** Build `led`, a tiny line-oriented text editor driven by commands on standard input:

| Command | Meaning |
|---|---|
| `a TEXT` | append a line |
| `i N TEXT` | insert TEXT as line N (existing lines shift down) |
| `r N TEXT` | replace line N |
| `d N` | delete line N |
| `u` | undo the last a/i/r/d — repeatedly, back to the start |
| `p` | print the buffer with line numbers |
| `q` | quit |

Design: the buffer is a **doubly linked circular list with a sentinel** (O(1) insert/delete at a found position), and the history is a **stack** of operation records stored in a **dynamic array**. Each record holds exactly what is needed to invert its operation. Everything must be freed — the program runs clean under AddressSanitizer and LeakSanitizer.

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct Line {
    char *text;
    struct Line *prev, *next;
} Line;

typedef struct {
    Line head;
    int count;
} Buffer;

typedef enum { OP_INSERT, OP_DELETE, OP_REPLACE } OpKind;

typedef struct {
    OpKind kind;
    int index;
    char *text;
} Op;

typedef struct {
    Op *ops;
    int len, cap;
} OpStack;

static char *dup_str(const char *s) {
    size_t n = strlen(s) + 1;
    char *p = malloc(n);
    if (p) memcpy(p, s, n);
    return p;
}

static void buf_init(Buffer *b) {
    b->head.prev = b->head.next = &b->head;
    b->head.text = NULL;
    b->count = 0;
}

static Line *line_at(Buffer *b, int index) {
    Line *l = b->head.next;
    for (int i = 1; i < index; i++)
        l = l->next;
    return l;
}

static int buf_insert(Buffer *b, int index, const char *text) {
    Line *n = malloc(sizeof *n);
    if (n == NULL) return -1;
    n->text = dup_str(text);
    if (n->text == NULL) { free(n); return -1; }
    Line *at = line_at(b, index);
    n->next = at;
    n->prev = at->prev;
    at->prev->next = n;
    at->prev = n;
    b->count++;
    return 0;
}

static char *buf_remove(Buffer *b, int index) {
    Line *l = line_at(b, index);
    l->prev->next = l->next;
    l->next->prev = l->prev;
    char *t = l->text;
    free(l);
    b->count--;
    return t;
}

static int push_op(OpStack *s, OpKind k, int index, char *text) {
    if (s->len == s->cap) {
        int ncap = s->cap ? 2 * s->cap : 8;
        Op *p = realloc(s->ops, (size_t)ncap * sizeof *p);
        if (p == NULL) return -1;
        s->ops = p;
        s->cap = ncap;
    }
    s->ops[s->len++] = (Op){k, index, text};
    return 0;
}

static void undo(Buffer *b, OpStack *s) {
    if (s->len == 0) { puts("nothing to undo"); return; }
    Op op = s->ops[--s->len];
    if (op.kind == OP_INSERT) {
        free(buf_remove(b, op.index));
    } else if (op.kind == OP_DELETE) {
        buf_insert(b, op.index, op.text);
    } else {
        Line *l = line_at(b, op.index);
        char *cur = l->text;
        l->text = op.text;
        op.text = cur;
    }
    free(op.text);
}

static void print_buf(Buffer *b) {
    int i = 1;
    for (Line *l = b->head.next; l != &b->head; l = l->next)
        printf("%3d| %s\n", i++, l->text);
    if (b->count == 0) puts("   (empty)");
}

static void execute(Buffer *b, OpStack *s, char cmd, const char *arg) {
    int n = 0, used = 0;
    if (cmd == 'a') {
        if (buf_insert(b, b->count + 1, arg) == 0)
            push_op(s, OP_INSERT, b->count, NULL);
        return;
    }
    if (sscanf(arg, "%d%n", &n, &used) != 1 || n < 1 || n > b->count + (cmd == 'i')) {
        printf("bad line number for '%c'\n", cmd);
        return;
    }
    const char *text = arg + used;
    if (*text == ' ') text++;
    if (cmd == 'i') {
        if (buf_insert(b, n, text) == 0)
            push_op(s, OP_INSERT, n, NULL);
    } else if (cmd == 'd') {
        char *old = buf_remove(b, n);
        if (push_op(s, OP_DELETE, n, old) != 0) free(old);
    } else {
        char *nt = dup_str(text);
        if (nt == NULL) return;
        Line *l = line_at(b, n);
        if (push_op(s, OP_REPLACE, n, l->text) != 0) { free(nt); return; }
        l->text = nt;
    }
}

int main(void) {
    Buffer b;
    OpStack s = {NULL, 0, 0};
    buf_init(&b);
    char line[512];
    while (fgets(line, sizeof line, stdin)) {
        line[strcspn(line, "\n")] = '\0';
        char cmd = line[0];
        const char *arg = cmd && line[1] == ' ' ? line + 2 : line + 1;
        if (cmd == 'q') break;
        else if (cmd == 'p') print_buf(&b);
        else if (cmd == 'u') undo(&b, &s);
        else if (strchr("aird", cmd) && cmd) execute(&b, &s, cmd, arg);
        else if (cmd) printf("unknown command '%c'\n", cmd);
    }
    printf("final: %d lines, %d undoable operations\n", b.count, s.len);
    while (b.count > 0) free(buf_remove(&b, 1));
    for (int i = 0; i < s.len; i++) free(s.ops[i].text);
    free(s.ops);
    return 0;
}
```

```stdin
a The quick brown fox
a jumps over
a the lazy dog.
i 2 (who is very fast)
r 4 the sleepy dog.
p
d 1
p
u
u
p
x
d 9
u
u
u
u
p
u
q
```
- **L5–L8** A line node: an owned heap string plus the two links.
- **L10–L13** The buffer embeds its sentinel `head` by value — no allocation needed for the sentinel — plus a line count.
- **L15** The three kinds of **done** operations that can be undone.
- **L17–L21** An undo record: what was done, at which 1-based line, and the text needed to invert it (the deleted text, or the replaced old text; NULL for insertions). The record **owns** its text.
- **L23–L26** The history stack: a dynamic array of records.
- **L28–L33** `dup_str` — the portable equivalent of POSIX `strdup`: allocate, copy including the terminator.
- **L35–L39** Empty list: the sentinel points to itself in both directions.
- **L41–L46** Walk to line `index`. Asking for `count + 1` returns the sentinel itself, which is exactly the "insert before" position for appending.
- **L48–L60** Insert a copy of `text` so that it **becomes** line `index`: allocate node and text (freeing the node if the text fails), then splice it in before the current occupant using the four-assignment pattern from §14.4.
- **L62–L70** Unlink line `index` in both directions, free the node, and hand the text back to the caller — who decides whether to free it or keep it for undo. This "return ownership" design avoids copying the string.
- **L72–L82** Push onto the history with geometric growth via a checked `realloc`. The compound literal `(Op){…}` builds the record in one expression.
- **L84–L98** Undo pops the newest record and applies its **inverse**: an insertion is undone by removing that line (and freeing its text); a deletion by re-inserting a copy of the saved text; a replacement by **swapping** the saved old text back into the line — after the swap, `op.text` holds the text that is now unwanted. L97 frees whatever the record still owns (NULL for insertions — `free(NULL)` is a no-op).
- **L100–L105** Print with line numbers by walking from the sentinel's next back round to the sentinel.
- **L107–L113** `execute` handles the editing commands. Append inserts at `count + 1` and records an insertion at the new last line.
- **L114–L117** Every other command needs a line number. `%n` tells us where the number ended. Valid numbers are 1..count, except that insert also allows count + 1 (insert at the end).
- **L118–L119** The text starts after the number and one optional space.
- **L120–L122** Insert: record the line number to remove on undo.
- **L123–L125** Delete: the removed text goes straight into the undo record; if recording fails we must free it ourselves.
- **L126–L132** Replace: prepare the new text first, record the old pointer, and only then switch — so a failure at any point leaves the buffer unchanged and leaks nothing.
- **L135–L139** Set up an empty buffer and history.
- **L140–L149** The command loop: strip the newline, split into command character and argument, and dispatch. `strchr("aird", cmd) && cmd` guards against `strchr` matching the string's own terminator when `cmd` is `'\0'` (an empty line).
- **L150–L154** Report, then free everything: each line's text and node (via `buf_remove`), each history record's text and the history array. LeakSanitizer confirms nothing is lost.
:::
