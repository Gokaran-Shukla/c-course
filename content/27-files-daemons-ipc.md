---
title: "Files, Daemons, Shared Memory and Terminals"
part: Part VI · Going Further
focus: ★★ Useful
time: 8 h
summary: Asking the system about files with stat; walking directories; the environment and user database; process groups, sessions and daemons; file locks; shared memory and semaphores between processes; and controlling the terminal. Project — a small disk-usage tool.
---

Module 20 covered descriptors, `fork`, `exec`, pipes and signals. This module adds what real Unix programs need next. All the programs are for Linux and other POSIX systems.

## 27.1 stat and directories

`stat` fills a struct with everything the system knows about a file: its type, size, owner, permissions and times. The name is *not* in there. A file can have several names, and names live in **directories**, which are lists of (name, file number) pairs.

```c
#define _POSIX_C_SOURCE 200809L
#include <dirent.h>
#include <stdio.h>
#include <sys/stat.h>
#include <unistd.h>

int main(void) {
    FILE *f = fopen("note.txt", "w");
    if (!f) return 1;
    fputs("hello\n", f);
    fclose(f);
    struct stat st;
    if (stat("note.txt", &st) != 0) { perror("stat"); return 1; }
    printf("size %lld, regular file: %s, owner may write: %s\n", (long long)st.st_size,
           S_ISREG(st.st_mode) ? "yes" : "no", st.st_mode & S_IWUSR ? "yes" : "no");
    DIR *d = opendir(".");
    if (!d) return 1;
    int n = 0;
    struct dirent *e;
    while ((e = readdir(d)) != NULL) n++;            /* includes "." and ".." */
    closedir(d);
    printf("at least 3 entries here: %s\n", n >= 3 ? "yes" : "no");
    unlink("note.txt");                              /* removes the name; the file goes with its last name */
    return 0;
}
```

Use `lstat` when you walk through a tree. `stat` follows symbolic links, and a link to a parent directory would send you round in circles.

:::warn Checking first and using later
"If the file isn't there, create it" is a race: another process can act between your check and your use. Let one call do both. `open(name, O_CREAT | O_EXCL, 0600)` creates the file or fails if it exists.
:::

:::quiz single
`unlink("a.txt")` succeeds while another program still has the file open. What happens?
- [ ] The other program crashes at its next read
- [x] The name disappears, but the file's data stay until the last descriptor is closed
- [ ] The data are erased at once
- [ ] `unlink` waits until the file is closed
> A file is deleted when it has no names and no open descriptors. Programs use this for temporary files that clean up after themselves.
:::

:::exercise The type of a path
Write `char path_type(const char *path)` that returns `'f'` for a regular file, `'d'` for a directory, `'l'` for a symbolic link, `'o'` for anything else and `'-'` if nothing is there.
```c starter
#define _POSIX_C_SOURCE 200809L
#include <sys/stat.h>
#include <unistd.h>

char path_type(const char *path) {
    struct stat st;
    return stat(path, &st) == 0 ? 'f' : '-';
}
```
```c solution
#define _POSIX_C_SOURCE 200809L
#include <sys/stat.h>
#include <unistd.h>

char path_type(const char *path) {
    struct stat st;
    if (lstat(path, &st) != 0) return '-';
    if (S_ISREG(st.st_mode)) return 'f';
    if (S_ISDIR(st.st_mode)) return 'd';
    if (S_ISLNK(st.st_mode)) return 'l';
    return 'o';
}
```
```c tests
int main(void) {
    FILE *f = fopen("pt_a", "w");
    if (f) fclose(f);
    CHECK_INT(symlink("pt_a", "pt_b"), 0);
    CHECK_INT(path_type("pt_a"), 'f');
    CHECK_INT(path_type("."), 'd');
    CHECK_INT(path_type("pt_b"), 'l');
    CHECK_INT(path_type("/dev/null"), 'o');
    CHECK_INT(path_type("no such file"), '-');
    unlink("pt_a"); unlink("pt_b");
    return CM_DONE();
}
```
- **L7** `lstat` describes the link itself. With `stat` a link would look like the file it points to.
- **L8–L10** The type is hidden in some bits of `st_mode`; the macros take it out.
- **L11** Devices, sockets and named pipes are left.
:::

## 27.2 The environment, users and limits

A new process inherits a list of `NAME=value` texts from its parent: the **environment**. Read one with `getenv`. The result may be NULL, and it belongs to the system, so don't free or change it. `setenv` changes the environment of your own process and of children started later, never of the parent. That is why `cd` and `export` must be built into the shell.

