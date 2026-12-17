---
title: Dynamic Memory: The Heap, Ownership and Leaks
part: Part II · Memory and Pointers
focus: ★★★ Core focus
time: 11 h
summary: Why the heap exists; malloc, calloc, realloc and free; checking for failure; ownership and lifetime rules; the classic bugs (leaks, use-after-free, double free, buffer overruns, uninitialised reads) and how AddressSanitizer pinpoints them; growable arrays with amortised doubling; goto-based cleanup; how an allocator works inside. Project: build your own malloc/free with a free list.
---

Local variables die when their function returns, and their size must be known in advance. The **heap** provides memory whose size is chosen **at run time** and whose lifetime **you** control: it exists from `malloc` until `free`. That power comes with responsibility, because C has no garbage collector. This module is about using the heap correctly, every time.

## 9.1 malloc and free

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int n = 5;
    int *a = malloc(n * sizeof *a);       /* room for n ints, uninitialised */
    if (a == NULL) {                       /* allocation can fail */
        fprintf(stderr, "out of memory\n");
        return EXIT_FAILURE;
    }
    for (int i = 0; i < n; i++)
        a[i] = i * i;
    for (int i = 0; i < n; i++)
        printf("%d ", a[i]);
    printf("\n");
    free(a);                               /* give the memory back */
    a = NULL;                              /* defensive: no dangling pointer left behind */
    return 0;
}
```

- `void *malloc(size_t bytes)` returns a pointer to at least `bytes` bytes of **uninitialised** memory, suitably aligned for any type, or `NULL` on failure.
- `void free(void *p)` returns the block. `free(NULL)` is a harmless no-op.
- Idiom: `T *p = malloc(n * sizeof *p);`. Writing `sizeof *p` instead of `sizeof(T)` keeps the size correct if `p`'s type ever changes. In C, don't cast the result of `malloc`: `void *` converts implicitly.

:::mem Stack pointer, heap block
```c
#include <stdlib.h>

int main(void) {
    int *a = malloc(3 * sizeof *a);
    a[0] = 10;
    a[1] = 20;
    a[2] = 30;
    free(a);
    a = NULL;
    return 0;
}
```
@ 4 | malloc reserves 12 bytes on the heap; only the POINTER a lives in main's frame. The contents are garbage
stack main
  a : int* -> #b1 *
heap
  #b1 : int[3] = ? | ? | ?
@ 7 | the elements are written through the pointer
stack main
  a : int* -> #b1
heap
  #b1 : int[3] = 10 | 20 | 30 *
@ 8 | free returns the block to the allocator. a still holds the old address: it now DANGLES
stack main
  a : int* -> !#b1 *
heap
  #b1 (freed) : int[3] = ? | ? | ?
@ 9 | setting a = NULL removes the dangling pointer; a mistaken use now crashes loudly instead of corrupting memory
stack main
  a : int* -> NULL *
heap
  #b1 (freed) : int[3] = ? | ? | ?
:::

:::memmap The heap sits above the program's data and grows upward; huge blocks are mmap'd separately
stack | your local variables, including pointer variables like a
gap | unused address space
mmap | large malloc blocks (≥ 128 KiB by default in glibc) and shared libraries
heap | small and medium malloc blocks (the "program break" area)
bss | zero-initialised globals
data | initialised globals
text | code
:::

:::quiz single
What does `malloc(10 * sizeof(int))` return on success?
- [ ] A pointer to 10 ints initialised to 0
- [x] A pointer to at least 40 bytes of uninitialised memory
- [ ] An array of 10 ints on the stack
- [ ] A copy of an existing array
> The memory is uninitialised. Use `calloc` for zeroed memory.
:::

:::quiz multi
Which statements are true?
- [x] `free(NULL)` does nothing and is safe
- [x] `malloc` may return NULL, and robust code checks for it
- [ ] Memory from `malloc` is freed automatically when the function returns
- [x] `p = malloc(n * sizeof *p)` stays correct if `p`'s pointee type changes
> Heap blocks live until `free`. The *pointer* variable dies with the frame, which leaks the block if nothing else points to it.
:::

:::exercise Duplicate an array
Write `int *dup_array(const int *src, size_t n)` that returns a **new** heap array containing a copy of `src[0..n-1]`, or `NULL` if allocation fails. For `n == 0`, return `NULL`. The caller owns the result and must `free` it (the tests do, and ASan checks for leaks).
```c starter
#include <stdlib.h>

int *dup_array(const int *src, size_t n) {
    int copy[64];
    for (size_t i = 0; i < n; i++)
        copy[i] = src[i];
    return copy;
}
```
```c solution
#include <stdlib.h>
#include <string.h>

