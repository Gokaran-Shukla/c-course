---
title: Input, Output and Files
part: Part III · Building Real Programs
focus: ★★★ Core
time: 9 h
summary: Streams and buffering (stdin, stdout, stderr); formatted output and input; why scanf is dangerous and the fgets + parse pattern; reading until EOF; opening, reading and writing files with full error handling (errno, perror, strerror); binary I/O with fread/fwrite, fseek/ftell; endianness and portable serialization of integers; robust error-handling patterns. Project: a CSV gradebook that writes and verifies a binary summary file.
---

Programs talk to the world through **streams**: sequences of bytes read from or written to the terminal, files, pipes or sockets. C's `<stdio.h>` gives a buffered, portable stream API (`FILE *`). This module teaches you to use it **robustly**: every read can fail or hit end-of-file, every file operation can fail, and input is never what you expect.

## 13.1 Streams and buffering

Every program starts with three open streams: **`stdin`** (input, usually the keyboard or a pipe), **`stdout`** (normal output) and **`stderr`** (diagnostics). `stdio` **buffers** output: characters accumulate in memory and are written in large chunks, which is much faster than one system call per character.

| Stream | Buffering (typical) | Meaning |
|---|---|---|
| `stdout` to a terminal | **line-buffered** | flushed at each `\n` |
| `stdout` to a file or pipe | **fully buffered** | flushed when the buffer (≈4–64 KiB) is full, at `fflush` or at exit |
| `stderr` | **unbuffered** | written immediately, so error messages are never lost in a crash |

```c
#include <stdio.h>

int main(void) {
    printf("progress: ");
    for (int i = 0; i <= 100; i += 25) {
        printf("%d%% ", i);
        fflush(stdout);                      /* force partial lines out now */
    }
    putchar('\n');
    puts("puts adds a newline itself");
    fputs("fputs does not\n", stdout);
    fprintf(stderr, "warning: this goes to stderr (unbuffered)\n");
    int n = printf("%s", "printf returns the number of chars written: ");
    printf("%d\n", n);
    return 0;
}
```

:::figure Output buffering: printf writes into a memory buffer; the buffer is flushed to the OS by newline, fflush, a full buffer, or program exit
<svg class="dg" viewBox="0 0 680 150" width="680" role="img">
<defs><marker id="ah131" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<rect class="boxa" x="20" y="40" width="140" height="50" rx="8"/><text x="90" y="70" text-anchor="middle" class="mono sm">printf("…")</text>
<line class="lnA" x1="160" y1="65" x2="226" y2="65" marker-end="url(#ah131)"/>
<rect class="boxw" x="230" y="30" width="200" height="70" rx="8"/><text x="330" y="56" text-anchor="middle" class="b">FILE buffer</text><text x="330" y="78" text-anchor="middle" class="sm mono">"progress: 0% 25% …"</text>
<line class="lnA" x1="430" y1="65" x2="496" y2="65" marker-end="url(#ah131)"/><text x="463" y="55" text-anchor="middle" class="sm t-acc">write()</text>
<rect class="boxg" x="500" y="40" width="160" height="50" rx="8"/><text x="580" y="70" text-anchor="middle" class="b">OS → terminal / file</text>
<text x="230" y="125" class="sm t-mut">flush triggers: '\n' (line-buffered), fflush(), buffer full, exit()/return from main</text>
<text x="230" y="143" class="sm t-bad">a crash (segfault) loses whatever is still in the buffer</text>
</svg>
:::

:::quiz single
A program prints `printf("step 3...")` (no newline) and then crashes with a segmentation fault. Why might "step 3..." never appear?
- [ ] printf failed
- [x] It was still sitting in stdout's buffer, and the crash killed the process before the buffer was flushed
- [ ] stdout is unbuffered
- [ ] The terminal was closed
> When debugging crashes, print diagnostics to `stderr` (unbuffered) or call `fflush(stdout)`.
:::

:::quiz multi
Which statements are true?
- [x] `puts(s)` writes s followed by a newline
- [x] `stderr` is unbuffered by default
- [x] `printf` returns the number of characters written (negative on error)
- [ ] Output redirected to a file is flushed at every newline
> When stdout is a file or a pipe, it is fully buffered.
:::