```c
#define _POSIX_C_SOURCE 200809L
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
    setenv("COURSE_MODE", "parent", 1);
    pid_t pid = fork();
    if (pid == 0) {
        setenv("COURSE_MODE", "child", 1);
        printf("child sees  %s\n", getenv("COURSE_MODE"));
        fflush(stdout);
        _exit(0);
    }
    waitpid(pid, NULL, 0);
    printf("parent sees %s\n", getenv("COURSE_MODE"));
    struct rlimit lim;
    if (getrlimit(RLIMIT_NOFILE, &lim) == 0)
        printf("a limit on open files exists: %s\n", lim.rlim_cur > 0 ? "yes" : "no");
    return 0;
}
```

User names live in a database that `getpwuid(getuid())` reads. The kernel itself knows only numbers.

:::quiz single
A program calls `setenv("PATH", "/tmp", 1)` and exits. What does the shell's `PATH` look like afterwards?
- [x] Unchanged
- [ ] `/tmp`
- [ ] `/tmp` in front of the old value
- [ ] Undefined
> The program changed its own copy. Nothing a child does can change the environment of its parent.
:::

## 27.3 Process groups, sessions and daemons

When you press Ctrl+C, every program in `ls | sort | less` receives the signal, not just one. The shell has put them into one **process group**. All groups started from one terminal form a **session**. When the terminal closes, its session gets the signal SIGHUP, and most programs end.

A **daemon** must survive that. The classic recipe has a reason for each step:

| Step | Why |
|---|---|
| `fork`, the parent exits | the shell gets its prompt back; the child isn't a group leader |
| `setsid()` in the child | a new session without a terminal |
| `chdir("/")` | don't keep a disk busy that someone wants to remove |
| redirect 0, 1, 2 to `/dev/null` or a log | there is no terminal to write to |

```c
#define _POSIX_C_SOURCE 200809L
#include <fcntl.h>
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
    int p[2];
    if (pipe(p) != 0) return 1;
    pid_t pid = fork();
    if (pid == 0) {
        close(p[0]);
        pid_t s = setsid();                        /* works: a fresh child leads no group */
        int leader = s == getpid() && getpgrp() == getpid();
        int no_terminal = open("/dev/tty", O_RDWR) < 0;     /* "my terminal" */
        char msg[2] = {(char)('0' + leader), (char)('0' + no_terminal)};
        if (write(p[1], msg, 2) != 2) _exit(1);
        _exit(0);
    }
    close(p[1]);
    char msg[2] = {0};
    if (read(p[0], msg, 2) != 2) return 1;
    waitpid(pid, NULL, 0);
    printf("leads its own session: %c, has no terminal: %c\n", msg[0], msg[1]);
    return 0;
}
```

On systems with systemd, let the system do this work: write an ordinary program that stays in the foreground, and a small service file. The recipe above is still what happens underneath.

:::quiz multi
Why does a daemon call `fork` before `setsid`?
- [x] `setsid` fails for a process that already leads a process group
- [x] The shell that started the program can go on
- [ ] Because a child process has more rights
- [ ] To double its speed
> A program started from a shell normally leads its own group. Its child has a new number and leads nothing, so `setsid` works there.
:::

## 27.4 Locking files

Two processes that both read a counter from a file, add one and write it back will lose updates, just like threads without a mutex. `fcntl` can lock a file or a range of bytes. The lock is **advisory**: it only stops programs that also ask for it.

```c
#define _POSIX_C_SOURCE 200809L
#include <fcntl.h>
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>

static void add(int fd) {
    struct flock lk = {.l_type = F_WRLCK, .l_whence = SEEK_SET};     /* l_len 0: the whole file */
    if (fcntl(fd, F_SETLKW, &lk) != 0) return;                       /* W: wait for the lock */
    int v = 0;
    if (pread(fd, &v, sizeof v, 0) != (ssize_t)sizeof v) v = 0;
    v++;
    if (pwrite(fd, &v, sizeof v, 0) != (ssize_t)sizeof v) perror("pwrite");
    lk.l_type = F_UNLCK;
    fcntl(fd, F_SETLK, &lk);
}

int main(void) {
    int fd = open("counter.bin", O_RDWR | O_CREAT | O_TRUNC, 0600);
    if (fd < 0) return 1;
    for (int c = 0; c < 4; c++)
        if (fork() == 0) { for (int i = 0; i < 500; i++) add(fd); _exit(0); }
    while (wait(NULL) > 0) {}
    int v = 0;
    if (pread(fd, &v, sizeof v, 0) != (ssize_t)sizeof v) return 1;
    printf("4 processes x 500 = %d\n", v);
    close(fd);
    unlink("counter.bin");
    return 0;
}
```