int *dup_array(const int *src, size_t n) {
    if (n == 0)
        return NULL;
    int *copy = malloc(n * sizeof *copy);
    if (copy == NULL)
        return NULL;
    memcpy(copy, src, n * sizeof *copy);
    return copy;
}
```
```c tests
int main(void) {
    int a[] = {3, 1, 4, 1, 5};
    int *b = dup_array(a, 5);
    CHECK(b != NULL);
    CHECK(b != a);
    CHECK(b[0] == 3 && b[4] == 5);
    a[0] = 99;
    CHECK_INT(b[0], 3);
    free(b);
    CHECK(dup_array(a, 0) == NULL);
    return CM_DONE();
}
```
- **L1–L2** `malloc` and `free` come from `<stdlib.h>`; `memcpy` from `<string.h>`.
- **L5–L6** Nothing to copy. Returning NULL avoids `malloc(0)`, whose result is implementation-defined.
- **L7** Allocate exactly `n` ints on the heap. The starter returned the address of a **local** array, which dangles immediately (GCC warns about it).
- **L8–L9** Propagate allocation failure to the caller.
- **L10** Copy all the bytes in one call.
- **L11** Transfer **ownership** to the caller, who must eventually call `free`. Changing `a` afterwards doesn't affect the copy.
:::

## 9.2 calloc, realloc and growing arrays

| Function | Does |
|---|---|
| `calloc(count, size)` | allocates `count × size` bytes **set to zero**, and checks the multiplication for overflow |
| `realloc(p, new_size)` | resizes the block. It may **move** it: the contents are copied, the old block is freed and a new pointer is returned. Returns NULL on failure, **leaving the old block intact** |

The classic `realloc` bug: `p = realloc(p, bigger);`. If `realloc` fails it returns NULL, which overwrites your only pointer to the still-valid old block, and that block leaks. Always use a temporary:

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    size_t cap = 2, len = 0;
    int *v = malloc(cap * sizeof *v);
    if (!v) return 1;
    for (int x = 1; x <= 10; x++) {
        if (len == cap) {                                   /* full: double the capacity */
            size_t new_cap = cap * 2;
            int *tmp = realloc(v, new_cap * sizeof *v);
            if (!tmp) { free(v); return 1; }                /* v is still valid here */
            v = tmp;
            cap = new_cap;
            printf("grew to capacity %zu\n", cap);
        }
        v[len++] = x * 10;
    }
    printf("len=%zu cap=%zu last=%d\n", len, cap, v[len - 1]);
    int *z = calloc(4, sizeof *z);                          /* zeroed */
    printf("calloc'd: %d %d %d %d\n", z[0], z[1], z[2], z[3]);
    free(z);
    free(v);
    return 0;
}
```

:::mem realloc may move the block
```c
int *v = malloc(2 * sizeof *v);
v[0] = 10; v[1] = 20;
int *tmp = realloc(v, 4 * sizeof *v);
v = tmp;
v[2] = 30;
```
@ 2 | a 2-int block, full
stack main
  v : int* -> #b1
  tmp : int* -> ?
heap
  #b1 : int[2] = 10 | 20 *
@ 3 | realloc couldn't grow the block in place: it allocated a new 4-int block, copied the 2 values and freed the old one
stack main
  v : int* -> !#b1
  tmp : int* -> #b2 *
heap
  #b1 (freed) : int[2] = ? | ?
  #b2 : int[4] = 10 | 20 | ? | ? *
@ 4 | v is updated to the new address. Any other pointer still holding the old address is now dangling!
stack main
  v : int* -> #b2 *
  tmp : int* -> #b2
heap
  #b1 (freed) : int[2] = ? | ?
  #b2 : int[4] = 10 | 20 | ? | ?
@ 5 | writes go to the new block
stack main
  v : int* -> #b2
  tmp : int* -> #b2
heap
  #b1 (freed) : int[2] = ? | ?
  #b2 : int[4] = 10 | 20 | 30 | ? *
:::

**Why double?** If the capacity grew by a constant amount (+1, or +10), appending n items would cost O(n²) copying. Doubling makes the total copying at most about 2n element moves, so the **amortised** cost per append is O(1). It's the same strategy Python lists and C++ vectors use.

:::quiz single
What is wrong with `buf = realloc(buf, new_size);`?
- [ ] Nothing
- [x] If realloc fails it returns NULL, overwriting the only pointer to the old block, which then leaks
- [ ] realloc cannot grow blocks
- [ ] It frees the buffer twice
> Assign to a temporary, check it, then update `buf`.
:::

:::quiz multi
Which statements are true?
- [x] After a successful `realloc`, the old pointer value must not be used
- [x] `calloc(n, size)` returns zeroed memory
- [ ] `realloc` always keeps the block at the same address
- [x] Doubling the capacity gives amortised O(1) appends
> `realloc` may or may not move the block. Code must assume that it moved.
:::

