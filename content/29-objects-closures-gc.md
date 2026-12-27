---
title: "Objects, Closures and Garbage Collection in C"
part: Part VI · Going Further
focus: ★ Optional, and fun
time: 8 h
summary: How other languages work inside, built by hand in C — objects with a table of methods, functions that remember variables, a mark-and-sweep garbage collector, and reference counting with its famous weakness. Project — a tiny list language's memory with a collector that frees cycles.
---

Python, Java and JavaScript offer objects, closures and automatic memory. Their implementations are often written in C or C++. Build each of the three once, and they stop being magic.

## 29.1 Objects and methods

An object is data plus the functions that belong to it. In C, that's a struct with a pointer to a table of function pointers, the **vtable**. All objects of one class share one table. A "subclass" puts the parent struct **first**, so that a pointer to the child is also a valid pointer to the parent.

```c
#include <stdio.h>

typedef struct Shape Shape;
typedef struct { const char *name; double (*area)(const Shape *); } Class;
struct Shape { const Class *cls; };                       /* the base: only the class pointer */

typedef struct { Shape base; double r; } Circle;          /* base first */
typedef struct { Shape base; double w, h; } Rect;

static double circle_area(const Shape *s) { const Circle *c = (const Circle *)s; return 3.14159265 * c->r * c->r; }
static double rect_area(const Shape *s)   { const Rect *r = (const Rect *)s; return r->w * r->h; }
static const Class CIRCLE = {"circle", circle_area}, RECT = {"rect", rect_area};

int main(void) {
    Circle c = {{&CIRCLE}, 1.0};
    Rect r = {{&RECT}, 2.0, 3.5};
    const Shape *all[] = {&c.base, &r.base};
    for (int i = 0; i < 2; i++)                           /* no switch, no if: the object knows */
        printf("%-6s %.3f\n", all[i]->cls->name, all[i]->cls->area(all[i]));
    return 0;
}
```

To add a triangle you write one function and one table. The loop doesn't change. This is how the Linux kernel handles file systems: `read` calls whatever function the file's table holds.

:::quiz single
Why must `base` be the *first* member of `Circle`?
- [ ] The compiler sorts members by name
- [x] C guarantees that a pointer to a struct also points to its first member, so the conversion between `Circle *` and `Shape *` is valid
- [ ] Otherwise the vtable would be copied
- [ ] It is only a matter of style
> If `base` came second, the address would have to be shifted at each conversion.
:::

:::exercise Animals with a default method
`Animal` objects have a class with `name`, `speak` and `parent`. Write `const char *say(const Animal *a)`: call the class's `speak`; if it is NULL, look in the parent class, and so on; return `"..."` if no class has one. That is inheritance.
```c starter
#include <stddef.h>
typedef struct Animal Animal;
typedef struct AClass { const char *name; const char *(*speak)(const Animal *); const struct AClass *parent; } AClass;
struct Animal { const AClass *cls; const char *pet_name; };

const char *say(const Animal *a) {
    return a->cls->speak ? a->cls->speak(a) : "...";
}
```
```c solution
#include <stddef.h>
typedef struct Animal Animal;
typedef struct AClass { const char *name; const char *(*speak)(const Animal *); const struct AClass *parent; } AClass;
struct Animal { const AClass *cls; const char *pet_name; };

const char *say(const Animal *a) {
    for (const AClass *c = a->cls; c; c = c->parent)
        if (c->speak) return c->speak(a);
    return "...";
}
```
```c tests
static const char *woof(const Animal *a) { (void)a; return "woof"; }
static const char *own(const Animal *a) { return a->pet_name; }
int main(void) {
    AClass thing = {"thing", NULL, NULL}, dog = {"dog", woof, &thing}, puppy = {"puppy", NULL, &dog}, parrot = {"parrot", own, &thing};
    Animal a = {&dog, "Rex"}, b = {&puppy, "Bo"}, c = {&parrot, "Polly"}, d = {&thing, "x"};
    CHECK_STR(say(&a), "woof");
    CHECK_STR(say(&b), "woof");
    CHECK_STR(say(&c), "Polly");
    CHECK_STR(say(&d), "...");
    return CM_DONE();
}
```
- **L7** Start at the object's own class and climb.
- **L8** The first class that has the method wins, so a child overrides its parent. The method receives the *object*, which may belong to a deeper class.
- **L9** Nobody in the chain knows how to speak.
:::

