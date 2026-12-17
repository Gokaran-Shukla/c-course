# Cheat sheet

The essentials of the whole course on one page. Each section links back to its module.

## Build commands ([Module 1](modules/01-how-c-works.html), [Module 12](modules/12-preprocessor-and-modules.html))

| Purpose | Command |
|---|---|
| debug build (use always while learning) | `gcc -std=c17 -Wall -Wextra -Wpedantic -g -fsanitize=address,undefined prog.c -o prog` |
| optimised build | `gcc -std=c17 -O2 -Wall -Wextra prog.c -o prog` |
| threads / math | add `-pthread` / `-lm` (after the source files) |
| stop after a stage | `-E` preprocess · `-S` assembly · `-c` object file |
| data-race detection | `-fsanitize=thread` (not together with `address`) |
| multi-file | `gcc -c a.c && gcc -c b.c && gcc a.o b.o -o prog`, or a Makefile |

## Types and sizes on x86-64 Linux ([Module 2](modules/02-types-and-data.html))

| Type | Bytes | printf | Range / notes |
|---|---|---|---|
| `char` | 1 | `%c` `%d` | signedness is implementation-defined (signed on x86) |
| `short` | 2 | `%hd` | −32 768 … 32 767 |
| `int` | 4 | `%d` | about ±2.1 × 10⁹ |
| `long` | 8 | `%ld` | (4 on 64-bit Windows) |
| `long long` | 8 | `%lld` | about ±9.2 × 10¹⁸ |
| `size_t` | 8 | `%zu` | unsigned; result of `sizeof` |
| `float` / `double` | 4 / 8 | `%f` `%g` | ~7 / ~16 significant digits |
| pointer | 8 | `%p` | cast to `void *` for `%p` |
| `int32_t`, `uint8_t`, … | exact | `PRId32` … | from `<stdint.h>` / `<inttypes.h>` — use for file formats |

## Operator precedence, tightest first ([Module 3](modules/03-operators-and-expressions.html))

`()` `[]` `->` `.` postfix `++` › unary `! ~ - * & sizeof (cast)` prefix `++` › `* / %` › `+ -` › `<< >>` › `< <= > >=` › `== !=` › `&` › `^` › `|` › `&&` › `||` › `?:` › assignment › `,`

Traps: `a & mask == 0` means `a & (mask == 0)`; `*p++` increments the pointer; `x << n` for n ≥ width is undefined.

## Pointers in one table ([Module 7](modules/07-pointers.html), [Module 11](modules/11-advanced-pointers.html))