:::exercise Append to a dynamic array
Write `int push(int **data, size_t *len, size_t *cap, int value)` that appends `value` to a growable array described by three variables owned by the caller. If `*len == *cap`, grow the capacity to `*cap * 2` (or 4 if it is 0) with `realloc`, using a temporary pointer. Return 1 on success, 0 on allocation failure (leaving everything intact).
```c starter
#include <stdlib.h>

int push(int **data, size_t *len, size_t *cap, int value) {
    (*data)[*len] = value;
    (*len)++;
    return 1;
}
```
```c solution
#include <stdlib.h>

int push(int **data, size_t *len, size_t *cap, int value) {
    if (*len == *cap) {
        size_t new_cap = *cap ? *cap * 2 : 4;
        int *tmp = realloc(*data, new_cap * sizeof **data);
        if (tmp == NULL)
            return 0;
        *data = tmp;
        *cap = new_cap;
    }
    (*data)[*len] = value;
    (*len)++;
    return 1;
}
```
```c tests
int main(void) {
    int *d = NULL;
    size_t len = 0, cap = 0;
    for (int i = 0; i < 100; i++)
        CHECK_INT(push(&d, &len, &cap, i * 3), 1);
    CHECK_UINT(len, 100);
    CHECK(cap >= 100 && cap <= 128);
    CHECK_INT(d[0], 0);
    CHECK_INT(d[99], 297);
    free(d);
    return CM_DONE();
}
```
- **L3** `int **data`: we may need to change the **caller's pointer** (realloc can move the block), so we receive its address (Module 07).
- **L4** Full (this also covers the initial empty state, where both are 0).
- **L5** Double, or start at 4. `realloc(NULL, n)` behaves like `malloc(n)`, so the first growth needs no special case.
- **L6** `sizeof **data` is the size of an `int`. The result goes into a temporary.
- **L7–L8** On failure, the old block and all three variables are untouched.
- **L9–L10** Commit the new pointer and capacity.
- **L12–L13** Store the value and grow the length. Parentheses are needed: `*data[*len]` would parse as `*(data[*len])`.
:::

## 9.3 Ownership: who frees what

C has no automatic memory management, so every heap block needs an **owner**: the one piece of code responsible for freeing it, exactly once. Document ownership in the interface:

| Pattern | Who frees | Example |
|---|---|---|
| **returns a new object** | the caller | `char *strdup(const char *s)` |
| **create / destroy pair** | the caller, via the matching destroy function | `fopen`/`fclose`, `vec_new`/`vec_free` |
| **borrows** | the caller keeps ownership | `size_t strlen(const char *s)` |
| **takes ownership** | the callee | `list_push_node(list, node)` (documented as "the list now owns node") |

Rules of thumb:

1. Every `malloc` must have exactly one matching `free` on **every** code path, error paths included.
2. After `free(p)`, don't use `p`, and set it to NULL if it remains in scope.
3. Don't free memory you didn't allocate (stack arrays, string literals, pointers into the middle of a block).
4. For a structure containing pointers, free the inner blocks **before** the outer one.

:::quiz single
`char *s = strdup("text");` Who must free the result?
- [x] The caller, with `free(s)`
- [ ] `strdup` frees it automatically at the end of the program
- [ ] Nobody: it points to the literal
- [ ] The next call to `strdup`
> `strdup` (POSIX, and standard since C23) returns a newly allocated copy, and the caller owns it.
:::

:::quiz multi
Which are errors?
- [x] `int x; free(&x);`
- [x] `char *p = malloc(10); free(p + 1);`
- [ ] `char *p = malloc(10); free(p); p = NULL; free(p);`
- [x] `free(p); free(p);` for the same non-NULL pointer
> Freeing NULL after resetting the pointer is harmless. That is exactly why `p = NULL` after `free` is a good habit.
:::

:::exercise Duplicate a string
Write `char *my_strdup(const char *s)` that allocates exactly enough memory for a copy of `s`, including its terminator, copies it and returns it (or NULL if allocation fails). The caller owns the result.
```c starter
#include <stdlib.h>
#include <string.h>

char *my_strdup(const char *s) {
    char *copy = malloc(strlen(s));
    strcpy(copy, s);
    return copy;
}
```
```c solution
#include <stdlib.h>
#include <string.h>

char *my_strdup(const char *s) {
    size_t n = strlen(s) + 1;
    char *copy = malloc(n);
    if (copy == NULL)
        return NULL;
    memcpy(copy, s, n);
    return copy;
}
```
```c tests
int main(void) {
    const char *orig = "ownership matters";
    char *c = my_strdup(orig);
    CHECK(c != NULL && c != orig);
    CHECK_STR(c, orig);
    c[0] = 'O';
    CHECK_STR(orig, "ownership matters");
    free(c);
    char *e = my_strdup("");
    CHECK_STR(e, "");
    free(e);
    return CM_DONE();
}
```
- **L5** The size **includes the terminator**. The starter allocated `strlen(s)` bytes, so `strcpy` wrote one byte past the end, a heap-buffer-overflow that ASan reports immediately.
- **L6–L8** Allocate the block and check for failure.
- **L9** Copy all `n` bytes in one call, terminator included.
- **L10** Ownership passes to the caller.
:::

## 9.4 The classic heap bugs, and the sanitizer that finds them