## 29.2 Closures: functions that remember

A C function pointer is only an address. A **closure** is a function together with the variables it uses from its surroundings, its **environment**. In C you carry the environment yourself. That is what the `void *ctx` parameter in many libraries is for.

```c
#include <stdio.h>
#include <stdlib.h>

typedef struct { int (*fn)(void *env, int x); void *env; } Closure;
static int call(Closure c, int x) { return c.fn(c.env, x); }

typedef struct { int amount; } AdderEnv;
static int adder_fn(void *env, int x) { return x + ((AdderEnv *)env)->amount; }
static Closure make_adder(int amount) {
    AdderEnv *e = malloc(sizeof *e);                 /* must outlive this function: heap, not stack */
    if (!e) exit(1);
    e->amount = amount;
    return (Closure){adder_fn, e};
}

typedef struct { int total; } CountEnv;
static int count_fn(void *env, int x) { return ((CountEnv *)env)->total += x; }

int main(void) {
    Closure add5 = make_adder(5), add100 = make_adder(100);
    printf("%d %d\n", call(add5, 1), call(add100, 1));   /* one function, two environments */
    CountEnv ce = {0};
    Closure count = {count_fn, &ce};
    call(count, 10);
    printf("%d\n", call(count, 32));                     /* state survives between the calls */
    free(add5.env);
    free(add100.env);
    return 0;
}
```

The comment in `make_adder` is the heart of the matter. In languages with closures, a local variable can live longer than its function. So it can't stay on the stack, and somebody must find out when it is no longer needed. Usually that somebody is a garbage collector.

:::quiz single
`qsort` takes a comparison function but no `ctx`. What follows?
- [x] A comparison that depends on a run-time setting needs a global variable
- [ ] `qsort` can't sort structs
- [ ] The comparison function may not call others
- [ ] Nothing, since functions can see the caller's local variables
> That's why many systems offer a variant such as `qsort_r` with an extra argument. When you design an interface with a callback, always add the context.
:::

## 29.3 Mark and sweep

A **garbage collector** answers one question: which blocks can the program still reach? It starts at the **roots** (global and local variables) and follows every pointer, marking what it finds. Then it walks over *all* blocks and frees the unmarked ones.

```c
#include <stdio.h>
#include <stdlib.h>

typedef struct Obj { struct Obj *a, *b; struct Obj *all; int marked; } Obj;
static Obj *heap_list;                                /* every object, through the 'all' links */
static int live;

static Obj *new_obj(Obj *a, Obj *b) {
    Obj *o = malloc(sizeof *o);
    if (!o) exit(1);
    *o = (Obj){a, b, heap_list, 0};
    heap_list = o;
    live++;
    return o;
}
static void mark(Obj *o) {
    if (!o || o->marked) return;                      /* 'marked' also stops us in a cycle */
    o->marked = 1;
    mark(o->a);
    mark(o->b);
}
static void collect(Obj **roots, int n) {
    for (int i = 0; i < n; i++) mark(roots[i]);
    for (Obj **p = &heap_list; *p;) {
        Obj *o = *p;
        if (o->marked) { o->marked = 0; p = &o->all; }
        else { *p = o->all; free(o); live--; }
    }
}

int main(void) {
    Obj *root = new_obj(new_obj(NULL, NULL), NULL);   /* 2 objects we can reach */
    Obj *x = new_obj(NULL, NULL), *y = new_obj(x, NULL);
    x->a = y;                                         /* x and y point at each other */
    x = y = NULL;                                     /* now nobody else knows them */
    printf("before: %d objects\n", live);
    collect(&root, 1);
    printf("after:  %d objects\n", live);
    collect(NULL, 0);                                 /* no roots: everything goes */
    printf("end:    %d objects\n", live);
    return 0;
}
```

