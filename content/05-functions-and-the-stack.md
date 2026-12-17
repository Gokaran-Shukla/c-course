---
title: Functions and the Call Stack
part: Part I · Foundations
focus: ★★★ Core
time: 8 h
summary: Declaring and defining functions; prototypes and header-style declarations; pass-by-value; what a stack frame contains and how calls push and pop frames; recursion and its cost; scope, lifetime and storage duration (automatic, static, global); static locals; why you must never return the address of a local. Project: a recursive-descent calculator for arithmetic expressions.
---

A **function** packages a computation behind a name and a typed interface. Functions are also how a C program uses memory: each call creates a **stack frame** for its parameters and local variables, and the frame disappears when the call returns. Understanding frames explains recursion, pass-by-value, and the most notorious beginner bug in C (returning a pointer to a dead local variable).

## 5.1 Defining, declaring and calling functions

```c
#include <stdio.h>

double area_of_circle(double radius);          /* declaration (prototype): name, parameters, return type */

int main(void) {
    for (int r = 1; r <= 3; r++)
        printf("r = %d: area = %.3f\n", r, area_of_circle(r));   /* the int r is converted to double */
    return 0;
}

double area_of_circle(double radius) {         /* definition: the body */
    const double pi = 3.14159265358979323846;
    return pi * radius * radius;
}
```

- A **declaration** (prototype) tells the compiler the function's name, parameter types and return type, so that calls can be type-checked and arguments converted. A **definition** also contains the body.
- A function must be declared **before its first use**. Either define it above `main`, or put a prototype at the top (or in a header file, Module 12).
- `void` as the return type means "returns nothing". `(void)` as the parameter list means "takes no arguments". An empty list `()` meant "unspecified arguments" before C23, so always write `(void)` in C17.
- Calling a function **without** a visible declaration is an error in modern C (C99 removed implicit declarations, and GCC 14 rejects them).

:::quiz single
Why does C need the prototype `double area_of_circle(double radius);` above `main` in this program?
- [ ] Because functions must be defined in alphabetical order
- [x] Because the compiler reads top to bottom and must know the function's parameter and return types before it compiles the call
- [ ] Because otherwise the linker cannot find the function
- [ ] Because `main` must always be the last function
> With the prototype, the call `area_of_circle(r)` converts the `int` to `double`, and the result is known to be a `double`.
:::

:::quiz multi
Which statements are true?
- [x] `int f(void);` declares a function that takes no arguments
- [x] A function can be declared many times but defined only once in a program
- [ ] A `void` function must contain a `return` statement with a value
- [x] Arguments are converted to the parameter types listed in the prototype
> A `void` function may use a bare `return;` to leave early, or simply reach its closing brace.
:::

:::exercise Power by repeated squaring
Write `long long ipow(long long base, unsigned exp)` that computes base^exp using **exponentiation by squaring** (O(log exp) multiplications): while `exp > 0`, if `exp` is odd multiply the result by `base`; square `base`; halve `exp`. Assume the true result fits in `long long`, and note that `base` may be negative.
```c starter
long long ipow(long long base, unsigned exp) {
    return 1;
}
```
```c solution
long long ipow(long long base, unsigned exp) {
    long long result = 1;
    while (exp > 0) {
        if (exp & 1u)
            result *= base;
        exp >>= 1;
        if (exp > 0)
            base *= base;
    }
    return result;
}
```
```c tests
int main(void) {
    CHECK_INT(ipow(2, 10), 1024);
    CHECK_INT(ipow(3, 0), 1);
    CHECK_INT(ipow(-2, 3), -8);
    CHECK_INT(ipow(10, 18), 1000000000000000000LL);
    CHECK_INT(ipow(7, 13), 96889010407LL);
    CHECK_INT(ipow(-1, 1000001), -1);
    return CM_DONE();
}
```
- **L2** Start with the multiplicative identity.
- **L3** Process the exponent bit by bit, from least significant to most.
- **L4–L5** If the current bit is 1, this power of the base contributes: multiply it in. `exp & 1u` tests oddness without a division.
- **L6** Move to the next bit.
- **L7–L8** Square the base for the next bit position (base, base², base⁴, …). Skipping the final squaring when no bits remain avoids a needless multiplication that could overflow: for `ipow(10, 18)`, squaring 10¹⁶ would overflow `long long`, which is UB, even though the result never needed it.
- **L10** 13 = 0b1101, so 7¹³ = 7⁸ · 7⁴ · 7¹: three multiplications into the result instead of twelve.
:::

