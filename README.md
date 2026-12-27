# C Mastery: from first program to systems programming

An exhaustive, interactive, open C course in **29 modules (~270 hours)**. It takes you from `hello, world` to memory layout, pointers, the heap, hand-built data structures, undefined behaviour and security, performance engineering, threads, POSIX systems programming — a complete bytecode language implementation — and then professional practice: debugging and profiling tools, linking and the ABI, network programming, Unicode, modern C23 and embedded C.

**▶ Open the course website: https://gokaran-shukla.github.io/c-course/**

## Built on twenty books

Every module ends with **Twenty books, one chapter**: what the books agree on about its topic, what each adds, and where they differ. The site's Book Map lists 262 chapters and links each to the sections that teach its main topics. The text, programs and exercises are original; nothing is copied from the books.

1. *The C Programming Language*, Brian W. Kernighan and Dennis M. Ritchie (2nd ed., 1988)
2. *C Programming: A Modern Approach*, K. N. King (2nd ed., 2008)
3. *C Primer Plus*, Stephen Prata (6th ed., 2013)
4. *Modern C*, Jens Gustedt (2nd ed., 2019)
5. *Effective C*, Robert C. Seacord (2nd ed., 2024)
6. *21st Century C*, Ben Klemens (2nd ed., 2014)
7. *Expert C Programming: Deep C Secrets*, Peter van der Linden (1994)
8. *C Traps and Pitfalls*, Andrew Koenig (1989)
9. *Understanding and Using C Pointers*, Richard Reese (2013)
10. *C: A Reference Manual*, Samuel P. Harbison III and Guy L. Steele Jr. (5th ed., 2002)
11. *The Practice of Programming*, Brian W. Kernighan and Rob Pike (1999)
12. *C Interfaces and Implementations*, David R. Hanson (1996)
13. *Secure Coding in C and C++*, Robert C. Seacord (2nd ed., 2013)
14. *Algorithms in C, Parts 1–4*, Robert Sedgewick (3rd ed., 1998)
15. *Computer Systems: A Programmer's Perspective*, Randal E. Bryant and David R. O'Hallaron (3rd ed., 2015)
16. *Advanced Programming in the UNIX Environment*, W. Richard Stevens and Stephen A. Rago (3rd ed., 2013)
17. *The Linux Programming Interface*, Michael Kerrisk (2010)
18. *Linkers and Loaders*, John R. Levine (1999)
19. *Crafting Interpreters, Part III*, Robert Nystrom (2021)
20. *Beej's Guide to Network Programming*, Brian "Beej" Hall (online, kept up to date)

## What makes it different

- **Run and edit every example in your browser.** Code is compiled with GCC (`-std=c17 -Wall -Wextra`) on a remote compiler service and executed; compiler errors, warnings, output and exit codes are shown. A **🛡 Sanitizers** switch adds AddressSanitizer and UndefinedBehaviorSanitizer, so buffer overflows, use-after-free, leaks and signed overflow are reported precisely.
- **Heavy use of graphics:**
  - **🧠 Step-through memory diagrams**: stack frames, heap blocks, static data and pointer arrows, line by line, including dangling pointers, linked lists, trees and per-thread stacks.
  - **Diagrams of every key idea**: struct layouts with padding, memory maps, cache hierarchies, pipelines, deadlocks, stack smashing and parse trees.
  - **Interactive widgets**:
    - two's-complement bits, IEEE-754 floats, endianness, pointer arithmetic, struct padding, ASCII and bitwise operators;
    - a sorting visualiser, binary search and growth rates;
    - an edit-distance DP table, a cache simulator and Amdahl's law.
- **A quiz after every concept** (280 questions, single-answer and multiple-answer), each with an explanation.
- **140 auto-graded coding exercises — one per concept.** Write C in the browser, press ▶ Run tests, and see exactly which checks pass. Every exercise is followed by a **full line-by-line explanation** of the solution.
- **An ambitious project after every module**, with a complete solution explained line by line. The projects include:
  - an allocator stress tester, a JSON value printer, a ring-buffer logger library;
  - a line editor with undo and a Dijkstra route planner;
  - a sorting lab, a fuzz-tested config parser and a box-blur optimisation;
  - a thread pool rendering the Mandelbrot set, a Unix shell, and a bytecode language with a VM;
  - a guard-byte debugging allocator, a mini readelf, a poll-based HTTP server and a printf implementation.
- **Practice Arena:** random exams drawn from the whole course, plus a personal review deck of the questions you got wrong.
- **Progress tracking** (stored locally), full-text search, dark mode, keyboard shortcuts (`/` to search, `n`/`p` for the next or previous module), and print-friendly pages.
- **Everything is verified:** `tools/check.py` compiles and runs every example with sanitizers, checks that every exercise's solution passes and every starter fails, and validates every line reference in the explanations.