| Bug | What happens | ASan report |
|---|---|---|
| **Leak**: losing the last pointer to a block | memory is never returned; long-running programs grow until killed | `LeakSanitizer: detected memory leaks` |
| **Use after free** | reads stale data, or overwrites someone else's new allocation | `heap-use-after-free` |
| **Double free** | corrupts the allocator's bookkeeping, which is exploitable | `attempting double-free` |
| **Heap overflow** | writes past the block, into allocator metadata or other blocks | `heap-buffer-overflow` |
| **Uninitialised read** | garbage values; results vary between runs | not ASan: Valgrind or MemorySanitizer |

Run each of these with sanitizers on (the default for these blocks) and read the report. ASan names the bug, prints the stack trace of the bad access, **and** shows where the block was allocated and freed:

```c error
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *a = malloc(4 * sizeof *a);
    a[0] = 1;
    free(a);
    printf("%d\n", a[0]);      /* use after free */
    return 0;
}
```

```c error
#include <stdlib.h>
#include <string.h>

int main(void) {
    char *name = malloc(5);
    strcpy(name, "Alice");     /* 6 bytes into a 5-byte block: heap-buffer-overflow */
    free(name);
    return 0;
}
```

```c error
#include <stdlib.h>

int *make(void) {
    return malloc(100 * sizeof(int));
}

int main(void) {
    for (int i = 0; i < 3; i++) {
        int *p = make();
        p[0] = i;              /* ...and p is never freed: 3 leaked blocks */
    }
    return 0;
}
```

:::figure What each bug looks like in memory
<svg class="dg" viewBox="0 0 700 210" width="700" role="img">
<defs><marker id="ah91" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fB"/></marker><marker id="ah92" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<text x="20" y="20" class="b">leak</text>
<rect class="box" x="20" y="30" width="60" height="30" rx="4"/><text x="50" y="50" text-anchor="middle" class="mono sm">p = ?</text>
<rect class="boxg" x="120" y="30" width="90" height="30" rx="4"/><text x="165" y="50" text-anchor="middle" class="sm">block</text>
<text x="20" y="82" class="sm t-mut">no pointer reaches the block</text>
<text x="250" y="20" class="b">use after free</text>
<rect class="box" x="250" y="30" width="50" height="30" rx="4"/><text x="275" y="50" text-anchor="middle" class="mono sm">p</text>
<rect class="boxr" x="340" y="30" width="100" height="30" rx="4" style="stroke-dasharray:4 3"/><text x="390" y="50" text-anchor="middle" class="sm">freed / reused</text>
<line class="lnR" x1="300" y1="45" x2="336" y2="45" marker-end="url(#ah91)" style="stroke-dasharray:5 4"/>
<text x="250" y="82" class="sm t-mut">the pointer outlives the block</text>
<text x="490" y="20" class="b">heap overflow</text>
<rect class="boxg" x="490" y="30" width="90" height="30" rx="4"/><text x="535" y="50" text-anchor="middle" class="sm">5 bytes</text>
<rect class="boxr" x="580" y="30" width="30" height="30" rx="4"/><text x="595" y="50" text-anchor="middle" class="sm">!</text>
<rect class="box" x="610" y="30" width="70" height="30" rx="4"/><text x="645" y="50" text-anchor="middle" class="sm">next</text>
<text x="490" y="82" class="sm t-mut">writes spill into neighbours</text>
<text x="20" y="130" class="b">double free</text>
<rect class="box" x="20" y="140" width="50" height="30" rx="4"/><text x="45" y="160" text-anchor="middle" class="mono sm">p</text><rect class="box" x="20" y="174" width="50" height="30" rx="4"/><text x="45" y="194" text-anchor="middle" class="mono sm">q</text>
<rect class="boxr" x="120" y="150" width="90" height="34" rx="4"/><text x="165" y="172" text-anchor="middle" class="sm">block</text>
<line class="lnA" x1="70" y1="155" x2="116" y2="162" marker-end="url(#ah92)"/><line class="lnA" x1="70" y1="189" x2="116" y2="174" marker-end="url(#ah92)"/>
<text x="230" y="165" class="sm">free(p); … free(q);  → the same block is freed twice</text>
<text x="230" y="186" class="sm t-mut">two owners for one block: decide which one frees it</text>
</svg>
:::

:::quiz single
Which bug is AddressSanitizer **not** designed to detect?
- [ ] Heap buffer overflow
- [ ] Use after free
- [x] Reading uninitialised `malloc` memory
- [ ] Double free
> Use MemorySanitizer (clang) or Valgrind's memcheck to detect uninitialised reads.
:::

:::quiz multi
A long-running server leaks 1 KiB per request. Which statements are true?
- [x] Its memory use grows without bound under load
- [x] The leak can be detected with LeakSanitizer or Valgrind
- [ ] The operating system frees leaked memory after each request
- [x] The OS reclaims all of a process's memory when the process exits
> Leaks matter most in long-running programs: servers, daemons and games.
:::