:::exercise Parse an ISO date with sscanf
Write `int parse_date(const char *s, int *y, int *m, int *d)` that accepts exactly the form `YYYY-MM-DD` (4, 2 and 2 digits) with nothing after it, a month 1–12 and a day 1–31, and returns 1 on success (storing the fields) or 0 otherwise. Use `sscanf` with `%n` to find out how many characters were consumed.
```c starter
#include <stdio.h>

int parse_date(const char *s, int *y, int *m, int *d) {
    return sscanf(s, "%d-%d-%d", y, m, d) == 3;
}
```
```c solution
#include <stdio.h>
#include <string.h>

int parse_date(const char *s, int *y, int *m, int *d) {
    int yy, mm, dd, consumed = -1;
    if (strlen(s) != 10 || s[4] != '-' || s[7] != '-')
        return 0;
    if (sscanf(s, "%4d-%2d-%2d%n", &yy, &mm, &dd, &consumed) != 3 || consumed != 10)
        return 0;
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || yy < 0)
        return 0;
    *y = yy;
    *m = mm;
    *d = dd;
    return 1;
}
```
```c tests
int main(void) {
    int y = 0, m = 0, d = 0;
    CHECK_INT(parse_date("2026-12-17", &y, &m, &d), 1);
    CHECK(y == 2026 && m == 12 && d == 17);
    CHECK_INT(parse_date("2026-13-01", &y, &m, &d), 0);
    CHECK_INT(parse_date("2026-1-17", &y, &m, &d), 0);
    CHECK_INT(parse_date("2026-12-17x", &y, &m, &d), 0);
    CHECK_INT(parse_date("26-12-1700", &y, &m, &d), 0);
    CHECK_INT(parse_date("abcd-ef-gh", &y, &m, &d), 0);
    CHECK(y == 2026 && m == 12 && d == 17);
    return CM_DONE();
}
```
- **L5** Parse into locals first, so the outputs are untouched on failure. `consumed` starts at −1 in case `%n` is never reached.
- **L6–L7** The exact shape check: exactly 10 characters with dashes at positions 4 and 7. That rejects `2026-1-17`, which `%d` would happily accept.
- **L8–L9** `%4d` reads at most 4 digits. `%n` stores the number of characters consumed so far (it doesn't count towards the return value). We require all three conversions **and** all 10 characters consumed, which rejects digits mixed with junk.
- **L10–L11** Range validation: a successful `sscanf` only means the *shape* was right.
- **L12–L15** Commit the results.
:::

## 13.2 Reading input safely

`scanf` is convenient but full of traps:

1. **Check its return value.** It returns the number of successful conversions, or `EOF`. Unchecked, a failed `scanf("%d", &x)` leaves `x` uninitialised.
2. **Invalid input stays in the buffer.** If the user types `abc` for a `%d`, the characters remain unread, and a retry loop spins forever.
3. **`%s` without a width overflows** the buffer: always write `%63s` for a 64-byte buffer.
4. **`%d` leaves the newline behind**, which surprises the next `fgets` or `%c`.

The robust pattern: **read whole lines with `fgets`, then parse each line** with `strtol`/`sscanf`. Run this with the provided input (or type your own in the *Program input* box):

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
    char line[128];
    long sum = 0;
    int good = 0, bad = 0;
    while (fgets(line, sizeof line, stdin) != NULL) {        /* NULL at EOF or on error */
        line[strcspn(line, "\n")] = '\0';                     /* strip the newline, if present */
        char *end;
        long v = strtol(line, &end, 10);
        if (end == line || *end != '\0') {
            printf("skipping invalid line: \"%s\"\n", line);
            bad++;
            continue;
        }
        sum += v;
        good++;
    }
    printf("%d numbers, %d invalid lines, sum = %ld\n", good, bad, sum);
    return 0;
}
```

```stdin
10
20
abc
-5
12x
100
```

`fgets(buf, n, stream)` reads up to n−1 characters, **stops after a newline (and keeps it)**, and always NUL-terminates. If a line is longer than the buffer, the rest stays in the stream for the next call: check whether the buffer contains a `'\n'` to detect that.

:::quiz single
What does `fgets(buf, 8, stdin)` store when the user types `hello world` followed by Enter?
- [ ] `"hello world\n"`
- [x] `"hello w"`, and the rest stays unread for the next call
- [ ] `"hello"`
- [ ] Nothing: it fails because the line is too long
> At most 7 characters plus the terminator. The next `fgets` continues with `"orld\n"`.
:::

:::quiz multi
Which statements about `scanf("%d", &x)` are true?
- [x] It returns 1 when an integer was read
- [x] On input `abc` it returns 0 and leaves `abc` in the stream
- [x] At end of input it returns `EOF`
- [ ] It always consumes the whole line
> That is why loops like `while (scanf("%d", &x) != 1)` without clearing the input spin forever.
:::

:::exercise Read integers from a stream
Write `int read_ints(FILE *in, int *out, int max)` that reads whitespace-separated integers from `in` until end of file, a token that isn't an integer, or `max` values, stores them in `out` and returns how many were stored. (The tests create a temporary file with `tmpfile()`.)
```c starter
#include <stdio.h>

