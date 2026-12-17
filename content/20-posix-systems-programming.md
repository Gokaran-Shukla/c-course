---
title: Systems Programming with POSIX
part: Part IV · Systems and Expert
focus: ★★☆ Advanced
time: 11 h
summary: Talking to the operating system directly — system calls and the user/kernel boundary; file descriptors, read and write with short counts, and redirection with dup2; creating processes with fork, collecting exit statuses with waitpid, and replacing programs with exec; pipes and how a shell builds a pipeline; signals and async-signal-safe handlers with sigaction; memory-mapped files with mmap. Project: msh, a small Unix shell with pipelines, redirection, built-ins and exit statuses.
---

The C standard library is portable but limited: it knows nothing of processes, pipes, permissions or signals beyond the basics. On Linux, macOS and the BSDs, the **POSIX** API exposes the operating system itself. This is where C is irreplaceable: kernels, shells, databases, web servers and language runtimes are all built on these calls.

Examples here use `#define _POSIX_C_SOURCE 200809L` before the first include, which asks the C library to declare the POSIX functions that strict `-std=c17` hides.

:::note About running these examples
Every example compiles and runs on Linux. The in-browser runner executes code in a sandbox: processes, pipes and signals work there, but some external programs (used by `exec`) may be missing. If a run fails for that reason, compile the code on your own machine.
:::

## 20.1 System calls and file descriptors

A **system call** is a controlled jump into the kernel to request a service: reading a file, creating a process, allocating address space. `stdio` functions like `printf` and `fread` are library code *in your process* that buffer data and eventually call the `write` and `read` system calls.

:::figure The user/kernel boundary. A process names its open files, pipes and sockets with small integers — file descriptors — that index a per-process table maintained by the kernel
<svg class="dg" viewBox="0 0 680 280" width="680" role="img">
<defs><marker id="ah201" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker>
<marker id="ah202" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fM"/></marker></defs>
<rect class="boxw" x="10" y="10" width="660" height="95" rx="8"/><text x="20" y="30" class="sm b">user space (your process)</text>
<rect class="boxa" x="30" y="45" width="150" height="40" rx="6"/><text x="105" y="70" text-anchor="middle" class="mono sm">printf("…")</text>
<rect class="box" x="230" y="45" width="170" height="40" rx="6"/><text x="315" y="64" text-anchor="middle" class="sm">stdio buffer</text><text x="315" y="79" text-anchor="middle" class="sm t-mut">(libc, in your process)</text>
<line class="lnA" x1="180" y1="65" x2="226" y2="65" marker-end="url(#ah201)"/>
<line class="lnA" x1="315" y1="85" x2="315" y2="138" marker-end="url(#ah201)"/><text x="325" y="120" class="sm t-acc mono">write(1, buf, n)  ← system call</text>
<rect class="boxr" x="10" y="140" width="660" height="130" rx="8"/><text x="20" y="160" class="sm b">kernel</text>
<text x="40" y="182" class="sm t-mut">fd table</text>
<g class="mono sm">
<rect class="boxw" x="40" y="190" width="40" height="22"/><text x="60" y="206" text-anchor="middle">0</text>
<rect class="boxw" x="40" y="212" width="40" height="22"/><text x="60" y="228" text-anchor="middle">1</text>
<rect class="boxw" x="40" y="234" width="40" height="22"/><text x="60" y="250" text-anchor="middle">2</text>
</g>
<rect class="box" x="250" y="186" width="190" height="30" rx="4"/><text x="345" y="206" text-anchor="middle" class="sm">terminal (tty)</text>
<rect class="box" x="250" y="230" width="190" height="30" rx="4"/><text x="345" y="250" text-anchor="middle" class="sm">open file: offset, flags</text>
<rect class="boxg" x="500" y="230" width="150" height="30" rx="4"/><text x="575" y="250" text-anchor="middle" class="sm">inode: errors.log</text>
<line class="ln2" x1="80" y1="201" x2="246" y2="198" marker-end="url(#ah202)"/>
<line class="ln2" x1="80" y1="223" x2="246" y2="206" marker-end="url(#ah202)"/>
<line class="ln2" x1="80" y1="245" x2="246" y2="245" marker-end="url(#ah202)"/>
<line class="ln2" x1="440" y1="245" x2="496" y2="245" marker-end="url(#ah202)"/>
<text x="500" y="200" class="sm t-mut">fds 0, 1 → terminal</text><text x="500" y="216" class="sm t-mut">fd 2 → a log file</text>
</svg>
:::

Every process starts with descriptors 0 (stdin), 1 (stdout) and 2 (stderr) open. `open` returns the lowest unused descriptor; `read(fd, buf, n)` and `write(fd, buf, n)` move raw bytes, with no buffering, and return how many bytes they actually transferred — **possibly fewer than asked**, without that being an error: that's a "short count". `read` returns 0 at end of file and −1 on error (with `errno` set).

```c
#define _POSIX_C_SOURCE 200809L
#include <stdio.h>
#include <string.h>
#include <unistd.h>

int main(void) {
    printf("printf: buffered by stdio... ");
    const char msg[] = "write(): straight to the kernel\n";
    ssize_t n = write(STDOUT_FILENO, msg, sizeof msg - 1);
    printf("\nwrite returned %zd; pid %ld\n", n, (long)getpid());
    return 0;
}
```