:::exercise Free a jagged array
A "jagged" 2-D array is an array of row pointers, each row allocated separately. Write `void free_rows(char **rows, int n)` that frees every row and then the row-pointer array itself. Then write `char **make_rows(int n, int width)` that allocates `n` rows of `width` chars, each filled with `'.'` and NUL-terminated (so each row needs `width + 1` bytes). If any allocation fails, free everything allocated so far and return NULL.
```c starter
#include <stdlib.h>

char **make_rows(int n, int width) {
    char **rows = malloc(n * sizeof *rows);
    for (int i = 0; i < n; i++)
        rows[i] = malloc(width);
    return rows;
}

void free_rows(char **rows, int n) {
    free(rows);
}
```
```c solution
#include <stdlib.h>
#include <string.h>

void free_rows(char **rows, int n) {
    if (rows == NULL)
        return;
    for (int i = 0; i < n; i++)
        free(rows[i]);
    free(rows);
}

char **make_rows(int n, int width) {
    char **rows = calloc((size_t)n, sizeof *rows);
    if (rows == NULL)
        return NULL;
    for (int i = 0; i < n; i++) {
        rows[i] = malloc((size_t)width + 1);
        if (rows[i] == NULL) {
            free_rows(rows, i);
            return NULL;
        }
        memset(rows[i], '.', (size_t)width);
        rows[i][width] = '\0';
    }
    return rows;
}
```
```c tests
int main(void) {
    char **g = make_rows(4, 6);
    CHECK(g != NULL);
    CHECK_STR(g[0], "......");
    CHECK_STR(g[3], "......");
    g[2][1] = '#';
    CHECK_STR(g[2], ".#....");
    free_rows(g, 4);
    char **e = make_rows(1, 0);
    CHECK_STR(e[0], "");
    free_rows(e, 1);
    free_rows(NULL, 3);
    return CM_DONE();
}
```
- **L4–L10** `free_rows`: inner blocks first, then the outer array. Freeing `rows` first (as the starter did) would leak every row and leave no way to reach them. A NULL array is accepted, mirroring `free(NULL)`.
- **L13** `calloc` zeroes the row-pointer array, so every slot starts as NULL. Not strictly needed here, but a robust default for partially built structures.
- **L16** Each row needs `width + 1` bytes: the starter forgot the terminator.
- **L17–L20** If a row fails to allocate, free the `i` rows built so far plus the array, and report failure. No leak on the error path.
- **L21–L22** Fill the row with dots and terminate it.
:::

## 9.5 Cleanup on error paths: the goto pattern

Functions that acquire several resources (memory, files, locks) need to release exactly the ones they acquired, whichever step fails. Linux kernel style uses `goto` to jump to a ladder of cleanup labels in reverse order of acquisition:

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int process(size_t n) {
    int rc = -1;
    double *samples = NULL, *weights = NULL;
    char *report = NULL;

    samples = malloc(n * sizeof *samples);
    if (!samples) goto out;
    weights = malloc(n * sizeof *weights);
    if (!weights) goto out;
    report = malloc(64);
    if (!report) goto out;

    double total = 0;
    for (size_t i = 0; i < n; i++) {
        samples[i] = (double)i;
        weights[i] = 1.0 / (double)(i + 1);
        total += samples[i] * weights[i];
    }
    snprintf(report, 64, "weighted total %.3f", total);
    puts(report);
    rc = 0;                         /* success */
out:
    free(report);                   /* free(NULL) is a no-op, so one label suffices */
    free(weights);
    free(samples);
    return rc;
}

int main(void) {
    return process(10) == 0 ? 0 : 1;
}
```

Initialising every pointer to NULL and relying on `free(NULL)` being a no-op lets a **single** exit label clean up correctly, whichever allocation failed.

:::quiz single
Why are all the pointers initialised to `NULL` at the top of `process`?
- [ ] Because `malloc` requires it
- [x] So that the cleanup code can call `free` on all of them, even those never allocated, because `free(NULL)` is safe
- [ ] To make the program faster
- [ ] Because uninitialised pointers are automatically NULL
> Freeing an uninitialised pointer would be undefined behaviour.
:::

:::quiz multi
Which statements describe good resource-cleanup practice in C?
- [x] Release resources in the reverse order of acquisition
- [x] Have a single exit path that frees everything that was acquired
- [ ] Use `exit()` deep inside library code whenever an allocation fails
- [x] Return an error code so that the caller can decide what to do
> Library code should report errors, not terminate the whole program.
:::

:::exercise Build a joined string
Write `char *join(const char *const *words, int n, const char *sep)` that returns a newly allocated string containing the `n` words separated by `sep`. For example `{"a","bb","c"}` with `", "` gives `"a, bb, c"`. For `n == 0`, return an allocated empty string. Compute the exact size first, then allocate once.
```c starter
#include <stdlib.h>
#include <string.h>