| Declaration | Meaning |
|---|---|
| `int *p` | pointer to int |
| `const int *p` | pointer to read-only int (can't write `*p`) |
| `int *const p` | read-only pointer (can't change `p`) to int |
| `int **pp` | pointer to pointer to int — e.g. to change a caller's pointer |
| `int (*a)[10]` | pointer to an array of 10 ints |
| `int *a[10]` | array of 10 pointers |
| `int (*f)(int, int)` | pointer to a function taking two ints, returning int |
| `void *` | generic pointer: no arithmetic, no dereference without a cast |

`a[i]` ≡ `*(a + i)`. Pointer arithmetic counts **elements**, not bytes. Arrays decay to pointers when passed to functions — **pass the length too**.

## Strings ([Module 8](modules/08-strings.html))

- A string is a `char` array ending in `'\0'`; `strlen` doesn't count it, the array needs room for it.
- Bounded and safe: `snprintf(buf, sizeof buf, …)`, `fgets(buf, sizeof buf, f)`, `memcpy` with checked lengths.
- Avoid: `gets` (removed), `strcpy`/`strcat`/`sprintf` with untrusted input, `scanf("%s")` without a width, `strncpy` (may not terminate).
- Compare with `strcmp(a, b) == 0`, never `a == b`. String literals are read-only.

## Dynamic memory rules ([Module 9](modules/09-dynamic-memory.html))

```c norun
T *p = malloc(n * sizeof *p);        /* sizeof *p: right even if T changes */
if (p == NULL) { /* handle */ }
T *tmp = realloc(p, m * sizeof *p);  /* never p = realloc(p, …): leaks on failure */
if (tmp) p = tmp;
free(p); p = NULL;                    /* free once; NULL the pointer */
```

Every allocation has exactly one **owner** responsible for freeing it. Document who owns what in each function's comment. `calloc` zeroes and checks `n * size` for overflow.

## Data structures ([Modules 14](modules/14-data-structures-linear.html) and [15](modules/15-data-structures-nonlinear.html))

| Structure | Lookup | Insert | Delete | Notes |
|---|---|---|---|---|
| dynamic array | O(1) index | O(1)* at end | O(n) middle | grow ×2 with checked `realloc` |
| linked list | O(n) | O(1) at a node | O(1) at a node | use `Node **` to avoid head special cases |
| ring buffer | O(1) | O(1) | O(1) | power-of-two capacity, `i & (cap − 1)` |
| hash table | O(1) avg | O(1)* avg | O(1) avg | FNV-1a; load factor < 0.75; resize ×2 |
| balanced BST | O(log n) | O(log n) | O(log n) | sorted iteration, range queries |
| binary heap | O(1) min | O(log n) | O(log n) min | children of i: 2i+1, 2i+2 |

\* amortised.

## Undefined behaviour to never write ([Module 17](modules/17-undefined-behaviour-security-testing.html))

signed overflow · out-of-bounds access · use after free · double free · uninitialised reads · null dereference · shifts ≥ width or of negative values · `i = i++` · strict-aliasing violations · data races · modifying a string literal · returning the address of a local.

Check before overflowing: `if (b > 0 && a > INT_MAX - b) /* overflow */`. Multiply sizes safely: `if (n > SIZE_MAX / size) /* overflow */`.

## Files and I/O ([Module 13](modules/13-input-output-and-files.html))

| Task | Function | Check |
|---|---|---|
| open | `fopen(path, "r"/"w"/"a"/"rb"/"wb")` | NULL → `perror` |
| read a line | `fgets(buf, sizeof buf, f)` | NULL at EOF or on error; `ferror(f)` tells which |
| parse a number | `strtol(s, &end, 10)` | `end == s`, `*end != '\0'`, `errno == ERANGE` |
| binary | `fread`/`fwrite(ptr, size, count, f)` | returns the number of **items** |
| close | `fclose(f)` | can fail (final flush) |
| portable integers | shifts: `p[0] = v; p[1] = v >> 8; …` | never `fwrite` a struct for other machines |

## Performance ([Module 18](modules/18-performance.html))

Measure first (`clock_gettime(CLOCK_MONOTONIC)`, `perf`), with `-O2`. Then: better algorithm › sequential memory access (row-major loops, arrays over linked nodes) › compact data (field order, SoA, hot/cold split) › help the optimiser (`restrict`, `static`, `const`) › branch-free code where branches are unpredictable.

## Threads ([Module 19](modules/19-concurrency.html))

```c norun
pthread_create(&t, NULL, fn, arg);   pthread_join(t, NULL);
pthread_mutex_lock(&m);  /* critical section */  pthread_mutex_unlock(&m);
while (!cond) pthread_cond_wait(&cv, &m);        /* always a while loop */
atomic_fetch_add(&counter, 1);                   /* <stdatomic.h> */
```

Share nothing if you can; lock in a fixed global order; never call unknown code while holding a lock; compile tests with `-fsanitize=thread`.

## POSIX processes ([Module 20](modules/20-posix-systems-programming.html))

| Call | Purpose |
|---|---|
| `read` / `write` | raw I/O — may transfer fewer bytes than asked: loop |
| `dup2(fd, 1)` | redirect stdout to `fd` (flush stdio first) |
| `fork()` | 0 in the child, the child's pid in the parent |
| `execvp(file, argv)` | replace the program; returns only on error |
| `waitpid(pid, &st, 0)` | reap a child; decode with `WIFEXITED`/`WEXITSTATUS` |
| `pipe(fds)` | `fds[0]` read end, `fds[1]` write end — close unused ends |
| `sigaction` | install a handler; handler only sets a `volatile sig_atomic_t` flag |
| `mmap` / `munmap` | map a file or anonymous memory |

## Debugging and tooling ([Module 22](modules/22-debugging-and-tooling.html))

| Command | Does |
|---|---|
| `gdb ./prog` → `break f`, `run`, `bt`, `p x`, `next`, `step`, `finish` | breakpoints, backtrace, inspect, step over / into / out |
| `watch x` | stop whenever `x` changes |
| `valgrind --leak-check=full ./prog` | leaks and invalid accesses, no recompile needed |
| `perf record -g ./prog` then `perf report` | where the time goes, with call graphs |
| `cmake -S . -B build && cmake --build build` | configure and build out of tree |

## Linking ([Module 23](modules/23-linking-libraries-abi.html))

| Command | Does |
|---|---|
| `nm -C file.o` | list symbols: `T` defined, `U` undefined, `t` static |
| `ldd ./prog` | which shared libraries a program loads |
| `readelf -h -S file` / `objdump -d file` | ELF header and sections / disassembly |
| `ar rcs libx.a a.o b.o` | build a static library |
| `gcc -shared -fPIC -o libx.so x.c` | build a shared library |
| `dlopen` / `dlsym` / `dlclose` | load a library and look up a symbol at run time |

## Sockets ([Module 24](modules/24-network-programming.html))

| Server | Client |
|---|---|
| `socket` → `bind` → `listen` → `accept` → `recv`/`send` → `close` | `socket` → `connect` → `send`/`recv` → `close` |

`send` and `recv` may transfer fewer bytes than asked — always loop. Use `htons`/`ntohl` for byte order and `poll` to wait on many sockets.

## C in practice ([Module 25](modules/25-c-in-practice.html))

| Tool | Rule |
|---|---|
| `va_start` / `va_arg(ap, T)` / `va_end` / `va_copy` | `char`/`short` arrive as `int`, `float` as `double` |
| `setjmp` / `longjmp` | locals changed after `setjmp` must be `volatile`; skipped frames don't clean up |
| UTF-8 | 1–4 bytes; continuation bytes are `10xxxxxx`; `strlen` counts bytes |
| `_Generic(x, int: f, double: g)(x)` | compile-time dispatch on type |
| `volatile uint32_t *reg` | every hardware register access really happens |