## 5.2 Pass-by-value

C passes **copies**. The parameter is a new local variable initialised with the argument's value, so modifying it does not affect the caller's variable:

```c
#include <stdio.h>

void try_to_double(int x) {
    x = x * 2;                     /* modifies the local copy only */
    printf("inside:  x = %d\n", x);
}

int main(void) {
    int n = 21;
    try_to_double(n);
    printf("outside: n = %d (unchanged)\n", n);
    return 0;
}
```

:::mem Pass-by-value: the parameter is a separate box in a new frame
```c
void try_to_double(int x) {
    x = x * 2;
}

int main(void) {
    int n = 21;
    try_to_double(n);
    return 0;
}
```
@ 6 | main's frame holds n
stack main
  n : int = 21 *
@ 1 | the call pushes a new frame; the VALUE 21 is copied into the parameter x
stack main
  n : int = 21
stack try_to_double
  x : int = 21 *
@ 2 | x is doubled; n in main's frame is untouched
stack main
  n : int = 21
stack try_to_double
  x : int = 42 *
@ 7 | return: try_to_double's frame is popped and x no longer exists; n is still 21
stack main
  n : int = 21
:::

To let a function change the caller's variable, pass its **address** (a pointer) and modify the variable *through* it. Module 07 covers this, and you've already seen it with `int *result` in `safe_add`. Arrays look like an exception, but they are not: what gets copied is a *pointer* to the first element (Module 06).

:::quiz single
After `void reset(int v) { v = 0; }` and `int a = 5; reset(a);`, what is `a`?
- [x] 5
- [ ] 0
- [ ] Undefined
- [ ] Compile error
> `v` is a copy, so `a` is unchanged. To reset `a`, write `void reset(int *v) { *v = 0; }` and call `reset(&a)`.
:::

:::quiz multi
Which statements about pass-by-value are true?
- [x] Each call gets fresh copies of the arguments
- [x] Passing a large struct by value copies the whole struct
- [ ] Changing a parameter changes the caller's variable
- [x] Passing a pointer by value still lets the function modify what it points to
> The pointer itself is copied, but both copies point to the same object.
:::