char *join(const char *const *words, int n, const char *sep) {
    char *out = malloc(1);
    out[0] = '\0';
    return out;
}
```
```c solution
#include <stdlib.h>
#include <string.h>

char *join(const char *const *words, int n, const char *sep) {
    size_t seplen = strlen(sep), total = 1;
    for (int i = 0; i < n; i++)
        total += strlen(words[i]) + (i > 0 ? seplen : 0);
    char *out = malloc(total);
    if (out == NULL)
        return NULL;
    char *w = out;
    for (int i = 0; i < n; i++) {
        if (i > 0) {
            memcpy(w, sep, seplen);
            w += seplen;
        }
        size_t len = strlen(words[i]);
        memcpy(w, words[i], len);
        w += len;
    }
    *w = '\0';
    return out;
}
```
```c tests
int main(void) {
    const char *ws[] = {"a", "bb", "c"};
    char *s = join(ws, 3, ", ");  CHECK_STR(s, "a, bb, c");  free(s);
    s = join(ws, 1, "-");         CHECK_STR(s, "a");         free(s);
    s = join(ws, 0, "-");         CHECK_STR(s, "");          free(s);
    const char *e[] = {"", "", ""};
    s = join(e, 3, "/");          CHECK_STR(s, "//");        free(s);
    return CM_DONE();
}
```
- **L4** `const char *const *words`: a pointer to an array of **const pointers** to **const chars**. We modify neither the array nor the strings. `total` starts at 1 for the terminator.
- **L5–L6** First pass: sum the word lengths plus `n − 1` separators. One allocation of the exact size is faster and simpler than repeatedly growing.
- **L7–L9** Allocate and check.
- **L10** A write cursor into the new buffer.
- **L11–L19** Second pass: copy a separator before every word except the first, then the word, advancing the cursor by the number of bytes written. `memcpy` with known lengths avoids rescanning, as `strcat` would.
- **L20** Terminate. The total exactly matches the bytes written plus one.
- **L21** The caller owns the result.
:::

## 9.6 Inside malloc: how an allocator works

`malloc` is ordinary C code in the standard library. A simple allocator manages a large region as a sequence of **blocks**, each preceded by a small **header** that records its size and whether it is free:

:::figure A free-list allocator: headers before each block, and free blocks reused by first fit
<svg class="dg" viewBox="0 0 700 200" width="700" role="img">
<rect class="boxw" x="20" y="40" width="44" height="40"/><text x="42" y="58" text-anchor="middle" class="sm mono">hdr</text><text x="42" y="73" text-anchor="middle" class="sm mono">32 U</text>
<rect class="boxg" x="64" y="40" width="120" height="40"/><text x="124" y="65" text-anchor="middle" class="sm">used (32 B)</text>
<rect class="boxw" x="184" y="40" width="44" height="40"/><text x="206" y="58" text-anchor="middle" class="sm mono">hdr</text><text x="206" y="73" text-anchor="middle" class="sm mono">64 F</text>
<rect class="box" x="228" y="40" width="180" height="40" style="stroke-dasharray:4 3"/><text x="318" y="65" text-anchor="middle" class="sm">free (64 B)</text>
<rect class="boxw" x="408" y="40" width="44" height="40"/><text x="430" y="58" text-anchor="middle" class="sm mono">hdr</text><text x="430" y="73" text-anchor="middle" class="sm mono">16 U</text>
<rect class="boxg" x="452" y="40" width="80" height="40"/><text x="492" y="65" text-anchor="middle" class="sm">used</text>
<rect class="boxw" x="532" y="40" width="44" height="40"/><text x="554" y="58" text-anchor="middle" class="sm mono">hdr</text><text x="554" y="73" text-anchor="middle" class="sm mono">96 F</text>
<rect class="box" x="576" y="40" width="104" height="40" style="stroke-dasharray:4 3"/><text x="628" y="65" text-anchor="middle" class="sm">free</text>
<text x="64" y="104" class="sm">malloc returns a pointer just AFTER the header</text>
<text x="20" y="132" class="sm">malloc(40): scan the headers → the first free block with size ≥ 40 is the 64 B one → <tspan class="t-acc">split</tspan> it into 40 used + the rest free</text>
<text x="20" y="156" class="sm">free(p): step back to the header (p − sizeof header), mark it free, <tspan class="t-acc">coalesce</tspan> with free neighbours</text>
<text x="20" y="180" class="sm t-mut">real allocators (glibc ptmalloc, jemalloc, mimalloc) add size classes, per-thread caches and bins for speed</text>
</svg>
:::

This explains why the bugs are so destructive. A heap overflow overwrites the **next block's header**. A double free puts the same block on the free list twice, so two later `malloc`s return the same memory. The module project builds exactly this allocator.

:::quiz single
Where does a typical allocator keep a block's size, so that `free(p)` knows how much to release?
- [ ] The caller must pass the size to `free`
- [x] In a header stored just before the address that `malloc` returned
- [ ] In the pointer value itself
- [ ] The operating system remembers it
> That is why `free` must receive exactly the pointer that `malloc` returned: it steps back to find the header.
:::

:::quiz multi
What does coalescing adjacent free blocks achieve?
- [x] It reduces fragmentation
- [x] It lets a later large request fit where several small freed blocks were
- [ ] It makes `malloc` return zeroed memory
- [ ] It prevents memory leaks
> Coalescing manages free space. Leaks are blocks that are never freed at all.
:::

:::exercise Arena (bump) allocator
An **arena** hands out memory by moving a pointer forward, and frees everything at once. Implement:
`void arena_init(struct arena *a, void *buf, size_t size)`, and
`void *arena_alloc(struct arena *a, size_t n)` that returns the next `n` bytes **aligned to 8 bytes** (round the current offset up to a multiple of 8), or NULL if there isn't enough room. `void arena_reset(struct arena *a)` makes the whole buffer available again.
```c starter
#include <stddef.h>

