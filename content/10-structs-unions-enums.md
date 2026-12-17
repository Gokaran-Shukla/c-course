---
title: Structs, Unions and Enums: Building Your Own Types
part: Part II · Memory and Pointers
focus: ★★★ Core
time: 9 h
summary: Defining and initialising structs; the . and -> operators; copying structs vs passing pointers; memory layout, alignment and padding, and how to minimise it; typedef, nested structs and arrays of structs; enums for named constants and state machines; unions and tagged unions; bit-fields and flexible array members. Project: a dynamic JSON-like value type built from a tagged union.
---

A `struct` groups values of different types under one name, such as a point's x and y, or an employee's id, name and salary. Structs are how C models data. Every data structure in Modules 14–15, from linked-list nodes to hash-table entries, is a struct. This module also explains **padding**: why `sizeof` a struct is often bigger than the sum of its parts.

## 10.1 Defining and using structs

```c
#include <stdio.h>

struct point {
    double x;
    double y;
};

struct rect {
    struct point min;          /* structs nest */
    struct point max;
};

double rect_area(struct rect r) {              /* passed by value: a copy */
    return (r.max.x - r.min.x) * (r.max.y - r.min.y);
}

void rect_move(struct rect *r, double dx, double dy) {   /* by pointer: modifies the caller's */
    r->min.x += dx;            /* r->min is shorthand for (*r).min */
    r->min.y += dy;
    r->max.x += dx;
    r->max.y += dy;
}

int main(void) {
    struct point p = {3.0, 4.0};
    struct point q = {.y = 1.5, .x = -2.0};           /* designated initialisers, any order */
    struct rect r = {{0, 0}, {4, 2}};
    struct point copy = p;                            /* assignment copies every member */
    copy.x = 100;
    printf("p=(%g,%g) q=(%g,%g) copy.x=%g\n", p.x, p.y, q.x, q.y, copy.x);
    printf("area=%g\n", rect_area(r));
    rect_move(&r, 1, 1);
    printf("moved: min=(%g,%g) max=(%g,%g)\n", r.min.x, r.min.y, r.max.x, r.max.y);
    return 0;
}
```

:::mem Struct assignment copies; a struct pointer refers
```c
struct point { double x, y; };

int main(void) {
    struct point p = {3.0, 4.0};
    struct point copy = p;
    struct point *pp = &p;
    copy.x = 100;
    pp->y = -1;
    return 0;
}
```
@ 4 | p is one object with two members, stored contiguously in main's frame
stack main
  p : struct point = x=3.0 | y=4.0 *
@ 5 | assignment copies every member into a separate object
stack main
  p : struct point = x=3.0 | y=4.0
  copy : struct point = x=3.0 | y=4.0 *
@ 6 | a pointer to the struct
stack main
  p : struct point = x=3.0 | y=4.0
  copy : struct point = x=3.0 | y=4.0
  pp : struct point* -> main.p *
@ 7 | changing the copy leaves p alone
stack main
  p : struct point = x=3.0 | y=4.0
  copy : struct point = x=100.0 | y=4.0 *
  pp : struct point* -> main.p
@ 8 | pp->y writes into p through the pointer
stack main
  p : struct point = x=3.0 | y=-1.0 *
  copy : struct point = x=100.0 | y=4.0
  pp : struct point* -> main.p
:::