:::exercise Swap through pointers
The fix for pass-by-value: write `void swap(int *a, int *b)` that exchanges the two integers the pointers point to. (Pointers are covered fully in Module 07: `*a` means "the int that `a` points to".)
```c starter
void swap(int *a, int *b) {
    int *t = a;
    a = b;
    b = t;
}
```
```c solution
void swap(int *a, int *b) {
    int t = *a;
    *a = *b;
    *b = t;
}
```
```c tests
int main(void) {
    int x = 1, y = 2;
    swap(&x, &y);
    CHECK_INT(x, 2);
    CHECK_INT(y, 1);
    int z = -7;
    swap(&z, &z);
    CHECK_INT(z, -7);
    return CM_DONE();
}
```
- **L1** The parameters are **addresses** of the caller's integers. The starter's bug: it swapped the local pointer copies, which changes nothing outside the function.
- **L2** Save the value at the first address (`*a` reads the caller's `x`).
- **L3** Store the second value into the first object (`*a = ...` writes to the caller's `x`).
- **L4** Store the saved value into the second object. Swapping a variable with itself (`swap(&z, &z)`) works too: `t` keeps the value, and both writes store it back.
:::

## 5.3 Stack frames and the call stack

Each call pushes a **stack frame** (activation record) onto the call stack. On x86-64 a frame typically holds:

- the **return address**: where to continue in the caller,
- the caller's saved frame pointer and any saved registers,
- the **local variables** and any parameters that don't stay in registers,
- space for the arguments of calls this function makes.

The stack grows **downward** in memory (toward lower addresses), and `return` pops the frame.

:::figure Three nested calls: main → average → sum. Each frame sits below its caller's; returning pops the top frame
<svg class="dg" viewBox="0 0 640 330" width="640" role="img">
<text x="20" y="18" class="sm t-mut">high addresses</text>
<rect class="boxa" x="20" y="28" width="260" height="88" rx="8"/><text x="32" y="48" class="b mono">main()</text>
<text x="32" y="70" class="mono sm">int data[4] = {3, 8, 1, 4}</text><text x="32" y="90" class="mono sm">double avg</text><text x="32" y="108" class="mono sm t-mut">… saved registers</text>
<rect class="boxw" x="20" y="122" width="260" height="88" rx="8"/><text x="32" y="142" class="b mono">average(a, n)</text>
<text x="32" y="162" class="mono sm">return address → main</text><text x="32" y="182" class="mono sm">int *a, int n, int total</text><text x="32" y="200" class="mono sm t-mut">saved frame pointer</text>
<rect class="boxg" x="20" y="216" width="260" height="88" rx="8"/><text x="32" y="236" class="b mono">sum(a, n)  ← top of stack</text>
<text x="32" y="256" class="mono sm">return address → average</text><text x="32" y="276" class="mono sm">int *a, int n, int s, int i</text><text x="32" y="294" class="mono sm t-mut">rsp points here</text>
<text x="20" y="322" class="sm t-mut">low addresses (the stack grows down ↓)</text>
<defs><marker id="ah51" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<path class="lnA" d="M290,260 C380,260 380,166 290,166" marker-end="url(#ah51)"/><text x="390" y="210" class="sm t-acc">return pops the frame;</text><text x="390" y="228" class="sm t-acc">execution resumes in average</text>
<text x="390" y="60" class="sm">• each call = a new frame</text><text x="390" y="82" class="sm">• frames are created and destroyed</text><text x="390" y="100" class="sm">  in LIFO (last-in, first-out) order</text>
<text x="390" y="128" class="sm">• locals vanish when the frame is popped</text><text x="390" y="150" class="sm t-bad">• default stack size ≈ 8 MB on Linux</text>
</svg>
:::

```c
#include <stdio.h>

int sum(const int *a, int n) {
    int s = 0;
    for (int i = 0; i < n; i++)
        s += a[i];
    printf("  in sum: s lives at %p\n", (void *)&s);
    return s;
}

double average(const int *a, int n) {
    int total = sum(a, n);
    printf(" in average: total lives at %p\n", (void *)&total);
    return (double)total / n;
}

int main(void) {
    int data[4] = {3, 8, 1, 4};
    printf("in main: data lives at %p\n", (void *)data);
    printf("average = %.2f\n", average(data, 4));
    return 0;
}
```

Run it: each deeper frame's locals have **lower** addresses, which confirms that the stack grows down. (The exact numbers change from run to run because of address-space layout randomisation.)

:::quiz single
What does a stack frame NOT contain?
- [ ] The function's local variables
- [ ] The return address into the caller
- [x] Memory allocated with `malloc`
- [ ] Saved registers of the caller
> `malloc` memory lives on the **heap**, which is independent of any frame (Module 09). A local *pointer* to it lives in the frame.
:::

:::quiz multi
Which statements about the call stack are correct?
- [x] Frames are pushed on call and popped on return (LIFO)
- [x] On x86-64 Linux the stack grows toward lower addresses
- [ ] Local variables keep their values after the function returns
- [x] Very deep recursion can exhaust the stack (a stack overflow, usually a crash)
> After return, the frame's memory is reused by the next call. Any pointer still aiming there is *dangling*.
:::

:::exercise Count the calls
Write `int count_calls(void)` that returns 1 the first time it is called, 2 the second time, and so on. Use a **`static` local variable**: it lives for the whole program (not in a stack frame), but is visible only inside the function. (§5.5 explains storage duration.)
```c starter
int count_calls(void) {
    int n = 0;
    n++;
    return n;
}
```
```c solution
int count_calls(void) {
    static int n = 0;
    n++;
    return n;
}
```
```c tests
int main(void) {
    CHECK_INT(count_calls(), 1);
    CHECK_INT(count_calls(), 2);
    CHECK_INT(count_calls(), 3);
    for (int i = 0; i < 7; i++)
        count_calls();
    CHECK_INT(count_calls(), 11);
    return CM_DONE();
}
```
- **L2** `static` gives `n` **static storage duration**: it is created and initialised (to 0) once, before the program starts, in the data/bss segment, not in the stack frame. Without `static` (the starter), `n` would be a fresh automatic variable on every call, reinitialised to 0 each time.
- **L3** Increment the persistent counter.
- **L4** Return the updated count. Its *name* is still local: no other function can access `n`.
:::

## 5.4 Recursion

A recursive function calls itself on a smaller problem. It needs a **base case** that stops the recursion, and every recursive call must move toward it.

```c
#include <stdio.h>

unsigned long long factorial(unsigned n) {
    if (n <= 1)                      /* base case */
        return 1;
    return n * factorial(n - 1);     /* recursive case: smaller problem */
}

int main(void) {
    for (unsigned n = 0; n <= 20; n += 5)
        printf("%2u! = %llu\n", n, factorial(n));
    return 0;
}
```

:::mem factorial(3): frames pile up, then unwind
```c
unsigned long long factorial(unsigned n) {
    if (n <= 1)
        return 1;
    return n * factorial(n - 1);
}

int main(void) {
    unsigned long long r = factorial(3);
    return 0;
}
```
@ 8 | main calls factorial(3)
stack main
  r : unsigned long long = ?
stack factorial
  n : unsigned = 3 *
@ 4 | 3 > 1, so the call factorial(2) pushes another frame. The first frame waits, with its multiplication pending
stack main
  r : unsigned long long = ?
stack factorial
  n : unsigned = 3
stack factorial
  n : unsigned = 2 *
@ 4 | factorial(1) pushes a third frame
stack main
  r : unsigned long long = ?
stack factorial
  n : unsigned = 3
stack factorial
  n : unsigned = 2
stack factorial
  n : unsigned = 1 *
@ 3 | base case: return 1, and the top frame is popped
stack main
  r : unsigned long long = ?
stack factorial
  n : unsigned = 3
stack factorial
  n : unsigned = 2
@ 4 | the n = 2 frame computes 2 * 1 = 2 and returns
stack main
  r : unsigned long long = ?
stack factorial
  n : unsigned = 3
@ 4 | the n = 3 frame computes 3 * 2 = 6 and returns
stack main
  r : unsigned long long = ?
@ 8 | back in main: r = 6
stack main
  r : unsigned long long = 6 *
:::

**Recursion vs iteration.** Every call costs a frame (tens of bytes) and some instructions. Recursion depth is limited by the stack size (~8 MB by default on Linux), so recursion 10 million levels deep will crash. Use recursion when the problem is naturally recursive and shallow (tree traversal, divide and conquer, parsing). Use loops for linear repetition. A naive recursive Fibonacci is the classic warning: `fib(n)` calls `fib(n-1)` and `fib(n-2)`, an exponential explosion of calls.

:::quiz single
What happens if a recursive function has no reachable base case?
- [ ] It returns 0
- [ ] The compiler refuses to compile it
- [x] Frames pile up until the stack is exhausted, and the program crashes (stack overflow)
- [ ] It runs forever without using memory
> Each call consumes stack memory. With the default 8 MB stack and ~32–64 bytes per frame, that is roughly a few hundred thousand levels.
:::

:::quiz multi
Which are good uses of recursion?
- [x] Traversing a binary tree
- [x] Merge sort / quicksort (divide and conquer)
- [ ] Summing a 10-million-element array one element per call
- [x] Parsing nested expressions such as `(1 + (2 * 3))`
> Linear repetition is better as a loop: it uses constant stack space.
:::

:::exercise Recursive binary representation length
Write `int count_digits(unsigned long long n, unsigned base)` **recursively**: the number of digits of `n` written in `base` (2…36). 0 has one digit. Base case: `n < base` → 1 digit. Recursive case: 1 + the digits of `n / base`.
```c starter
int count_digits(unsigned long long n, unsigned base) {
    return 1;
}
```
```c solution
int count_digits(unsigned long long n, unsigned base) {
    if (n < base)
        return 1;
    return 1 + count_digits(n / base, base);
}
```
```c tests
int main(void) {
    CHECK_INT(count_digits(0, 10), 1);
    CHECK_INT(count_digits(9, 10), 1);
    CHECK_INT(count_digits(10, 10), 2);
    CHECK_INT(count_digits(255, 2), 8);
    CHECK_INT(count_digits(256, 2), 9);
    CHECK_INT(count_digits(255, 16), 2);
    CHECK_INT(count_digits(18446744073709551615ULL, 10), 20);
    return CM_DONE();
}
```
- **L2–L3** The base case: any value below the base, including 0, is a single digit.
- **L4** Otherwise: one digit (the last one, `n % base`) plus however many digits the rest (`n / base`) has. Each call divides `n` by `base`, so the recursion depth is the digit count itself, at most 64 for base 2: shallow and safe.
:::

## 5.5 Scope, lifetime and storage duration

Two separate questions about every variable:

- **Scope**: *where in the source* can the name be used? It is the block `{ … }` it is declared in (block scope), or the whole file from the declaration onward (file scope).
- **Storage duration / lifetime**: *when* does the object exist at run time?

| Declared… | Storage duration | Lives | Initial value if not initialised |
|---|---|---|---|
| inside a function (normal local) | **automatic** | from entry into its block until exit (stack frame) | **indeterminate (garbage)** |
| inside a function with `static` | **static** | the whole program run | 0 |
| outside all functions (global) | **static** | the whole program run | 0 |
| with `malloc` | **allocated** | until `free` | garbage (`calloc`: 0) |

`static` on a global (file-scope) name means **internal linkage**: the name is private to that `.c` file (Module 12).

:::memmap Where each kind of variable lives in a running process
stack | automatic locals and parameters, one frame per call (grows ↓)
gap | unused address space
heap | malloc / calloc / realloc (grows ↑)
bss | static and global variables without an initialiser (zeroed)
data | static and global variables with an initialiser
rodata | string literals, const globals (read-only)
text | the machine code of your functions (read-only)
:::

```c
#include <stdio.h>

int global_counter;                 /* static storage, zero-initialised, visible in the whole file */
static const char *greeting = "hi"; /* static storage, internal linkage */

void tick(void) {
    static int calls = 0;           /* initialised once; persists between calls */
    int local = 0;                  /* recreated (with value 0) on every call */
    calls++;
    local++;
    global_counter++;
    printf("calls=%d local=%d global=%d\n", calls, local, global_counter);
}

int main(void) {
    for (int i = 0; i < 3; i++)
        tick();
    {                               /* a nested block creates a new scope */
        int global_counter = 100;   /* shadows the global: legal but confusing */
        printf("inner global_counter = %d\n", global_counter);
    }
    printf("outer global_counter = %d, greeting = %s\n", global_counter, greeting);
    return 0;
}
```

:::warn Never return the address of a local variable
When a function returns, its frame is popped. A pointer to one of its locals becomes **dangling**: it points to memory that the next call will overwrite. Using it is undefined behaviour, and AddressSanitizer reports `stack-use-after-return` (when that check is enabled).
:::

```c error
#include <stdio.h>

int *make_number(void) {
    int value = 42;
    return &value;            /* BUG: value dies when make_number returns */
}

int main(void) {
    int *p = make_number();
    printf("%d\n", *p);       /* undefined behaviour: reading a dead object */
    return 0;
}
```

:::mem The dangling pointer
```c
int *make_number(void) {
    int value = 42;
    return &value;
}

int main(void) {
    int *p = make_number();
    printf("%d\n", *p);
    return 0;
}
```
@ 2 | value lives in make_number's frame
stack main
  p : int* -> ?
stack make_number
  value : int = 42 *
@ 3 | the address of value is returned…
stack main
  p : int* -> ?
stack make_number
  value : int = 42
@ 7 | …but the frame is popped: p now points to freed stack memory (dangling)
stack main
  p : int* -> ? *
@ 8 | printf's own frame reuses that memory, so *p may print 42, garbage, or crash. GCC warns: "function returns address of local variable"
stack main
  p : int* -> ?
stack printf
  internals : char[4] = ? | ? | ? | ?
:::

The fixes: return the **value** instead (`int make_number(void)`), have the caller pass in a place to store it, or allocate the result on the heap with `malloc` (and have the caller `free` it).

:::quiz single
A local variable declared without `static` and without an initialiser holds…
- [ ] 0
- [x] an indeterminate value; reading it is a bug
- [ ] the value from the previous call
- [ ] NULL
> Automatic variables are not initialised. Only static-duration objects (globals and `static` locals) start at 0.
:::

:::quiz multi
Which variables still exist after `f()` returns?
- [x] A global variable modified by `f`
- [x] A `static int` declared inside `f`
- [ ] An ordinary local `int` declared inside `f`
- [x] Memory that `f` allocated with `malloc` and did not free
> Heap memory has no connection to frames. If `f` loses the pointer to it, the memory leaks.
:::

:::exercise Running average with static state
Write `double running_average(double x)` that adds `x` to an internal running sum and count (both `static`), and returns the average of all values seen so far.
```c starter
double running_average(double x) {
    double sum = 0;
    int n = 0;
    sum += x;
    n++;
    return sum / n;
}
```
```c solution
double running_average(double x) {
    static double sum = 0.0;
    static long n = 0;
    sum += x;
    n++;
    return sum / (double)n;
}
```
```c tests
int main(void) {
    CHECK_DBL(running_average(10.0), 10.0, 1e-12);
    CHECK_DBL(running_average(20.0), 15.0, 1e-12);
    CHECK_DBL(running_average(0.0), 10.0, 1e-12);
    CHECK_DBL(running_average(-10.0), 5.0, 1e-12);
    return CM_DONE();
}
```
- **L2–L3** `static` locals keep their values between calls. They are initialised once, at program start. The starter reset them on every call, so it always returned `x`.
- **L4–L5** Accumulate the new value.
- **L6** Divide as `double`. (A function with hidden state like this is simple but not thread-safe and cannot be reset. Later modules pass a state struct instead, Module 10.)
:::

## Module project: a recursive-descent calculator

**Goal.** Evaluate arithmetic expressions such as `2 * (3 + 4) - 10 / 4` with correct precedence (`*` `/` before `+` `-`), parentheses, unary minus and decimal numbers. Report errors (unexpected characters, missing `)`, division by zero) with the position.

Use **recursive descent**: one function per grammar rule. They call each other, and the call stack naturally handles the nesting of parentheses.

```text
expression := term   (('+' | '-') term)*
term       := factor (('*' | '/') factor)*
factor     := number | '(' expression ')' | '-' factor
```

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <ctype.h>
#include <stdlib.h>

static const char *src;
static int pos;
static int error;

static double expression(void);

static void skip_spaces(void) {
    while (src[pos] == ' ' || src[pos] == '\t')
        pos++;
}

static void fail(const char *msg) {
    if (!error) {
        printf("  error at column %d: %s\n", pos + 1, msg);
        error = 1;
    }
}

static double number(void) {
    char *end;
    double v = strtod(src + pos, &end);
    if (end == src + pos) {
        fail("expected a number");
        return 0.0;
    }
    pos = (int)(end - src);
    return v;
}

static double factor(void) {
    skip_spaces();
    if (src[pos] == '-') {
        pos++;
        return -factor();
    }
    if (src[pos] == '(') {
        pos++;
        double v = expression();
        skip_spaces();
        if (src[pos] != ')') {
            fail("expected ')'");
            return 0.0;
        }
        pos++;
        return v;
    }
    return number();
}

static double term(void) {
    double v = factor();
    for (;;) {
        skip_spaces();
        char op = src[pos];
        if (op != '*' && op != '/')
            return v;
        pos++;
        double rhs = factor();
        if (op == '*') {
            v *= rhs;
        } else if (rhs == 0.0) {
            fail("division by zero");
            return 0.0;
        } else {
            v /= rhs;
        }
    }
}

static double expression(void) {
    double v = term();
    for (;;) {
        skip_spaces();
        char op = src[pos];
        if (op != '+' && op != '-')
            return v;
        pos++;
        double rhs = term();
        v = (op == '+') ? v + rhs : v - rhs;
    }
}

static void evaluate(const char *text) {
    src = text;
    pos = 0;
    error = 0;
    printf("%s\n", text);
    double v = expression();
    skip_spaces();
    if (!error && src[pos] != '\0')
        fail("unexpected character");
    if (!error)
        printf("  = %g\n", v);
}

int main(void) {
    const char *tests[] = {
        "1 + 2 * 3", "(1 + 2) * 3", "2 * (3 + 4) - 10 / 4", "-(2.5 * -4) + 0.5",
        "((((7))))", "8 / (3 - 3)", "2 * (3 + 4", "4 + $", "10 / 4 / 5",
    };
    for (size_t i = 0; i < sizeof tests / sizeof tests[0]; i++)
        evaluate(tests[i]);
    return 0;
}
```
- **L5–L7** The parser's state: the text being parsed, the current position, and an error flag. File-scope `static` variables are shared by the parser functions and invisible outside this file.
- **L9** A **forward declaration**: `factor` calls `expression` before `expression` is defined. The functions are *mutually recursive*.
- **L11–L14** `skip_spaces` advances past blanks. `src[pos]` reads the character at the current position (string indexing is covered in Module 08).
- **L16–L21** `fail` reports only the **first** error, with a 1-based column, and sets the flag. After an error, the parse continues harmlessly but the result is ignored.
- **L23–L32** `number` uses the library's `strtod`, which parses a decimal number starting at `src + pos` and stores the address where it stopped in `end`. If nothing was consumed, there was no number here. Otherwise, move `pos` past the digits. `end - src` is pointer subtraction (Module 07): the index where parsing stopped.
- **L34–L39** `factor`, the highest-precedence rule. A leading `-` negates the following factor recursively, so `--3` works.
- **L40–L50** A parenthesised sub-expression: consume `(`, **recursively** parse a full expression (this is where nesting depth turns into call-stack depth), then require `)`.
- **L51** Otherwise it must be a number.
- **L54–L72** `term` parses a factor, then repeatedly applies `*` or `/` with the next factor. Looping left to right gives **left associativity**: `10 / 4 / 5` = `(10 / 4) / 5`. `for (;;)` is an infinite loop that we leave with `return`. Division by zero is reported rather than producing `inf`.
- **L74–L85** `expression` has the same shape at the lowest precedence (`+` and `-`). Because it calls `term` for its operands, multiplication binds tighter. **The grammar itself encodes precedence.**
- **L87–L98** `evaluate` resets the state, parses one complete expression, and then insists that the entire input was consumed, which catches trailing junk like `4 + $` (the `$` makes `number` fail). Results print with `%g` (shortest form).
- **L100–L107** A test table covering precedence, parentheses, unary minus, deep nesting, each kind of error, and left associativity.
:::