struct arena { unsigned char *base; size_t size, used; };

void arena_init(struct arena *a, void *buf, size_t size) {
    a->base = buf; a->size = size; a->used = 0;
}

void *arena_alloc(struct arena *a, size_t n) {
    void *p = a->base + a->used;
    a->used += n;
    return p;
}

void arena_reset(struct arena *a) {
}
```
```c solution
#include <stddef.h>

struct arena { unsigned char *base; size_t size, used; };

void arena_init(struct arena *a, void *buf, size_t size) {
    a->base = buf;
    a->size = size;
    a->used = 0;
}

void *arena_alloc(struct arena *a, size_t n) {
    size_t start = (a->used + 7u) & ~(size_t)7u;
    if (start > a->size || n > a->size - start)
        return NULL;
    a->used = start + n;
    return a->base + start;
}

void arena_reset(struct arena *a) {
    a->used = 0;
}
```
```c tests
#include <stdint.h>
int main(void) {
    static _Alignas(8) unsigned char buf[64];
    struct arena ar;
    arena_init(&ar, buf, sizeof buf);
    char *c = arena_alloc(&ar, 3);
    double *d = arena_alloc(&ar, sizeof(double));
    CHECK(c == (char *)buf);
    CHECK((uintptr_t)d % 8 == 0);
    CHECK((unsigned char *)d == buf + 8);
    CHECK(arena_alloc(&ar, 48) != NULL);
    CHECK(arena_alloc(&ar, 1) == NULL);
    arena_reset(&ar);
    CHECK(arena_alloc(&ar, 64) == (void *)buf);
    CHECK(arena_alloc(&ar, (size_t)-1) == NULL);
    return CM_DONE();
}
```
- **L3** The arena's state: the buffer, its capacity and how much has been handed out. (`a->x` accesses a struct member through a pointer, Module 10.)
- **L5–L9** Initialise to an empty arena over the caller's buffer.
- **L12** Round `used` up to a multiple of 8: adding 7 and clearing the low three bits (`& ~7`) does this without division. That aligns the start of each allocation for any type up to 8 bytes.
- **L13–L14** Check that `n` bytes fit. Writing `n > size - start` rather than `start + n > size` avoids overflow when `n` is huge (the last test passes `SIZE_MAX`).
- **L15–L16** Bump the offset and return a pointer to the reserved bytes.
- **L20** Freeing **everything** is one assignment. Arenas are popular in compilers and games, where many objects share one lifetime.
:::

## Module project: your own malloc

**Goal.** Implement `my_malloc` and `my_free` over a static 64 KiB array:

- Each block has a header `{ size_t size; int free; }` followed by the payload, with 16-byte-aligned sizes.
- `my_malloc` uses **first fit**: it walks the blocks, takes the first free one that is large enough, and **splits** it if the remainder can hold another header plus at least 16 bytes.
- `my_free` marks the block free and **coalesces** it with free neighbours (a full pass, for simplicity).
- `heap_dump` prints the block map, and a stress test checks that the allocator survives many allocations and frees, with consistent accounting.

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <stddef.h>
#include <string.h>

#define HEAP_SIZE (64 * 1024)
#define ALIGN 16

typedef struct header {
    size_t size;
    int free;
} header;

#define HDR ((sizeof(header) + ALIGN - 1) & ~(size_t)(ALIGN - 1))

static _Alignas(16) unsigned char heap[HEAP_SIZE];
static int initialised = 0;

static size_t align_up(size_t n) {
    return (n + ALIGN - 1) & ~(size_t)(ALIGN - 1);
}

static header *next_block(header *h) {
    unsigned char *p = (unsigned char *)h + HDR + h->size;
    return p < heap + HEAP_SIZE ? (header *)p : NULL;
}

static void init_heap(void) {
    header *h = (header *)heap;
    h->size = HEAP_SIZE - HDR;
    h->free = 1;
    initialised = 1;
}

void *my_malloc(size_t n) {
    if (!initialised)
        init_heap();
    if (n == 0 || n > HEAP_SIZE)
        return NULL;
    n = align_up(n);
    for (header *h = (header *)heap; h != NULL; h = next_block(h)) {
        if (!h->free || h->size < n)
            continue;
        if (h->size >= n + HDR + ALIGN) {
            header *rest = (header *)((unsigned char *)h + HDR + n);
            rest->size = h->size - n - HDR;
            rest->free = 1;
            h->size = n;
        }
        h->free = 0;
        return (unsigned char *)h + HDR;
    }
    return NULL;
}

static void coalesce(void) {
    for (header *h = (header *)heap; h != NULL; h = next_block(h)) {
        header *n;
        while (h->free && (n = next_block(h)) != NULL && n->free)
            h->size += HDR + n->size;
    }
}

void my_free(void *p) {
    if (p == NULL)
        return;
    header *h = (header *)((unsigned char *)p - HDR);
    h->free = 1;
    coalesce();
}

static void heap_dump(const char *title) {
    size_t used = 0, free_b = 0;
    int blocks = 0;
    printf("%s:", title);
    for (header *h = (header *)heap; h != NULL; h = next_block(h)) {
        printf(" [%s %zu]", h->free ? "free" : "USED", h->size);
        if (h->free) free_b += h->size; else used += h->size;
        blocks++;
    }
    printf("\n  %d blocks, %zu used, %zu free, %zu headers -> total %zu\n",
           blocks, used, free_b, (size_t)blocks * HDR, used + free_b + (size_t)blocks * HDR);
}

int main(void) {
    char *a = my_malloc(100);
    int *b = my_malloc(10 * sizeof *b);
    double *c = my_malloc(3 * sizeof *c);
    strcpy(a, "hello allocator");
    for (int i = 0; i < 10; i++) b[i] = i * i;
    c[2] = 2.5;
    heap_dump("after 3 mallocs");
    my_free(b);
    heap_dump("after free(b)");
    int *d = my_malloc(16);
    printf("  d reuses b's block: %s\n", (void *)d == (void *)b ? "yes" : "no");
    my_free(a);
    my_free(c);
    my_free(d);
    heap_dump("after freeing all");

    void *ptrs[200] = {0};
    unsigned seed = 12345;
    for (int round = 0; round < 5000; round++) {
        seed = seed * 1103515245u + 12345u;
        int k = (int)((seed >> 16) % 200);
        if (ptrs[k]) {
            my_free(ptrs[k]);
            ptrs[k] = NULL;
        } else {
            ptrs[k] = my_malloc(1 + (seed >> 8) % 300);
        }
    }
    for (int k = 0; k < 200; k++)
        my_free(ptrs[k]);
    heap_dump("after 5000 random operations, all freed");
    printf("  %s\n", a && b && c ? "allocator OK" : "allocation failed");
    return 0;
}
```
- **L5–L6** A 64 KiB arena, and 16-byte alignment (what glibc guarantees on x86-64).
- **L8–L11** The block header: the payload size and a free flag.
- **L13** `HDR` is the header size rounded up to 16, so that payloads stay aligned.
- **L15–L16** The heap itself is a static array, aligned with C11 `_Alignas`, plus a lazy-initialisation flag.
- **L18–L20** Round a request up to a multiple of 16 (the same bit trick as the arena).
- **L22–L25** Blocks are laid out back to back, so the next header lives right after this block's payload. Returning NULL at the end of the arena terminates every walk.
- **L27–L32** Initially the whole arena is one free block.
- **L34–L39** Lazy initialisation, rejecting zero-sized and absurd requests, then align the size.
- **L40–L42** First fit: walk all blocks and skip those that are used or too small.
- **L43–L48** Split if the remainder can hold a new header plus a minimum payload: carve a new free block right after the first `n` bytes, and shrink this block to exactly `n`.
- **L49–L50** Mark the block used and return the address **after** the header.
- **L55–L61** `coalesce` merges every run of adjacent free blocks: while this block and the next are both free, absorb the next one (its header and payload) into this one. It is a whole-heap pass for clarity. Real allocators keep boundary tags to merge in O(1).
- **L63–L69** `my_free` steps back from the payload pointer to the header (exactly why you must pass the original pointer), marks the block free and coalesces.
- **L71–L82** `heap_dump` prints the block map and checks the **accounting invariant**: payloads + headers = the size of the arena.
- **L85–L91** Allocate three objects of different types and use them, to prove that the memory is usable and correctly aligned for `double`.
- **L92–L95** Free the middle block. The dump shows a hole. A 16-byte request then reuses it (first fit).
- **L96–L99** Free everything. After coalescing, the heap is a single free block again.
- **L101–L115** A **stress test**: 5000 random allocate/free operations over 200 slots, driven by a tiny linear congruential generator so that runs are reproducible. Then free everything. The final dump showing one free block and a correct total demonstrates that splitting and coalescing never lose or double-count memory.
- **L116** The earlier pointers were valid. (In a real allocator test you would also run with ASan, but ASan cannot see inside a custom allocator unless it is annotated.)
:::