The loop with `Obj **p` is the pointer-to-pointer idiom from 14.3. A real collector also has to find the roots on the stack, avoid deep recursion in `mark`, and decide when to run. A common rule: collect when the heap has doubled since the last time.

:::quiz multi
Which statements about mark and sweep are true?
- [x] It frees groups of objects that only point at each other
- [x] The marking work grows with the number of *reachable* objects
- [ ] It frees an object at the moment its last reference disappears
- [x] The program must be able to list its roots
> Garbage waits until the next collection. That's the reason for the pauses such languages are known for, and for the clever methods that shorten them.
:::

## 29.4 Reference counting

The other method keeps a counter in each object: how many pointers lead here? Copying a pointer adds one, dropping one subtracts one, and at zero the object is freed at once. It is simple, it works without a list of roots, and there are no pauses.

```c
#include <stdio.h>
#include <stdlib.h>

typedef struct Node { int refs; struct Node *next; } Node;
static int live;

static Node *retain(Node *n) { if (n) n->refs++; return n; }
static void release(Node *n) {
    while (n && --n->refs == 0) {                     /* a loop, so that long lists don't fill the stack */
        Node *next = n->next;
        free(n);
        live--;
        n = next;
    }
}
static Node *cons(Node *next) {                       /* takes its own reference to next */
    Node *n = malloc(sizeof *n);
    if (!n) exit(1);
    *n = (Node){1, retain(next)};
    live++;
    return n;
}

int main(void) {
    Node *tail = cons(NULL);
    Node *a = cons(tail), *b = cons(tail);            /* two lists share one tail */
    release(tail);
    printf("%d live, the tail has %d references\n", live, tail->refs);
    release(a);
    printf("%d live\n", live);
    release(b);
    printf("%d live\n", live);
    return 0;
}
```

Its weakness is the **cycle**: two objects that point at each other keep each other's count at one for ever. Python counts references and adds a separate collector for cycles. C++ and Rust leave it to you to break cycles with *weak* references.

| | Mark and sweep | Reference counting |
|---|---|---|
| frees cycles | yes | no |
| frees at once | no | yes |
| cost | in bursts | a little at each pointer copy |
| needs | the roots | discipline: one `retain`, one `release` |

:::exercise Replace a reference safely
Write `void set_ref(Obj **field, Obj *value)`: make `*field` refer to `value` and keep the counts right. Either pointer may be NULL, and `value` may already be what `*field` refers to. The functions `retain` and `release` are given.
```c starter
#include <stdlib.h>
typedef struct { int refs; } Obj;
static int freed;
static void retain(Obj *o)  { if (o) o->refs++; }
static void release(Obj *o) { if (o && --o->refs == 0) { free(o); freed++; } }

void set_ref(Obj **field, Obj *value) {
    release(*field);
    *field = value;
    (void)retain;
}
```
```c solution
#include <stdlib.h>
typedef struct { int refs; } Obj;
static int freed;
static void retain(Obj *o)  { if (o) o->refs++; }
static void release(Obj *o) { if (o && --o->refs == 0) { free(o); freed++; } }

void set_ref(Obj **field, Obj *value) {
    retain(value);
    release(*field);
    *field = value;
}
```
```c tests
static Obj *mk(void) { Obj *o = malloc(sizeof *o); if (!o) exit(1); o->refs = 1; return o; }
int main(void) {
    Obj *a = mk(), *b = mk(), *f = NULL;
    set_ref(&f, a);
    CHECK_INT(a->refs, 2);
    set_ref(&f, b);
    CHECK_INT(a->refs, 1); CHECK_INT(b->refs, 2);
    release(b);
    CHECK_INT(b->refs, 1);
    set_ref(&f, f);
    CHECK_INT(freed, 0);
    CHECK_INT(f->refs, 1);
    set_ref(&f, NULL);
    CHECK_INT(freed, 1);
    CHECK(f == NULL);
    release(a);
    CHECK_INT(freed, 2);
    return CM_DONE();
}
```
- **L8** Retain first. If `value` is the object already in the field with a count of 1, releasing first would free it.
- **L9–L10** Then drop the old reference and store the new one.
:::