int read_ints(FILE *in, int *out, int max) {
    int n = 0;
    while (fscanf(in, "%d", &out[n]))
        n++;
    return n;
}
```
```c solution
#include <stdio.h>

int read_ints(FILE *in, int *out, int max) {
    int n = 0;
    while (n < max && fscanf(in, "%d", &out[n]) == 1)
        n++;
    return n;
}
```
```c tests
#include <stdio.h>
static FILE *make(const char *text) {
    FILE *f = tmpfile();
    fputs(text, f);
    rewind(f);
    return f;
}
int main(void) {
    int v[8];
    FILE *f = make("3 -4\n  15\t7\n");
    CHECK_INT(read_ints(f, v, 8), 4);
    CHECK(v[0] == 3 && v[1] == -4 && v[2] == 15 && v[3] == 7);
    fclose(f);
    f = make("1 2 x 3");
    CHECK_INT(read_ints(f, v, 8), 2);
    fclose(f);
    f = make("9 9 9 9 9 9 9 9 9 9 9");
    CHECK_INT(read_ints(f, v, 8), 8);
    fclose(f);
    f = make("");
    CHECK_INT(read_ints(f, v, 8), 0);
    fclose(f);
    return CM_DONE();
}
```
- **L5** Two conditions, checked in this order: the array has room (checked **before** writing `out[n]`), and the conversion succeeded. `fscanf` returns 1 for success, 0 for a non-matching token and `EOF` (−1) at the end. The starter's `while (fscanf(...))` treats `EOF` (non-zero) as success and loops forever, writing past the array.
- **L6** Count the stored value.
:::

## 13.3 Working with files

```c
#include <stdio.h>
#include <string.h>
#include <errno.h>

int main(void) {
    const char *path = "notes.txt";
    FILE *f = fopen(path, "w");                       /* create or truncate for writing */
    if (f == NULL) {
        fprintf(stderr, "cannot open %s: %s\n", path, strerror(errno));
        return 1;
    }
    for (int i = 1; i <= 3; i++)
        fprintf(f, "line %d: %s\n", i, i == 2 ? "the middle" : "an edge");
    if (fclose(f) != 0) {                             /* fclose flushes; it can fail too */
        perror("fclose");
        return 1;
    }

    f = fopen(path, "r");
    if (!f) { perror(path); return 1; }
    char line[80];
    int n = 0;
    while (fgets(line, sizeof line, f))
        printf("%d| %s", ++n, line);
    if (ferror(f))
        perror("read error");
    fclose(f);

    FILE *missing = fopen("does/not/exist.txt", "r");
    if (!missing)
        printf("expected failure: %s (errno %d)\n", strerror(errno), errno);
    remove(path);
    return 0;
}
```

| Mode | Meaning |
|---|---|
| `"r"` | read; the file must exist |
| `"w"` | write; create, or **truncate** an existing file to 0 bytes |
| `"a"` | append; create if needed, every write goes to the end |
| `"r+"` / `"w+"` / `"a+"` | read and write |
| add `"b"` | binary (matters on Windows, where text mode translates `\r\n`) |
| add `"x"` (C11) | with `"w"`: fail if the file already exists |

**Error reporting:** a failing library call sets the global **`errno`**. `strerror(errno)` turns it into a message, and `perror("prefix")` prints `prefix: message` to stderr. Read `errno` *immediately*, because later calls may overwrite it.

:::quiz single
What happens to an existing 5 MB file opened with `fopen(path, "w")`?
- [ ] It is opened for appending
- [x] It is truncated to zero length
- [ ] fopen fails because the file exists
- [ ] It is renamed to a backup
> Use `"a"` to append, or `"wx"` to refuse to overwrite.
:::

:::quiz multi
Which statements are true?
- [x] `fopen` returns NULL on failure and sets `errno`
- [x] `fclose` can fail, for example when the final flush hits a full disk
- [ ] `fgets` returning NULL always means end of file
- [x] `ferror(f)` and `feof(f)` distinguish a read error from end of file
> NULL from `fgets` means "EOF *or* error". Check `ferror` to tell them apart.
:::

:::exercise Count lines in a stream
Write `long count_lines(FILE *f)` that returns the number of lines, where a line is a sequence ending in `'\n'` **or** a final unterminated sequence. An empty file has 0 lines; `"a\nb"` has 2; `"a\n"` has 1. Read character by character with `getc`, and remember that `getc` returns an `int` (to make room for `EOF`).
```c starter
#include <stdio.h>

