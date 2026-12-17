---
title: The Preprocessor, Multi-File Programs and Build Tools
part: Part III · Building Real Programs
focus: ★★ Essential
time: 8 h
summary: How the preprocessor transforms source text; object-like and function-like macros and their pitfalls (precedence, double evaluation, do-while(0)); static inline functions as safer macros; stringification, token pasting and X-macros; conditional compilation, include guards and assert; splitting programs into headers and source files; linkage (extern/static) and the one-definition rule; opaque types for information hiding; Makefiles and libraries; variadic functions. Project: a reusable logging + ring-buffer library with a proper header/implementation split.
---

Real C programs are many files compiled separately and linked together. Before the compiler even sees each file, the **preprocessor** rewrites it: it pastes in headers, expands macros and selects code with `#if`. This module covers both: how to use (and not abuse) the preprocessor, and how to organise a program into modules with clean interfaces.

## 12.1 What the preprocessor does

The preprocessor is a **text substitution** pass that runs before compilation (Module 01, stage 1). Its directives start with `#`:

| Directive | Purpose |
|---|---|
| `#include <file>` / `"file"` | paste a file's contents (`<>` searches system paths, `""` searches the current directory first) |
| `#define NAME value` | object-like macro: replace NAME with value |
| `#define F(x) expr` | function-like macro, with textual parameter substitution |
| `#undef NAME` | forget a macro |
| `#if` / `#ifdef` / `#ifndef` / `#elif` / `#else` / `#endif` | conditional compilation |
| `#error "msg"`, `#pragma` | stop the build with a message; compiler-specific hints |

```c
#include <stdio.h>

#define BUFFER_SIZE 256
#define PI 3.14159265358979
#define GREETING "hello from the preprocessor"

int main(void) {
    char buf[BUFFER_SIZE];                    /* becomes char buf[256]; */
    snprintf(buf, sizeof buf, "%s, pi ~ %.5f", GREETING, PI);
    puts(buf);
    printf("compiled on %s at %s, line %d of %s\n", __DATE__, __TIME__, __LINE__, __FILE__);
    printf("this function is %s, C standard %ldL\n", __func__, (long)__STDC_VERSION__);
    return 0;
}
```

Macros are not variables: they have no type, no scope (a macro is visible from its `#define` to the end of the file) and no address. For constants, also consider **`enum { BUFFER_SIZE = 256 };`** (a real integer constant that shows up in debuggers) or **`static const double pi = 3.14159…;`** (typed).

:::quiz single
When are macros expanded?
- [ ] At run time, when the line executes
- [x] Before compilation, by textual substitution
- [ ] At link time
- [ ] When the program is loaded
> `gcc -E file.c` shows the source after preprocessing: no macros left, all headers inlined.
:::

:::quiz multi
Which statements about `#define SIZE 100` are true?
- [x] Every later occurrence of the token `SIZE` is replaced with `100`
- [ ] `&SIZE` is the address of the constant
- [x] It doesn't respect block scope
- [x] `enum { SIZE = 100 };` is a typed alternative for integer constants
> A macro has no address because it doesn't exist after preprocessing.
:::

