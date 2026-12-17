---
title: How C Works: From Source Code to a Running Program
part: Part I · Foundations
focus: ★★ Essential
time: 6 h
summary: What C is and why it still runs the world; the anatomy of a C program; the four-stage build pipeline (preprocessor, compiler, assembler, linker); printf and format specifiers; reading compiler errors and warnings; exit status. Project: a formatted receipt printer with a bar chart.
---

C is a small language that gives you direct control over the machine. Operating systems, databases, language runtimes (CPython, Ruby, Lua), embedded firmware, game engines and network stacks are written in it. Learning C means learning **how a computer actually runs your code**: what memory is, what a variable really is, and what the compiler does with your text.

:::note How to use this course
Every C example on these pages can be **edited and run**. Press **▶ Run** to compile it with real GCC and see the output. Tick **🛡 Sanitizers** to compile with AddressSanitizer and UndefinedBehaviorSanitizer, which catch memory bugs at run time. Each concept ends with a single-answer quiz, a multiple-answer quiz and an **auto-graded exercise**. Each module ends with an ambitious project that has a line-by-line solution.
:::

## 1.1 What C is, and where it sits

A CPU understands only **machine code**: numbered instructions such as "add these two registers" or "load 8 bytes from this address". C sits just one step above that. Each C construct maps to a few machine instructions in a predictable way, which is why C is often called *portable assembly*.

:::figure The abstraction ladder: C is close to the hardware, so you can predict what the machine will do
<svg class="dg" viewBox="0 0 640 300" width="640" role="img">
<rect class="boxg" x="20" y="14" width="250" height="44" rx="8"/><text x="145" y="41" text-anchor="middle" class="b">Python, JavaScript, Java</text>
<text x="300" y="41" class="t-mut">garbage collector, interpreter / VM</text>
<rect class="boxa" x="20" y="72" width="250" height="44" rx="8"/><text x="145" y="99" text-anchor="middle" class="b">C  (and C++, Rust)</text>
<text x="300" y="99" class="t-acc">you manage memory; compiled ahead of time</text>
<rect class="boxw" x="20" y="130" width="250" height="44" rx="8"/><text x="145" y="157" text-anchor="middle" class="b">Assembly language</text>
<text x="300" y="157" class="t-mut">human-readable machine instructions</text>
<rect class="box" x="20" y="188" width="250" height="44" rx="8"/><text x="145" y="215" text-anchor="middle" class="b mono">Machine code  0x48 0x89 …</text>
<text x="300" y="215" class="t-mut">bytes the CPU executes</text>
<rect class="boxr" x="20" y="246" width="250" height="44" rx="8"/><text x="145" y="273" text-anchor="middle" class="b">Hardware: CPU, caches, RAM</text>
<line class="ln2" x1="600" y1="20" x2="600" y2="280" marker-end="url(#ah1)"/>
<text x="590" y="150" class="t-mut sm" text-anchor="end" transform="rotate(-90 590 150)">closer to the machine</text>
<defs><marker id="ah1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fM"/></marker></defs>
</svg>
:::

Key facts about C:

- **Compiled, not interpreted.** A *compiler* translates your whole program to machine code before it runs. The result is a stand-alone executable file.
- **Statically typed.** Every variable has a fixed type (`int`, `double`, `char *`, …) that the compiler checks.
- **Manual memory management.** No garbage collector. You decide when memory is allocated and freed. This gives you power and speed, and it is also the source of C's famous bugs.
- **Small language, big standard.** C has about 44 keywords. Most functionality comes from the *standard library* (`printf`, `malloc`, `strlen`, …).
- **Standardised.** ISO standards: C89/C90, C99, C11, C17 and C23. This course uses **C17** (`-std=c17`), which every modern compiler supports, and points out C23 additions where useful.
- **Trusts the programmer.** If you write past the end of an array, C does not stop you. The program has *undefined behaviour*: anything may happen. Much of this course is about writing C that never does that.

:::quiz single
Why is C often described as "portable assembly"?
- [ ] Because C programs are written in assembly language
- [x] Because C constructs map to machine instructions in a direct, predictable way, yet the same source compiles on many CPUs
- [ ] Because C is interpreted by a portable virtual machine
- [ ] Because C cannot be used to write operating systems
> C gives assembly-level control (addresses, bytes, no hidden runtime) while staying independent of any one CPU's instruction set.
:::

:::quiz multi
Which statements about C are true?
- [x] A C program is translated to machine code before it runs
- [ ] C frees unused memory automatically with a garbage collector
- [x] Every variable has a type that is fixed at compile time
- [x] Accessing an array out of bounds is not checked by the language and leads to undefined behaviour
> No garbage collector: memory obtained with `malloc` must be released with `free` (Module 09).
:::