long count_lines(FILE *f) {
    long n = 0;
    char c;
    while ((c = getc(f)) != EOF)
        if (c == '\n')
            n++;
    return n;
}
```
```c solution
#include <stdio.h>

long count_lines(FILE *f) {
    long lines = 0;
    int c, last = '\n';
    while ((c = getc(f)) != EOF) {
        if (c == '\n')
            lines++;
        last = c;
    }
    if (last != '\n')
        lines++;
    return lines;
}
```
```c tests
#include <stdio.h>
static FILE *make(const char *t, size_t n) {
    FILE *f = tmpfile();
    fwrite(t, 1, n, f);
    rewind(f);
    return f;
}
int main(void) {
    FILE *f;
    f = make("", 0);              CHECK_INT(count_lines(f), 0); fclose(f);
    f = make("a\n", 2);           CHECK_INT(count_lines(f), 1); fclose(f);
    f = make("a\nb", 3);          CHECK_INT(count_lines(f), 2); fclose(f);
    f = make("\n\n\n", 3);        CHECK_INT(count_lines(f), 3); fclose(f);
    f = make("x\xffy\n", 4);      CHECK_INT(count_lines(f), 1); fclose(f);
    return CM_DONE();
}
```
- **L5** `c` **must be an `int`**. `getc` returns every byte as a value 0–255, plus the distinct value `EOF` (−1). Storing it in a `char`, as the starter did, either confuses byte 0xFF with EOF (if `char` is signed: the file stops early) or never matches EOF (if `char` is unsigned: an infinite loop). The 0xFF byte in the last test exposes this. `last` starts as `'\n'` so that an empty file counts 0 lines.
- **L6–L10** Count newlines, and remember the last character.
- **L11–L12** A final line without a newline still counts.
:::

## 13.4 Binary I/O

Text I/O converts values to characters. **Binary** I/O copies the raw bytes: it is faster, more compact and exact (no rounding of doubles). `fwrite(ptr, size, count, f)` and `fread(ptr, size, count, f)` return the number of **items** transferred. `fseek` and `ftell` move around in the file:

```c
#include <stdio.h>

int main(void) {
    FILE *f = tmpfile();                     /* an anonymous file, deleted automatically */
    if (!f) return 1;
    double samples[5] = {0.1, 2.5, -3.75, 1e-300, 42.0};
    size_t w = fwrite(samples, sizeof samples[0], 5, f);
    printf("wrote %zu doubles, file is %ld bytes\n", w, ftell(f));

    fseek(f, 2 * (long)sizeof(double), SEEK_SET);   /* jump straight to element 2 */
    double x;
    if (fread(&x, sizeof x, 1, f) == 1)
        printf("element 2 = %g\n", x);
    rewind(f);
    double back[5];
    size_t r = fread(back, sizeof back[0], 5, f);
    printf("read %zu, exact round trip: %s\n", r, back[3] == 1e-300 && back[0] == 0.1 ? "yes" : "no");
    fclose(f);
    return 0;
}
```

:::warn Don't fwrite whole structs to files meant for other programs or machines
A struct's bytes include **padding** (with garbage values), and depend on the compiler's layout, **endianness** and type sizes. A file written on one platform may be unreadable on another. For portable formats, write each field explicitly in a fixed byte order (§13.5).
:::

:::quiz single
`fread(buf, sizeof(int), 100, f)` returns 37. What does that mean?
- [ ] 37 bytes were read
- [x] 37 complete ints were read: end of file or an error came first (check `feof`/`ferror`)
- [ ] The call failed
- [ ] 100 ints were read in 37 chunks
> The return value counts **items** of the given size.
:::

:::quiz multi
Which statements about binary vs text files are true?
- [x] Binary files round-trip doubles exactly
- [x] Text files are human-readable and portable across architectures
- [ ] `fwrite` of a struct is portable to any CPU
- [x] `fseek` lets you jump directly to a record in a fixed-size-record file
> Fixed-size records make random access O(1): offset = index × record size.
:::

:::exercise File size and restore position
Write `long stream_size(FILE *f)` that returns the total size of a seekable stream in bytes **and restores the current position** afterwards. Use `ftell`, `fseek(…, SEEK_END)` and `fseek(…, SEEK_SET)`. Return −1 if any call fails.
```c starter
#include <stdio.h>