- `.` accesses a member of a struct **value**. `->` accesses a member through a **pointer** (`p->x` means `(*p).x`).
- Structs can be assigned, passed and returned **by value**, which copies all the bytes. Arrays inside a struct are copied too.
- Structs **cannot** be compared with `==`. Compare them member by member. (Don't use `memcmp`, because padding bytes may differ.)
- Pass large structs by **pointer** (`const struct big *` for read-only access) to avoid copying.

:::quiz single
Given `struct point *pp = &p;`, which expression reads the `x` member?
- [ ] `*pp.x`
- [x] `pp->x`
- [ ] `pp.x`
- [ ] `&pp->x`
> `*pp.x` parses as `*(pp.x)` because `.` binds tighter than `*`. That's why `->` exists. `(*pp).x` also works.
:::

:::quiz multi
Which operations are allowed on `struct point a, b;`?
- [x] `a = b;`
- [ ] `if (a == b)`
- [x] Passing `a` to a function by value
- [x] Returning a `struct point` from a function
> Equality must be checked member by member: `a.x == b.x && a.y == b.y`.
:::

:::exercise Normalise a rectangle
A rectangle given by two corners may have them in any order. Write `void rect_normalize(struct rect *r)` so that afterwards `r->min.x <= r->max.x` and `r->min.y <= r->max.y` (swap coordinates where needed). Also write `int rect_contains(const struct rect *r, struct point p)`, which returns 1 if `p` lies inside or on the border of a normalised rectangle.
```c starter
struct point { double x, y; };
struct rect { struct point min, max; };

void rect_normalize(struct rect *r) {
}

int rect_contains(const struct rect *r, struct point p) {
    return 0;
}
```
```c solution
struct point { double x, y; };
struct rect { struct point min, max; };

static void swap_d(double *a, double *b) {
    double t = *a;
    *a = *b;
    *b = t;
}

void rect_normalize(struct rect *r) {
    if (r->min.x > r->max.x)
        swap_d(&r->min.x, &r->max.x);
    if (r->min.y > r->max.y)
        swap_d(&r->min.y, &r->max.y);
}

int rect_contains(const struct rect *r, struct point p) {
    return p.x >= r->min.x && p.x <= r->max.x &&
           p.y >= r->min.y && p.y <= r->max.y;
}
```
```c tests
int main(void) {
    struct rect r = {{5, -1}, {1, 3}};
    rect_normalize(&r);
    CHECK_DBL(r.min.x, 1, 0);  CHECK_DBL(r.max.x, 5, 0);
    CHECK_DBL(r.min.y, -1, 0); CHECK_DBL(r.max.y, 3, 0);
    CHECK_INT(rect_contains(&r, (struct point){2, 0}), 1);
    CHECK_INT(rect_contains(&r, (struct point){5, 3}), 1);
    CHECK_INT(rect_contains(&r, (struct point){0, 0}), 0);
    CHECK_INT(rect_contains(&r, (struct point){2, 3.5}), 0);
    return CM_DONE();
}
```
- **L1–L2** The types. `struct point min, max;` declares two members of the same type.
- **L4–L8** A helper to swap two doubles through pointers.
- **L11–L12** `&r->min.x` is the address of a member of the struct that `r` points to. `->` and `.` bind tighter than `&`, so it means `&((r->min).x)`.
- **L13–L14** The same for y.
- **L17** The rectangle is passed as a `const` pointer (read-only, no copy). The point is small (16 bytes), so passing it by value is fine.
- **L18–L19** Inside means within both ranges, borders included. The tests use **compound literals** `(struct point){2, 0}`: unnamed temporary structs, a C99 feature.
:::

## 10.2 Memory layout: alignment and padding

CPUs read memory most efficiently when an object of size *n* sits at an address that is a multiple of *n* (its **alignment**). To keep each member aligned, the compiler inserts invisible **padding** bytes between members, and at the end, so that arrays of the struct stay aligned too.

:::layout struct A
char c;
int i;
char d;
double x;
short s;
:::

Rearranging the same members from largest to smallest alignment removes most of the padding:

:::layout struct B
double x;
int i;
short s;
char c;
char d;
:::

The rules, on x86-64:

1. Each member is placed at the next offset that is a multiple of its alignment (char 1, short 2, int and float 4, double, long and pointers 8).
2. The struct's alignment is the largest alignment of its members.
3. The total size is rounded up to a multiple of the struct's alignment (tail padding).

Try it yourself: change the field types, then press *Reorder*:

:::widget structpad fields=char,int,char,double,short
:::

```c
#include <stdio.h>
#include <stddef.h>

struct A { char c; int i; char d; double x; short s; };
struct B { double x; int i; short s; char c; char d; };

int main(void) {
    printf("sizeof(struct A) = %zu, sizeof(struct B) = %zu\n", sizeof(struct A), sizeof(struct B));
    printf("offsets in A: c=%zu i=%zu d=%zu x=%zu s=%zu\n",
           offsetof(struct A, c), offsetof(struct A, i), offsetof(struct A, d),
           offsetof(struct A, x), offsetof(struct A, s));
    struct A arr[2];
    printf("arr[1] starts %td bytes after arr[0]\n", (char *)&arr[1] - (char *)&arr[0]);
    return 0;
}
```

:::quiz single
What is `sizeof(struct { char a; double b; char c; })` on x86-64?
- [ ] 10
- [ ] 16
- [x] 24
- [ ] 17
> a at 0, 7 bytes of padding, b at 8–15, c at 16, then tail padding to a multiple of 8: 24 bytes. Put the double first and it shrinks to 16.
:::

:::quiz multi
Which statements are true?
- [x] Reordering members can reduce a struct's size
- [x] `offsetof(type, member)` gives a member's byte offset
- [ ] The compiler reorders members automatically to save space
- [x] Padding bytes have unspecified values, so `memcmp` on structs is unreliable
> C requires members to be stored in declaration order. Only the padding is up to the compiler.
:::

:::exercise Compute a struct layout
Write `size_t layout_size(const size_t *sizes, const size_t *aligns, int n)` that applies the three padding rules to `n` members (given in declaration order) and returns the total size. Also write `size_t align_up(size_t off, size_t a)`. The tests compare your result with the compiler's real `sizeof`.
```c starter
#include <stddef.h>

size_t align_up(size_t off, size_t a) {
    return off;
}

size_t layout_size(const size_t *sizes, const size_t *aligns, int n) {
    size_t total = 0;
    for (int i = 0; i < n; i++)
        total += sizes[i];
    return total;
}
```
```c solution
#include <stddef.h>

size_t align_up(size_t off, size_t a) {
    return (off + a - 1) / a * a;
}

size_t layout_size(const size_t *sizes, const size_t *aligns, int n) {
    size_t off = 0, max_align = 1;
    for (int i = 0; i < n; i++) {
        off = align_up(off, aligns[i]);
        off += sizes[i];
        if (aligns[i] > max_align)
            max_align = aligns[i];
    }
    return align_up(off, max_align);
}
```
```c tests
#include <stdalign.h>
struct A { char c; int i; char d; double x; short s; };
struct B { double x; int i; short s; char c; char d; };
struct C { char a, b, c; };
struct D { short s; char c; int *p; };
int main(void) {
    CHECK_UINT(align_up(5, 4), 8);  CHECK_UINT(align_up(8, 8), 8);  CHECK_UINT(align_up(0, 8), 0);
    size_t sa[] = {1, 4, 1, 8, 2}, aa[] = {1, 4, 1, 8, 2};
    CHECK_UINT(layout_size(sa, aa, 5), sizeof(struct A));
    size_t sb[] = {8, 4, 2, 1, 1}, ab[] = {8, 4, 2, 1, 1};
    CHECK_UINT(layout_size(sb, ab, 5), sizeof(struct B));
    size_t sc[] = {1, 1, 1}, ac[] = {1, 1, 1};
    CHECK_UINT(layout_size(sc, ac, 3), sizeof(struct C));
    size_t sd[] = {2, 1, sizeof(int *)}, ad[] = {2, 1, alignof(int *)};
    CHECK_UINT(layout_size(sd, ad, 3), sizeof(struct D));
    return CM_DONE();
}
```
- **L3–L5** Round `off` up to the next multiple of `a`: add `a − 1`, then truncate by dividing and multiplying. (When `a` is a power of two, `(off + a - 1) & ~(a - 1)` does the same with bit operations.)
- **L8** Start at offset 0. The struct's alignment is at least 1.
- **L9–L13** For each member, in order: move to an aligned offset (inserting padding), place the member, and track the largest alignment (rules 1 and 2).
- **L14** Tail padding, rule 3: round the total up to the struct's alignment so that consecutive array elements stay aligned. The tests use the C11 `alignof` operator from `<stdalign.h>`.
:::

## 10.3 typedef, arrays of structs and sorting records

`typedef` creates an alias name for a type: `typedef struct employee Employee;`, or in one step, `typedef struct { … } Employee;`. Arrays of structs are the C equivalent of a table of records:

```c
#include <stdio.h>
#include <string.h>

typedef struct {
    char name[20];
    int age;
    double salary;
} Employee;

static void print_all(const Employee *list, int n) {
    for (int i = 0; i < n; i++)
        printf("  %-8s %3d %9.2f\n", list[i].name, list[i].age, list[i].salary);
}

int main(void) {
    Employee staff[] = {
        {"Ada", 36, 98000.0},
        {"Linus", 29, 87000.5},
        {"Grace", 45, 120500.0},
        {"Dennis", 41, 99000.0},
    };
    int n = sizeof staff / sizeof staff[0];
    for (int i = 1; i < n; i++) {                       /* insertion sort by salary, descending */
        Employee key = staff[i];
        int j = i - 1;
        while (j >= 0 && staff[j].salary < key.salary) {
            staff[j + 1] = staff[j];
            j--;
        }
        staff[j + 1] = key;
    }
    printf("by salary:\n");
    print_all(staff, n);
    Employee *p = &staff[2];
    strcpy(p->name, "D. Ritchie");                       /* fits in name[20] */
    printf("renamed: %s\n", staff[2].name);
    return 0;
}
```

:::quiz single
With `typedef struct { int id; } Item; Item items[5]; Item *ip = items + 2;`, which expression refers to `items[2].id`?
- [x] `ip->id`
- [ ] `ip.id`
- [ ] `*ip->id`
- [ ] `items->id + 2`
> `ip` points to `items[2]`, so `ip->id` is its `id`. `items->id` is `items[0].id`.
:::

:::quiz multi
Which statements about `typedef` are true?
- [x] It creates an alias, not a new distinct type
- [x] `typedef struct node Node;` lets you write `Node` instead of `struct node`
- [ ] It allocates memory
- [x] It is useful for function-pointer types (Module 11)
> Some style guides (Linux kernel) avoid typedef for structs, to keep `struct` visible.
:::

:::exercise Find the oldest person
Write `int oldest(const struct person *people, int n)` that returns the index of the oldest person (on a tie, the first one), or −1 if `n == 0`. Also write `double average_age(const struct person *people, int n)` (0.0 for n == 0).
```c starter
struct person { char name[16]; int age; };

int oldest(const struct person *people, int n) {
    return 0;
}

double average_age(const struct person *people, int n) {
    return 0;
}
```
```c solution
struct person { char name[16]; int age; };

int oldest(const struct person *people, int n) {
    if (n <= 0)
        return -1;
    int best = 0;
    for (int i = 1; i < n; i++) {
        if (people[i].age > people[best].age)
            best = i;
    }
    return best;
}

double average_age(const struct person *people, int n) {
    if (n <= 0)
        return 0.0;
    long sum = 0;
    for (const struct person *p = people; p < people + n; p++)
        sum += p->age;
    return (double)sum / n;
}
```
```c tests
int main(void) {
    struct person ps[] = {{"Ann", 31}, {"Bob", 52}, {"Cy", 47}, {"Di", 52}};
    CHECK_INT(oldest(ps, 4), 1);
    CHECK_INT(oldest(ps, 1), 0);
    CHECK_INT(oldest(ps, 0), -1);
    CHECK_DBL(average_age(ps, 4), 45.5, 1e-12);
    CHECK_DBL(average_age(ps, 0), 0.0, 0);
    CHECK_STR(ps[oldest(ps + 2, 2) + 2].name, "Di");
    return CM_DONE();
}
```
- **L3–L6** No people, no answer. Otherwise start with index 0 as the oldest.
- **L7–L10** The extremum pattern on a struct member. Strict `>` keeps the **first** of equal ages.
- **L14–L19** Sum the ages with a struct pointer walking the array (`p->age`), using `long` to be safe, then divide in `double`.
:::

## 10.4 Enums

An `enum` defines named integer constants. It makes code self-documenting, and switch statements over enums get warnings for unhandled cases (`-Wswitch`):

```c
#include <stdio.h>

enum light { RED, GREEN, YELLOW };                   /* 0, 1, 2 */
enum http_status { OK = 200, NOT_FOUND = 404, SERVER_ERROR = 500 };

static enum light next(enum light l) {
    switch (l) {
    case RED:    return GREEN;
    case GREEN:  return YELLOW;
    case YELLOW: return RED;
    }
    return RED;                                      /* unreachable for valid input */
}

static const char *name(enum light l) {
    static const char *names[] = {"RED", "GREEN", "YELLOW"};   /* indexed by the enum value */
    return names[l];
}

int main(void) {
    enum light l = RED;
    for (int i = 0; i < 5; i++) {
        printf("%s -> ", name(l));
        l = next(l);
    }
    printf("%s\n", name(l));
    printf("NOT_FOUND = %d\n", NOT_FOUND);
    return 0;
}
```

In C, enum constants are plain `int`s: `int x = GREEN + 7;` compiles, and nothing stops you from storing 42 in an `enum light`. Enums are a naming tool, not a type-safety guarantee.

:::quiz single
In `enum color { RED, GREEN = 5, BLUE };`, what is the value of `BLUE`?
- [ ] 2
- [x] 6
- [ ] 5
- [ ] 0
> Each enumerator without an explicit value is the previous one plus 1.
:::

:::quiz multi
Which statements about C enums are true?
- [x] Enumerators are integer constants and can be used as `case` labels
- [x] `-Wswitch` warns when a switch on an enum misses an enumerator
- [ ] Assigning an out-of-range integer to an enum variable is a compile error
- [x] An enum value can index an array of names
> C enums are weakly typed. C++'s `enum class` adds strong typing.
:::

:::exercise A vending-machine state machine
Model a coin-operated turnstile. States: `LOCKED`, `UNLOCKED`. Events: `COIN`, `PUSH`. A coin unlocks it (a coin while unlocked is wasted), and a push while unlocked locks it again (a push while locked does nothing). Write `enum state step(enum state s, enum event e, int *wasted_coins)` that returns the next state and increments `*wasted_coins` when a coin is inserted while unlocked.
```c starter
enum state { LOCKED, UNLOCKED };
enum event { COIN, PUSH };

enum state step(enum state s, enum event e, int *wasted_coins) {
    return s;
}
```
```c solution
enum state { LOCKED, UNLOCKED };
enum event { COIN, PUSH };

enum state step(enum state s, enum event e, int *wasted_coins) {
    switch (s) {
    case LOCKED:
        return e == COIN ? UNLOCKED : LOCKED;
    case UNLOCKED:
        if (e == COIN) {
            (*wasted_coins)++;
            return UNLOCKED;
        }
        return LOCKED;
    }
    return LOCKED;
}
```
```c tests
int main(void) {
    int wasted = 0;
    enum state s = LOCKED;
    s = step(s, PUSH, &wasted);  CHECK_INT(s, LOCKED);
    s = step(s, COIN, &wasted);  CHECK_INT(s, UNLOCKED);
    s = step(s, COIN, &wasted);  CHECK_INT(s, UNLOCKED);  CHECK_INT(wasted, 1);
    s = step(s, PUSH, &wasted);  CHECK_INT(s, LOCKED);
    s = step(s, COIN, &wasted);  CHECK_INT(s, UNLOCKED);  CHECK_INT(wasted, 1);
    return CM_DONE();
}
```
- **L1–L2** Two enums: the states and the events (inputs).
- **L5** Switch on the current state. Each case decides the transition for each event.
- **L6–L7** Locked: a coin unlocks it, anything else leaves it locked.
- **L8–L13** Unlocked: a coin is wasted (counted through the out-parameter, with parentheses so that the `int` is incremented, not the pointer) and the state stays unlocked. A push locks it.
- **L15** Reached only with an invalid state value. It keeps the compiler happy and gives a safe default.
:::

## 10.5 Unions and tagged unions

A `union` is like a struct whose members all **share the same memory**: its size is that of its largest member, and only one member is meaningful at a time. Unions save memory when a value can be one of several types. Combined with an enum **tag** that records which member is active, they give you a **tagged union** (a variant or sum type):

```c
#include <stdio.h>
#include <stdint.h>

union bits {
    float f;
    uint32_t u;
    unsigned char bytes[4];
};

enum shape_kind { CIRCLE, RECT, TRIANGLE };

struct shape {
    enum shape_kind kind;              /* the tag: which union member is valid */
    union {
        struct { double r; } circle;
        struct { double w, h; } rect;
        struct { double a, b, c; } tri;
    } u;
};

int main(void) {
    union bits b;
    b.f = 1.0f;                         /* write one member… */
    printf("float 1.0 has bits 0x%08X, sizeof(union bits) = %zu\n", b.u, sizeof b);  /* …read another */
    struct shape s = {.kind = RECT, .u.rect = {3.0, 4.0}};
    printf("sizeof(struct shape) = %zu (tag + largest member)\n", sizeof s);
    if (s.kind == RECT)
        printf("rect %g x %g\n", s.u.rect.w, s.u.rect.h);
    return 0;
}
```

:::figure A union overlays its members on the same bytes; the struct shape adds a tag that says which overlay is valid
<svg class="dg" viewBox="0 0 640 170" width="640" role="img">
<text x="20" y="20" class="b mono">union bits (4 bytes)</text>
<rect class="boxa" x="20" y="30" width="240" height="26"/><text x="140" y="48" text-anchor="middle" class="mono sm">float f</text>
<rect class="boxg" x="20" y="58" width="240" height="26"/><text x="140" y="76" text-anchor="middle" class="mono sm">uint32_t u</text>
<rect class="boxw" x="20" y="86" width="60" height="26"/><rect class="boxw" x="80" y="86" width="60" height="26"/><rect class="boxw" x="140" y="86" width="60" height="26"/><rect class="boxw" x="200" y="86" width="60" height="26"/>
<text x="140" y="104" text-anchor="middle" class="mono sm">bytes[0..3]</text>
<text x="20" y="134" class="sm t-mut">the same 4 bytes, viewed three ways</text>
<text x="320" y="20" class="b mono">struct shape (32 bytes)</text>
<rect class="boxr" x="320" y="30" width="60" height="26"/><text x="350" y="48" text-anchor="middle" class="mono sm">kind</text>
<rect class="box" x="380" y="30" width="40" height="26" style="stroke-dasharray:3 2"/><text x="400" y="48" text-anchor="middle" class="sm t-mut">pad</text>
<rect class="boxa" x="420" y="30" width="80" height="26"/><text x="460" y="48" text-anchor="middle" class="mono sm">r</text>
<rect class="boxg" x="420" y="58" width="80" height="26"/><text x="460" y="76" text-anchor="middle" class="mono sm">w</text><rect class="boxg" x="500" y="58" width="80" height="26"/><text x="540" y="76" text-anchor="middle" class="mono sm">h</text>
<rect class="boxw" x="420" y="86" width="72" height="26"/><text x="456" y="104" text-anchor="middle" class="mono sm">a</text><rect class="boxw" x="492" y="86" width="72" height="26"/><text x="528" y="104" text-anchor="middle" class="mono sm">b</text><rect class="boxw" x="564" y="86" width="72" height="26"/><text x="600" y="104" text-anchor="middle" class="mono sm">c</text>
<text x="320" y="134" class="sm t-mut">kind == CIRCLE → read u.circle;  RECT → u.rect;  TRIANGLE → u.tri</text>
<text x="320" y="156" class="sm t-bad">reading the wrong member gives meaningless values</text>
</svg>
:::

:::quiz single
What is `sizeof(union { char c; double d; int i[3]; })` on x86-64?
- [ ] 21
- [x] 16
- [ ] 12
- [ ] 8
> The largest member is `int[3]` (12 bytes), rounded up to the union's alignment (8, because of the double): 16.
:::

:::quiz multi
Which statements about tagged unions are true?
- [x] The tag must be checked before reading a union member
- [x] They let one type hold "one of several" kinds of values compactly
- [ ] All the members can hold different values at the same time
- [x] Code that handles them typically switches on the tag
> Rust's `enum` and other languages' variants are built-in, checked tagged unions.
:::

:::exercise Area of any shape
Using the `struct shape` tagged union (circle radius `r`; rectangle `w`, `h`; triangle side lengths `a`, `b`, `c`), write `double shape_area(const struct shape *s)`. For triangles, use Heron's formula: with semi-perimeter p, area = √(p(p−a)(p−b)(p−c)). Return −1 for an unknown kind.
```c starter
enum shape_kind { CIRCLE, RECT, TRIANGLE };
struct shape {
    enum shape_kind kind;
    union { struct { double r; } circle; struct { double w, h; } rect; struct { double a, b, c; } tri; } u;
};

double shape_area(const struct shape *s) {
    return s->u.rect.w * s->u.rect.h;
}
```
```c solution
#include <math.h>
#define PI 3.14159265358979323846

enum shape_kind { CIRCLE, RECT, TRIANGLE };
struct shape {
    enum shape_kind kind;
    union { struct { double r; } circle; struct { double w, h; } rect; struct { double a, b, c; } tri; } u;
};

double shape_area(const struct shape *s) {
    switch (s->kind) {
    case CIRCLE:
        return PI * s->u.circle.r * s->u.circle.r;
    case RECT:
        return s->u.rect.w * s->u.rect.h;
    case TRIANGLE: {
        double a = s->u.tri.a, b = s->u.tri.b, c = s->u.tri.c;
        double p = (a + b + c) / 2.0;
        return sqrt(p * (p - a) * (p - b) * (p - c));
    }
    }
    return -1.0;
}
```
```c tests
int main(void) {
    struct shape c = {.kind = CIRCLE, .u.circle = {2.0}};
    struct shape r = {.kind = RECT, .u.rect = {3.0, 4.5}};
    struct shape t = {.kind = TRIANGLE, .u.tri = {3.0, 4.0, 5.0}};
    struct shape bad = {.kind = (enum shape_kind)9};
    CHECK_DBL(shape_area(&c), 12.566370614359172, 1e-9);
    CHECK_DBL(shape_area(&r), 13.5, 1e-12);
    CHECK_DBL(shape_area(&t), 6.0, 1e-12);
    CHECK_DBL(shape_area(&bad), -1.0, 0);
    return CM_DONE();
}
```
- **L1–L2** `<math.h>` provides `sqrt`. `M_PI` is a POSIX extension that strict `-std=c17` hides, so we define π ourselves.
- **L11** Dispatch on the tag. This is the only safe way to read a tagged union.
- **L12–L13** Circle: πr².
- **L14–L15** Rectangle: w·h. The starter read `u.rect` for every kind, which gives garbage for circles and triangles.
- **L16–L20** Triangle: braces open a block so that local variables can be declared inside a `case`. Heron's formula uses only the side lengths.
- **L22** Unknown tag: an error value.
:::

## 10.6 Bit-fields and flexible array members

**Bit-fields** pack small integers into individual bits. They are handy for compact flags and hardware registers, but their exact layout is implementation-defined, so don't use them for file or network formats (use explicit shifts and masks, Module 03):

```c warn
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

struct flags {
    unsigned visible : 1;
    unsigned layer : 3;          /* 0..7 */
    unsigned colour : 4;         /* 0..15 */
};

struct message {
    size_t len;
    char text[];                 /* flexible array member: must be last; size decided at malloc time */
};

int main(void) {
    struct flags f = {1, 5, 12};
    printf("sizeof(struct flags) = %zu, layer = %u\n", sizeof f, f.layer);
    f.layer = 9;                 /* doesn't fit in 3 bits: truncated to 9 % 8 = 1 (GCC warns) */
    printf("layer after storing 9: %u\n", f.layer);

    const char *s = "flexible!";
    struct message *m = malloc(sizeof *m + strlen(s) + 1);  /* header + exactly enough characters */
    if (!m) return 1;
    m->len = strlen(s);
    memcpy(m->text, s, m->len + 1);
    printf("message (%zu chars): %s; sizeof(struct message) = %zu\n", m->len, m->text, sizeof *m);
    free(m);
    return 0;
}
```

A **flexible array member** (C99) is an array of unspecified size at the end of a struct. You allocate the header and the data in **one** `malloc`: one allocation instead of two, one `free`, and the data sits right after the header in memory, which is good for the cache.

:::quiz single
Why must a flexible array member be the last member of a struct?
- [ ] Because of padding rules
- [x] Because its size is only known at allocation time; anything after it would have an unknown offset
- [ ] Because `malloc` requires it
- [ ] It doesn't have to be
> The data simply continues past the end of the fixed part, in the same allocation.
:::

:::quiz multi
Which statements are true?
- [x] `sizeof` a struct with a flexible array member doesn't count the array's elements
- [x] Bit-field layout (bit order, padding) is implementation-defined
- [ ] You can take the address of a bit-field member (`&f.layer`)
- [x] Bit-fields can save memory when packing many small flags
> Bit-fields aren't addressable, because they may not start on a byte boundary.
:::

:::exercise A length-prefixed string with a flexible array member
Write `struct lstr *lstr_new(const char *s)`, which allocates a `struct lstr { size_t len; char data[]; }` in **one** `malloc` holding a NUL-terminated copy of `s`, sets `len`, and returns it (NULL on failure). Also write `struct lstr *lstr_concat(const struct lstr *a, const struct lstr *b)`, which returns a new one containing a followed by b. The caller frees the results with plain `free`.
```c starter
#include <stdlib.h>

struct lstr { size_t len; char data[]; };

struct lstr *lstr_new(const char *s) {
    struct lstr *p = malloc(sizeof *p);
    return p;
}

struct lstr *lstr_concat(const struct lstr *a, const struct lstr *b) {
    return NULL;
}
```
```c solution
#include <stdlib.h>
#include <string.h>

struct lstr { size_t len; char data[]; };

static struct lstr *lstr_alloc(size_t len) {
    struct lstr *p = malloc(sizeof *p + len + 1);
    if (p != NULL) {
        p->len = len;
        p->data[len] = '\0';
    }
    return p;
}

struct lstr *lstr_new(const char *s) {
    size_t n = strlen(s);
    struct lstr *p = lstr_alloc(n);
    if (p != NULL)
        memcpy(p->data, s, n);
    return p;
}

struct lstr *lstr_concat(const struct lstr *a, const struct lstr *b) {
    struct lstr *p = lstr_alloc(a->len + b->len);
    if (p != NULL) {
        memcpy(p->data, a->data, a->len);
        memcpy(p->data + a->len, b->data, b->len);
    }
    return p;
}
```
```c tests
int main(void) {
    struct lstr *a = lstr_new("flexible ");
    struct lstr *b = lstr_new("arrays");
    CHECK_UINT(a->len, 9);
    CHECK_STR(b->data, "arrays");
    struct lstr *c = lstr_concat(a, b);
    CHECK_UINT(c->len, 15);
    CHECK_STR(c->data, "flexible arrays");
    struct lstr *e = lstr_new("");
    CHECK_UINT(e->len, 0);  CHECK_STR(e->data, "");
    free(a); free(b); free(c); free(e);
    return CM_DONE();
}
```
- **L4** The header (`len`) is followed directly by the character data.
- **L6–L13** A shared helper allocates the header plus `len` characters plus the terminator in **one** block, records the length and pre-places the NUL. The starter allocated only the header, so writing into `data` overflowed the block.
- **L15–L21** `lstr_new` measures, allocates, then copies exactly `n` characters (the terminator is already in place).
- **L23–L30** `lstr_concat` allocates once for the combined length and copies both parts back to back. Knowing the lengths avoids any scanning.
:::

## Module project: a dynamic value type (mini JSON)

**Goal.** Implement a `Value` that can be null, a boolean, a number, a string or an **array of Values**: a recursive tagged union. Provide constructors, `array_push` (a growable array), `value_print` (outputs JSON) and `value_free` (recursively frees everything). Build the document `{"answer": 42}`-style data as nested arrays, print it, and free it with zero leaks.

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef enum { V_NULL, V_BOOL, V_NUM, V_STR, V_ARRAY } Kind;

typedef struct Value Value;
struct Value {
    Kind kind;
    union {
        int boolean;
        double number;
        char *string;
        struct { Value **items; size_t len, cap; } array;
    } as;
};

static Value *value_new(Kind k) {
    Value *v = calloc(1, sizeof *v);
    if (v) v->kind = k;
    return v;
}

static Value *v_null(void) { return value_new(V_NULL); }

static Value *v_bool(int b) {
    Value *v = value_new(V_BOOL);
    if (v) v->as.boolean = !!b;
    return v;
}

static Value *v_num(double d) {
    Value *v = value_new(V_NUM);
    if (v) v->as.number = d;
    return v;
}

static Value *v_str(const char *s) {
    Value *v = value_new(V_STR);
    if (!v) return NULL;
    size_t n = strlen(s) + 1;
    v->as.string = malloc(n);
    if (!v->as.string) { free(v); return NULL; }
    memcpy(v->as.string, s, n);
    return v;
}

static Value *v_array(void) { return value_new(V_ARRAY); }

static int array_push(Value *arr, Value *item) {
    if (!arr || arr->kind != V_ARRAY || !item) return 0;
    if (arr->as.array.len == arr->as.array.cap) {
        size_t nc = arr->as.array.cap ? arr->as.array.cap * 2 : 4;
        Value **tmp = realloc(arr->as.array.items, nc * sizeof *tmp);
        if (!tmp) return 0;
        arr->as.array.items = tmp;
        arr->as.array.cap = nc;
    }
    arr->as.array.items[arr->as.array.len++] = item;
    return 1;
}

static void value_print(const Value *v) {
    switch (v->kind) {
    case V_NULL: printf("null"); break;
    case V_BOOL: printf(v->as.boolean ? "true" : "false"); break;
    case V_NUM:  printf("%g", v->as.number); break;
    case V_STR:
        putchar('"');
        for (const char *p = v->as.string; *p; p++) {
            if (*p == '"' || *p == '\\') putchar('\\');
            putchar(*p);
        }
        putchar('"');
        break;
    case V_ARRAY:
        putchar('[');
        for (size_t i = 0; i < v->as.array.len; i++) {
            if (i) printf(", ");
            value_print(v->as.array.items[i]);
        }
        putchar(']');
        break;
    }
}

static void value_free(Value *v) {
    if (!v) return;
    if (v->kind == V_STR)
        free(v->as.string);
    else if (v->kind == V_ARRAY) {
        for (size_t i = 0; i < v->as.array.len; i++)
            value_free(v->as.array.items[i]);
        free(v->as.array.items);
    }
    free(v);
}

int main(void) {
    Value *doc = v_array();
    array_push(doc, v_str("C \"Mastery\""));
    array_push(doc, v_num(42));
    array_push(doc, v_bool(1));
    array_push(doc, v_null());
    Value *nested = v_array();
    for (int i = 1; i <= 5; i++)
        array_push(nested, v_num(i * 1.5));
    array_push(nested, v_array());
    array_push(doc, nested);
    value_print(doc);
    putchar('\n');
    printf("sizeof(Value) = %zu bytes\n", sizeof(Value));
    value_free(doc);
    return 0;
}
```
- **L5** The tag enum: which kind of value this is.
- **L7–L16** A **recursive** type. The forward `typedef struct Value Value;` lets the struct refer to itself (arrays hold `Value *` pointers). The union `as` holds exactly one payload. An array payload is itself a growable array of pointers (items, len, cap), the same pattern as Module 09's `push`.
- **L18–L22** One allocation helper. `calloc` zeroes the union, so an empty array starts with `items = NULL, len = cap = 0`.
- **L24–L46** Constructors for each kind. `!!b` normalises any truthy int to 1. The string constructor **owns a copy** of its text (the caller's buffer may disappear), and if the second allocation fails it frees the first, leaving no half-built objects.
- **L48** An empty array value.
- **L50–L61** `array_push`: validates its arguments, grows the item array by doubling (with a temporary, so failure loses nothing), then appends. The array takes **ownership** of `item`.
- **L63–L85** `value_print` switches on the tag. Strings are quoted with escaped `"` and `\`, as JSON requires. Arrays recurse into their items with comma separators. The recursion follows the data's nesting.
- **L87–L97** `value_free` releases in the right order: a string's buffer, an array's children (recursively), then the item array, and finally the node itself, which must come last because the other frees read its fields.
- **L100–L109** Build a nested document: a top-level array containing a string with quotes, a number, a boolean, null, and a nested array of numbers that itself ends with an empty array.
- **L110–L112** Print the JSON and the node size: a 4-byte tag, 4 bytes of padding and a 24-byte union (the array struct) make 32 bytes.
- **L113** One call frees the whole tree. Run it with sanitizers: no leaks.
:::