Every exercise is graded automatically. You write a **function**, and hidden test code calls it and checks the results. You never write `main` in exercises.

:::exercise Your first function
Write a function `int add(int a, int b)` that returns the sum of its two arguments. (It's tiny on purpose: the goal is to learn how exercises work. Press **▶ Run tests**.)
```c starter
int add(int a, int b) {
    return 0;   /* replace this */
}
```
```c solution
int add(int a, int b) {
    return a + b;
}
```
```c tests
int main(void) {
    CHECK_INT(add(2, 3), 5);
    CHECK_INT(add(-4, 4), 0);
    CHECK_INT(add(100, -250), -150);
    return CM_DONE();
}
```
- **L1** The *function header*: the return type `int`, the name `add`, and two `int` parameters. The caller supplies the values of `a` and `b`.
- **L2** `return` ends the function and hands the value of the expression `a + b` back to the caller.
- **L3** The closing brace ends the function body.
:::

## 1.2 Anatomy of a C program

```c
#include <stdio.h>

int main(void) {
    printf("Hello, world!\n");
    return 0;
}
```

Run it, then compare each line with the diagram:

:::figure The parts of hello.c
<svg class="dg" viewBox="0 0 700 250" width="700" role="img">
<rect class="box" x="10" y="10" width="330" height="200" rx="8"/>
<text x="24" y="44" class="mono t-acc">#include &lt;stdio.h&gt;</text>
<text x="24" y="84" class="mono"><tspan class="t-good">int</tspan> main(<tspan class="t-good">void</tspan>) {</text>
<text x="48" y="118" class="mono">printf(<tspan class="t-bad">"Hello, world!\n"</tspan>);</text>
<text x="48" y="152" class="mono">return 0;</text>
<text x="24" y="186" class="mono">}</text>
<line class="lnA" x1="200" y1="40" x2="360" y2="34"/><text x="366" y="38" class="sm">preprocessor directive: paste in the declarations</text><text x="366" y="54" class="sm t-mut">of the standard I/O library (printf, puts, …)</text>
<line class="lnA" x1="150" y1="80" x2="360" y2="86"/><text x="366" y="90" class="sm">main: where every program starts; returns an int</text><text x="366" y="106" class="sm t-mut">(void) = takes no arguments</text>
<line class="lnA" x1="300" y1="114" x2="360" y2="140"/><text x="366" y="144" class="sm">call printf with a string literal; \n = newline</text>
<line class="lnA" x1="130" y1="148" x2="360" y2="186"/><text x="366" y="190" class="sm">exit status 0 = success, sent to the OS</text>
<text x="24" y="236" class="sm t-mut">Statements end with ;   Blocks are delimited by { }   Whitespace and indentation are ignored by the compiler</text>
</svg>
:::

- `#include <stdio.h>` is handled by the **preprocessor** before compilation. It copies in the header file that *declares* `printf`, so the compiler knows its parameter and return types.
- `int main(void)` defines the **entry point**. When the operating system starts your program, the C runtime calls `main`.
- `printf("...")` writes formatted text to **standard output** (stdout). The `\n` is an *escape sequence* for a newline. Output is usually line-buffered, so `\n` also flushes the line to the terminal.
- `return 0;` ends `main`. Its value becomes the process's **exit status**: 0 means success.

Variables are named pieces of memory with a type:

```c
#include <stdio.h>

int main(void) {
    int apples = 7;          /* declare an int and initialise it */
    int oranges = 5;
    int fruit = apples + oranges;
    double price = 0.35;     /* a floating-point number */
    printf("%d apples + %d oranges = %d pieces of fruit\n", apples, oranges, fruit);
    printf("cost: %.2f\n", fruit * price);
    apples = 10;             /* assignment changes the stored value */
    printf("apples is now %d, fruit is still %d\n", apples, fruit);
    return 0;
}
```

Step through what happens in memory. Each variable is a box in `main`'s **stack frame**, and assignment copies a value into a box:

:::mem Variables are boxes in memory
```c
int main(void) {
    int apples = 7;
    int oranges = 5;
    int fruit = apples + oranges;
    apples = 10;
    return 0;
}
```
@ 1 | main starts: the runtime creates a stack frame for its local variables (not initialised yet)
stack main
  apples : int = ?
  oranges : int = ?
  fruit : int = ?
@ 2 | apples gets the value 7
stack main
  apples : int = 7 *
  oranges : int = ?
  fruit : int = ?
@ 3 | oranges gets 5
stack main
  apples : int = 7
  oranges : int = 5 *
  fruit : int = ?
@ 4 | the expression apples + oranges is evaluated (12) and the result is copied into fruit
stack main
  apples : int = 7
  oranges : int = 5
  fruit : int = 12 *
@ 5 | assigning to apples overwrites its box. fruit keeps 12: it holds a copy of a value, not a formula
stack main
  apples : int = 10 *
  oranges : int = 5
  fruit : int = 12
@ 6 | return 0: the frame is destroyed and its memory is reused by later calls
stack main
  apples : int = 10
  oranges : int = 5
  fruit : int = 12
:::

:::quiz single
What does `#include <stdio.h>` do?
- [ ] It links the program with the standard library at run time
- [x] Before compilation, the preprocessor inserts the contents of the header `stdio.h`, which declares functions such as `printf`
- [ ] It imports a module object, like Python's `import`
- [ ] It makes `main` the entry point
> Headers mostly contain *declarations* (what a function looks like). The *code* of `printf` lives in the C library, which the **linker** connects to your program (§1.3).
:::

:::quiz multi
Which statements about `int main(void) { ... return 0; }` are correct?
- [x] `main` is where execution of your code starts
- [x] The returned value becomes the program's exit status
- [ ] `void` means `main` returns nothing
- [x] Returning 0 conventionally signals success
> `(void)` in the parameter list means "takes no arguments". The `int` before `main` is the return type.
:::

:::exercise Seconds in a duration
Write `long to_seconds(int days, int hours, int minutes, int seconds)` that returns the total number of seconds. Use a `long` result so that large durations do not overflow a 32-bit `int`.
```c starter
long to_seconds(int days, int hours, int minutes, int seconds) {
    return 0;
}
```
```c solution
long to_seconds(int days, int hours, int minutes, int seconds) {
    long total = days;
    total = total * 24 + hours;
    total = total * 60 + minutes;
    total = total * 60 + seconds;
    return total;
}
```
```c tests
int main(void) {
    CHECK_INT(to_seconds(0, 0, 0, 59), 59);
    CHECK_INT(to_seconds(0, 1, 1, 1), 3661);
    CHECK_INT(to_seconds(1, 0, 0, 0), 86400);
    CHECK_INT(to_seconds(30000, 0, 0, 0), 2592000000L);
    return CM_DONE();
}
```
- **L2** Start from the days, stored in a `long` (64 bits on Linux x86-64). Every later multiplication is then done in `long` arithmetic. If we wrote `days * 86400` with `int` operands, 30000 days would overflow a 32-bit `int`, which is undefined behaviour (Module 02).
- **L3** Convert to hours and add the extra hours (*Horner's scheme*: multiply, then add the next unit).
- **L4** Convert to minutes and add the minutes.
- **L5** Convert to seconds and add the seconds.
- **L6** Return the total.
:::

## 1.3 The build pipeline: preprocessor → compiler → assembler → linker

When you run `gcc hello.c -o hello`, four separate programs run in sequence:

:::flow The four stages behind one gcc command
hello.c -> [preprocessor] -> hello.i -> [compiler] -> hello.s -> [assembler] -> hello.o -> [linker] -> hello
:::

| Stage | Input → output | What it does | See it with |
|---|---|---|---|
| **Preprocessor** (`cpp`) | `.c` → `.i` | Runs `#include`, `#define` and `#if`. Removes comments. Produces pure C text. | `gcc -E hello.c` |
| **Compiler** (`cc1`) | `.i` → `.s` | Parses C, checks types, optimises, emits **assembly** for the target CPU | `gcc -S hello.c` |
| **Assembler** (`as`) | `.s` → `.o` | Turns assembly into machine code in an **object file**, with unresolved references to external symbols such as `printf` | `gcc -c hello.c` |
| **Linker** (`ld`) | `.o` + libraries → executable | Combines object files, resolves symbols (finds `printf` in libc) and adds startup code that calls `main` | `gcc hello.o -o hello` |

```bash
gcc -E hello.c -o hello.i      # 1. preprocess only: ~750 lines, because stdio.h is pasted in
gcc -S hello.c -o hello.s      # 2. compile to assembly
gcc -c hello.c -o hello.o      # 3. assemble to an object file (machine code)
gcc hello.o -o hello           # 4. link into an executable
./hello                        # run it
gcc -std=c17 -Wall -Wextra -g -O2 hello.c -o hello   # all four steps, with the flags you should always use
```

Here is a tiny function, and the x86-64 assembly GCC produces for it with `-O2`:

```c norun
int square_plus_one(int x) {
    return x * x + 1;
}
```

```asm
square_plus_one:
        imul    edi, edi        ; edi = x * x   (the first int argument arrives in register edi)
        lea     eax, [rdi+1]    ; eax = edi + 1 (the return value goes in eax)
        ret                     ; return to the caller
```

C statements become a handful of instructions. There is no interpreter and no hidden runtime: what you write is what the CPU runs.

:::deep Declarations vs definitions, and the linker
`stdio.h` only **declares** `int printf(const char *format, ...);`, which tells the compiler how to call it. The **definition** (the actual machine code) is in the C standard library (`libc.so` on Linux). The object file `hello.o` contains a call to an *undefined symbol* `printf`, and the linker fills in the address. If you call a function that is declared but never defined, the program compiles, and the **link** fails with `undefined reference to 'foo'`.
:::

:::quiz single
Which stage turns `#include <stdio.h>` into actual text?
- [x] The preprocessor
- [ ] The compiler proper
- [ ] The assembler
- [ ] The linker
> The preprocessor is a text-substitution step that runs before any C parsing.
:::

:::quiz multi
You get the error `undefined reference to 'compute'`. Which statements are true?
- [x] It is a **linker** error: no object file or library defines `compute`
- [ ] It means you forgot a semicolon
- [x] Each source file may have compiled successfully on its own
- [x] Typical fixes: add the `.c` file that defines `compute` to the build, or link the right library (for example `-lm` for math functions)
> The compiler only needs a *declaration* to compile a call. The linker needs a *definition* to build the executable.
:::

:::exercise Largest of three
Write `int max3(int a, int b, int c)` returning the largest of the three values. (We will look at the compiler's output for functions like this in later modules.)
```c starter
int max3(int a, int b, int c) {
    return a;
}
```
```c solution
int max3(int a, int b, int c) {
    int m = a;
    if (b > m)
        m = b;
    if (c > m)
        m = c;
    return m;
}
```
```c tests
int main(void) {
    CHECK_INT(max3(1, 2, 3), 3);
    CHECK_INT(max3(3, 2, 1), 3);
    CHECK_INT(max3(2, 3, 1), 3);
    CHECK_INT(max3(-5, -9, -7), -5);
    CHECK_INT(max3(4, 4, 4), 4);
    return CM_DONE();
}
```
- **L2** Assume the first value is the largest so far.
- **L3–L4** If `b` is larger than the current maximum, it becomes the new maximum.
- **L5–L6** The same check for `c`. After two comparisons, `m` holds the largest of the three.
- **L7** Return it. This "running maximum" pattern scales to any number of values (Module 06 uses it on arrays).
:::

## 1.4 Formatted output with printf

`printf(format, args...)` prints the **format string**. Each **conversion specification** (starting with `%`) is replaced by the next argument.

| Specifier | Argument type | Example | Prints |
|---|---|---|---|
| `%d` / `%i` | `int` | `printf("%d", -42)` | `-42` |
| `%u` | `unsigned int` | `printf("%u", 42u)` | `42` |
| `%ld` / `%lld` | `long` / `long long` | `printf("%ld", 5000000000L)` | `5000000000` |
| `%zu` | `size_t` (result of `sizeof`) | `printf("%zu", sizeof(int))` | `4` |
| `%f` | `double` | `printf("%f", 3.14159)` | `3.141590` |
| `%.2f` | `double`, 2 decimals | `printf("%.2f", 3.14159)` | `3.14` |
| `%e` / `%g` | `double`, scientific / shortest | `printf("%e", 1234.5)` | `1.234500e+03` |
| `%c` | character (`int`) | `printf("%c", 'A')` | `A` |
| `%s` | string (`char *`) | `printf("%s", "hi")` | `hi` |
| `%x` / `%X` / `%o` | `unsigned`, hex / octal | `printf("%x", 255)` | `ff` |
| `%p` | pointer (`void *`) | `printf("%p", (void *)&x)` | `0x7ffd…` |
| `%%` | — | `printf("100%%")` | `100%` |

**Width, precision and flags** go between the `%` and the letter: `%8d` (right-align in 8 columns), `%-8s` (left-align), `%08.3f` (zero-pad to 8 columns, 3 decimals), `%+d` (always show the sign).

```c
#include <stdio.h>

int main(void) {
    printf("[%d] [%5d] [%-5d] [%05d] [%+d]\n", 42, 42, 42, 42, 42);
    printf("[%f] [%.2f] [%8.3f] [%e] [%g]\n", 3.14159, 3.14159, 3.14159, 31415.9, 0.0001);
    printf("[%s] [%10s] [%-10s] [%.3s]\n", "C rocks", "right", "left", "truncate");
    printf("[%c%c%c] [%x] [%X] [%#o] [%#x]\n", 'a', 'b', 'c', 255, 255, 8, 255);
    printf("sizeof(double) = %zu bytes, 50%% done\n", sizeof(double));
    printf("%-10s|%8s|%8s\n", "item", "qty", "price");
    printf("%-10s|%8d|%8.2f\n", "coffee", 2, 3.5);
    printf("%-10s|%8d|%8.2f\n", "croissant", 1, 2.25);
    return 0;
}
```

:::warn The specifier must match the argument type
`printf` cannot check its arguments at run time: it trusts the format string. Passing a `double` to `%d`, or an `int` to `%s`, is **undefined behaviour**. The output may be garbage, or the program may crash. Always compile with `-Wall`: GCC then checks format strings against the argument types.
:::

```c warn
#include <stdio.h>

int main(void) {
    double average = 7.5;
    printf("average = %d\n", average);   /* wrong specifier: GCC warns (-Wformat) */
    return 0;
}
```

:::quiz single
Which call prints `  3.14` (two spaces, then 3.14, six characters in total)?
- [ ] `printf("%2.2f", 3.14159)`
- [x] `printf("%6.2f", 3.14159)`
- [ ] `printf("%.6f", 3.14159)`
- [ ] `printf("%-6.2f", 3.14159)`
> Width 6 (the total field width, including the decimal point) and precision 2 (the digits after the point), right-aligned by default. `%-6.2f` would put the padding on the right.
:::

:::quiz multi
Which pairs of specifier and argument are correct?
- [x] `%zu` with `sizeof(int)`
- [ ] `%d` with `2.5`
- [x] `%s` with `"text"`
- [x] `%c` with `'x'`
- [ ] `%f` with `10` (an `int` literal)
> `10` is an `int`. Use `%d` for it, or write `10.0` to make it a `double`. `sizeof` yields `size_t`, whose specifier is `%zu`.
:::

`snprintf(buffer, size, format, ...)` works like `printf` but writes into a character array, never more than `size` bytes including the terminating `'\0'`. Exercises use it because text in memory is easy to test.

:::exercise Format a price
Write `void format_price(char *buf, size_t size, long cents)` that stores the price as dollars with exactly two decimals into `buf`, for example `1205` → `"$12.05"` and `7` → `"$0.07"`. Negative amounts are refunds: `-250` → `"-$2.50"`. Use `snprintf` with integer arithmetic only (no floating point: money must be exact).
```c starter
#include <stdio.h>

void format_price(char *buf, size_t size, long cents) {
    snprintf(buf, size, "$%ld", cents);
}
```
```c solution
#include <stdio.h>

void format_price(char *buf, size_t size, long cents) {
    const char *sign = "";
    if (cents < 0) {
        sign = "-";
        cents = -cents;
    }
    snprintf(buf, size, "%s$%ld.%02ld", sign, cents / 100, cents % 100);
}
```
```c tests
int main(void) {
    char b[32];
    format_price(b, sizeof b, 1205);   CHECK_STR(b, "$12.05");
    format_price(b, sizeof b, 7);      CHECK_STR(b, "$0.07");
    format_price(b, sizeof b, 100);    CHECK_STR(b, "$1.00");
    format_price(b, sizeof b, -250);   CHECK_STR(b, "-$2.50");
    format_price(b, sizeof b, 123456789); CHECK_STR(b, "$1234567.89");
    char tiny[4];
    format_price(tiny, sizeof tiny, 1205);  CHECK_STR(tiny, "$12");
    return CM_DONE();
}
```
- **L1** `snprintf` is declared in `<stdio.h>`.
- **L3** `buf` points to the caller's character array. `size` is its capacity in bytes (`size_t` is the type of sizes).
- **L4** `sign` points to a string literal, initially the empty string `""`.
- **L5–L8** For a negative amount, remember a minus sign and continue with the absolute value. That keeps the arithmetic simple: `-250 / 100` would be `-2` and `-250 % 100` would be `-50`, which would print as `-2.-50`.
- **L9** `%s` prints the sign. `$` is literal. `%ld` prints the whole dollars (`cents / 100`, integer division truncates). `.` is literal. `%02ld` prints the remainder with **at least 2 digits, zero-padded**, so 7 cents becomes `07`. `snprintf` never writes past `size` bytes and always ends the text with `'\0'`, so the 4-byte buffer in the last test holds `"$12"`, safely truncated.
:::

## 1.5 Errors, warnings and the compiler as your ally

The compiler reports two kinds of problems:

- **Errors** violate the language rules (a missing `;`, an undeclared name, mismatched types). No executable is produced.
- **Warnings** flag legal code that is almost certainly a bug (an uninitialised variable, a wrong `printf` format, `if (x = 0)`). An executable *is* produced, and it *is* buggy.

Always compile with **`-Wall -Wextra`** (and in projects, `-Werror` to turn warnings into errors). Read diagnostics from the **first** one. Later errors are often consequences of the first.

```c error
#include <stdio.h>

int main(void) {
    int total = 0
    for (int i = 1; i <= 10; i++)
        total += i;
    printf("%d\n", totl);
    return 0;
}
```

Run it and read GCC's messages. Each line has the form `file:line:column: error: message`, plus a caret `^` that points at the spot. Two separate mistakes:

1. `expected ',' or ';' before 'for'`: the missing semicolon is on line 4, but GCC only notices at the next token (line 5). **The real error is often just before the reported position.**
2. `'totl' undeclared ... did you mean 'total'?`: a typo, and GCC even suggests the fix.

A warning that points to a real bug:

```c warn
#include <stdio.h>

int main(void) {
    int count = 3;
    if (count = 0)                 /* assignment, not comparison! */
        printf("empty\n");
    else
        printf("count is %d\n", count);
    return 0;
}
```

`count = 0` *assigns* 0 and evaluates to 0 (false), so the program prints "count is 0", which is wrong twice over. GCC warns `suggest parentheses around assignment used as truth value`. The fix is `==`.

:::tip The flags to use, every time
`gcc -std=c17 -Wall -Wextra -Wpedantic -g -O0 -fsanitize=address,undefined prog.c -o prog` while developing. Then `-O2` without sanitizers for release builds. `-g` adds debug information for `gdb`, and the sanitizers report memory errors with file and line numbers.
:::

:::quiz single
GCC reports `error: expected ';' before 'return'` on line 9. Where is the missing semicolon most likely to be?
- [ ] On line 9, after `return`
- [x] At the end of the previous statement, on line 8 or earlier
- [ ] In the header file `stdio.h`
- [ ] Nowhere: it's a linker error
> The parser notices the missing `;` only when it meets the next token, `return`.
:::

:::quiz multi
Which statements about compiler warnings are true?
- [x] Code that compiles with warnings still produces an executable
- [x] `-Wall -Wextra` enable many useful warnings that are off by default
- [ ] Warnings can be ignored safely because the program compiled
- [x] `-Werror` makes the build fail on any warning
> Most warnings point to real bugs: uninitialised variables, format mismatches, assignments used as conditions. Treat them as errors.
:::

:::exercise Fix the average
The starter function is supposed to return the average of three integers as a `double`, but it has two bugs: one makes the result lose its fractional part, the other uses the wrong divisor. Fix both. (`average3(1, 2, 2)` must be `1.666…`.)
```c starter
double average3(int a, int b, int c) {
    double avg = (a + b + c) / 2;
    return avg;
}
```
```c solution
double average3(int a, int b, int c) {
    double avg = (a + b + c) / 3.0;
    return avg;
}
```
```c tests
int main(void) {
    CHECK_DBL(average3(1, 2, 2), 5.0 / 3.0, 1e-12);
    CHECK_DBL(average3(3, 3, 3), 3.0, 1e-12);
    CHECK_DBL(average3(-1, 0, 0), -1.0 / 3.0, 1e-12);
    CHECK_DBL(average3(1, 1, 2), 4.0 / 3.0, 1e-12);
    return CM_DONE();
}
```
- **L2** Bug 1: the divisor must be 3. Bug 2: `(a + b + c) / 3` divides **two ints**, so C performs *integer division* and throws away the fraction (5 / 3 → 1) *before* the result is converted to `double`. Writing `3.0` makes the divisor a `double`, so the `int` sum is converted to `double` and the division keeps the fraction. (Module 03 explains these *usual arithmetic conversions*.)
- **L3** Return the exact average.
:::

## 1.6 Exit status and talking to the operating system

`main`'s return value goes back to whoever started the program, such as a shell or a build script. By convention, **0 = success** and **non-zero = failure**. `<stdlib.h>` defines `EXIT_SUCCESS` and `EXIT_FAILURE`, and `exit(status)` ends the program from anywhere.

```c exit
#include <stdio.h>
#include <stdlib.h>

int check_config(int value) {
    if (value < 0) {
        fprintf(stderr, "error: value must be non-negative, got %d\n", value);
        exit(EXIT_FAILURE);           /* terminates the whole program immediately */
    }
    return value * 2;
}

int main(void) {
    printf("ok: %d\n", check_config(21));
    printf("ok: %d\n", check_config(-1));   /* never prints */
    return EXIT_SUCCESS;
}
```

Notice the three standard streams. `stdout` (`printf`) is for normal output, and `stderr` (`fprintf(stderr, ...)`) is for errors. They are separate, so you can redirect them separately: `./prog > out.txt 2> errors.txt`. In a shell, `echo $?` prints the last exit status, and `./build && ./test` runs the tests only if the build exited with 0.

:::figure A process and its three standard streams
<svg class="dg" viewBox="0 0 640 200" width="640" role="img">
<defs><marker id="ah6" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<rect class="boxa" x="240" y="50" width="160" height="100" rx="12"/><text x="320" y="95" text-anchor="middle" class="b lg">your program</text><text x="320" y="118" text-anchor="middle" class="sm t-mut">a running process</text>
<rect class="box" x="20" y="80" width="130" height="40" rx="6"/><text x="85" y="105" text-anchor="middle">keyboard / file</text>
<line class="lnA" x1="150" y1="100" x2="236" y2="100" marker-end="url(#ah6)"/><text x="193" y="92" text-anchor="middle" class="mono sm">stdin (0)</text>
<rect class="box" x="500" y="30" width="130" height="40" rx="6"/><text x="565" y="55" text-anchor="middle">terminal / file</text>
<line class="lnA" x1="400" y1="75" x2="496" y2="52" marker-end="url(#ah6)"/><text x="448" y="52" text-anchor="middle" class="mono sm">stdout (1)</text>
<rect class="boxr" x="500" y="130" width="130" height="40" rx="6"/><text x="565" y="155" text-anchor="middle">terminal / log</text>
<line class="lnR" x1="400" y1="125" x2="496" y2="148" marker-end="url(#ah6)"/><text x="448" y="160" text-anchor="middle" class="mono sm">stderr (2)</text>
<text x="320" y="185" text-anchor="middle" class="sm t-mut">return value of main → exit status → $? in the shell</text>
</svg>
:::

:::quiz single
A script runs `./compile && ./run_tests`. When does `./run_tests` run?
- [x] Only if `./compile` exited with status 0
- [ ] Only if `./compile` printed nothing
- [ ] Always
- [ ] Only if `./compile` exited with a non-zero status
> `&&` in the shell means "run the next command if the previous one succeeded", and success means exit status 0.
:::

:::quiz multi
Which statements are correct?
- [x] `exit(EXIT_FAILURE)` ends the program even when called deep inside other functions
- [x] Error messages should go to `stderr` so they don't mix with normal output
- [ ] Returning 1 from `main` means success
- [x] `return 0;` at the end of `main` and `exit(0)` both report success
> Since C99, reaching the closing `}` of `main` without `return` also returns 0, but write it explicitly.
:::

:::exercise Clamp a value
Write `int clamp(int x, int lo, int hi)` that returns `lo` if `x < lo`, `hi` if `x > hi`, and `x` otherwise. You may assume `lo <= hi`. Programs use clamping to keep values such as volume levels or pixel intensities within valid ranges.
```c starter
int clamp(int x, int lo, int hi) {
    return x;
}
```
```c solution
int clamp(int x, int lo, int hi) {
    if (x < lo)
        return lo;
    if (x > hi)
        return hi;
    return x;
}
```
```c tests
int main(void) {
    CHECK_INT(clamp(5, 0, 10), 5);
    CHECK_INT(clamp(-3, 0, 10), 0);
    CHECK_INT(clamp(42, 0, 10), 10);
    CHECK_INT(clamp(0, 0, 10), 0);
    CHECK_INT(clamp(10, 0, 10), 10);
    CHECK_INT(clamp(7, 7, 7), 7);
    return CM_DONE();
}
```
- **L2–L3** Below the range: return the lower bound immediately. An early `return` exits the function.
- **L4–L5** Above the range: return the upper bound.
- **L6** Otherwise the value is already inside `[lo, hi]`: return it unchanged. Note the boundary tests: `clamp(0, 0, 10)` and `clamp(10, 0, 10)` must return the bound itself, so the comparisons are strict (`<` and `>`).
:::

## Module project: a receipt printer with a spending chart

**Goal.** Write a complete program that prints a shop receipt like a real till: an aligned table of items (name, quantity, unit price, line total), subtotal, 15% VAT rounded to the nearest cent, total, and a horizontal bar chart showing each item's share of the subtotal. All money is handled in **integer cents** (never floating point), and the program returns a non-zero exit status if any item is invalid.

Expected output:

```text
==============================================
                 CORNER CAFE
==============================================
ITEM              QTY     UNIT       TOTAL
----------------------------------------------
Espresso            2     2.80        5.60
Croissant           3     2.15        6.45
Orange juice        1     3.90        3.90
Sandwich            2     6.50       13.00
----------------------------------------------
Subtotal                             28.95
VAT 15%                               4.34
TOTAL                                33.29
==============================================
Share of subtotal:
Espresso       |#####                     19.3%
Croissant      |######                    22.3%
Orange juice   |###                       13.5%
Sandwich       |###########               44.9%
```

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <stdlib.h>

#define WIDTH 46
#define BAR_MAX 25
#define VAT_PERCENT 15

static void rule(char c) {
    for (int i = 0; i < WIDTH; i++)
        putchar(c);
    putchar('\n');
}

static void money(long cents, int width) {
    char buf[32];
    snprintf(buf, sizeof buf, "%ld.%02ld", cents / 100, cents % 100);
    printf("%*s", width, buf);
}

int main(void) {
    const char *names[] = {"Espresso", "Croissant", "Orange juice", "Sandwich"};
    int qty[] = {2, 3, 1, 2};
    long unit[] = {280, 215, 390, 650};
    int n = sizeof qty / sizeof qty[0];
    long line_total[4];
    long subtotal = 0;

    for (int i = 0; i < n; i++) {
        if (qty[i] <= 0 || unit[i] < 0) {
            fprintf(stderr, "invalid item: %s\n", names[i]);
            return EXIT_FAILURE;
        }
        line_total[i] = qty[i] * unit[i];
        subtotal += line_total[i];
    }
    long vat = (subtotal * VAT_PERCENT + 50) / 100;
    long total = subtotal + vat;

    rule('=');
    printf("%*s\n", (WIDTH + 11) / 2, "CORNER CAFE");
    rule('=');
    printf("%-16s%5s%9s%12s\n", "ITEM", "QTY", "UNIT", "TOTAL");
    rule('-');
    for (int i = 0; i < n; i++) {
        printf("%-16s%5d", names[i], qty[i]);
        money(unit[i], 9);
        money(line_total[i], 12);
        putchar('\n');
    }
    rule('-');
    printf("%-30s", "Subtotal");  money(subtotal, 12); putchar('\n');
    printf("%-30s", "VAT 15%");   money(vat, 12);      putchar('\n');
    printf("%-30s", "TOTAL");     money(total, 12);    putchar('\n');
    rule('=');

    printf("Share of subtotal:\n");
    for (int i = 0; i < n; i++) {
        int bar = (int)((line_total[i] * BAR_MAX + subtotal / 2) / subtotal);
        printf("%-15s|", names[i]);
        for (int k = 0; k < BAR_MAX; k++)
            putchar(k < bar ? '#' : ' ');
        printf("%5.1f%%\n", 100.0 * line_total[i] / subtotal);
    }
    return EXIT_SUCCESS;
}
```
- **L1–L2** `stdio.h` for `printf`/`putchar`/`snprintf`/`fprintf`, and `stdlib.h` for `EXIT_SUCCESS`/`EXIT_FAILURE`.
- **L4–L6** *Object-like macros* (Module 12) name the layout constants: receipt width, maximum bar length and VAT rate. Changing one number reformats everything.
- **L8–L12** `rule` prints a horizontal line of `WIDTH` copies of `c` followed by a newline. `static` keeps the helper private to this file. `putchar` writes one character.
- **L14–L18** `money` formats cents as `D.CC` into a local buffer (zero-padding the cents with `%02ld`), then prints it **right-aligned** in a field of `width` columns. `%*s` takes the width from an argument, so one helper serves several column widths.
- **L21–L23** Parallel arrays describe the items: names (pointers to string literals), quantities and unit prices **in cents**. Integer cents avoid binary floating-point rounding (0.1 cannot be represented exactly, Module 02).
- **L24** The number of elements: total array size divided by the size of one element. This idiom only works on real arrays, not on pointers (Module 06).
- **L25–L26** Storage for each line total, and the running subtotal (initialised to 0: local variables start as garbage).
- **L28–L35** Validate each item. On bad data, report to **stderr** and return a failure status (`EXIT_FAILURE`), so a calling script can detect the problem. Otherwise compute the line total and add it to the subtotal. `qty[i] * unit[i]` multiplies an `int` by a `long`, so it is done in `long`.
- **L36** VAT rounded to the **nearest** cent: adding 50 before dividing by 100 rounds half up (2895 × 15 = 43425 → (43425 + 50) / 100 = 434). Plain integer division would always round down.
- **L37** The grand total.
- **L39–L41** Header: a rule, the shop name roughly centred (field width `(46 + 11) / 2 = 28` right-aligns the 11-character title so that it ends near the middle), and another rule.
- **L42** Column headings. `%-16s` left-aligns the name column, and `%5s`, `%9s` and `%12s` right-align the numeric columns. The widths add up to 42, and the money columns line up with the rows below.
- **L44–L49** One row per item: name, quantity, then the two money columns via `money`. The widths match the headings exactly, which is the whole trick of tabular `printf` output.
- **L51–L53** Summary lines: a 30-column left-aligned label, then a 12-column money field, giving the same right edge as the table (16 + 5 + 9 = 30).
- **L56–L63** The bar chart. Each bar's length is the item's share of `BAR_MAX` characters, rounded to the nearest whole character (adding `subtotal / 2` before dividing rounds half up). The inner loop prints `#` for the bar and spaces to pad, so the percentages line up. The percentage itself is computed in `double` (`100.0 * ...` converts the operands) and printed with one decimal. `%%` prints a literal percent sign.
- **L64** Success.

**Extensions to try:** read the items from standard input with `scanf` (Module 13), sort them by total before charting (Module 16), or add a discount line and a "change due" calculation.
:::