## Syllabus

| # | Module | Part |
|---|---|---|
| 01 | How C Works: From Source Code to a Running Program | I · Foundations |
| 02 | Data in Memory: Integers, Floating Point and Characters | I |
| 03 | Operators, Expressions and Bit Manipulation | I |
| 04 | Control Flow: Decisions and Loops | I |
| 05 | Functions and the Call Stack | I |
| 06 | ★ Arrays: Contiguous Memory | II · Memory and Pointers |
| 07 | ★ Pointers: Addresses You Can Hold | II |
| 08 | ★ Strings: Characters, Terminators and Text Processing | II |
| 09 | ★ Dynamic Memory: The Heap, Ownership and Leaks | II |
| 10 | ★ Structs, Unions and Enums | II |
| 11 | ★ Advanced Pointers: Function Pointers, `void *`, Multi-level Indirection | II |
| 12 | The Preprocessor, Multi-File Programs and Build Tools | III · Building Real Programs |
| 13 | Input, Output and Files | III |
| 14 | ★ Data Structures I: Linear Structures | III |
| 15 | ★ Data Structures II: Hashing, Trees, Heaps and Graphs | III |
| 16 | ★ Algorithms and Complexity | III |
| 17 | ★ Undefined Behaviour, Security and Testing | III |
| 18 | Performance Engineering | III |
| 19 | Concurrency with Threads and Atomics | IV · Systems and Expert |
| 20 | Systems Programming with POSIX | IV |
| 21 | ★ Capstone: Building a Programming Language | IV |
| 22 | Debugging, Profiling and Build Tooling | V · Professional C |
| 23 | Linking, Libraries and the ABI | V |
| 24 | Network Programming with Sockets | V |
| 25 | C in Practice: Variadics, Non-local Jumps, Unicode, Modern C and Embedded | V |
| 26 | Balanced Trees, Radix Sorting and Tries | VI |
| 27 | Files, Daemons, Shared Memory and Terminals | VI |
| 28 | Interfaces, Atoms, Exceptions and Big Numbers | VI |
| 29 | Objects, Closures and Garbage Collection in C | VI |

## Repository layout

```text
content/        course source: one Markdown file per module (+ study plan, cheat sheet)
assets/         front-end: app.js (runner, quizzes, exercises), memviz.js, widgets.js, harness.h, style.css
tools/build.py  static-site generator  ->  docs/  (served by GitHub Pages)
tools/check.py  compiles and runs every example with sanitizers, validates exercises and line references
tools/refs.py   prints each line reference next to the code line it points at
docs/           the generated website (do not edit by hand)
```

### Authoring syntax

````text
```c          compiled + run (must be warning-free, exit 0 under sanitizers)
```c error    must fail to compile or fail at run time (sanitizer report)
```c warn     must produce a compiler warning
```c exit     must exit with a non-zero status
```c norun    display only
```stdin      directly after a c block: the program's standard input

:::quiz single | multi            :::answer Optional title         :::note / warn / deep / tip
Question                          markdown (hidden until clicked)  callout box
- [ ] wrong                       :::                              :::
- [x] right
> explanation
:::

:::exercise Title
prompt
```c starter      ```c solution      ```c tests
...               ...                int main(void) { CHECK_INT(f(2), 4); return CM_DONE(); }
```               ```                ```
- **L3–L5** line-by-line explanation (references into the solution)
:::

:::mem Title          step-through memory diagram (optional ```c block, then steps)
@ LINE | caption
stack main
  x : int = 5 *
  p : int* -> main.x
heap
  #b1 : int[3] = 1 | 2 | 3
:::

:::figure caption + inline SVG     :::flow a -> [stage] -> b     :::cells / :::layout / :::memmap
:::widget intbits | floatbits | endian | ptrarith | structpad | ascii | bitops | sortviz | bsearch | bigo | editdist | cachesim | amdahl
````

### Build locally

```bash
python3 -m pip install markdown pygments
python3 tools/check.py          # compile and run every example (needs gcc with ASan/UBSan)
python3 tools/check.py "07-*"   # just one module
python3 tools/build.py          # generate docs/
python3 -m http.server -d docs 8000   # open http://localhost:8000
```

## License

Course text: CC BY 4.0. Code: MIT. See `LICENSE`.

## Author

**Gokaran Shukla** — computational condensed matter physicist

[GitHub](https://github.com/Gokaran-Shukla) · [Website](https://gokaran-shukla.github.io) · [Google Scholar](https://scholar.google.com/citations?user=ChR9ktYAAAAJ) · [ORCID](https://orcid.org/0000-0001-9332-3332)