## Module project: memory for a small language

:::exercise A collector with a shadow stack
Objects are pairs: a number `val` and two references. The language keeps its local variables in an array `vm->stack`, so the collector knows the roots. Implement `Obj *vm_new(VM *vm, int val, Obj *a, Obj *b)`: when `vm->count` has reached `vm->limit`, collect first, with `a` and `b` as extra roots, then set the limit to twice the number of survivors (at least 8). Implement `void vm_collect(VM *vm)` too. Marking must work for a list of 100 000 objects linked through `b`.
```c starter
#include <stdlib.h>

typedef struct Obj { int val, marked; struct Obj *a, *b, *all; } Obj;
typedef struct { Obj *stack[256]; int sp; Obj *objects; int count, limit; } VM;

void vm_collect(VM *vm) { (void)vm; }

Obj *vm_new(VM *vm, int val, Obj *a, Obj *b) {
    Obj *o = malloc(sizeof *o);
    if (!o) exit(1);
    *o = (Obj){val, 0, a, b, vm->objects};
    vm->objects = o;
    vm->count++;
    return o;
}
```
```c solution
#include <stdlib.h>

typedef struct Obj { int val, marked; struct Obj *a, *b, *all; } Obj;
typedef struct { Obj *stack[256]; int sp; Obj *objects; int count, limit; } VM;

static void mark(Obj *o) {
    while (o && !o->marked) {
        o->marked = 1;
        mark(o->a);
        o = o->b;
    }
}

static void sweep(VM *vm) {
    for (Obj **p = &vm->objects; *p;) {
        Obj *o = *p;
        if (o->marked) { o->marked = 0; p = &o->all; }
        else { *p = o->all; free(o); vm->count--; }
    }
}

void vm_collect(VM *vm) {
    for (int i = 0; i < vm->sp; i++) mark(vm->stack[i]);
    sweep(vm);
}

Obj *vm_new(VM *vm, int val, Obj *a, Obj *b) {
    if (vm->count >= vm->limit) {
        mark(a);
        mark(b);
        vm_collect(vm);
        vm->limit = vm->count * 2 < 8 ? 8 : vm->count * 2;
    }
    Obj *o = malloc(sizeof *o);
    if (!o) exit(1);
    *o = (Obj){val, 0, a, b, vm->objects};
    vm->objects = o;
    vm->count++;
    return o;
}
```
```c tests
int main(void) {
    static VM vm = {.limit = 8};
    for (int i = 0; i < 1000; i++) vm_new(&vm, i, NULL, NULL);
    CHECK(vm.count <= 8);
    Obj *x = vm_new(&vm, 1, NULL, NULL);
    Obj *y = vm_new(&vm, 2, x, NULL);
    x->a = y;
    vm.stack[vm.sp++] = y;
    vm_collect(&vm);
    CHECK_INT(vm.count, 2);
    CHECK_INT(y->a->val, 1);
    vm.sp = 0;
    vm_collect(&vm);
    CHECK_INT(vm.count, 0);
    Obj *list = NULL;
    for (int i = 0; i < 100000; i++) list = vm_new(&vm, i, NULL, list);
    vm.stack[vm.sp++] = list;
    vm_collect(&vm);
    CHECK_INT(vm.count, 100000);
    vm.sp = 0;
    vm_collect(&vm);
    CHECK_INT(vm.count, 0);
    CHECK(vm.objects == NULL);
    return CM_DONE();
}
```
- **L6–L12** Recursion for `a`, a loop for `b`. A long list through `b` costs no stack. A long chain through `a` still would; real collectors keep their own work list.
- **L14–L20** Free what isn't marked, and clear the marks for the next round.
- **L22–L25** The roots are the language's local variables.
- **L29–L30** `a` and `b` are about to be used but may not be on the stack yet. Forgetting such values is the classic bug of collectors: it strikes only when a collection happens at the wrong moment.
- **L32** Doubling keeps the total cost of all collections proportional to the memory allocated.
:::