:::quiz single
What does an *advisory* lock mean?
- [ ] The kernel blocks every write to the file
- [x] Only programs that check the lock are held back
- [ ] The lock is only a comment in the file
- [ ] It works only between threads
> A text editor that never asks for the lock can still overwrite the file. All programs that share the file must agree to use it.
:::

## 27.5 Shared memory and semaphores

Pipes copy each byte twice. **Shared memory** copies nothing: two processes see the same bytes. `mmap` with `MAP_SHARED | MAP_ANONYMOUS` before `fork` is the simplest way. Between unrelated programs, use `shm_open` with a name.

Shared memory brings back the data races of module 19. A **semaphore** is a counter with two operations: `sem_wait` subtracts one, and sleeps while the counter is zero; `sem_post` adds one and wakes a sleeper. Two semaphores make a clean handover: one counts empty places, one counts full ones.

```c
#define _DEFAULT_SOURCE
#include <semaphore.h>
#include <stdio.h>
#include <sys/mman.h>
#include <sys/wait.h>
#include <unistd.h>

typedef struct { sem_t empty, full; int slot[4]; } Shared;

int main(void) {
    Shared *s = mmap(NULL, sizeof *s, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS, -1, 0);
    if (s == MAP_FAILED) return 1;
    sem_init(&s->empty, 1, 4);                      /* second argument 1: shared between processes */
    sem_init(&s->full, 1, 0);
    if (fork() == 0) {                              /* producer */
        for (int i = 1; i <= 100; i++) {
            sem_wait(&s->empty);
            s->slot[i % 4] = i;
            sem_post(&s->full);
        }
        _exit(0);
    }
    long sum = 0;
    for (int i = 1; i <= 100; i++) {                /* consumer */
        sem_wait(&s->full);
        sum += s->slot[i % 4];
        sem_post(&s->empty);
    }
    wait(NULL);
    printf("sum = %ld\n", sum);
    munmap(s, sizeof *s);
    return 0;
}
```

| Way to communicate | Use it when |
|---|---|
| pipe | parent and child, one direction, simple |
| Unix socket | both directions, unrelated programs, or to pass an open descriptor |
| shared memory | large data, highest speed; you must synchronise |
| message queue | separate messages with priorities |
| file with a lock | the data must survive a restart |

:::quiz single
In the program above, why can the producer never overwrite a slot that hasn't been read?
- [ ] Because the consumer is faster
- [x] Because it waits on `empty`, which grows only after the consumer has read a slot
- [ ] Because `mmap` protects the memory
- [ ] Because integers are atomic
> `empty` counts slots that may be written. It starts at 4 and every read gives one back.
:::

:::exercise Add up an array with two processes
Write `long parallel_sum(const int *a, size_t n)`. A child process adds up the second half and stores its result in shared memory; the parent adds the first half, waits, and returns the total. Return −1 if a system call fails.
```c starter
#define _DEFAULT_SOURCE
#include <stddef.h>
#include <sys/mman.h>
#include <sys/wait.h>
#include <unistd.h>

long parallel_sum(const int *a, size_t n) {
    long sum = 0;
    if (fork() == 0) {
        for (size_t i = n / 2; i < n; i++) sum += a[i];
        _exit(0);
    }
    for (size_t i = 0; i < n / 2; i++) sum += a[i];
    wait(NULL);
    return sum;
}
```
```c solution
#define _DEFAULT_SOURCE
#include <stddef.h>
#include <sys/mman.h>
#include <sys/wait.h>
#include <unistd.h>

long parallel_sum(const int *a, size_t n) {
    long *shared = mmap(NULL, sizeof *shared, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS, -1, 0);
    if (shared == MAP_FAILED) return -1;
    pid_t pid = fork();
    if (pid < 0) { munmap(shared, sizeof *shared); return -1; }
    long sum = 0;
    if (pid == 0) {
        for (size_t i = n / 2; i < n; i++) sum += a[i];
        *shared = sum;
        _exit(0);
    }
    for (size_t i = 0; i < n / 2; i++) sum += a[i];
    waitpid(pid, NULL, 0);
    sum += *shared;
    munmap(shared, sizeof *shared);
    return sum;
}
```
```c tests
int main(void) {
    int a[1001];
    long want = 0;
    for (int i = 0; i < 1001; i++) { a[i] = i * 3 - 100; want += a[i]; }
    CHECK_INT(parallel_sum(a, 1001), want);
    CHECK_INT(parallel_sum(a, 1), -100);
    CHECK_INT(parallel_sum(a, 0), 0);
    return CM_DONE();
}
```
- **L8–L9** One `long` that both processes will see. The starter's `sum` was copied by `fork`, so the child's work was lost.
- **L10–L11** Clean up if `fork` fails.
- **L13–L17** The child writes its part and leaves with `_exit`, so that buffered output isn't printed twice.
- **L19** Waiting for the child also orders the memory: after `waitpid` its result is there.
:::