:::exercise Array length and clamp macros
Define two macros: `ARRAY_LEN(a)`, the number of elements of a true array, and `CLAMP(x, lo, hi)`, which evaluates to x limited to [lo, hi]. Parenthesise every parameter use **and** the whole expansion, so that expressions like `CLAMP(v + 1, 0, 10) * 2` and `ARRAY_LEN(arr) - 1` work.
```c starter
#define ARRAY_LEN(a) sizeof a / sizeof a[0]
#define CLAMP(x, lo, hi) x < lo ? lo : x > hi ? hi : x
```
```c solution
#define ARRAY_LEN(a) (sizeof(a) / sizeof((a)[0]))
#define CLAMP(x, lo, hi) ((x) < (lo) ? (lo) : (x) > (hi) ? (hi) : (x))
```
```c tests
int main(void) {
    int arr[7];
    double ds[3];
    CHECK_INT(ARRAY_LEN(arr), 7);
    CHECK_INT(ARRAY_LEN(ds), 3);
    CHECK_INT(ARRAY_LEN(arr) - 1, 6);
    CHECK_INT(100 / ARRAY_LEN(arr), 14);
    int v = 12;
    CHECK_INT(CLAMP(v + 1, 0, 10) * 2, 20);
    CHECK_INT(CLAMP(-5, 0, 10), 0);
    CHECK_INT(CLAMP(3 & 1, 0, 10), 1);
    (void)arr; (void)ds;
    return CM_DONE();
}
```
- **L1** Without the outer parentheses, `100 / ARRAY_LEN(arr)` would expand to `100 / sizeof arr / sizeof arr[0]`, which divides twice. `(a)[0]` parenthesises the argument too, so that expressions are indexed as a whole.
- **L2** Every parameter is parenthesised (so `x` = `3 & 1` isn't split apart by the higher-precedence `<`), and so is the whole conditional expression (so `* 2` applies to the result, not to the last branch). The starter got `CLAMP(v + 1, 0, 10) * 2` wrong because the multiplication bound to the final `x`. Note that `x` appears several times in the expansion, so arguments with side effects would be evaluated more than once (§12.2).
:::

## 12.2 Function-like macros: the pitfalls

Macros substitute **text**, not values. Three classic traps:

```c
#include <stdio.h>

#define BAD_SQUARE(x) x * x
#define SQUARE(x) ((x) * (x))
#define MAX(a, b) ((a) > (b) ? (a) : (b))

static inline int max_int(int a, int b) { return a > b ? a : b; }   /* evaluates each argument once */

int main(void) {
    printf("BAD_SQUARE(1 + 2) = %d  (expands to 1 + 2 * 1 + 2)\n", BAD_SQUARE(1 + 2));
    printf("SQUARE(1 + 2)     = %d\n", SQUARE(1 + 2));
    int i = 5, j = 5;
    int m1 = MAX(i++, 3);            /* i++ is evaluated TWICE: once in the test, once in the result */
    int m2 = max_int(j++, 3);        /* the inline function evaluates j++ once */
    printf("MAX(i++, 3) = %d, i = %d   |   max_int(j++, 3) = %d, j = %d\n", m1, i, m2, j);
    return 0;
}
```

The third trap: a multi-statement macro used without braces in an `if`. The fix is the **`do { … } while (0)`** idiom, which turns the macro into a single statement that requires a semicolon:

```c
#include <stdio.h>

#define SWAP_BAD(a, b) int t = a; a = b; b = t
#define SWAP(T, a, b) do { T tmp_ = (a); (a) = (b); (b) = tmp_; } while (0)

int main(void) {
    int x = 1, y = 2;
    if (x < y)
        SWAP(int, x, y);             /* SWAP_BAD here would only put its first statement inside the if */
    else
        puts("already ordered");
    printf("x = %d, y = %d\n", x, y);
    return 0;
}
```

:::tip Prefer static inline functions
A `static inline` function gives type checking, evaluates each argument exactly once, can be stepped through in a debugger, and the compiler inlines it just as efficiently. Keep macros for what functions **can't** do: generic code over types (`SWAP(T, …)`, C11 `_Generic`), stringification, conditional compilation, and `__FILE__`/`__LINE__` capture.
:::

:::quiz single
`#define DOUBLE(x) x + x`. What is `3 * DOUBLE(2)`?
- [ ] 12
- [x] 8
- [ ] 10
- [ ] 6
> It expands to `3 * 2 + 2` = 8. With `((x) + (x))` it would be 12.
:::

:::quiz multi
Why use `do { ... } while (0)` for multi-statement macros?
- [x] It makes the macro a single statement, so it works as the body of an unbraced `if`
- [x] It requires a trailing semicolon like a normal statement, so `if (c) M(); else …` parses correctly
- [ ] It makes the macro run in a loop
- [ ] It prevents double evaluation of the arguments
> The loop runs exactly once. Double evaluation is a separate problem.
:::

:::exercise Generic swap and min macros
Define `SWAP(T, a, b)` as a statement macro (using `do … while (0)`) that swaps two lvalues of type `T`, and `MIN3(a, b, c)` returning the smallest of three values. MIN3 may use a helper macro `MIN2`. Every use of `SWAP` must behave as one statement inside an unbraced `if`/`else`.
```c starter
#define SWAP(T, a, b) T t = a; a = b; b = t
#define MIN3(a, b, c) a < b ? a : b
```
```c solution
#define SWAP(T, a, b) do { T swap_tmp_ = (a); (a) = (b); (b) = swap_tmp_; } while (0)
#define MIN2(a, b) ((a) < (b) ? (a) : (b))
#define MIN3(a, b, c) MIN2(MIN2(a, b), c)
```
```c tests
int main(void) {
    int x = 1, y = 2;
    double d = 3.5, e = -1.0;
    if (x < y)
        SWAP(int, x, y);
    else
        SWAP(int, x, x);
    CHECK_INT(x, 2);  CHECK_INT(y, 1);
    SWAP(double, d, e);
    CHECK_DBL(d, -1.0, 0);  CHECK_DBL(e, 3.5, 0);
    int arr[2] = {7, 9};
    SWAP(int, arr[0], arr[1]);
    CHECK(arr[0] == 9 && arr[1] == 7);
    CHECK_INT(MIN3(5, 2, 8), 2);
    CHECK_INT(MIN3(1, 2, 3) * 10, 10);
    CHECK_DBL(MIN3(2.5, 9.0, -0.5), -0.5, 0);
    return CM_DONE();
}
```
- **L1** The braces create a scope for the temporary (named with a trailing underscore to avoid clashing with the caller's variables). The `do … while (0)` wrapper makes the whole thing one statement, so the `if`/`else` in the test parses correctly. That is exactly what the starter's bare statements broke. Passing the type `T` makes it work for any type, which a function in C can't do without `void *`.
- **L2** A fully parenthesised two-way minimum.
- **L3** Macros may use other macros: `MIN3` expands to nested `MIN2`s. The arguments may be evaluated more than once, so don't pass expressions with side effects.
:::

## 12.3 Stringification, token pasting, X-macros and conditional compilation

Two preprocessor operators exist only inside macro definitions. `#x` turns an argument into a **string literal**, and `a ## b` **pastes** two tokens into one:

```c
#include <stdio.h>

#define SHOW(expr) printf("%-18s = %d\n", #expr, (expr))
#define MAKE_GETTER(field) static int get_##field(const struct cfg *c) { return c->field; }

struct cfg { int width; int height; };
MAKE_GETTER(width)                  /* defines get_width() */
MAKE_GETTER(height)                 /* defines get_height() */

/* X-macro: one list, expanded several ways */
#define COLOURS(X) X(RED, 0xFF0000) X(GREEN, 0x00FF00) X(BLUE, 0x0000FF)
#define AS_ENUM(name, rgb) name,
#define AS_STRING(name, rgb) #name,
#define AS_RGB(name, rgb) rgb,
enum colour { COLOURS(AS_ENUM) COLOUR_COUNT };
static const char *colour_names[] = { COLOURS(AS_STRING) };
static const int colour_rgb[] = { COLOURS(AS_RGB) };

int main(void) {
    struct cfg c = {640, 480};
    SHOW(get_width(&c) * get_height(&c));
    SHOW(2 + 3 * 4);
    for (int i = 0; i < COLOUR_COUNT; i++)
        printf("%-5s = #%06X\n", colour_names[i], colour_rgb[i]);
#ifdef NDEBUG
    puts("release build (assertions disabled)");
#else
    puts("debug build");
#endif
#if __STDC_VERSION__ >= 201112L
    puts("C11 or later");
#endif
    return 0;
}
```

**Conditional compilation** selects code at build time: platform differences (`#ifdef _WIN32`), debug-only checks, feature flags passed on the command line (`gcc -DUSE_FAST_PATH=1`). Remember the standard macro **`NDEBUG`**: when it is defined, `assert(cond)` from `<assert.h>` compiles to nothing. So never put side effects inside `assert`.

:::quiz single
Given `#define STR(x) #x`, what is `STR(a + b)`?
- [ ] The value of a + b
- [x] The string literal `"a + b"`
- [ ] A syntax error
- [ ] `"x"`
> Stringification turns the argument's tokens into a string literal.
:::

:::quiz multi
Which are typical uses of conditional compilation?
- [x] Including platform-specific headers (`#ifdef _WIN32`)
- [x] Enabling extra checks in debug builds only
- [x] Include guards in header files
- [ ] Choosing a branch based on user input at run time
> `#if` is decided at build time, so it cannot look at run-time values.
:::

:::exercise X-macro error codes
Using a single X-macro list `#define ERRORS(X) X(E_OK, "success") X(E_NOMEM, "out of memory") X(E_IO, "input/output error") X(E_PARSE, "parse error")`, generate an `enum error_code` (with a final `E_COUNT`) and write `const char *error_message(enum error_code e)` that returns the description, or `"unknown error"` for out-of-range values. Also write `const char *error_name(enum error_code e)` that returns the enumerator's **name** as a string (for example `"E_IO"`).
```c starter
enum error_code { E_OK, E_NOMEM, E_IO, E_PARSE, E_COUNT };

const char *error_message(enum error_code e) {
    return "success";
}

const char *error_name(enum error_code e) {
    return "E_OK";
}
```
```c solution
#define ERRORS(X) \
    X(E_OK, "success") \
    X(E_NOMEM, "out of memory") \
    X(E_IO, "input/output error") \
    X(E_PARSE, "parse error")

#define ERR_ENUM(name, msg) name,
#define ERR_MSG(name, msg) msg,
#define ERR_NAME(name, msg) #name,

enum error_code { ERRORS(ERR_ENUM) E_COUNT };

static const char *const messages[] = { ERRORS(ERR_MSG) };
static const char *const names[] = { ERRORS(ERR_NAME) };

const char *error_message(enum error_code e) {
    if ((int)e < 0 || e >= E_COUNT)
        return "unknown error";
    return messages[e];
}

const char *error_name(enum error_code e) {
    if ((int)e < 0 || e >= E_COUNT)
        return "unknown error";
    return names[e];
}
```
```c tests
int main(void) {
    CHECK_INT(E_COUNT, 4);
    CHECK_STR(error_message(E_OK), "success");
    CHECK_STR(error_message(E_IO), "input/output error");
    CHECK_STR(error_message(E_PARSE), "parse error");
    CHECK_STR(error_message((enum error_code)17), "unknown error");
    CHECK_STR(error_name(E_NOMEM), "E_NOMEM");
    CHECK_STR(error_name(E_PARSE), "E_PARSE");
    return CM_DONE();
}
```
- **L1–L5** The single source of truth. A backslash at the end of a line continues the macro definition onto the next line. Each entry calls whatever macro is passed in as `X`.
- **L7–L9** Three "views" of one entry: an enumerator followed by a comma, the message followed by a comma, and the stringified name.
- **L11** `ERRORS(ERR_ENUM)` expands to `E_OK, E_NOMEM, E_IO, E_PARSE,`, and appending `E_COUNT` automatically gives the number of entries.
- **L13–L14** Two parallel arrays generated from the same list, so they can never get out of sync with the enum when someone adds an error code. That is the whole point of X-macros.
- **L16–L26** Bounds-checked lookups. The cast to `int` makes the negative check meaningful (an enum's underlying type may be unsigned).
:::

## 12.4 Multi-file programs: headers, linkage and the one-definition rule

A module consists of an **interface** (`.h`: declarations of types, functions, constants) and an **implementation** (`.c`: definitions). Every `.c` file is compiled **separately** into an object file, and the linker combines them:

:::flow Separate compilation: each .c compiles alone against the headers; the linker resolves cross-file references
main.c + stack.h -> [cc -c] -> main.o
stack.c + stack.h -> [cc -c] -> stack.o
main.o + stack.o + libc -> [linker] -> app
:::

```c norun
/* ---- stack.h : the interface ---- */
#ifndef STACK_H                 /* include guard: safe to #include twice */
#define STACK_H

#include <stddef.h>

typedef struct stack stack;     /* OPAQUE type: users can't see or touch the fields */

stack *stack_new(size_t capacity);
void stack_free(stack *s);
int stack_push(stack *s, int value);       /* returns 0 if full */
int stack_pop(stack *s, int *out);         /* returns 0 if empty */
size_t stack_size(const stack *s);

#endif
```

```c norun
/* ---- stack.c : the implementation ---- */
#include <stdlib.h>
#include "stack.h"

struct stack {                  /* the full definition is private to this file */
    size_t len, cap;
    int *items;
};

static int is_full(const stack *s) {   /* static = internal linkage: invisible to other files */
    return s->len == s->cap;
}

stack *stack_new(size_t capacity) {
    stack *s = malloc(sizeof *s);
    if (!s) return NULL;
    s->items = malloc(capacity * sizeof *s->items);
    if (!s->items) { free(s); return NULL; }
    s->len = 0;
    s->cap = capacity;
    return s;
}
/* ... stack_free, stack_push, stack_pop, stack_size ... */
```

```c norun
/* ---- main.c : a client of the module ---- */
#include <stdio.h>
#include "stack.h"

int main(void) {
    stack *s = stack_new(8);
    stack_push(s, 42);
    /* s->len = 99;   <- compile error: struct stack is incomplete in this file */
    printf("%zu\n", stack_size(s));
    stack_free(s);
    return 0;
}
```

| Concept | Rule |
|---|---|
| **External linkage** (default for functions and file-scope variables) | the name is visible to the linker and shared across files |
| **`static`** at file scope | **internal linkage**: private to this `.c` file |
| **`extern int count;`** | a declaration: "defined in some other file" |
| **One-definition rule** | each function or global may be **declared** many times but **defined** exactly once in the whole program |
| **Include guards** / `#pragma once` | prevent double inclusion of a header within one translation unit |

:::warn Don't put definitions in headers
`int counter = 0;` in a header that two `.c` files include gives **two** definitions, and the link fails with `multiple definition of 'counter'`. Put `extern int counter;` in the header and the definition in exactly one `.c` file. (`static inline` functions and macros are fine in headers.)
:::

:::quiz single
What does a file-scope `static int helper(void)` in `util.c` mean?
- [ ] `helper` keeps its local variables between calls
- [x] `helper` has internal linkage: code in other `.c` files cannot call it by name
- [ ] `helper` runs before `main`
- [ ] `helper` is inlined
> `static` means two different things: on locals it means "static storage duration"; at file scope it means "internal linkage".
:::

:::quiz multi
A header `config.h` included by three `.c` files may safely contain…
- [x] `extern int verbosity;`
- [ ] `int verbosity = 1;`
- [x] `struct point { int x, y; };`
- [x] `static inline int clampi(int v, int lo, int hi) { ... }`
- [x] Function prototypes
> Type definitions, declarations, macros and `static inline` functions are fine. Variable and non-inline function *definitions* are not.
:::

:::exercise An opaque counter module
Implement this interface, keeping the struct definition private to your code (tests only use the functions): `typedef struct counter counter; counter *counter_new(const char *name); void counter_add(counter *c, long n); long counter_value(const counter *c); const char *counter_name(const counter *c); void counter_free(counter *c);`. Copy the name (the caller's string may not live long). `counter_add` must keep the value from going below 0 (clamp at 0).
```c starter
#include <stdlib.h>

typedef struct counter counter;
struct counter { const char *name; long value; };

counter *counter_new(const char *name) {
    counter *c = malloc(sizeof *c);
    c->name = name;
    return c;
}
void counter_add(counter *c, long n) { c->value += n; }
long counter_value(const counter *c) { return c->value; }
const char *counter_name(const counter *c) { return c->name; }
void counter_free(counter *c) { free(c); }
```
```c solution
#include <stdlib.h>
#include <string.h>

typedef struct counter counter;

struct counter {
    char *name;
    long value;
};

counter *counter_new(const char *name) {
    counter *c = malloc(sizeof *c);
    if (c == NULL)
        return NULL;
    size_t n = strlen(name) + 1;
    c->name = malloc(n);
    if (c->name == NULL) {
        free(c);
        return NULL;
    }
    memcpy(c->name, name, n);
    c->value = 0;
    return c;
}

void counter_add(counter *c, long n) {
    if (n < 0 && -n > c->value)
        c->value = 0;
    else
        c->value += n;
}

long counter_value(const counter *c) { return c->value; }

const char *counter_name(const counter *c) { return c->name; }

void counter_free(counter *c) {
    if (c == NULL)
        return;
    free(c->name);
    free(c);
}
```
```c tests
int main(void) {
    char name[16] = "requests";
    counter *c = counter_new(name);
    strcpy(name, "CHANGED");
    CHECK_STR(counter_name(c), "requests");
    CHECK_INT(counter_value(c), 0);
    counter_add(c, 5);
    counter_add(c, 7);
    CHECK_INT(counter_value(c), 12);
    counter_add(c, -20);
    CHECK_INT(counter_value(c), 0);
    counter_free(c);
    counter_free(NULL);
    return CM_DONE();
}
```
- **L4** The public part: users only ever see `counter *`. In a real project this line goes in `counter.h`, and L6–L9 stay in `counter.c`.
- **L6–L9** The private layout. Because callers can't see it, it can change (add fields, reorder them) without recompiling or breaking callers. That's encapsulation in C.
- **L11–L24** The constructor **copies** the name into memory it owns. The starter stored the caller's pointer, so when the caller later changed or freed that buffer, the counter's name changed too (the first test). The value starts at 0 (the starter left it uninitialised), and every failure path cleans up.
- **L26–L31** Clamp at 0 without overflowing: compare `-n` with the current value before subtracting.
- **L37–L42** The destructor frees the owned name, then the struct. Like `free`, it accepts NULL.
:::

## 12.5 Build tools, libraries and variadic functions

**Make** rebuilds only what changed, using the dependency rules you write:

```make
CC      = gcc
CFLAGS  = -std=c17 -Wall -Wextra -O2 -g
OBJS    = main.o stack.o logger.o

app: $(OBJS)
	$(CC) $(CFLAGS) -o $@ $(OBJS)       # $@ = target name

%.o: %.c
	$(CC) $(CFLAGS) -c $< -o $@          # $< = first prerequisite

main.o stack.o: stack.h
main.o logger.o: logger.h

clean:
	rm -f app $(OBJS)
.PHONY: clean
```

**Libraries:** `ar rcs libstack.a stack.o` creates a **static** library (copied into the executable at link time). `gcc -shared -fPIC -o libstack.so stack.c` creates a **shared** library (loaded at run time). Link with `-L<dir> -lstack`, and add `-I<dir>` to find headers.

**Variadic functions** (`printf` is one) take a variable number of arguments through `<stdarg.h>`:

```c
#include <stdio.h>
#include <stdarg.h>

static double average(int count, ...) {
    va_list ap;
    va_start(ap, count);                 /* start after the last named parameter */
    double sum = 0;
    for (int i = 0; i < count; i++)
        sum += va_arg(ap, double);       /* you must know each argument's type */
    va_end(ap);
    return count ? sum / count : 0.0;
}

static void log_msg(const char *level, const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    fprintf(stdout, "[%s] ", level);
    vfprintf(stdout, fmt, ap);           /* forward the arguments to the v-variant of printf */
    va_end(ap);
    fputc('\n', stdout);
}

#define LOG_INFO(...) log_msg("INFO", __VA_ARGS__)     /* variadic macro */

int main(void) {
    printf("%.2f\n", average(4, 1.0, 2.0, 3.0, 10.0));
    LOG_INFO("user %s logged in from %d.%d.%d.%d", "ada", 192, 168, 0, 7);
    return 0;
}
```

:::warn Variadic arguments are unchecked
`va_arg(ap, double)` trusts you. Passing the `int` 2 where a `double` is expected is undefined behaviour (write `2.0`). Small types are **promoted** when passed through `...`: `char`/`short` become `int` and `float` becomes `double`, so `va_arg(ap, float)` is always wrong. Mark printf-like functions with `__attribute__((format(printf, 2, 3)))` so that GCC checks their format strings.
:::

:::quiz single
Why can't a variadic function find out how many arguments it received?
- [ ] It can, with `va_count`
- [x] C passes no count or type information; the function must learn it from a named parameter (a count, a format string or a sentinel such as NULL)
- [ ] Because of padding
- [ ] Because the arguments are on the heap
> `printf` counts the `%` conversions in its format string. That is why a mismatched format string is so dangerous.
:::

:::quiz multi
Which statements about Make are true?
- [x] It rebuilds a target only when a prerequisite is newer than it
- [x] Recipe lines must start with a TAB character
- [ ] It replaces the compiler
- [x] Listing header dependencies ensures that files are recompiled when a header changes
> Modern projects often generate dependency lists automatically with `gcc -MMD -MP`.
:::

:::exercise Variadic maximum with a sentinel
Write `int max_of(int first, ...)`. It takes one or more `int`s terminated by the sentinel value `INT_MIN` (which is not itself a candidate) and returns the largest. For example `max_of(3, 9, -2, INT_MIN)` returns 9, and `max_of(INT_MIN)` (an empty list) returns `INT_MIN`.
```c starter
#include <limits.h>

int max_of(int first, ...) {
    return first;
}
```
```c solution
#include <limits.h>
#include <stdarg.h>

int max_of(int first, ...) {
    if (first == INT_MIN)
        return INT_MIN;
    int best = first;
    va_list ap;
    va_start(ap, first);
    for (;;) {
        int x = va_arg(ap, int);
        if (x == INT_MIN)
            break;
        if (x > best)
            best = x;
    }
    va_end(ap);
    return best;
}
```
```c tests
#include <limits.h>
int main(void) {
    CHECK_INT(max_of(3, 9, -2, INT_MIN), 9);
    CHECK_INT(max_of(-5, INT_MIN), -5);
    CHECK_INT(max_of(1, 2, 3, 4, 5, 6, 7, 100, 8, INT_MIN), 100);
    CHECK_INT(max_of(INT_MIN), INT_MIN);
    CHECK_INT(max_of(-10, -20, -3, INT_MIN), -3);
    return CM_DONE();
}
```
- **L2** `<stdarg.h>` provides `va_list`, `va_start`, `va_arg` and `va_end`.
- **L5–L6** The list may be empty: the first argument is already the sentinel.
- **L7** The first value is the best so far.
- **L8–L9** Initialise the argument cursor after the last **named** parameter.
- **L10–L16** Fetch `int`s one at a time until the sentinel. We can only stop correctly because the caller follows the protocol: forgetting the sentinel makes `va_arg` read garbage, which is UB. That is why many APIs prefer an explicit count.
- **L17** Every `va_start` needs a matching `va_end`.
:::

## Module project: a reusable logging + ring-buffer library

**Goal.** Design two small modules the way real C libraries are organised:

- **ringbuf**: a fixed-capacity circular queue of `int`s (an opaque type) with push (overwrites the oldest when full, and reports it), pop, peek and size;
- **logger**: levelled logging (DEBUG < INFO < WARN < ERROR) with a configurable minimum level and printf-style formatting, through variadic macros that automatically include `__FILE__:__LINE__`. It also keeps the last N messages' levels in a ring buffer for a summary.

In a real project these would be `ringbuf.h/.c`, `logger.h/.c` and `main.c`, plus a Makefile. Since the online compiler takes one file, the solution below is the **amalgamated** version: the same code with section markers showing where each file starts. (SQLite famously ships as one amalgamated `.c` file too.)

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <stdlib.h>
#include <stdarg.h>

/* ===== ringbuf.h ===== */
typedef struct ringbuf ringbuf;
ringbuf *rb_new(size_t capacity);
void rb_free(ringbuf *rb);
int rb_push(ringbuf *rb, int value);
int rb_pop(ringbuf *rb, int *out);
size_t rb_size(const ringbuf *rb);

/* ===== ringbuf.c ===== */
struct ringbuf {
    size_t head, count, cap;
    int data[];
};

ringbuf *rb_new(size_t capacity) {
    if (capacity == 0) return NULL;
    ringbuf *rb = malloc(sizeof *rb + capacity * sizeof(int));
    if (!rb) return NULL;
    rb->head = rb->count = 0;
    rb->cap = capacity;
    return rb;
}

void rb_free(ringbuf *rb) { free(rb); }

int rb_push(ringbuf *rb, int value) {
    size_t tail = (rb->head + rb->count) % rb->cap;
    rb->data[tail] = value;
    if (rb->count < rb->cap) {
        rb->count++;
        return 0;
    }
    rb->head = (rb->head + 1) % rb->cap;
    return 1;
}

int rb_pop(ringbuf *rb, int *out) {
    if (rb->count == 0) return 0;
    *out = rb->data[rb->head];
    rb->head = (rb->head + 1) % rb->cap;
    rb->count--;
    return 1;
}

size_t rb_size(const ringbuf *rb) { return rb->count; }

/* ===== logger.h ===== */
enum log_level { LOG_DEBUG, LOG_INFO, LOG_WARN, LOG_ERROR };
void log_set_level(enum log_level min);
void log_write(enum log_level lvl, const char *file, int line, const char *fmt, ...)
    __attribute__((format(printf, 4, 5)));
void log_summary(void);
#define LOGD(...) log_write(LOG_DEBUG, __FILE__, __LINE__, __VA_ARGS__)
#define LOGI(...) log_write(LOG_INFO, __FILE__, __LINE__, __VA_ARGS__)
#define LOGW(...) log_write(LOG_WARN, __FILE__, __LINE__, __VA_ARGS__)
#define LOGE(...) log_write(LOG_ERROR, __FILE__, __LINE__, __VA_ARGS__)

/* ===== logger.c ===== */
static enum log_level min_level = LOG_INFO;
static ringbuf *recent = NULL;
static const char *const level_names[] = {"DEBUG", "INFO", "WARN", "ERROR"};

void log_set_level(enum log_level min) { min_level = min; }

void log_write(enum log_level lvl, const char *file, int line, const char *fmt, ...) {
    if (lvl < min_level) return;
    if (!recent) recent = rb_new(4);
    if (recent) rb_push(recent, (int)lvl);
    printf("%-5s %s:%d: ", level_names[lvl], file, line);
    va_list ap;
    va_start(ap, fmt);
    vprintf(fmt, ap);
    va_end(ap);
    putchar('\n');
}

void log_summary(void) {
    int counts[4] = {0}, v;
    while (recent && rb_pop(recent, &v))
        counts[v]++;
    printf("last messages: %d debug, %d info, %d warn, %d error\n",
           counts[0], counts[1], counts[2], counts[3]);
    rb_free(recent);
    recent = NULL;
}

/* ===== main.c ===== */
int main(void) {
    ringbuf *rb = rb_new(3);
    for (int i = 1; i <= 5; i++) {
        if (rb_push(rb, i * 10))
            LOGW("ring buffer full: overwrote the oldest value while pushing %d", i * 10);
    }
    int v;
    while (rb_pop(rb, &v))
        LOGI("popped %d (%zu left)", v, rb_size(rb));
    rb_free(rb);

    LOGD("this debug line is filtered out at the default level");
    log_set_level(LOG_DEBUG);
    LOGD("now debug messages appear");
    LOGE("simulated failure: code %d", -5);
    log_summary();
    return 0;
}
```
- **L5–L11** The ring-buffer *interface*: an opaque type plus functions. In a real project this is `ringbuf.h`, with an include guard.
- **L14–L17** The private representation: the index of the oldest element (`head`), the number of stored elements and the capacity, with the storage as a **flexible array member** in the same allocation (Module 10).
- **L19–L26** Constructor: one `malloc` for the header plus `capacity` ints, rejecting a capacity of 0 (it would cause a division by zero in the `%` below).
- **L28** The destructor.
- **L30–L39** Push: the next free slot is `(head + count) % cap`, which wraps around the end of the array (that wrap is what makes it a *ring*). If the buffer wasn't full, it grows. If it was full, we just overwrote the oldest element, so advance `head` and return 1 to report the overwrite.
- **L41–L47** Pop the oldest element from `head`, advance `head` with wrap-around, shrink the count.
- **L49** Size accessor: callers can't read `count` directly.
- **L52–L60** The logger *interface*. The `format(printf, 4, 5)` attribute tells GCC that argument 4 is a printf format and the checked arguments start at 5. The macros capture the **call site's** `__FILE__` and `__LINE__` automatically, something only macros can do. `__VA_ARGS__` forwards the format and its arguments.
- **L63–L65** Logger state with **internal linkage** (`static`): the minimum level, a ring buffer of recent levels, and a name table indexed by the enum.
- **L67** Setter for the threshold.
- **L69–L79** `log_write`: filter by level, lazily create the history buffer, record the level (a reuse of our own module), print a prefix, then forward the variadic arguments to `vprintf` through a `va_list`.
- **L81–L89** Summary: drain the history ring (at most 4 entries: the oldest have been overwritten) into counts by level, print them, and release the buffer.
- **L92–L108** The client. A 3-slot ring receives 5 values: the last two pushes overwrite, producing two WARN lines. Popping returns 30, 40, 50 in FIFO order. The first DEBUG line is filtered out; after lowering the threshold, DEBUG appears. The summary shows that only the last 4 of the 7 messages were kept: 2 info, 1 debug and 1 error. (`__attribute__` is a GCC/Clang extension. Wrap it in a macro for portability.)
:::
