---
title: Debugging, Profiling and Build Tooling
part: Part V · Professional C
focus: ★★★ Core
time: 10 h
summary: The professional's toolbox — interactive debugging with gdb (breakpoints, stepping, inspecting memory, watchpoints); post-mortem debugging with core dumps, backtraces and in-program flight recorders; Valgrind and the family of sanitizers, and writing your own leak tracker; profiling with perf, gprof and flame graphs; dependency graphs, Make and CMake, compile_commands.json and continuous integration. Project: a guard-byte debug allocator that catches overflows, double frees and leaks with file and line numbers.
---

Writing C is half the job; **finding out why it doesn't work** — or why it's slow — is the other half. Professional C programmers spend much of their time in a debugger, a profiler and a build system. The in-browser runner can't host an interactive debugger, so this module shows you real terminal sessions, explains every command, and has you build small versions of these tools yourself — which is the best way to understand what they do.

:::flow The debugging loop
symptom -> [reproduce] -> minimal case -> [observe: gdb, sanitizers, logs] -> hypothesis -> [fix + test] -> regression test
:::

## 22.1 Interactive debugging with gdb

Compile with **`-g`** (debug information: maps machine code back to source lines and variable names) and **`-O0`** or `-Og` (so variables aren't optimised away), then run the program under `gdb`:

| Command | Short | What it does |
|---|---|---|
| `run [args] [< file]` | `r` | start the program |
| `break file.c:42` / `break func` | `b` | stop when that line or function is reached |
| `next` | `n` | execute the current line, stepping **over** calls |
| `step` | `s` | execute the current line, stepping **into** calls |
| `finish` | | run until the current function returns, show its return value |
| `continue` | `c` | run until the next breakpoint |
| `print expr` / `p *ptr@5` | `p` | evaluate any C expression; `@5` prints 5 consecutive elements |
| `display expr` | | print `expr` after every step |
| `backtrace` | `bt` | the call stack: who called whom, with arguments |
| `frame 2` / `up` / `down` | `f` | move between stack frames to inspect callers' variables |
| `watch var` | | stop whenever `var` **changes** (a hardware watchpoint) |
| `info locals` / `info args` | | all local variables / arguments of the current frame |
| `x/8xb ptr` | | examine memory: 8 bytes in hex from `ptr` |

This program crashes. Run it — the sanitizer report already names the line, but let's see how gdb finds it:

```c error
#include <stdio.h>
#include <string.h>

typedef struct { char name[16]; int score; } Player;

static Player *find(Player *ps, int n, const char *name) {
    for (int i = 0; i < n; i++)
        if (strcmp(ps[i].name, name) == 0) return &ps[i];
    return NULL;
}

int main(void) {
    Player team[3] = {{"ada", 90}, {"linus", 75}, {"grace", 88}};
    Player *p = find(team, 3, "dennis");
    printf("%s scored %d\n", p->name, p->score);   /* p is NULL */
    return 0;
}
```

```text
$ gcc -g -O0 crash.c -o crash && gdb -q ./crash
(gdb) run
Program received signal SIGSEGV, Segmentation fault.
0x0000555555555214 in main () at crash.c:15
15	    printf("%s scored %d\n", p->name, p->score);   /* p is NULL */
(gdb) print p
$1 = (Player *) 0x0
(gdb) break find
(gdb) run
Breakpoint 1, find (ps=0x7fffffffe3b0, n=3, name=0x555555556010 "dennis") at crash.c:7
(gdb) print ps[1]
$2 = {name = "linus", '\000' <repeats 10 times>, score = 75}
(gdb) print *ps@3
$3 = {{name = "ada", ...}, {name = "linus", ...}, {name = "grace", ...}}
(gdb) finish
Run till exit from #0  find (...) at crash.c:7
Value returned is $4 = (Player *) 0x0
```

The bug is not in `find` (returning NULL for "not found" is correct): `main` forgot to check. A debugger shows you the **state** at the moment things go wrong; your job is to trace back to where that state was created.

:::figure step vs next vs finish. `next` treats a call as one step; `step` enters it; `finish` runs to the end of the current frame. `bt` shows the frames as a stack
<svg class="dg" viewBox="0 0 680 210" width="680" role="img">
<defs><marker id="ah221" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<rect class="boxw" x="20" y="20" width="260" height="170" rx="8"/><text x="30" y="40" class="sm b">main()</text>
<g class="mono sm"><text x="40" y="70">Player team[3] = …;</text><text x="40" y="100" class="t-acc">Player *p = find(team, 3, …);</text><text x="40" y="130">printf(…, p-&gt;name, …);</text><text x="40" y="160">return 0;</text></g>
<rect class="boxa" x="380" y="60" width="280" height="110" rx="8"/><text x="390" y="80" class="sm b">find()</text>
<g class="mono sm"><text x="400" y="105">for (int i = 0; i &lt; n; i++)</text><text x="400" y="130">  if (strcmp(…) == 0) …</text><text x="400" y="155">return NULL;</text></g>
<line class="lnA" x1="270" y1="96" x2="376" y2="96" marker-end="url(#ah221)"/><text x="322" y="88" text-anchor="middle" class="sm t-acc">step</text>
<path class="lnA" d="M270,104 C300,118 300,118 270,126" fill="none" marker-end="url(#ah221)"/><text x="306" y="124" class="sm t-acc">next</text>
<path class="lnA" d="M380,160 C330,175 300,150 284,132" fill="none" marker-end="url(#ah221)"/><text x="312" y="182" class="sm t-acc">finish</text>
<text x="390" y="195" class="sm t-mut">bt:  #0 find  #1 main</text>
</svg>
:::

:::quiz single
You suspect a global variable is being corrupted somewhere in a large program, but you don't know where. Which gdb feature finds the culprit most directly?
- [ ] A breakpoint on `main`
- [x] A watchpoint (`watch g_var`), which stops execution at the exact instruction that changes it
- [ ] `print g_var` after the program ends
- [ ] `step` through the whole program
> Watchpoints use CPU debug registers, so they cost almost nothing while the program runs.
:::

:::quiz multi
Which statements about debugging builds are true?
- [x] `-g` adds debug information without changing the generated code
- [x] At `-O2`, variables may be shown as `<optimized out>` and lines may execute out of order
- [x] `-Og` optimises while keeping the code debuggable
- [ ] A program must be compiled without warnings to be debugged
> Debug info lives in separate sections; `strip` removes it from a release binary.
:::

:::exercise Fix the off-by-one a debugger would show
`find_last` should return the index of the **last** occurrence of `x` in `a[0..n-1]`, or −1. The starter reads one element past the end — under gdb, `print i` on the first iteration would show `i == n`. Fix it, and make sure it works for an empty array.
```c starter
int find_last(const int *a, int n, int x) {
    for (int i = n; i >= 0; i--)
        if (a[i] == x)
            return i;
    return -1;
}
```
```c solution
int find_last(const int *a, int n, int x) {
    for (int i = n - 1; i >= 0; i--)
        if (a[i] == x)
            return i;
    return -1;
}
```
```c tests
#include <stdlib.h>
int main(void) {
    int *a = malloc(6 * sizeof *a);
    int v[] = {4, 7, 4, 1, 7, 9};
    for (int i = 0; i < 6; i++) a[i] = v[i];
    CHECK_INT(find_last(a, 6, 7), 4);
    CHECK_INT(find_last(a, 6, 4), 2);
    CHECK_INT(find_last(a, 6, 9), 5);
    CHECK_INT(find_last(a, 6, 3), -1);
    CHECK_INT(find_last(a, 0, 4), -1);
    free(a);
    return CM_DONE();
}
```
- **L2** The last valid index is `n − 1`. Starting at `n` read `a[n]`, one past the end; the test allocates the array on the heap so AddressSanitizer catches it as a heap-buffer-overflow. For `n == 0` the loop now doesn't run at all.
- **L3–L4** Scanning backwards, the first match is the last occurrence.
- **L5** Not found.
- The debugging habit: when a loop misbehaves, break on its first and last iteration and print the index and the bounds. Off-by-one errors live at the edges.
:::

## 22.2 Post-mortem debugging: core dumps and backtraces

Some crashes happen only in production, once a week. You can't sit in a debugger waiting for them. Instead:

- **Core dumps**: with `ulimit -c unlimited`, a crashing process writes its memory image to a core file. Then `gdb ./prog core` drops you at the crash, with `bt`, `print` and `frame` working as if it had just happened. (On systemd systems, `coredumpctl gdb` retrieves the latest one.)
- **Backtraces from inside the program**: glibc's `backtrace()` captures the current call stack. Programs install a `SIGSEGV` handler or call it from an assertion to log where they died.
- **Flight recorders**: keep the last N log events in a ring buffer in memory, and dump them when something goes wrong. It costs almost nothing during normal operation and tells you what happened *just before* the failure.

```c
#include <execinfo.h>
#include <stdio.h>
#include <unistd.h>

static void report(const char *why) {
    void *frames[16];
    int n = backtrace(frames, 16);
    fprintf(stderr, "fatal: %s; backtrace (%d frames):\n", why, n);
    backtrace_symbols_fd(frames, n, STDERR_FILENO);   /* async-signal-safe: no malloc */
}

static void level3(void) { report("invariant violated in level3"); }
static void level2(void) { level3(); }
static void level1(void) { level2(); }

int main(void) {
    level1();
    puts("(the program would normally abort here)");
    return 0;
}
```

Link with `-rdynamic` to see function names instead of bare addresses, or translate addresses with `addr2line -e prog 0x…`.

:::quiz single
A server crashes once a day in production. What gives you the most complete information about the crash?
- [ ] Adding more `printf` calls and redeploying
- [x] Enabling core dumps and loading the core file into gdb with the matching binary and debug symbols
- [ ] Running the server under Valgrind in production
- [ ] Reading the source code carefully
> Keep the exact binary (or its separate debug-info file) for every release, or the core is hard to interpret.
:::

:::quiz multi
Which statements about post-mortem debugging are true?
- [x] A core file contains the process's memory and register state at the moment of the crash
- [x] `backtrace_symbols_fd` writes directly to a descriptor, so it can be used in a signal handler
- [x] A flight recorder shows the events leading up to a failure, not just the final state
- [ ] Core dumps are enabled by default on every Linux system
> The default core size limit is often 0; check with `ulimit -c`.
:::

:::exercise A flight recorder
Implement a ring buffer of the last `TRACE_N` (8) messages. `void trace_push(const char *msg)` stores a copy of `msg` (truncated to 47 characters). `int trace_dump(char *out, size_t size)` writes the stored messages from **oldest to newest**, each followed by `'\n'`, into `out` (always NUL-terminated, truncating if needed) and returns how many messages are stored. `void trace_clear(void)` empties it.
```c starter
#include <stdio.h>
#include <string.h>

#define TRACE_N 8
static char slots[TRACE_N][48];
static unsigned count;

void trace_clear(void) { count = 0; }

void trace_push(const char *msg) {
    snprintf(slots[count % TRACE_N], 48, "%s", msg);
    count++;
}

int trace_dump(char *out, size_t size) {
    out[0] = '\0';
    int n = count < TRACE_N ? (int)count : TRACE_N;
    for (int i = 0; i < n; i++) {
        strncat(out, slots[i], size - strlen(out) - 1);
        strncat(out, "\n", size - strlen(out) - 1);
    }
    return n;
}
```
```c solution
#include <stdio.h>
#include <string.h>

#define TRACE_N 8
static char slots[TRACE_N][48];
static unsigned count;

void trace_clear(void) { count = 0; }

void trace_push(const char *msg) {
    snprintf(slots[count % TRACE_N], sizeof slots[0], "%s", msg);
    count++;
}

int trace_dump(char *out, size_t size) {
    if (size == 0)
        return 0;
    unsigned n = count < TRACE_N ? count : TRACE_N;
    unsigned first = count - n;
    size_t used = 0;
    out[0] = '\0';
    for (unsigned k = 0; k < n; k++) {
        const char *m = slots[(first + k) % TRACE_N];
        int w = snprintf(out + used, size - used, "%s\n", m);
        if (w < 0 || (size_t)w >= size - used) {
            used = size - 1;
            break;
        }
        used += (size_t)w;
    }
    return (int)n;
}
```
```c tests
#include <stdio.h>
#include <string.h>
int main(void) {
    char buf[512], msg[64];
    trace_clear();
    CHECK_INT(trace_dump(buf, sizeof buf), 0);
    CHECK_STR(buf, "");
    trace_push("start"); trace_push("load config");
    CHECK_INT(trace_dump(buf, sizeof buf), 2);
    CHECK_STR(buf, "start\nload config\n");
    trace_clear();
    for (int i = 1; i <= 11; i++) { snprintf(msg, sizeof msg, "event %d", i); trace_push(msg); }
    CHECK_INT(trace_dump(buf, sizeof buf), 8);
    CHECK(strncmp(buf, "event 4\nevent 5\n", 16) == 0);
    CHECK(strstr(buf, "event 11\n") != NULL && strstr(buf, "event 3\n") == NULL);
    char small[12];
    trace_dump(small, sizeof small);
    CHECK_STR(small, "event 4\neve");
    return CM_DONE();
}
```
- **L5–L6** Fixed storage: no `malloc`, so recording can't fail or fragment memory — important when the program is already in trouble. `count` is the total number of messages ever pushed.
- **L10–L13** The newest message goes into slot `count % 8`, overwriting the oldest once the buffer is full. `snprintf` truncates long messages safely.
- **L16–L17** Nothing can be written into a zero-sized buffer.
- **L18–L19** The number of stored messages, and the sequence number of the **oldest** one still stored.
- **L22–L23** Visit messages in chronological order: oldest first, wrapping around the ring. The starter dumped slots 0…7 in storage order, which after wrap-around puts newer messages before older ones — misleading exactly when you need it.
- **L24–L29** Append with `snprintf` at the current end, tracking `used` instead of calling `strlen` repeatedly (O(n) instead of O(n²)). On truncation, `snprintf` has already written a terminated prefix, so we record the buffer as full and stop.
:::

## 22.3 Valgrind and memory checkers

**Valgrind** runs your unmodified binary on a simulated CPU and checks every memory access. It needs no recompilation (though `-g` gives better reports), but runs 20–50× slower. Its default tool, **Memcheck**, finds invalid reads and writes, use of uninitialised values, double frees and leaks:

```text
$ valgrind --leak-check=full ./prog
==4127== Invalid write of size 4
==4127==    at 0x109185: fill (prog.c:7)
==4127==    by 0x1091B4: main (prog.c:13)
==4127==  Address 0x4a4b050 is 0 bytes after a block of size 16 alloc'd
==4127==    at 0x483B7F3: malloc (vg_replace_malloc.c:309)
==4127==    by 0x1091A6: main (prog.c:12)
==4127== LEAK SUMMARY:
==4127==    definitely lost: 16 bytes in 1 blocks
```

| Tool | Finds | Slowdown | Needs recompiling |
|---|---|---|---|
| AddressSanitizer (+LeakSanitizer) | overflows (heap, stack, globals), use-after-free, leaks | ~2× | yes |
| UndefinedBehaviorSanitizer | signed overflow, bad shifts, misalignment, … | small | yes |
| MemorySanitizer (Clang) | reads of uninitialised memory | ~3× | yes, including all libraries |
| ThreadSanitizer | data races | 5–15× | yes |
| Valgrind Memcheck | heap errors, uninitialised values, leaks — but not stack or global overflows | 20–50× | no |
| Valgrind Massif / Callgrind | heap usage over time / instruction-level profiles | large | no |

Under the hood, leak checkers **record every allocation** (address, size, call site) and remove the record on `free`; whatever remains at exit is a leak. You'll build exactly that in the exercise.

:::quiz single
Your program reads a variable that was never initialised, and the result decides a branch. Which tool reliably reports this?
- [ ] AddressSanitizer
- [x] Valgrind Memcheck or MemorySanitizer
- [ ] ThreadSanitizer
- [ ] LeakSanitizer
> ASan tracks addressability, not initialisation.
:::

:::quiz multi
When is Valgrind a better choice than AddressSanitizer?
- [x] When you can't recompile the program or a library it uses
- [x] When you need uninitialised-value tracking and use GCC
- [ ] When speed matters
- [ ] When you need to catch overflows of stack arrays
> ASan catches stack and global overflows that Memcheck can't see, at a fraction of the cost.
:::

:::exercise A leak tracker
Implement allocation tracking for up to 256 live blocks: `void *dbg_malloc(size_t n, const char *file, int line)` allocates and records (pointer, size, file, line); `void dbg_free(void *p)` frees and removes the record (ignoring NULL); `size_t dbg_live_count(void)` and `size_t dbg_live_bytes(void)` report what's outstanding; `void dbg_report(char *out, size_t size)` writes one line `file:line size` per live block, in allocation order.
```c starter
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct { void *p; size_t n; const char *file; int line; } Rec;
static Rec recs[256];
static int nrecs;

void *dbg_malloc(size_t n, const char *file, int line) {
    void *p = malloc(n);
    recs[nrecs++] = (Rec){p, n, file, line};
    return p;
}

void dbg_free(void *p) { free(p); }

size_t dbg_live_count(void) { return (size_t)nrecs; }

size_t dbg_live_bytes(void) {
    size_t t = 0;
    for (int i = 0; i < nrecs; i++) t += recs[i].n;
    return t;
}

void dbg_report(char *out, size_t size) {
    out[0] = '\0';
    (void)size;
}
```
```c solution
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct { void *p; size_t n; const char *file; int line; } Rec;
static Rec recs[256];
static int nrecs;

void *dbg_malloc(size_t n, const char *file, int line) {
    if (nrecs == 256)
        return NULL;
    void *p = malloc(n ? n : 1);
    if (p != NULL)
        recs[nrecs++] = (Rec){p, n, file, line};
    return p;
}

void dbg_free(void *p) {
    if (p == NULL)
        return;
    for (int i = 0; i < nrecs; i++) {
        if (recs[i].p == p) {
            memmove(&recs[i], &recs[i + 1], (size_t)(nrecs - i - 1) * sizeof recs[0]);
            nrecs--;
            break;
        }
    }
    free(p);
}

size_t dbg_live_count(void) { return (size_t)nrecs; }

size_t dbg_live_bytes(void) {
    size_t t = 0;
    for (int i = 0; i < nrecs; i++) t += recs[i].n;
    return t;
}

void dbg_report(char *out, size_t size) {
    size_t used = 0;
    if (size == 0)
        return;
    out[0] = '\0';
    for (int i = 0; i < nrecs; i++) {
        int w = snprintf(out + used, size - used, "%s:%d %zu\n", recs[i].file, recs[i].line, recs[i].n);
        if (w < 0 || (size_t)w >= size - used)
            break;
        used += (size_t)w;
    }
}
```
```c tests
#include <string.h>
int main(void) {
    char *a = dbg_malloc(24, "test.c", 10);
    char *b = dbg_malloc(100, "test.c", 11);
    char *c = dbg_malloc(8, "parse.c", 42);
    CHECK_UINT(dbg_live_count(), 3);
    dbg_free(b);
    dbg_free(NULL);
    CHECK_UINT(dbg_live_count(), 2);
    CHECK_UINT(dbg_live_bytes(), 32);
    char rep[128];
    dbg_report(rep, sizeof rep);
    CHECK_STR(rep, "test.c:10 24\nparse.c:42 8\n");
    dbg_free(a);
    dbg_free(c);
    CHECK_UINT(dbg_live_count(), 0);
    dbg_report(rep, sizeof rep);
    CHECK_STR(rep, "");
    return CM_DONE();
}
```
- **L5–L7** One record per live block: the pointer is the key; size, file and line identify the culprit in a leak report. The `file` pointer can be stored directly because callers pass string literals (usually through a macro such as `#define MALLOC(n) dbg_malloc(n, __FILE__, __LINE__)`).
- **L9–L16** Refuse new allocations when the table is full rather than overflowing it (the starter had no check), and record only successful allocations.
- **L18–L29** Find the record and remove it, shifting later records down with `memmove` (the ranges overlap) so that the report keeps allocation order. The starter's `dbg_free` freed memory but never removed the record, so everything looked like a leak.
- **L31–L37** Counts and totals over the live records.
- **L39–L50** One line per live block, appended with bounded `snprintf`s.
:::

## 22.4 Profiling: where does the time go?

A **profiler** measures where a program spends its time, so you optimise the 5% of code that matters rather than guessing. Two approaches:

- **Sampling**: interrupt the program thousands of times a second and record the current call stack. Low overhead, statistically accurate. Linux `perf` does this:

```text
$ gcc -O2 -g prog.c -o prog
$ perf record -g ./prog          # sample call stacks while it runs
$ perf report                    # interactive: functions sorted by time
  62.41%  prog  [.] matmul
  21.07%  prog  [.] parse_line
   8.30%  libc  [.] __memmove_avx_unaligned
$ perf stat -e cache-misses,branch-misses ./prog    # hardware counters
```

- **Instrumentation**: insert timing code at function entry and exit (`gcc -pg` + `gprof`, or your own macros). Exact call counts, but the overhead distorts very short functions.

A **flame graph** visualises sampled stacks: the width of each box is the share of samples in which that function was on the stack, and boxes stack on their callers:

:::figure A flame graph: x is the fraction of time (not chronological), y is stack depth. Wide plateaus at the top are where the CPU actually spends time — here parse_line → strtod
<svg class="dg" viewBox="0 0 680 180" width="680" role="img">
<g class="sm">
<rect class="boxr" x="10" y="140" width="660" height="26"/><text x="340" y="158" text-anchor="middle">main (100%)</text>
<rect class="boxw" x="10" y="112" width="420" height="26"/><text x="220" y="130" text-anchor="middle">process_file (64%)</text>
<rect class="boxw" x="432" y="112" width="238" height="26"/><text x="551" y="130" text-anchor="middle">write_report (36%)</text>
<rect class="boxa" x="10" y="84" width="300" height="26"/><text x="160" y="102" text-anchor="middle">parse_line (45%)</text>
<rect class="box" x="312" y="84" width="118" height="26"/><text x="371" y="102" text-anchor="middle">hash_insert (18%)</text>
<rect class="box" x="432" y="84" width="160" height="26"/><text x="512" y="102" text-anchor="middle">fprintf (24%)</text>
<rect class="boxr" x="10" y="56" width="210" height="26"/><text x="115" y="74" text-anchor="middle">strtod (32%)</text>
<rect class="box" x="222" y="56" width="88" height="26"/><text x="266" y="74" text-anchor="middle">strtok</text>
<rect class="box" x="432" y="56" width="120" height="26"/><text x="492" y="74" text-anchor="middle">vfprintf</text>
</g>
<text x="10" y="40" class="sm t-bad">widest top-level box: the hot spot to optimise first</text>
</svg>
:::

:::quiz single
Profiling shows that 70% of the time is in function A and 5% in function B. You make B ten times faster. Roughly how much faster is the whole program?
- [ ] 10×
- [ ] 2×
- [x] About 5% faster — B was a small part of the total
- [ ] It depends on the compiler
> Amdahl's law again: optimise where the time actually goes.
:::

:::quiz multi
Which statements about profiling are true?
- [x] Profile optimised builds (`-O2 -g`), since unoptimised code has a different hot-spot profile
- [x] Sampling profilers have low overhead and don't need recompilation
- [x] `perf stat` can count hardware events like cache misses and branch mispredictions
- [ ] A flame graph's x-axis shows time progressing from left to right
> Flame graphs sort frames alphabetically or by size; the x-axis is the proportion of samples.
:::

:::exercise An instrumentation profiler's aggregator
Instrumentation profilers record (section name, elapsed milliseconds) events. Implement `void prof_add(const char *name, double ms)`, which accumulates the total time and the number of calls per name (at most 32 distinct names of up to 31 characters), and `int prof_top(int k, char names[][32], double totals[])`, which writes the `k` sections with the largest totals, in decreasing order, and returns how many it wrote. `void prof_reset(void)` clears everything.
```c starter
#include <string.h>

static char pname[32][32];
static double ptotal[32];
static int pn;

void prof_reset(void) { pn = 0; }

void prof_add(const char *name, double ms) {
    strcpy(pname[pn], name);
    ptotal[pn++] = ms;
}

int prof_top(int k, char names[][32], double totals[]) {
    int n = k < pn ? k : pn;
    for (int i = 0; i < n; i++) { strcpy(names[i], pname[i]); totals[i] = ptotal[i]; }
    return n;
}
```
```c solution
#include <stdio.h>
#include <string.h>

static char pname[32][32];
static double ptotal[32];
static long pcalls[32];
static int pn;

void prof_reset(void) { pn = 0; }

void prof_add(const char *name, double ms) {
    for (int i = 0; i < pn; i++) {
        if (strcmp(pname[i], name) == 0) {
            ptotal[i] += ms;
            pcalls[i]++;
            return;
        }
    }
    if (pn == 32)
        return;
    snprintf(pname[pn], sizeof pname[pn], "%s", name);
    ptotal[pn] = ms;
    pcalls[pn] = 1;
    pn++;
}

int prof_top(int k, char names[][32], double totals[]) {
    int idx[32];
    for (int i = 0; i < pn; i++)
        idx[i] = i;
    for (int i = 1; i < pn; i++) {
        int x = idx[i], j = i;
        while (j > 0 && ptotal[idx[j - 1]] < ptotal[x]) {
            idx[j] = idx[j - 1];
            j--;
        }
        idx[j] = x;
    }
    int n = k < pn ? k : pn;
    for (int i = 0; i < n; i++) {
        memcpy(names[i], pname[idx[i]], sizeof pname[0]);
        totals[i] = ptotal[idx[i]];
    }
    return n;
}
```
```c tests
#include <string.h>
int main(void) {
    char names[8][32]; double t[8];
    prof_reset();
    prof_add("parse", 4.0); prof_add("io", 10.0); prof_add("parse", 5.5);
    prof_add("hash", 2.0); prof_add("parse", 1.0); prof_add("io", 0.5);
    CHECK_INT(prof_top(2, names, t), 2);
    CHECK_STR(names[0], "parse"); CHECK_DBL(t[0], 10.5, 1e-9);
    CHECK_STR(names[1], "io"); CHECK_DBL(t[1], 10.5, 1e-9);
    CHECK_INT(prof_top(8, names, t), 3);
    CHECK_STR(names[2], "hash");
    prof_add("a_very_long_section_name_that_is_truncated", 1.0);
    CHECK_INT(prof_top(8, names, t), 4);
    CHECK_UINT(strlen(names[3]), 31);
    return CM_DONE();
}
```
- **L4–L7** Parallel arrays: name, accumulated time, call count. (Call counts let a report show "called 10 000 times, 0.01 ms each" — often the more useful insight.)
- **L11–L18** An existing section accumulates its time and count. The starter added a new entry for every event, so `parse` appeared three times instead of once with the total.
- **L19–L24** A new section: bounded copy of the name (truncated to 31 characters — the test checks this), refusing more than 32 sections instead of overflowing.
- **L28–L38** Sort an array of **indices** by total, descending, with insertion sort, leaving the stored data untouched. Ties keep insertion order (insertion sort is stable) — `parse` and `io` both total 10.5, so `parse`, added first, comes first.
- **L39–L44** Copy out the top `k`.
:::

## 22.5 Build systems: Make, CMake and CI

A build system knows the **dependency graph** of your project and rebuilds only what changed. Make compares file timestamps: a target is rebuilt when any of its prerequisites is newer.

:::figure The dependency graph of a small project. Editing vec.h forces vec.o and main.o to be rebuilt, then the link; parse.o is untouched. A valid build order is a topological sort of this graph
<svg class="dg" viewBox="0 0 680 210" width="680" role="img">
<defs><marker id="ah222" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<g class="mono sm">
<rect class="boxr" x="290" y="15" width="100" height="30" rx="5"/><text x="340" y="35" text-anchor="middle">app</text>
<rect class="boxa" x="120" y="85" width="100" height="30" rx="5"/><text x="170" y="105" text-anchor="middle">main.o</text>
<rect class="boxa" x="290" y="85" width="100" height="30" rx="5"/><text x="340" y="105" text-anchor="middle">vec.o</text>
<rect class="box" x="460" y="85" width="100" height="30" rx="5"/><text x="510" y="105" text-anchor="middle">parse.o</text>
<rect class="boxw" x="60" y="160" width="90" height="30" rx="5"/><text x="105" y="180" text-anchor="middle">main.c</text>
<rect class="boxg" x="200" y="160" width="90" height="30" rx="5"/><text x="245" y="180" text-anchor="middle">vec.h</text>
<rect class="boxw" x="340" y="160" width="90" height="30" rx="5"/><text x="385" y="180" text-anchor="middle">vec.c</text>
<rect class="boxw" x="480" y="160" width="90" height="30" rx="5"/><text x="525" y="180" text-anchor="middle">parse.c</text>
</g>
<line class="lnA" x1="170" y1="85" x2="320" y2="49" marker-end="url(#ah222)"/>
<line class="lnA" x1="340" y1="85" x2="340" y2="49" marker-end="url(#ah222)"/>
<line class="ln2" x1="510" y1="85" x2="360" y2="49"/>
<line class="ln2" x1="105" y1="160" x2="160" y2="119"/>
<line class="lnA" x1="245" y1="160" x2="180" y2="119" marker-end="url(#ah222)"/>
<line class="lnA" x1="245" y1="160" x2="325" y2="119" marker-end="url(#ah222)"/>
<line class="ln2" x1="385" y1="160" x2="350" y2="119"/>
<line class="ln2" x1="525" y1="160" x2="515" y2="119"/>
<text x="600" y="180" class="sm t-good">edited</text><text x="600" y="35" class="sm t-bad">relinked</text>
</svg>
:::

**CMake** generates build files (Makefiles or Ninja) from a portable description, finds libraries, and handles compilers on every platform. It's the de-facto standard for C and C++ projects:

```text
# CMakeLists.txt
cmake_minimum_required(VERSION 3.20)
project(vecdemo C)
set(CMAKE_C_STANDARD 17)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)     # compile_commands.json for editors and linters

add_library(vec STATIC src/vec.c src/parse.c)
target_include_directories(vec PUBLIC include)
target_compile_options(vec PRIVATE -Wall -Wextra -Wpedantic)

add_executable(app src/main.c)
target_link_libraries(app PRIVATE vec m)

enable_testing()
add_executable(test_vec tests/test_vec.c)
target_link_libraries(test_vec PRIVATE vec)
add_test(NAME vec COMMAND test_vec)
```

```text
$ cmake -S . -B build -DCMAKE_BUILD_TYPE=Debug -DCMAKE_C_FLAGS="-fsanitize=address,undefined"
$ cmake --build build -j
$ ctest --test-dir build --output-on-failure
```

Put those three commands in a **continuous integration** job (GitHub Actions, GitLab CI) so that every push is built with warnings as errors, tested under sanitizers, and ideally fuzzed for a few minutes. That's how professional C projects stay healthy.

:::quiz single
In a Makefile, why must `main.o` list `vec.h` as a prerequisite even though only `main.c` is compiled?
- [ ] Make requires every header to be listed
- [x] main.c includes vec.h; if the header changes (say a struct gains a field), main.o must be recompiled or it will use a stale layout
- [ ] To make the build faster
- [ ] Headers are compiled into object files separately
> `gcc -MMD -MP` generates these header dependencies automatically.
:::

:::quiz multi
Which statements about CMake are true?
- [x] It generates native build files instead of building directly
- [x] `target_link_libraries(app PRIVATE vec)` adds vec's public include directories to app automatically
- [x] Out-of-source builds (`-B build`) keep generated files out of the source tree
- [ ] It replaces the compiler
> CMake configures; Make or Ninja then runs the compiler.
:::

:::exercise Compute a build order
Write `int build_order(int n, const int deps[][2], int m, int *order)`. There are `n` targets numbered 0…n−1, and `m` dependencies: `deps[k] = {target, prerequisite}` means the prerequisite must be built before the target. Fill `order` with a valid build order and return n, or return −1 if the dependencies contain a cycle. Use Kahn's algorithm, and whenever several targets are ready, take the **smallest** number first, so the answer is deterministic (n ≤ 64).
```c starter
int build_order(int n, const int deps[][2], int m, int *order) {
    (void)deps; (void)m;
    for (int i = 0; i < n; i++) order[i] = i;
    return n;
}
```
```c solution
int build_order(int n, const int deps[][2], int m, int *order) {
    int indeg[64] = {0};
    unsigned char done[64] = {0};
    for (int k = 0; k < m; k++)
        indeg[deps[k][0]]++;
    for (int built = 0; built < n; built++) {
        int next = -1;
        for (int v = 0; v < n; v++)
            if (!done[v] && indeg[v] == 0) {
                next = v;
                break;
            }
        if (next < 0)
            return -1;
        done[next] = 1;
        order[built] = next;
        for (int k = 0; k < m; k++)
            if (deps[k][1] == next)
                indeg[deps[k][0]]--;
    }
    return n;
}
```
```c tests
int main(void) {
    /* 0 app, 1 main.o, 2 vec.o, 3 parse.o, 4 vec.h(gen) */
    const int d[][2] = {{0, 1}, {0, 2}, {0, 3}, {1, 4}, {2, 4}};
    int ord[8];
    CHECK_INT(build_order(5, d, 5, ord), 5);
    CHECK(ord[0] == 3 && ord[1] == 4 && ord[2] == 1 && ord[3] == 2 && ord[4] == 0);
    const int cyc[][2] = {{0, 1}, {1, 2}, {2, 0}};
    CHECK_INT(build_order(3, cyc, 3, ord), -1);
    CHECK_INT(build_order(2, d, 0, ord), 2);
    CHECK(ord[0] == 0 && ord[1] == 1);
    return CM_DONE();
}
```
- **L2–L5** The in-degree of a target is the number of its prerequisites not yet built.
- **L6–L12** Repeatedly pick the smallest unbuilt target whose prerequisites are all done (in-degree 0). The scan is O(n) per step — O(n² + nm) overall, fine for small graphs; a priority queue makes it O((n + m) log n).
- **L13–L14** If no target is ready but some remain, every remaining target is waiting on another remaining target: a **cycle**. Build tools report this as "circular dependency".
- **L15–L19** Build it, and decrement the in-degree of every target that depended on it. The starter ignored the dependencies entirely, so `app` would have been linked first, before its object files existed.
:::

## Module project: a guard-byte debug allocator

**Goal.** Build `guardmalloc`, a drop-in debugging allocator in the spirit of Electric Fence and dmalloc, used through macros so that every report names the file and line:

```c norun
#define GM_MALLOC(n) gm_malloc((n), __FILE__, __LINE__)
#define GM_FREE(p)   gm_free((p), __FILE__, __LINE__)
```

It must detect:
1. **Buffer overflows and underflows**: guard bytes before and after each block are checked on free and on demand.
2. **Double frees and invalid frees**: each block header has a magic number that changes when freed; freed blocks sit in a **quarantine** instead of being returned to `malloc` at once, so their headers stay readable.
3. **Use after free (writes)**: freed payloads are filled with `0xDD`; a write into a quarantined block is detected when the quarantine is checked.
4. **Leaks**: live blocks are kept in a linked list and reported at shutdown with the allocating file and line.

:::figure The layout of one guardmalloc block. The caller only ever sees the payload pointer; header and guards surround it
<svg class="dg" viewBox="0 0 680 120" width="680" role="img">
<g class="mono sm">
<rect class="boxw" x="20" y="30" width="210" height="44"/><text x="125" y="50" text-anchor="middle">header</text><text x="125" y="66" text-anchor="middle" class="t-mut">magic, size, file, line, next, prev</text>
<rect class="boxr" x="230" y="30" width="80" height="44"/><text x="270" y="56" text-anchor="middle">FD×8</text>
<rect class="boxg" x="310" y="30" width="200" height="44"/><text x="410" y="56" text-anchor="middle">payload (n bytes)</text>
<rect class="boxr" x="510" y="30" width="80" height="44"/><text x="550" y="56" text-anchor="middle">FD×8</text>
</g>
<text x="270" y="95" text-anchor="middle" class="sm t-bad">front guard</text><text x="550" y="95" text-anchor="middle" class="sm t-bad">back guard</text>
<text x="310" y="20" class="sm t-acc">↓ pointer returned to the caller</text>
<text x="20" y="112" class="sm t-mut">writing one byte past the payload changes the first FD of the back guard — detected at free time</text>
</svg>
:::

:::answer Full solution with line-by-line explanation
```c
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define GUARD 8
#define MAGIC_LIVE 0x4C495645u
#define MAGIC_FREED 0x46524545u
#define QUARANTINE 16

typedef struct Block {
    uint32_t magic;
    size_t size;
    const char *file;
    int line;
    struct Block *next, *prev;
} Block;

static Block *live_head;
static Block *quarantine[QUARANTINE];
static int q_count;
static int errors;

static unsigned char *payload(Block *b) { return (unsigned char *)(b + 1) + GUARD; }
static Block *header_of(void *p) { return (Block *)((unsigned char *)p - GUARD) - 1; }

static int guards_ok(Block *b) {
    unsigned char *front = (unsigned char *)(b + 1), *back = payload(b) + b->size;
    for (int i = 0; i < GUARD; i++)
        if (front[i] != 0xFD || back[i] != 0xFD) return 0;
    return 1;
}

void *gm_malloc(size_t n, const char *file, int line) {
    if (n > SIZE_MAX - sizeof(Block) - 2 * GUARD) return NULL;
    Block *b = malloc(sizeof(Block) + 2 * GUARD + n);
    if (!b) return NULL;
    *b = (Block){MAGIC_LIVE, n, file, line, live_head, NULL};
    if (live_head) live_head->prev = b;
    live_head = b;
    memset(b + 1, 0xFD, GUARD);
    memset(payload(b), 0xCD, n);
    memset(payload(b) + n, 0xFD, GUARD);
    return payload(b);
}

static void report(const char *what, Block *b, const char *file, int line) {
    errors++;
    printf("guardmalloc: %s at %s:%d (block of %zu bytes from %s:%d)\n",
           what, file, line, b->size, b->file, b->line);
}

static int in_quarantine(void *p) {
    for (int i = 0; i < q_count; i++)
        if (payload(quarantine[i]) == p) return 1;
    return 0;
}

static int is_live(Block *b) {
    for (Block *x = live_head; x; x = x->next)
        if (x == b) return 1;
    return 0;
}

void gm_free(void *p, const char *file, int line) {
    if (!p) return;
    if (in_quarantine(p)) {
        report("double free", header_of(p), file, line);
        return;
    }
    Block *b = header_of(p);
    if (!is_live(b) || b->magic != MAGIC_LIVE) {
        errors++;
        printf("guardmalloc: free of a pointer that was never allocated at %s:%d\n", file, line);
        return;
    }
    if (!guards_ok(b)) report("buffer overflow or underflow detected", b, file, line);
    if (b->prev) b->prev->next = b->next; else live_head = b->next;
    if (b->next) b->next->prev = b->prev;
    b->magic = MAGIC_FREED;
    memset(payload(b), 0xDD, b->size);
    if (q_count == QUARANTINE) {
        free(quarantine[0]);
        memmove(quarantine, quarantine + 1, (QUARANTINE - 1) * sizeof quarantine[0]);
        q_count--;
    }
    quarantine[q_count++] = b;
}

void gm_check_all(const char *file, int line) {
    for (Block *b = live_head; b; b = b->next)
        if (!guards_ok(b)) report("corrupted guard bytes", b, file, line);
    for (int i = 0; i < q_count; i++) {
        Block *b = quarantine[i];
        for (size_t k = 0; k < b->size; k++)
            if (payload(b)[k] != 0xDD) { report("write after free", b, file, line); break; }
    }
}

int gm_shutdown(void) {
    size_t leaked = 0;
    int nleaks = 0;
    for (Block *b = live_head, *next; b; b = next) {
        next = b->next;
        printf("guardmalloc: LEAK %zu bytes allocated at %s:%d\n", b->size, b->file, b->line);
        leaked += b->size;
        nleaks++;
        free(b);
    }
    live_head = NULL;
    for (int i = 0; i < q_count; i++) free(quarantine[i]);
    q_count = 0;
    printf("guardmalloc: %d error(s), %d leak(s) totalling %zu bytes\n", errors, nleaks, leaked);
    return errors + nleaks;
}

#define GM_MALLOC(n) gm_malloc((n), __FILE__, __LINE__)
#define GM_FREE(p) gm_free((p), __FILE__, __LINE__)
#define GM_CHECK() gm_check_all(__FILE__, __LINE__)

int main(void) {
    char *name = GM_MALLOC(8);
    strcpy(name, "12345678");
    GM_FREE(name);

    int *nums = GM_MALLOC(4 * sizeof *nums);
    for (int i = 0; i < 4; i++) nums[i] = i * i;
    GM_FREE(nums);
    GM_FREE(nums);

    char *msg = GM_MALLOC(16);
    snprintf(msg, 16, "hello");
    GM_FREE(msg);
    msg[0] = 'J';
    GM_CHECK();

    double *forgotten = GM_MALLOC(10 * sizeof *forgotten);
    forgotten[0] = 1.0;

    int local = 0;
    GM_FREE(&local);

    int problems = gm_shutdown();
    printf("%d problem(s) found\n", problems);
    return 0;
}
```
- **L6–L9** Configuration: 8 guard bytes on each side; two magic numbers ("LIVE" and "FREE" in ASCII); a quarantine of 16 recently freed blocks.
- **L11–L17** The header in front of every block: the magic number, the requested size, the allocation site, and links for the doubly linked list of live blocks (§14.4).
- **L19–L22** Global state: the live list, the quarantine and an error counter. (A production version would protect these with a mutex.)
- **L24–L25** Address arithmetic between header and payload. `b + 1` points just past the header (pointer arithmetic in units of `Block`), then come the front guard and the payload. `header_of` inverts it.
- **L27–L32** Check that both guards still hold `0xFD`. A one-byte overflow changes the first back-guard byte; a write before the start (an underflow, such as `p[-1]`) changes the front guard.
- **L34–L45** Allocate: overflow-checked size calculation (§17.3), one `malloc` for header + guards + payload, link into the live list, and fill the guards with `0xFD` and the payload with `0xCD` ("clean dirty"). Garbage-but-recognisable fill bytes make uninitialised reads stand out in a debugger: 0xCDCDCDCD is clearly not a real value.
- **L47–L51** A uniform error report naming both where the problem was detected and where the block came from — the two facts you need to fix the bug.
- **L53–L63** Lookups in the quarantine (comparing **pointers**, never dereferencing an unknown one) and in the live list.
- **L65–L70** A pointer still in the quarantine is a **double free**. Because quarantined blocks haven't been returned to `malloc`, their headers are still valid memory, so the report can say where the block was allocated.
- **L71–L76** A pointer that is neither live nor quarantined was never allocated here (a stack address, a pointer into the middle of a block, or a block freed long ago). Checking membership in the live list **before** reading its header avoids touching memory that isn't ours.
- **L77** Check the guards before releasing the block.
- **L78–L81** Unlink, mark as freed, and poison the payload with `0xDD` ("dead"), so stale reads return obvious garbage.
- **L82–L87** Put the block in quarantine. When it's full, the oldest block is really freed. A larger quarantine catches more double frees and late writes, at the cost of memory.
- **L90–L98** A consistency check that callers can run at any time: every live block's guards, and every quarantined payload, which must still be all `0xDD` — a different byte means someone wrote through a dangling pointer.
- **L100–L115** Shutdown: report and free every block still live (the leaks), release the quarantine, print a summary and return the number of problems (so a test can fail on it).
- **L117–L119** The macros that capture `__FILE__` and `__LINE__` at each call site.
- **L122–L124** Bug 1: `strcpy` copies 9 bytes (including the terminator) into 8 — the classic off-by-one. Detected at the free as a guard-byte overflow.
- **L126–L129** Bug 2: a double free.
- **L131–L135** Bug 3: a write after free, found by `GM_CHECK`.
- **L137–L138** Bug 4: a leak.
- **L140–L141** Bug 5: freeing a stack address.
- **L143–L145** The shutdown report: four errors and one leak, each with exact source locations. AddressSanitizer stays silent throughout: every byte guardmalloc touches really belongs to it.

The output (line numbers refer to the program above):

```text
guardmalloc: buffer overflow or underflow detected at main.c:124 (block of 8 bytes from main.c:122)
guardmalloc: double free at main.c:129 (block of 16 bytes from main.c:126)
guardmalloc: write after free at main.c:135 (block of 16 bytes from main.c:131)
guardmalloc: free of a pointer that was never allocated at main.c:141
guardmalloc: LEAK 80 bytes allocated at main.c:137
guardmalloc: 4 error(s), 1 leak(s) totalling 80 bytes
5 problem(s) found
```
:::