## 27.6 The terminal

A terminal driver normally collects a line, handles Backspace itself and passes the text on when you press Enter. That is **canonical mode**. Editors and games need each key at once and don't want it printed: they switch the mode with `tcgetattr` and `tcsetattr`, and switch back at the end, even after a signal.

```c norun
struct termios old, raw;
tcgetattr(STDIN_FILENO, &old);
raw = old;
raw.c_lflag &= ~(unsigned)(ICANON | ECHO);   /* key by key, and don't print it */
raw.c_cc[VMIN] = 1;                          /* read returns after one byte */
raw.c_cc[VTIME] = 0;
tcsetattr(STDIN_FILENO, TCSAFLUSH, &raw);
/* ... read keys ... */
tcsetattr(STDIN_FILENO, TCSAFLUSH, &old);    /* always restore */
```

A **pseudo-terminal** is a pair of connected ends. A program at one end believes it talks to a real terminal; at the other end sits another program: a terminal window, `ssh` or `tmux`. That is how programs inside a window keep their colours and line editing.

Programs often behave differently when their output goes to a file. `isatty(STDOUT_FILENO)` tells which case it is. That is how `ls` decides on columns and colours.

:::quiz multi
Which statements are true?
- [x] In canonical mode, `read` returns only after Enter
- [x] A program that switches off echo must switch it on again before it ends
- [ ] `isatty` returns true when the output goes to a pipe
- [x] `ssh` gives the remote shell a pseudo-terminal
> A pipe isn't a terminal, so `isatty` returns 0 there. After a crash with echo off, the command `stty sane` repairs the terminal.
:::

## Module project: disk usage

The command `du` adds up the size of everything below a directory. You need directories, `lstat`, recursion and careful path handling.

:::exercise A small du
Write `long long tree_size(const char *path)`: the sum of `st_size` over all *regular files* in the tree that starts at `path`. Don't follow symbolic links, skip what can't be read, and return −1 only if `path` itself doesn't exist. If `path` is a regular file, return its size.
```c starter
#define _POSIX_C_SOURCE 200809L
#include <dirent.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

long long tree_size(const char *path) {
    struct stat st;
    if (lstat(path, &st) != 0) return -1;
    return st.st_size;
}
```
```c solution
#define _POSIX_C_SOURCE 200809L
#include <dirent.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

long long tree_size(const char *path) {
    struct stat st;
    if (lstat(path, &st) != 0) return -1;
    if (S_ISREG(st.st_mode)) return st.st_size;
    if (!S_ISDIR(st.st_mode)) return 0;
    DIR *d = opendir(path);
    if (!d) return 0;
    long long total = 0;
    struct dirent *e;
    while ((e = readdir(d)) != NULL) {
        if (strcmp(e->d_name, ".") == 0 || strcmp(e->d_name, "..") == 0) continue;
        size_t len = strlen(path) + strlen(e->d_name) + 2;
        char *sub = malloc(len);
        if (!sub) break;
        snprintf(sub, len, "%s/%s", path, e->d_name);
        long long s = tree_size(sub);
        if (s > 0) total += s;
        free(sub);
    }
    closedir(d);
    return total;
}
```
```c tests
static void put(const char *name, int bytes) {
    FILE *f = fopen(name, "w");
    if (!f) exit(1);
    for (int i = 0; i < bytes; i++) fputc('x', f);
    fclose(f);
}
int main(void) {
    mkdir("ds", 0700); mkdir("ds/sub", 0700); mkdir("ds/empty", 0700);
    put("ds/a", 100); put("ds/sub/b", 2500);
    CHECK_INT(symlink("..", "ds/sub/up"), 0);
    CHECK_INT(tree_size("ds"), 2600);
    CHECK_INT(tree_size("ds/a"), 100);
    CHECK_INT(tree_size("ds/empty"), 0);
    CHECK_INT(tree_size("ds/nothing"), -1);
    unlink("ds/sub/up"); unlink("ds/sub/b"); unlink("ds/a");
    rmdir("ds/sub"); rmdir("ds/empty"); rmdir("ds");
    return CM_DONE();
}
```
- **L11** Nothing there: the only error the caller hears about.
- **L12–L13** A file counts with its size; links, sockets and devices count nothing. Because of `lstat`, the link to `..` isn't followed.
- **L19** Every directory lists itself and its parent. Without this line the recursion would never end.
- **L20–L23** Build the longer path in memory of exactly the right size: two texts, a slash and the zero.
- **L24–L25** A file can vanish between `readdir` and `lstat`. Then the call returns −1, and we skip it.
- **L28** Close the directory, or a deep tree runs out of descriptors.
:::