long stream_size(FILE *f) {
    fseek(f, 0, SEEK_END);
    return ftell(f);
}
```
```c solution
#include <stdio.h>

long stream_size(FILE *f) {
    long pos = ftell(f);
    if (pos < 0)
        return -1;
    if (fseek(f, 0, SEEK_END) != 0)
        return -1;
    long size = ftell(f);
    if (fseek(f, pos, SEEK_SET) != 0)
        return -1;
    return size;
}
```
```c tests
#include <stdio.h>
int main(void) {
    FILE *f = tmpfile();
    for (int i = 0; i < 100; i++)
        fputc('a' + i % 26, f);
    fseek(f, 10, SEEK_SET);
    CHECK_INT(stream_size(f), 100);
    CHECK_INT(ftell(f), 10);
    CHECK_INT(fgetc(f), 'k');
    fclose(f);
    FILE *e = tmpfile();
    CHECK_INT(stream_size(e), 0);
    fclose(e);
    return CM_DONE();
}
```
- **L4–L6** Remember where the caller was (`ftell` returns −1 on failure, for example on a pipe).
- **L7–L8** Jump to the end.
- **L9** The offset of the end is the size.
- **L10–L11** Go back. The starter left the stream at EOF, so the caller's next read silently got nothing. The test reads the character at offset 10 to prove the position was restored.
- **L12** Return the size.
:::

## 13.5 Endianness and portable serialization

Multi-byte integers are stored in memory in either **little-endian** (least significant byte first: x86, ARM) or **big-endian** order (most significant byte first: "network byte order", many file formats). Try it:

:::widget endian value=0x12345678
:::

To write a file format that works everywhere, **never write raw integers**. Serialise each value byte by byte with shifts, in a documented byte order. Shifts operate on *values*, not memory layout, so this code is endian-independent:

```c
#include <stdio.h>
#include <stdint.h>
#include <string.h>

static void put_u32_be(unsigned char *p, uint32_t v) {
    p[0] = (unsigned char)(v >> 24);
    p[1] = (unsigned char)(v >> 16);
    p[2] = (unsigned char)(v >> 8);
    p[3] = (unsigned char)v;
}

static uint32_t get_u32_be(const unsigned char *p) {
    return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3];
}

int main(void) {
    uint32_t x = 0x12345678;
    unsigned char raw[4], be[4];
    memcpy(raw, &x, 4);                       /* this machine's native layout */
    put_u32_be(be, x);                        /* the portable layout */
    printf("native bytes: %02X %02X %02X %02X\n", raw[0], raw[1], raw[2], raw[3]);
    printf("big-endian:   %02X %02X %02X %02X -> back to 0x%08X\n", be[0], be[1], be[2], be[3], get_u32_be(be));
    return 0;
}
```

:::quiz single
On a little-endian machine, how is the 16-bit value 0xABCD laid out in memory?
- [ ] AB CD
- [x] CD AB
- [ ] DC BA
- [ ] It depends on the compiler
> The least significant byte (0xCD) comes first.
:::

:::quiz multi
Which ways of writing a `uint32_t` to a file produce the same bytes on every CPU?
- [x] Four `fputc` calls with `v >> 24`, `v >> 16`, `v >> 8`, `v`, each masked to a byte
- [ ] `fwrite(&v, 4, 1, f)`
- [x] Converting with `htonl(v)` (POSIX) and then `fwrite`
- [x] Printing it as text with `fprintf(f, "%u\n", v)`
> `fwrite` of the raw variable writes the native byte order, which differs between architectures.
:::

:::exercise Little-endian serialization
Write `void put_u32_le(unsigned char *p, uint32_t v)`, `uint32_t get_u32_le(const unsigned char *p)` and `void put_u16_le(unsigned char *p, uint16_t v)` using shifts only. They must work on any CPU, whatever its native byte order.
```c starter
#include <stdint.h>

void put_u32_le(unsigned char *p, uint32_t v) {
    p[0] = v >> 24; p[1] = v >> 16; p[2] = v >> 8; p[3] = v;
}
uint32_t get_u32_le(const unsigned char *p) {
    return p[0] << 24 | p[1] << 16 | p[2] << 8 | p[3];
}
void put_u16_le(unsigned char *p, uint16_t v) { p[0] = v >> 8; p[1] = v; }
```
```c solution
#include <stdint.h>