When stdout is a terminal, the output order is as written. Under the runner (stdout is a pipe, so it's fully buffered), the `write` text appears **first**, because printf's text sits in the stdio buffer until exit. Mixing stdio and raw `write` on the same descriptor needs `fflush` in between.

:::quiz single
`read(fd, buf, 4096)` returns 100 for a regular file. What does that mean?
- [ ] An error occurred after 100 bytes
- [x] Only 100 bytes were available — here, the end of the file is near; the next read will return 0
- [ ] The buffer is too small
- [ ] The file is exactly 4096 bytes long
> Short counts are normal: pipes, sockets and terminals return whatever is currently available.
:::

:::quiz multi
Which statements about file descriptors are true?
- [x] They are small non-negative integers indexing a per-process kernel table
- [x] `open` returns the lowest-numbered unused descriptor
- [x] `fileno(stdout)` is normally 1
- [ ] Closing a descriptor flushes the stdio buffer associated with it
> stdio buffers live in your process; `close(1)` knows nothing about them — use `fflush` or `fclose`.
:::

:::exercise Read everything from a descriptor
Write `char *slurp_fd(int fd, size_t *len)` that reads **all** bytes from `fd` until end of file into a malloc'd buffer (growing it as needed), stores the byte count in `*len`, NUL-terminates the buffer for convenience and returns it — or returns NULL on a read error or allocation failure (freeing anything allocated). Retry reads interrupted by a signal (`errno == EINTR`).
```c starter
#define _POSIX_C_SOURCE 200809L
#include <stdlib.h>
#include <unistd.h>

char *slurp_fd(int fd, size_t *len) {
    char *buf = malloc(4097);
    ssize_t n = read(fd, buf, 4096);
    buf[n] = '\0';
    *len = (size_t)n;
    return buf;
}
```
```c solution
#define _POSIX_C_SOURCE 200809L
#include <errno.h>
#include <stdlib.h>
#include <unistd.h>

char *slurp_fd(int fd, size_t *len) {
    size_t cap = 4096, used = 0;
    char *buf = malloc(cap);
    if (buf == NULL)
        return NULL;
    for (;;) {
        if (cap - used < 2) {
            char *nb = realloc(buf, cap * 2);
            if (nb == NULL) { free(buf); return NULL; }
            buf = nb;
            cap *= 2;
        }
        ssize_t n = read(fd, buf + used, cap - used - 1);
        if (n == 0)
            break;
        if (n < 0) {
            if (errno == EINTR) continue;
            free(buf);
            return NULL;
        }
        used += (size_t)n;
    }
    buf[used] = '\0';
    *len = used;
    return buf;
}
```
```c tests
#define _POSIX_C_SOURCE 200809L
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
int main(void) {
    FILE *f = tmpfile();
    for (int i = 0; i < 25000; i++) fputc('a' + i % 26, f);
    fflush(f);
    int fd = fileno(f);
    lseek(fd, 0, SEEK_SET);
    size_t len = 0;
    char *s = slurp_fd(fd, &len);
    CHECK(s != NULL);
    CHECK_UINT(len, 25000);
    CHECK(s[24999] == 'a' + 24999 % 26 && s[25000] == '\0');
    free(s);
    fclose(f);
    int p[2];
    pipe(p);
    close(p[1]);
    s = slurp_fd(p[0], &len);
    CHECK(s != NULL && len == 0 && s[0] == '\0');
    free(s);
    close(p[0]);
    CHECK(slurp_fd(-1, &len) == NULL);
    return CM_DONE();
}
```
- **L7–L10** Start with a 4 KiB buffer.
- **L11–L17** Keep reading. Before each read, make sure at least two bytes are free (one for data, one reserved for the final `'\0'`), doubling the buffer through a temporary so a failed `realloc` doesn't leak.
- **L18** Read into the free space. The count may be anything from 1 to the space available.
- **L19–L20** 0 means end of file: done.
- **L21–L25** −1 with `EINTR` means a signal interrupted the call before any data arrived — just retry. Any other error is real: clean up and fail (the test passes the invalid descriptor −1).
- **L26** Advance by however much was **actually** read. The starter assumed one read gets everything (25 000 bytes need several 4096-byte reads), and it wrote `buf[-1]` when the read failed.
- **L28–L30** Terminate, report the length and hand ownership to the caller.
:::

## 20.2 Redirection with dup and dup2

`dup2(oldfd, newfd)` makes `newfd` refer to the same open file as `oldfd` (closing whatever `newfd` was before). That's how redirection works: to send a program's output to a file, open the file and `dup2` it onto descriptor 1. `dup(fd)` returns a new descriptor for the same file, which is handy for saving a descriptor so it can be restored later.

```c
#define _POSIX_C_SOURCE 200809L
#include <fcntl.h>
#include <stdio.h>
#include <unistd.h>

int main(void) {
    FILE *tmp = tmpfile();
    if (!tmp) return 1;
    fflush(stdout);
    int saved = dup(STDOUT_FILENO);                 /* remember the real stdout */
    dup2(fileno(tmp), STDOUT_FILENO);               /* fd 1 now refers to the temp file */
    printf("this line goes into the file\n");
    fflush(stdout);
    dup2(saved, STDOUT_FILENO);                     /* restore */
    close(saved);

    char line[64];
    rewind(tmp);
    if (fgets(line, sizeof line, tmp))
        printf("read back from the file: %s", line);
    fclose(tmp);
    return 0;
}
```

:::quiz single
After `dup2(fd, 1)`, what happens to output written with `write(1, …)`?
- [ ] It's written to both the terminal and the file
- [x] It goes to the file that `fd` refers to
- [ ] It fails, because descriptor 1 is reserved
- [ ] It's discarded
> Descriptor 1 is now just another name for the same open file as `fd`.
:::

:::quiz multi
Why must you call `fflush(stdout)` before and after redirecting descriptor 1?
- [x] Before: so text printed earlier isn't later written into the redirected file
- [x] After: so the text printed during the redirection actually reaches the file before fd 1 is switched back
- [ ] Because `dup2` closes the stdio stream
- [ ] Because `dup2` only works on empty files
> stdio decides *when* to call `write(1, …)`, and descriptor 1 might point somewhere else by then.
:::

:::exercise Capture a function's standard output
Write `size_t capture_stdout(void (*fn)(void), char *buf, size_t size)` that runs `fn` with standard output redirected into a temporary file, restores the real stdout, then copies what was captured into `buf` (at most `size − 1` bytes, NUL-terminated) and returns the number of bytes copied. Flush stdout before and after the redirection.
```c starter
#define _POSIX_C_SOURCE 200809L
#include <stdio.h>
#include <unistd.h>

size_t capture_stdout(void (*fn)(void), char *buf, size_t size) {
    FILE *tmp = tmpfile();
    int saved = dup(1);
    dup2(fileno(tmp), 1);
    fn();
    dup2(saved, 1);
    close(saved);
    rewind(tmp);
    size_t n = fread(buf, 1, size - 1, tmp);
    buf[n] = '\0';
    fclose(tmp);
    return n;
}
```
```c solution
#define _POSIX_C_SOURCE 200809L
#include <stdio.h>
#include <unistd.h>

size_t capture_stdout(void (*fn)(void), char *buf, size_t size) {
    FILE *tmp = tmpfile();
    if (tmp == NULL || size == 0)
        return 0;
    fflush(stdout);
    int saved = dup(STDOUT_FILENO);
    if (saved < 0 || dup2(fileno(tmp), STDOUT_FILENO) < 0) {
        fclose(tmp);
        return 0;
    }
    fn();
    fflush(stdout);
    dup2(saved, STDOUT_FILENO);
    close(saved);
    rewind(tmp);
    size_t n = fread(buf, 1, size - 1, tmp);
    buf[n] = '\0';
    fclose(tmp);
    return n;
}
```
```c tests
#include <stdio.h>
#include <string.h>
#include <unistd.h>
static void hello(void) { printf("hello"); puts(", world"); }
static void raw(void) { write(1, "raw\n", 4); }
static void big(void) { for (int i = 0; i < 100; i++) printf("%d,", i); }
int main(void) {
    char buf[64];
    size_t n = capture_stdout(hello, buf, sizeof buf);
    CHECK_STR(buf, "hello, world\n");
    CHECK_UINT(n, 13);
    capture_stdout(raw, buf, sizeof buf);
    CHECK_STR(buf, "raw\n");
    n = capture_stdout(big, buf, sizeof buf);
    CHECK_UINT(n, 63);
    CHECK(strncmp(buf, "0,1,2,3,", 8) == 0);
    return CM_DONE();
}
```
- **L6–L8** A temporary file to capture into.
- **L9** Flush first, so earlier output (here, the test harness's own messages) isn't swept into the capture.
- **L10–L14** Save the real stdout with `dup`, then point descriptor 1 at the temp file. Errors are checked so the program never loses its stdout.
- **L15–L16** Run the function, then **flush** — `printf` and `puts` only filled stdio's buffer. Without this flush (the starter's bug), the text would be written to descriptor 1 *after* it had been switched back, landing on the real stdout and leaving the capture empty.
- **L17–L18** Restore descriptor 1 and close the spare.
- **L19–L23** Read back at most `size − 1` bytes, terminate, clean up. The third test captures more than fits and gets exactly 63 bytes.
:::

## 20.3 Processes: fork and wait

`fork()` creates a new process — the **child** — that is a near-exact copy of the caller: same code, same memory contents (copied lazily, page by page, only when written: *copy-on-write*), same open descriptors. It returns **twice**: 0 in the child, and the child's process id in the parent.

:::figure fork() returns twice. After the call there are two independent processes with separate copies of all variables; only the return value tells them apart
<svg class="dg" viewBox="0 0 680 220" width="680" role="img">
<defs><marker id="ah203" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<rect class="boxa" x="20" y="80" width="160" height="56" rx="8"/><text x="100" y="104" text-anchor="middle" class="b">process 1200</text><text x="100" y="124" text-anchor="middle" class="sm mono">x = 5; pid = fork();</text>
<line class="lnA" x1="180" y1="100" x2="296" y2="50" marker-end="url(#ah203)"/>
<line class="lnA" x1="180" y1="118" x2="296" y2="168" marker-end="url(#ah203)"/>
<rect class="boxa" x="300" y="20" width="200" height="60" rx="8"/><text x="400" y="42" text-anchor="middle" class="b">parent (1200)</text><text x="400" y="62" text-anchor="middle" class="sm mono">fork() returned 1201</text>
<rect class="boxg" x="300" y="140" width="200" height="60" rx="8"/><text x="400" y="162" text-anchor="middle" class="b">child (1201)</text><text x="400" y="182" text-anchor="middle" class="sm mono">fork() returned 0</text>
<text x="520" y="46" class="sm">x = 5, then x++ → 6</text>
<text x="520" y="166" class="sm">x = 5 (its own copy)</text>
<text x="520" y="186" class="sm">… _exit(7)</text>
<line class="lnA" x1="400" y1="140" x2="400" y2="84" marker-end="url(#ah203)" stroke-dasharray="4 3"/>
<text x="410" y="116" class="sm t-acc">waitpid → exit status 7</text>
</svg>
:::

The parent must **wait** for its children with `waitpid`, which also reports how each one ended. Until then, a finished child remains a **zombie** (an entry in the process table holding its exit status). The status is an encoded integer — decode it with macros:

```c
#define _POSIX_C_SOURCE 200809L
#include <stdio.h>
#include <stdlib.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
    int x = 5;
    fflush(stdout);                       /* don't duplicate unflushed output into the child */
    pid_t pid = fork();
    if (pid < 0) { perror("fork"); return 1; }
    if (pid == 0) {                       /* child */
        x += 100;
        printf("child:  x = %d, my parent is %s\n", x, getppid() > 0 ? "alive" : "?");
        fflush(stdout);
        _exit(7);                         /* _exit: don't run the parent's atexit handlers twice */
    }
    int status;
    waitpid(pid, &status, 0);             /* parent */
    if (WIFEXITED(status))
        printf("parent: x = %d, child exited with status %d\n", x, WEXITSTATUS(status));
    else if (WIFSIGNALED(status))
        printf("parent: child killed by signal %d\n", WTERMSIG(status));
    return 0;
}
```

:::quiz single
A program calls `fork()` twice in a row (not inside an `if`). How many processes run the code after the second fork?
- [ ] 2
- [ ] 3
- [x] 4
- [ ] 8
> Each fork doubles the number of processes executing that point: 1 → 2 → 4.
:::

:::quiz multi
Which statements about fork are true?
- [x] Parent and child get separate copies of all variables, including the heap
- [x] Open file descriptors are shared: both refer to the same open files and offsets
- [x] Unflushed stdio buffers are copied too, so their contents can be printed twice
- [ ] The child starts executing at the beginning of `main`
> Flush stdout before forking, and end children with `_exit`.
:::

:::exercise Fork children and collect their exit codes
Write `int fork_and_sum(int n)` (1 ≤ n ≤ 20): fork `n` children, where child i (0-based) immediately terminates with `_exit(i * 3)`. The parent waits for **all** of them and returns the sum of their exit codes, decoded with `WIFEXITED` and `WEXITSTATUS`. Return −1 if a fork fails.
```c starter
#define _POSIX_C_SOURCE 200809L
#include <sys/wait.h>
#include <unistd.h>

int fork_and_sum(int n) {
    int sum = 0;
    for (int i = 0; i < n; i++) {
        pid_t pid = fork();
        if (pid == 0) _exit(i * 3);
        int status;
        waitpid(pid, &status, 0);
        sum += status;
    }
    return sum;
}
```
```c solution
#define _POSIX_C_SOURCE 200809L
#include <sys/wait.h>
#include <unistd.h>

int fork_and_sum(int n) {
    pid_t pids[20];
    int started = 0;
    for (int i = 0; i < n; i++) {
        pid_t pid = fork();
        if (pid < 0)
            break;
        if (pid == 0)
            _exit(i * 3);
        pids[started++] = pid;
    }
    int sum = 0;
    for (int k = 0; k < started; k++) {
        int status;
        if (waitpid(pids[k], &status, 0) == pids[k] && WIFEXITED(status))
            sum += WEXITSTATUS(status);
    }
    return started == n ? sum : -1;
}
```
```c tests
int main(void) {
    CHECK_INT(fork_and_sum(1), 0);
    CHECK_INT(fork_and_sum(4), 18);
    CHECK_INT(fork_and_sum(10), 135);
    return CM_DONE();
}
```
- **L6–L7** Remember each child's pid so we can wait for exactly those children.
- **L8–L14** Start all the children first, so they run **concurrently**. A failed fork stops the loop.
- **L12–L13** In the child (`fork` returned 0): exit immediately with this child's code. `_exit` skips stdio flushing and `atexit` handlers, which belong to the parent.
- **L17–L21** Wait for each child (reaping it, so no zombies remain) and decode the status. The raw status is **not** the exit code — on Linux the code sits in bits 8–15 — so the starter's `sum += status` added 256 times too much.
- **L22** Even after a fork failure, every started child was waited for before reporting the error.
:::

## 20.4 exec and pipes

`fork` copies the current program; **`exec`** replaces it. `execvp(file, argv)` loads a new program into the calling process (searching `PATH`), keeping its pid and open descriptors. It returns only on failure. The **fork–exec** pair is how every Unix program is launched.

A **pipe** is a one-way kernel buffer with two descriptors: `pipe(fds)` gives `fds[0]` for reading and `fds[1]` for writing. Combined with `fork` and `dup2`, it connects one process's stdout to another's stdin — the shell pipeline `ls | wc -l`:

:::figure How a shell runs ls | wc -l. It creates the pipe, then forks twice. Each child dup2s its end of the pipe onto stdout or stdin, closes all the pipe descriptors and execs. Everyone must close the ends they don't use — or wc never sees end-of-file
<svg class="dg" viewBox="0 0 680 230" width="680" role="img">
<defs><marker id="ah204" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<rect class="boxw" x="250" y="10" width="180" height="40" rx="8"/><text x="340" y="35" text-anchor="middle" class="b">shell: pipe(fds)</text>
<line class="ln2" x1="300" y1="50" x2="150" y2="90"/><line class="ln2" x1="380" y1="50" x2="530" y2="90"/>
<rect class="boxa" x="40" y="90" width="220" height="70" rx="8"/><text x="150" y="110" text-anchor="middle" class="b">child 1</text>
<text x="150" y="130" text-anchor="middle" class="sm mono">dup2(fds[1], 1)</text><text x="150" y="148" text-anchor="middle" class="sm mono">execvp("ls", …)</text>
<rect class="boxg" x="420" y="90" width="220" height="70" rx="8"/><text x="530" y="110" text-anchor="middle" class="b">child 2</text>
<text x="530" y="130" text-anchor="middle" class="sm mono">dup2(fds[0], 0)</text><text x="530" y="148" text-anchor="middle" class="sm mono">execvp("wc", …)</text>
<rect class="boxw" x="290" y="175" width="100" height="34" rx="6"/><text x="340" y="197" text-anchor="middle" class="sm">pipe buffer</text>
<path class="lnA" d="M150,160 C150,195 240,192 286,192" fill="none" marker-end="url(#ah204)"/><text x="170" y="210" class="sm t-acc">ls writes to fd 1</text>
<path class="lnA" d="M390,192 C440,192 530,195 530,164" fill="none" marker-end="url(#ah204)"/><text x="450" y="215" class="sm t-acc">wc reads fd 0</text>
</svg>
:::

```c
#define _POSIX_C_SOURCE 200809L
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
    int fds[2];
    if (pipe(fds) < 0) { perror("pipe"); return 1; }
    fflush(stdout);
    pid_t pid = fork();
    if (pid < 0) { perror("fork"); return 1; }
    if (pid == 0) {                                   /* child: the writer */
        close(fds[0]);
        const char *words[] = {"alpha", "beta", "gamma"};
        for (int i = 0; i < 3; i++) {
            char line[32];
            int n = snprintf(line, sizeof line, "%s\n", words[i]);
            write(fds[1], line, (size_t)n);
        }
        close(fds[1]);                                /* reader will see EOF */
        _exit(0);
    }
    close(fds[1]);                                    /* parent: the reader */
    char buf[128];
    ssize_t n, total = 0;
    while ((n = read(fds[0], buf + total, sizeof buf - 1 - (size_t)total)) > 0)
        total += n;
    buf[total] = '\0';
    close(fds[0]);
    waitpid(pid, NULL, 0);
    printf("parent received %zd bytes:\n%s", total, buf);
    return 0;
}
```

:::quiz single
In a pipeline, the parent forgets to close the write end of the pipe after forking. What happens to the reader?
- [ ] It reads garbage
- [x] It never sees end-of-file: a pipe reports EOF only when **every** write descriptor is closed, and the parent still holds one
- [ ] It crashes with SIGPIPE
- [ ] Nothing — it works normally
> This is the most common pipe bug. SIGPIPE is the opposite case: writing when no reader is left.
:::

:::quiz multi
Which statements about exec are true?
- [x] On success, `execvp` never returns
- [x] The process keeps its pid and its open file descriptors (unless marked close-on-exec)
- [x] `argv[0]` is conventionally the program name, and the array ends with NULL
- [ ] It creates a new process
> fork creates; exec replaces.
:::

:::exercise Compute in a child, collect through a pipe
Write `long child_sum_squares(int n)`: create a pipe and fork. The **child** writes the values i² for i = 1…n as binary `long`s into the pipe, then exits. The **parent** reads until end of file, sums everything received and waits for the child. n can be large (100 000 values is 800 KB, far more than a pipe holds), so the parent must keep reading while the child writes, and both sides must handle short reads and writes. Return −1 on failure.
```c starter
#define _POSIX_C_SOURCE 200809L
#include <sys/wait.h>
#include <unistd.h>

long child_sum_squares(int n) {
    int fds[2];
    pipe(fds);
    pid_t pid = fork();
    if (pid == 0) {
        for (int i = 1; i <= n; i++) { long v = i * i; write(fds[1], &v, sizeof v); }
        _exit(0);
    }
    long v, sum = 0;
    for (int i = 0; i < n; i++) { read(fds[0], &v, sizeof v); sum += v; }
    waitpid(pid, NULL, 0);
    return sum;
}
```
```c solution
#define _POSIX_C_SOURCE 200809L
#include <errno.h>
#include <sys/wait.h>
#include <unistd.h>

static int write_all(int fd, const void *p, size_t n) {
    const char *c = p;
    while (n > 0) {
        ssize_t w = write(fd, c, n);
        if (w < 0) { if (errno == EINTR) continue; return -1; }
        c += w;
        n -= (size_t)w;
    }
    return 0;
}

long child_sum_squares(int n) {
    int fds[2];
    if (pipe(fds) < 0)
        return -1;
    pid_t pid = fork();
    if (pid < 0) { close(fds[0]); close(fds[1]); return -1; }
    if (pid == 0) {
        close(fds[0]);
        long chunk[512];
        int k = 0;
        for (long i = 1; i <= n; i++) {
            chunk[k++] = i * i;
            if (k == 512 || i == n) {
                if (write_all(fds[1], chunk, (size_t)k * sizeof chunk[0]) < 0) _exit(1);
                k = 0;
            }
        }
        close(fds[1]);
        _exit(0);
    }
    close(fds[1]);
    long sum = 0, v;
    size_t have = 0;
    char *vb = (char *)&v;
    for (;;) {
        ssize_t r = read(fds[0], vb + have, sizeof v - have);
        if (r < 0) { if (errno == EINTR) continue; break; }
        if (r == 0) break;
        have += (size_t)r;
        if (have == sizeof v) { sum += v; have = 0; }
    }
    close(fds[0]);
    int status;
    if (waitpid(pid, &status, 0) < 0 || !WIFEXITED(status) || WEXITSTATUS(status) != 0)
        return -1;
    return sum;
}
```
```c tests
int main(void) {
    CHECK(child_sum_squares(3) == 14);
    CHECK(child_sum_squares(1000) == 333833500L);
    CHECK(child_sum_squares(100000) == 333338333350000L);
    CHECK(child_sum_squares(0) == 0);
    return CM_DONE();
}
```
- **L6–L15** `write_all` repeats `write` until every byte is out, resuming after short writes and retrying after `EINTR`.
- **L18–L22** Create the pipe and fork, cleaning up the pipe if the fork fails.
- **L23–L36** The child closes the read end it doesn't use, then sends the squares in batches of 512 (4 KiB) — far fewer system calls than one 8-byte write per value. When the pipe is full, `write` simply blocks until the parent has read some data: the pipe provides **flow control**. Closing the write end makes the parent's `read` return 0 once the data is drained.
- **L37** The parent must close **its** copy of the write end, or it would never see EOF.
- **L38–L47** Read until EOF. A `read` may return any number of bytes — even half a `long` — so the bytes are assembled into `v` and added only when all 8 have arrived.
- The starter had three bugs. It computed `i * i` in `int` arithmetic, which overflows (undefined behaviour) for i > 46 340. It read exactly n times, assuming each `read` returns a whole `long`. And it never closed the parent's copy of the write end, so if the child died early the parent would block forever instead of seeing EOF.
- **L48–L52** Close the read end, reap the child and treat an abnormal child exit as failure.
:::

## 20.5 Signals

A **signal** is an asynchronous notification sent to a process: `SIGINT` (Ctrl-C), `SIGTERM` (polite termination request), `SIGSEGV` (invalid memory access), `SIGCHLD` (a child changed state), `SIGPIPE` (write to a pipe with no reader), `SIGALRM` (timer). Each signal has a default action — usually to terminate the process — which you can replace with a **handler** using `sigaction`.

A handler can run **between any two instructions** of your program, even in the middle of `malloc` or `printf`. So inside a handler you may only call **async-signal-safe** functions (`write`, `_exit` and a few dozen others — not `printf`, not `malloc`) and should only set a flag of type `volatile sig_atomic_t`, which the main program checks:

```c
#define _POSIX_C_SOURCE 200809L
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

static volatile sig_atomic_t got_alarm = 0;

static void on_alarm(int sig) {
    (void)sig;
    got_alarm = 1;                                   /* just set a flag */
}

int main(void) {
    struct sigaction sa;
    memset(&sa, 0, sizeof sa);
    sa.sa_handler = on_alarm;
    sigemptyset(&sa.sa_mask);
    if (sigaction(SIGALRM, &sa, NULL) < 0) { perror("sigaction"); return 1; }

    alarm(1);                                        /* SIGALRM in about 1 second */
    unsigned long spins = 0;
    while (!got_alarm)                               /* "work" until interrupted */
        spins++;
    printf("alarm arrived after %lu loop iterations\n", spins);
    return 0;
}
```

:::quiz single
Why is calling `printf` inside a signal handler dangerous?
- [ ] printf is slow
- [x] The signal may have interrupted the main program in the middle of a printf (holding stdio's internal lock or with its buffer half-updated); re-entering it can deadlock or corrupt the buffer
- [ ] Signal handlers can't produce output
- [ ] printf isn't available in handlers
> Only async-signal-safe functions are allowed — `write` is one of them.
:::

:::quiz multi
Which statements about signals are true?
- [x] `SIGKILL` and `SIGSTOP` cannot be caught or ignored
- [x] A flag shared with a handler should be `volatile sig_atomic_t`
- [x] `sigaction` is preferred over `signal`, whose semantics vary between systems
- [ ] Signals are queued, so sending SIGUSR1 five times always runs the handler five times
> Standard signals aren't queued: several pending deliveries of the same signal can merge into one.
:::

:::exercise Count delivered signals
Write `int count_signals(int times)`: install a handler for `SIGUSR1` with `sigaction` that increments a `volatile sig_atomic_t` counter, send the signal to yourself `times` times with `raise`, then **restore the previous action** and return the count. (`raise` delivers the signal synchronously, before it returns, so no deliveries are merged.)
```c starter
#define _POSIX_C_SOURCE 200809L
#include <signal.h>

static int counter;

int count_signals(int times) {
    counter = 0;
    for (int i = 0; i < times; i++)
        raise(SIGUSR1);
    return counter;
}
```
```c solution
#define _POSIX_C_SOURCE 200809L
#include <signal.h>
#include <string.h>

static volatile sig_atomic_t counter;

static void on_usr1(int sig) {
    (void)sig;
    counter++;
}

int count_signals(int times) {
    struct sigaction sa, old;
    memset(&sa, 0, sizeof sa);
    sa.sa_handler = on_usr1;
    sigemptyset(&sa.sa_mask);
    if (sigaction(SIGUSR1, &sa, &old) < 0)
        return -1;
    counter = 0;
    for (int i = 0; i < times; i++)
        raise(SIGUSR1);
    int result = counter;
    sigaction(SIGUSR1, &old, NULL);
    return result;
}
```
```c tests
#include <signal.h>
static volatile sig_atomic_t outer;
static void outer_handler(int s) { (void)s; outer++; }
int main(void) {
    CHECK_INT(count_signals(5), 5);
    CHECK_INT(count_signals(0), 0);
    signal(SIGUSR1, outer_handler);
    CHECK_INT(count_signals(3), 3);
    raise(SIGUSR1);
    CHECK_INT(outer, 1);
    return CM_DONE();
}
```
- **L5** The counter shared with the handler: `volatile` so the compiler re-reads it after each `raise`, and `sig_atomic_t` so reads and writes are atomic with respect to signals.
- **L7–L10** The handler does the minimum: increment the counter.
- **L13–L18** Describe the new action (handler, empty mask of extra signals to block during it) and install it, saving the old action in `old`. The starter installed nothing, so the first `SIGUSR1` took the **default action** — terminating the process.
- **L19–L22** Reset and send the signals.
- **L23–L25** Read the count, then put back whatever handler was there before. Library code must not permanently hijack signals that its caller may be using — the test installs its own handler first and checks that it still works afterwards.
:::

## 20.6 Memory-mapped files

`mmap` maps a file (or anonymous memory) directly into your address space: reading the memory reads the file, with no `read` calls and no copying into buffers — the kernel loads pages on demand when you touch them. Databases, linkers, image viewers and dynamic loaders use it everywhere; `malloc` itself uses anonymous `mmap` for large blocks.

:::memmap A process's address space. Shared libraries and mmap'd files sit between the heap and the stack
stack | grows down; one per thread
gap | unmapped
mmap | mapped files, shared libraries, big malloc blocks
heap | malloc arena, grows up
bss | zero-initialised globals
data | initialised globals
text | program code (read-only, executable)
:::

```c
#define _POSIX_C_SOURCE 200809L
#include <stdio.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>

int main(void) {
    FILE *f = tmpfile();
    if (!f) return 1;
    fputs("line one\nline two\nline three\n", f);
    fflush(f);
    int fd = fileno(f);
    struct stat st;
    if (fstat(fd, &st) < 0 || st.st_size == 0) return 1;
    char *p = mmap(NULL, (size_t)st.st_size, PROT_READ, MAP_PRIVATE, fd, 0);
    if (p == MAP_FAILED) { perror("mmap"); return 1; }
    int lines = 0;
    for (off_t i = 0; i < st.st_size; i++)          /* the file, read as plain memory */
        lines += p[i] == '\n';
    printf("%lld bytes, %d lines, first char '%c'\n", (long long)st.st_size, lines, p[0]);
    munmap(p, (size_t)st.st_size);
    fclose(f);
    return 0;
}
```

:::quiz single
What does the kernel do when a program first touches a page of an mmap'd file that hasn't been loaded yet?
- [ ] It returns zeros
- [x] A page fault occurs; the kernel reads that page from the file into memory, maps it and resumes the program transparently
- [ ] The program receives SIGSEGV
- [ ] It loads the entire file
> This is demand paging. Touching beyond the end of the file (past the last page) gives SIGBUS.
:::

:::quiz multi
Which statements about mmap are true?
- [x] With `MAP_SHARED`, writes to the memory are written back to the file and are visible to other processes mapping it
- [x] With `MAP_PRIVATE`, writes create private copy-on-write pages
- [x] `mmap` fails for a length of 0, so empty files need special handling
- [ ] Mapped memory must be freed with `free`
> Use `munmap`. Mixing `free` and `mmap` is undefined behaviour.
:::

:::exercise Count a byte with mmap
Write `long count_byte_mmap(int fd, unsigned char c)` that maps the **whole** file read-only (size from `fstat`), counts the bytes equal to `c`, unmaps it and returns the count. Return 0 for an empty file (mmap would fail with length 0) and −1 on error.
```c starter
#define _POSIX_C_SOURCE 200809L
#include <sys/mman.h>

long count_byte_mmap(int fd, unsigned char c) {
    unsigned char *p = mmap(NULL, 4096, PROT_READ, MAP_PRIVATE, fd, 0);
    long n = 0;
    for (int i = 0; i < 4096 && p[i]; i++) n += p[i] == c;
    munmap(p, 4096);
    return n;
}
```
```c solution
#define _POSIX_C_SOURCE 200809L
#include <stddef.h>
#include <sys/mman.h>
#include <sys/stat.h>

long count_byte_mmap(int fd, unsigned char c) {
    struct stat st;
    if (fstat(fd, &st) < 0)
        return -1;
    if (st.st_size == 0)
        return 0;
    size_t size = (size_t)st.st_size;
    unsigned char *p = mmap(NULL, size, PROT_READ, MAP_PRIVATE, fd, 0);
    if (p == MAP_FAILED)
        return -1;
    long n = 0;
    for (size_t i = 0; i < size; i++)
        n += p[i] == c;
    munmap(p, size);
    return n;
}
```
```c tests
#include <stdio.h>
int main(void) {
    FILE *f = tmpfile();
    for (int i = 0; i < 20000; i++) fputc(i % 10 == 0 ? '\n' : (i % 7 == 0 ? 0 : 'x'), f);
    fflush(f);
    CHECK_INT(count_byte_mmap(fileno(f), '\n'), 2000);
    CHECK_INT(count_byte_mmap(fileno(f), 0), 2572);
    fclose(f);
    FILE *e = tmpfile();
    CHECK_INT(count_byte_mmap(fileno(e), 'x'), 0);
    fclose(e);
    CHECK_INT(count_byte_mmap(-1, 'x'), -1);
    return CM_DONE();
}
```
- **L8–L10** `fstat` gives the file size (and fails on an invalid descriptor).
- **L11–L12** An empty file contains no bytes, and `mmap` rejects length 0.
- **L13–L16** Map exactly the file's size, read-only and private. `MAP_FAILED` (not NULL) signals failure.
- **L17–L19** Count over the whole mapping. The starter mapped only one page (4096 of 20 000 bytes) and also stopped at the first zero byte, as if the file were a C string — binary files can contain zeros anywhere.
- **L20** Unmap with the same length.
:::

## Module project: msh, a small Unix shell

**Goal.** Write a shell that reads command lines and supports:

- external commands with arguments, found on `PATH` (fork + execvp), with `"double quoted"` arguments;
- **pipelines** of any length: `cmd1 | cmd2 | cmd3`;
- **redirection**: `< in`, `> out`, `>> append`;
- built-ins `cd`, `pwd` and `exit [code]`, and `$?` for the last exit status;
- exit statuses like a real shell: 127 for "command not found", 128 + n for death by signal n.

When stdin isn't a terminal, it echoes each command after the prompt, so a scripted session reads like a transcript.

:::answer Full solution with line-by-line explanation
```c
#define _POSIX_C_SOURCE 200809L
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

#define MAX_TOKENS 64
#define MAX_ARGS 31
#define MAX_CMDS 8

enum { T_WORD, T_PIPE, T_IN, T_OUT, T_APPEND };
typedef struct { int kind; char *text; } Token;

typedef struct {
    char *argv[MAX_ARGS + 1];
    char *in, *out;
    int append;
} Cmd;

static int tokenize(const char *s, Token *tok, char *store, size_t cap) {
    int n = 0;
    size_t used = 0;
    while (*s) {
        if (*s == ' ' || *s == '\t' || *s == '\n') { s++; continue; }
        if (n == MAX_TOKENS) return -1;
        if (*s == '|') { tok[n++] = (Token){T_PIPE, NULL}; s++; continue; }
        if (*s == '<') { tok[n++] = (Token){T_IN, NULL}; s++; continue; }
        if (*s == '>') {
            int app = s[1] == '>';
            tok[n++] = (Token){app ? T_APPEND : T_OUT, NULL};
            s += app ? 2 : 1;
            continue;
        }
        char *word = store + used;
        while (*s && !strchr(" \t\n|<>", *s)) {
            if (*s == '"') {
                for (s++; *s && *s != '"'; s++) {
                    if (used + 2 > cap) return -1;
                    store[used++] = *s;
                }
                if (*s != '"') return -1;
                s++;
            } else {
                if (used + 2 > cap) return -1;
                store[used++] = *s++;
            }
        }
        if (used + 1 > cap) return -1;
        store[used++] = '\0';
        tok[n++] = (Token){T_WORD, word};
    }
    return n;
}

static int build(const Token *t, int nt, Cmd *cmds) {
    int n = 0, argc = 0;
    memset(cmds, 0, sizeof(Cmd) * MAX_CMDS);
    for (int i = 0; i < nt; i++) {
        if (t[i].kind == T_WORD) {
            if (argc == MAX_ARGS) return -1;
            cmds[n].argv[argc++] = t[i].text;
        } else if (t[i].kind == T_PIPE) {
            if (argc == 0 || n + 1 == MAX_CMDS) return -1;
            n++;
            argc = 0;
        } else {
            if (i + 1 == nt || t[i + 1].kind != T_WORD) return -1;
            if (t[i].kind == T_IN) cmds[n].in = t[i + 1].text;
            else { cmds[n].out = t[i + 1].text; cmds[n].append = t[i].kind == T_APPEND; }
            i++;
        }
    }
    if (argc == 0) return nt == 0 ? 0 : -1;
    return n + 1;
}

static void redirect(const Cmd *c) {
    if (c->in) {
        int fd = open(c->in, O_RDONLY);
        if (fd < 0) { fprintf(stderr, "msh: %s: %s\n", c->in, strerror(errno)); _exit(1); }
        dup2(fd, STDIN_FILENO);
        close(fd);
    }
    if (c->out) {
        int flags = O_WRONLY | O_CREAT | (c->append ? O_APPEND : O_TRUNC);
        int fd = open(c->out, flags, 0644);
        if (fd < 0) { fprintf(stderr, "msh: %s: %s\n", c->out, strerror(errno)); _exit(1); }
        dup2(fd, STDOUT_FILENO);
        close(fd);
    }
}

static int run_pipeline(Cmd *cmds, int n) {
    pid_t pids[MAX_CMDS];
    int started = 0, prev_read = -1;
    for (int i = 0; i < n; i++) {
        int fds[2] = {-1, -1};
        if (i < n - 1 && pipe(fds) < 0) { perror("msh: pipe"); break; }
        fflush(stdout);
        pid_t pid = fork();
        if (pid < 0) {
            perror("msh: fork");
            if (fds[0] >= 0) { close(fds[0]); close(fds[1]); }
            break;
        }
        if (pid == 0) {
            if (prev_read >= 0) { dup2(prev_read, STDIN_FILENO); close(prev_read); }
            if (fds[1] >= 0) { dup2(fds[1], STDOUT_FILENO); close(fds[1]); close(fds[0]); }
            redirect(&cmds[i]);
            execvp(cmds[i].argv[0], cmds[i].argv);
            fprintf(stderr, "msh: %s: %s\n", cmds[i].argv[0], strerror(errno));
            _exit(errno == ENOENT ? 127 : 126);
        }
        pids[started++] = pid;
        if (prev_read >= 0) close(prev_read);
        if (fds[1] >= 0) close(fds[1]);
        prev_read = fds[0];
    }
    if (prev_read >= 0) close(prev_read);
    int status = 1;
    for (int k = 0; k < started; k++) {
        int st;
        while (waitpid(pids[k], &st, 0) < 0 && errno == EINTR) {}
        if (k == n - 1)
            status = WIFEXITED(st) ? WEXITSTATUS(st) : 128 + WTERMSIG(st);
    }
    return status;
}

static int builtin(Cmd *c, int ncmds, int *status, int *quit) {
    if (ncmds != 1) return 0;
    char **av = c->argv;
    if (strcmp(av[0], "exit") == 0) {
        *quit = 1;
        *status = av[1] ? atoi(av[1]) : *status;
        return 1;
    }
    if (strcmp(av[0], "cd") == 0) {
        const char *dir = av[1] ? av[1] : getenv("HOME");
        *status = dir && chdir(dir) == 0 ? 0 : 1;
        if (*status) fprintf(stderr, "msh: cd: %s: %s\n", dir ? dir : "", strerror(errno));
        return 1;
    }
    if (strcmp(av[0], "pwd") == 0) {
        char buf[4096];
        *status = getcwd(buf, sizeof buf) ? (puts(buf), 0) : 1;
        return 1;
    }
    return 0;
}

int main(void) {
    char line[1024], store[2048], status_text[16];
    Token tok[MAX_TOKENS];
    Cmd cmds[MAX_CMDS];
    int status = 0, quit = 0, interactive = isatty(STDIN_FILENO);
    while (!quit) {
        fputs("msh$ ", stdout);
        fflush(stdout);
        if (!fgets(line, sizeof line, stdin)) { putchar('\n'); break; }
        if (!interactive) fputs(line, stdout);
        int nt = tokenize(line, tok, store, sizeof store);
        snprintf(status_text, sizeof status_text, "%d", status);
        for (int i = 0; i < nt; i++)
            if (tok[i].kind == T_WORD && strcmp(tok[i].text, "$?") == 0) tok[i].text = status_text;
        int nc = nt < 0 ? -1 : build(tok, nt, cmds);
        if (nc < 0) { fprintf(stderr, "msh: syntax error\n"); status = 2; continue; }
        if (nc == 0) continue;
        if (!builtin(cmds, nc, &status, &quit))
            status = run_pipeline(cmds, nc);
    }
    return status;
}
```

```stdin
echo hello from a child process
echo "two   spaces kept" | tr a-z A-Z
printf "cherry\napple\nbanana\n" | sort | head -n 2
echo one > msh_demo.txt
echo two >> msh_demo.txt
wc -l < msh_demo.txt
cat msh_demo.txt | grep tw
rm msh_demo.txt
nosuchcommand --flag
echo status was $?
false
echo status was $?
echo | | broken
cd /
pwd
exit
```
- **L10–L12** Limits: tokens per line, arguments per command (the argv array gets one extra slot for its terminating NULL) and commands per pipeline.
- **L14–L15** Token kinds: words and the operators `|`, `<`, `>` and `>>`.
- **L17–L21** One parsed command: its NULL-terminated argument vector, ready for `execvp`, plus optional redirection targets.
- **L23–L56** The tokenizer. Whitespace separates words. The operator characters are tokens on their own (`a|b` works without spaces). A word is copied character by character into `store`, with `"…"` sections copied verbatim, spaces included, without the quotes. Every write into `store` is bounds-checked, and an unterminated quote is a syntax error. Each word ends with `'\0'`, and its token points into `store` — so the tokens stay valid while `line` is reused.
- **L58–L78** Group tokens into commands. A `|` ends the current command (an empty command such as `echo | | broken` is an error); a redirection operator must be followed by a word, its file name. Because `cmds` is zeroed with `memset`, every argv array is automatically NULL-terminated.
- **L80–L94** Runs **in the child**, before exec: open the redirection files and `dup2` them over stdin or stdout. `>` truncates and `>>` appends; new files get mode 0644 (rw-r--r--). On failure the child reports and exits; the shell itself is unaffected.
- **L96–L108** Run a pipeline of n commands. Each command but the last gets a new pipe for its output. stdout is flushed before every fork so the shell's own buffered text isn't duplicated in the child.
- **L109–L115** In the child: connect stdin to the previous command's pipe and stdout to the next pipe, close every pipe descriptor it no longer needs, apply file redirections (which override the pipes, as in real shells), then exec. If exec returns, it failed: exit with 127 for "not found" or 126 for other errors (such as permission denied) — the conventions of POSIX shells.
- **L117–L120** In the parent: remember the pid, close the previous pipe's read end (now owned by the child) and this pipe's write end, and keep the new read end for the next command. Closing the parent's copies is essential: otherwise downstream commands never see EOF.
- **L122** If the pipeline stopped early because of an error, close the dangling read end.
- **L123–L130** Wait for every child (they run concurrently). The pipeline's status is that of its **last** command, 128 + n if it was killed by signal n, and 1 if it never started.
- **L133–L153** Built-ins must run **inside the shell process**: `cd` in a child would change only the child's directory, and `exit` must end the shell itself. They're recognised only as single commands, not inside pipelines.
- **L155–L159** Set up the buffers and remember whether we're talking to a terminal.
- **L160–L164** Print the prompt (flushed — it doesn't end with a newline) and read a line. At EOF (Ctrl-D, or the end of a script) leave the loop. In scripted mode, echo the command.
- **L165–L168** Tokenize, then replace each `$?` word with the previous status — a minimal form of variable expansion.
- **L169–L171** Report syntax errors with status 2 (as POSIX shells do) and ignore empty lines.
- **L172–L173** Run a built-in, or otherwise the pipeline.
- **L175** The shell exits with the status of the last command, or the code given to `exit`.

On Linux the session produces the following (the two `msh:` error lines are written to stderr):

```text
msh$ echo hello from a child process
hello from a child process
msh$ echo "two   spaces kept" | tr a-z A-Z
TWO   SPACES KEPT
msh$ printf "cherry\napple\nbanana\n" | sort | head -n 2
apple
banana
msh$ echo one > msh_demo.txt
msh$ echo two >> msh_demo.txt
msh$ wc -l < msh_demo.txt
2
msh$ cat msh_demo.txt | grep tw
two
msh$ rm msh_demo.txt
msh$ nosuchcommand --flag
msh: nosuchcommand: No such file or directory
msh$ echo status was $?
status was 127
msh$ false
msh$ echo status was $?
status was 1
msh$ echo | | broken
msh: syntax error
msh$ cd /
msh$ pwd
/
msh$ exit
```
:::