void put_u32_le(unsigned char *p, uint32_t v) {
    p[0] = (unsigned char)(v & 0xFFu);
    p[1] = (unsigned char)((v >> 8) & 0xFFu);
    p[2] = (unsigned char)((v >> 16) & 0xFFu);
    p[3] = (unsigned char)((v >> 24) & 0xFFu);
}

uint32_t get_u32_le(const unsigned char *p) {
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

void put_u16_le(unsigned char *p, uint16_t v) {
    p[0] = (unsigned char)(v & 0xFFu);
    p[1] = (unsigned char)(v >> 8);
}
```
```c tests
#include <stdint.h>
int main(void) {
    unsigned char b[6] = {0};
    put_u32_le(b, 0x12345678u);
    CHECK(b[0] == 0x78 && b[1] == 0x56 && b[2] == 0x34 && b[3] == 0x12);
    CHECK_UINT(get_u32_le(b), 0x12345678u);
    unsigned char c[4] = {0xFF, 0x00, 0x00, 0x80};
    CHECK_UINT(get_u32_le(c), 0x800000FFu);
    put_u16_le(b + 4, 0xBEEF);
    CHECK(b[4] == 0xEF && b[5] == 0xBE);
    return CM_DONE();
}
```
- **L3–L8** Write the least significant byte first. Each shift brings the wanted byte down to the low 8 bits, and the mask (plus the cast) keeps just that byte. This describes the *value*, so the code is correct on both little- and big-endian CPUs. The starter wrote big-endian order. And a tempting shortcut, `memcpy(p, &v, 4)`, would copy the **native** order, which only happens to be right on little-endian machines.
- **L10–L12** Reassemble the value. Each byte is converted to `uint32_t` **before** shifting. Without the cast, `p[3] << 24` would be computed in `int`, and shifting 0x80 into the sign bit is undefined behaviour (the test with 0x80 checks this).
- **L14–L17** The same pattern for 16 bits.
:::

## 13.6 Robust error handling

C has no exceptions. Errors are reported through **return values**, and every caller must check and propagate them. Common conventions:

| Convention | Example |
|---|---|
| return 0 / −1, and set `errno` | POSIX system calls |
| return NULL on failure | `fopen`, `malloc` |
| return a count, short on error or EOF | `fread`, `fwrite` |
| return an error-code enum, with results through out-parameters | most well-designed libraries |
| return `bool`/1 for success, details through out-parameters | `parse_date` above |

:::tip Check every I/O call that can fail
Production code checks `fopen`, `fread`/`fwrite` counts, `fclose`, `fflush` and even `printf` when writing important files. Many data-loss bugs come from ignoring the result of `fclose` (the last buffer flush failed because the disk was full).
:::

:::quiz single
A function must return a computed value **and** report whether it succeeded. What is the idiomatic C design?
- [ ] Return a magic value such as −999 on error
- [x] Return a status code (or bool), and deliver the value through an out-parameter
- [ ] Print an error and call `exit(1)`
- [ ] Set a global variable and hope the caller checks it
> Magic values collide with legitimate results, and `exit` deep inside library code takes the decision away from the caller.
:::

:::quiz multi
Which are good error-handling practices in C?
- [x] Check the return value of every call that can fail
- [x] Release resources on every error path
- [x] Report errors to stderr with context (which file, which operation)
- [ ] Ignore `fclose` errors on files you wrote
> Write errors often appear only at `fclose` time, when the buffer is finally flushed.
:::

:::exercise Copy a stream with full error checking
Write `int copy_stream(FILE *in, FILE *out, long *bytes)` that copies everything from `in` to `out` through a 4096-byte buffer using `fread`/`fwrite`, stores the number of bytes copied in `*bytes`, and returns 0 on success or −1 on any read or write error (a short `fwrite`, or `ferror(in)`).
```c starter
#include <stdio.h>

int copy_stream(FILE *in, FILE *out, long *bytes) {
    int c;
    while ((c = getc(in)) != EOF)
        putc(c, out);
    return 0;
}
```
```c solution
#include <stdio.h>

int copy_stream(FILE *in, FILE *out, long *bytes) {
    unsigned char buf[4096];
    long total = 0;
    size_t n;
    while ((n = fread(buf, 1, sizeof buf, in)) > 0) {
        if (fwrite(buf, 1, n, out) != n)
            return -1;
        total += (long)n;
    }
    if (ferror(in))
        return -1;
    *bytes = total;
    return 0;
}
```
```c tests
#include <stdio.h>
#include <string.h>
int main(void) {
    FILE *in = tmpfile(), *out = tmpfile();
    for (int i = 0; i < 10000; i++)
        fputc(i % 251, in);
    rewind(in);
    long n = -7;
    CHECK_INT(copy_stream(in, out, &n), 0);
    CHECK_INT(n, 10000);
    rewind(out);
    int ok = 1;
    for (int i = 0; i < 10000; i++)
        if (fgetc(out) != i % 251) { ok = 0; break; }
    CHECK(ok);
    fclose(in); fclose(out);
    FILE *e = tmpfile(), *o = tmpfile();
    CHECK_INT(copy_stream(e, o, &n), 0);
    CHECK_INT(n, 0);
    fclose(e); fclose(o);
    return CM_DONE();
}
```
- **L4** A 4 KiB buffer on the stack. Block copies make far fewer calls than one `getc`/`putc` per byte.
- **L7** `fread` returns the number of bytes actually read (with an item size of 1). It's 0 at EOF or on error.
- **L8–L9** A short write means an error (a full disk, a closed pipe). Report it immediately.
- **L10** Count what was copied.
- **L12–L13** The loop also ends on a read **error**, so check `ferror` to tell an error apart from a normal EOF.
- **L14–L15** Report the byte count and success. The starter never checked anything and never set `*bytes`.
:::

## Module project: a CSV gradebook with a binary summary file

**Goal.** Read student records from standard input in CSV form, `name,hw1,hw2,hw3,exam`, then:

1. Validate every line (field count, numeric ranges 0–100) and report bad lines with their line numbers.
2. Compute a weighted score (homework 40%, split evenly; exam 60%) and a letter grade.
3. Print an aligned report sorted by score, plus class statistics (mean, min, max, standard deviation).
4. Serialise the results into a compact **binary file** with a header (magic number, version, record count) and fixed-size little-endian records, then **read it back and verify** that it round-trips.

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <math.h>

#define MAX_STUDENTS 100
#define NAME_LEN 24

typedef struct {
    char name[NAME_LEN];
    double score;
    char grade;
} Student;

static char letter(double s) {
    return s >= 90 ? 'A' : s >= 80 ? 'B' : s >= 70 ? 'C' : s >= 60 ? 'D' : 'F';
}

static int parse_line(char *line, Student *st) {
    char *fields[5];
    int n = 0;
    for (char *tok = strtok(line, ","); tok != NULL; tok = strtok(NULL, ",")) {
        if (n == 5)
            return 0;
        fields[n++] = tok;
    }
    if (n != 5)
        return 0;
    double v[4];
    for (int i = 0; i < 4; i++) {
        char *end;
        v[i] = strtod(fields[i + 1], &end);
        if (end == fields[i + 1] || *end != '\0' || v[i] < 0 || v[i] > 100)
            return 0;
    }
    snprintf(st->name, NAME_LEN, "%s", fields[0]);
    st->score = 0.4 * (v[0] + v[1] + v[2]) / 3.0 + 0.6 * v[3];
    st->grade = letter(st->score);
    return 1;
}

static int by_score(const void *a, const void *b) {
    double x = ((const Student *)a)->score, y = ((const Student *)b)->score;
    return (x < y) - (x > y);
}

static void put_u32(unsigned char *p, uint32_t v) {
    for (int i = 0; i < 4; i++) p[i] = (unsigned char)(v >> (8 * i));
}
static uint32_t get_u32(const unsigned char *p) {
    uint32_t v = 0;
    for (int i = 0; i < 4; i++) v |= (uint32_t)p[i] << (8 * i);
    return v;
}

static int save(FILE *f, const Student *s, int n) {
    unsigned char hdr[12];
    put_u32(hdr, 0x47524431u);
    put_u32(hdr + 4, 1);
    put_u32(hdr + 8, (uint32_t)n);
    if (fwrite(hdr, 1, sizeof hdr, f) != sizeof hdr) return -1;
    for (int i = 0; i < n; i++) {
        unsigned char rec[NAME_LEN + 5] = {0};
        memcpy(rec, s[i].name, strlen(s[i].name));
        put_u32(rec + NAME_LEN, (uint32_t)lround(s[i].score * 100));
        rec[NAME_LEN + 4] = (unsigned char)s[i].grade;
        if (fwrite(rec, 1, sizeof rec, f) != sizeof rec) return -1;
    }
    return fflush(f) == 0 ? 0 : -1;
}

static int verify(FILE *f, const Student *s, int n) {
    unsigned char hdr[12], rec[NAME_LEN + 5];
    rewind(f);
    if (fread(hdr, 1, 12, f) != 12 || get_u32(hdr) != 0x47524431u || get_u32(hdr + 8) != (uint32_t)n)
        return 0;
    for (int i = 0; i < n; i++) {
        if (fread(rec, 1, sizeof rec, f) != sizeof rec) return 0;
        if (strncmp((char *)rec, s[i].name, NAME_LEN) != 0) return 0;
        if (get_u32(rec + NAME_LEN) != (uint32_t)lround(s[i].score * 100)) return 0;
        if (rec[NAME_LEN + 4] != (unsigned char)s[i].grade) return 0;
    }
    return 1;
}

int main(void) {
    Student st[MAX_STUDENTS];
    int n = 0, lineno = 0;
    char line[256];
    while (fgets(line, sizeof line, stdin) && n < MAX_STUDENTS) {
        lineno++;
        line[strcspn(line, "\r\n")] = '\0';
        if (line[0] == '\0' || line[0] == '#') continue;
        if (parse_line(line, &st[n])) n++;
        else fprintf(stdout, "line %d: invalid record skipped\n", lineno);
    }
    if (n == 0) { puts("no valid records"); return 1; }

    qsort(st, (size_t)n, sizeof st[0], by_score);
    double sum = 0, sq = 0, mn = st[n - 1].score, mx = st[0].score;
    printf("\n%-4s %-16s %7s %s\n", "rank", "name", "score", "grade");
    for (int i = 0; i < n; i++) {
        printf("%-4d %-16s %7.2f   %c\n", i + 1, st[i].name, st[i].score, st[i].grade);
        sum += st[i].score;
        sq += st[i].score * st[i].score;
    }
    double mean = sum / n, sd = sqrt(sq / n - mean * mean);
    printf("\nclass: n=%d mean=%.2f min=%.2f max=%.2f sd=%.2f\n", n, mean, mn, mx, sd);

    FILE *f = tmpfile();
    if (!f || save(f, st, n) != 0) { perror("save"); return 1; }
    printf("binary summary: %ld bytes, round-trip %s\n", ftell(f), verify(f, st, n) ? "OK" : "FAILED");
    fclose(f);
    return 0;
}
```

```stdin
# name,hw1,hw2,hw3,exam
Ada,95,88,100,91
Linus,70,82,75,64
Grace,100,100,98,97
Dennis,85,90,80,72
Ken,50,60,abc,80
Barbara,60,58,71,49
Bjarne,88,94,90,85,extra
Margaret,99,97,95,99
```
- **L7–L14** Capacities and the in-memory record: name, computed score and letter.
- **L16–L18** Map a score to a letter with a chain of conditional operators.
- **L20–L41** `parse_line` splits on commas with `strtok` (fine here: our data has no empty fields) and requires **exactly** five fields: a sixth token returns 0 immediately, so Bjarne's line with an extra field is rejected. Each number is parsed with `strtod`, rejecting junk and out-of-range values. The name is copied with a bounded `snprintf`. The score weights the homework average at 40% and the exam at 60%.
- **L43–L46** A comparator for descending scores, written with the overflow-free `(x < y) - (x > y)` idiom.
- **L48–L55** Little-endian serialisation helpers, written as loops over the byte index.
- **L57–L71** `save` writes a 12-byte **header**: a magic number (`0x47524431`, "GRD1", lets a reader recognise the format), a version (to allow future changes) and the record count. Then come fixed-size 29-byte records: the name zero-padded to 24 bytes (`= {0}` initialises the whole record), the score as **integer hundredths** (so no floating-point format issues across machines) and the grade letter. Every write is checked, and `fflush` reports any final write error.
- **L73–L85** `verify` re-reads the file from the start and compares every field with the in-memory data: the header magic and count, then each record.
- **L88–L98** The input loop: `fgets` plus line numbers, stripping `\r\n` (so Windows line endings work too), skipping blank lines and `#` comments, and reporting invalid records with their line number (Ken has a non-numeric homework, Bjarne an extra field).
- **L100–L109** Sort, then print the ranked table while accumulating the sum and the sum of squares. The standard deviation uses Var = E[x²] − E[x]². (For large datasets, Welford's algorithm is more numerically stable.)
- **L111–L114** Write the binary summary to a temporary file, report its size (12 + 6 × 29 = 186 bytes) and verify the round trip.
:::
