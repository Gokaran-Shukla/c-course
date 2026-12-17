---
title: Strings: Characters, Terminators and Text Processing
part: Part II · Memory and Pointers
focus: ★★★ Core
time: 9 h
summary: C strings as NUL-terminated char arrays; literals vs arrays; strlen vs sizeof; the string.h toolbox and its traps (strcpy, strncpy, strcat); safe copying with snprintf and size-bounded APIs; buffer overflows; traversing and transforming strings in place; tokenising with strtok and parsing numbers with strtol; UTF-8 bytes vs characters. Project: a text-statistics tool with word frequencies.
---

C has no string type. A **string** is a sequence of `char` ending with a **NUL byte** (`'\0'`, value 0). Every string function relies on that terminator to know where the text ends, and every string bug involves a missing terminator or a buffer too small to hold the text plus its terminator.

## 8.1 What a C string really is

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    char word[] = "hello";               /* 6 bytes: h e l l o \0 */
    char buffer[16] = "hi";              /* 16 bytes, the rest zero-filled */
    const char *lit = "literal";         /* pointer to a read-only literal */
    printf("sizeof word = %zu, strlen(word) = %zu\n", sizeof word, strlen(word));
    printf("sizeof buffer = %zu, strlen(buffer) = %zu\n", sizeof buffer, strlen(buffer));
    printf("sizeof lit = %zu (a pointer!), strlen(lit) = %zu\n", sizeof lit, strlen(lit));
    word[0] = 'j';                       /* arrays are writable */
    word[3] = '\0';                      /* truncate by moving the terminator */
    printf("word is now \"%s\"\n", word);
    for (const char *p = lit; *p != '\0'; p++)   /* walk until the terminator */
        printf("[%c]", *p);
    printf("\n");
    return 0;
}
```

:::cells
char word[6] = 'h' 'e' 'l' 'l' 'o' '\0'
base=0x7ffc5000
hl=5
caption: `char word[] = "hello"` occupies 6 bytes. `strlen` counts characters up to, not including, the NUL (5); `sizeof` counts the array's bytes (6)
:::

| | `sizeof s` | `strlen(s)` |
|---|---|---|
| what it measures | the bytes of the **array** (or pointer) | the characters before the first `'\0'` |
| computed | at compile time | at run time, by scanning: **O(n)** |
| `char s[16] = "hi";` | 16 | 2 |
| `const char *s = "hi";` | 8 | 2 |

:::quiz single
How many bytes does `char s[] = "C99";` occupy?
- [ ] 3
- [x] 4
- [ ] 8
- [ ] It depends on the platform
> 3 characters plus the terminating `'\0'`.
:::

:::quiz multi
Which statements are true?
- [x] `strlen` stops at the first `'\0'`, so `strlen("ab\0cd")` is 2
- [x] `strlen` takes time proportional to the length
- [ ] `sizeof` on a `char *` gives the string length
- [x] A `char` array without a terminator is not a valid string for `printf("%s")`
> Without the terminator, `%s` and `strlen` keep reading past the end of the array (undefined behaviour).
:::

:::exercise Your own strlen
Write `size_t my_strlen(const char *s)` that returns the number of characters before the terminating `'\0'`. Use pointer arithmetic: advance a pointer to the terminator and return the distance.
```c starter
#include <stddef.h>

size_t my_strlen(const char *s) {
    return sizeof s;
}
```
```c solution
#include <stddef.h>

size_t my_strlen(const char *s) {
    const char *p = s;
    while (*p != '\0')
        p++;
    return (size_t)(p - s);
}
```
```c tests
int main(void) {
    CHECK_UINT(my_strlen(""), 0);
    CHECK_UINT(my_strlen("a"), 1);
    CHECK_UINT(my_strlen("hello, world"), 12);
    char buf[32] = "abc";
    CHECK_UINT(my_strlen(buf), 3);
    CHECK_UINT(my_strlen("ab\0cd"), 2);
    return CM_DONE();
}
```
- **L4** A second pointer that will travel to the end, while `s` stays at the start.
- **L5–L6** Advance until the terminator. The loop never reads past it, so the function is only safe if the input really is terminated, a contract that every C string function relies on.
- **L7** Pointer subtraction gives the number of characters between them (a `ptrdiff_t`). It's never negative here, so convert it to `size_t`. The starter returned `sizeof s`, the size of a pointer (8), not the length.
:::

## 8.2 The string.h toolbox, and its traps

| Function | Does | Danger |
|---|---|---|
| `strlen(s)` | length | O(n), and needs the terminator |
| `strcpy(d, s)` | copies s into d | **no size check: overflows d** |
| `strncpy(d, s, n)` | copies at most n bytes | **does not terminate if s has ≥ n characters**; pads with zeros |
| `strcat(d, s)` | appends | no size check |
| `strcmp(a, b)` | compares: <0, 0, >0 | compares bytes, so "B" < "a" |
| `strncmp(a, b, n)` | compares the first n characters | |
| `strchr(s, c)` / `strrchr` | first / last occurrence | returns NULL if absent |
| `strstr(h, n)` | substring search | returns NULL if absent |
| `snprintf(d, size, fmt, …)` | **formatted, bounded write** | always terminates (if size > 0); returns the length it *wanted* |

The safe default for building strings is **`snprintf`**. Its return value tells you whether the output was truncated. When the arguments are constants, GCC can even see the truncation at compile time and warns about it (`-Wformat-truncation`):

```c warn
#include <stdio.h>
#include <string.h>

int main(void) {
    char name[8];
    int needed = snprintf(name, sizeof name, "%s-%d", "sensor", 1234);
    printf("stored \"%s\" (needed %d chars, buffer %zu) %s\n", name, needed, sizeof name,
           needed >= (int)sizeof name ? "TRUNCATED" : "ok");

    char a[] = "apple", b[] = "apricot";
    printf("strcmp(apple, apricot) = %d (negative: apple sorts first)\n", strcmp(a, b) < 0 ? -1 : 1);
    printf("strncmp first 2 chars equal? %s\n", strncmp(a, b, 2) == 0 ? "yes" : "no");
    const char *s = "path/to/file.txt";
    printf("extension: %s, basename: %s\n", strrchr(s, '.'), strrchr(s, '/') + 1);
    printf("contains \"to/\"? %s\n", strstr(s, "to/") ? "yes" : "no");

    char t[4];
    strncpy(t, "abcdef", sizeof t);          /* copies "abcd": NO terminator! */
    t[sizeof t - 1] = '\0';                  /* you must terminate it yourself */
    printf("strncpy result after manual termination: \"%s\"\n", t);
    return 0;
}
```

:::warn Compare strings with strcmp, never ==
`if (s == "yes")` compares two **addresses** (and GCC warns about it). It is almost always false. Use `strcmp(s, "yes") == 0`.
:::

:::quiz single
`char d[5]; strncpy(d, "hello", 5);` What does `d` contain?
- [ ] `"hell"` followed by `'\0'`
- [x] `'h' 'e' 'l' 'l' 'o'`, with no terminator
- [ ] `"hello"` followed by `'\0'` (6 bytes)
- [ ] A compile error
> `strncpy` writes at most n bytes and adds no terminator when the source is that long. Printing `d` with `%s` would read past the end.
:::

:::quiz multi
Which are correct ways to check whether the string `cmd` equals `"quit"`?
- [x] `strcmp(cmd, "quit") == 0`
- [ ] `cmd == "quit"`
- [x] `!strcmp(cmd, "quit")`
- [ ] `strcmp(cmd, "quit")`
> `strcmp` returns 0 when the strings are equal, so the last option is true when they are **different**.
:::

:::exercise Bounded copy (strlcpy)
Write `size_t safe_copy(char *dst, size_t size, const char *src)` that copies as much of `src` as fits into `dst` (whose capacity is `size` bytes), **always** terminates `dst` when `size > 0`, and returns `strlen(src)`, so callers can detect truncation by checking `return value >= size`. This is the semantics of BSD's `strlcpy`.
```c starter
#include <string.h>

size_t safe_copy(char *dst, size_t size, const char *src) {
    strcpy(dst, src);
    return strlen(src);
}
```
```c solution
#include <string.h>

size_t safe_copy(char *dst, size_t size, const char *src) {
    size_t len = strlen(src);
    if (size == 0)
        return len;
    size_t n = len < size - 1 ? len : size - 1;
    memcpy(dst, src, n);
    dst[n] = '\0';
    return len;
}
```
```c tests
int main(void) {
    char b[8];
    CHECK_UINT(safe_copy(b, sizeof b, "hi"), 2);              CHECK_STR(b, "hi");
    CHECK_UINT(safe_copy(b, sizeof b, "exactly"), 7);         CHECK_STR(b, "exactly");
    CHECK_UINT(safe_copy(b, sizeof b, "overflowing!"), 12);   CHECK_STR(b, "overflo");
    char one[1] = {'x'};
    CHECK_UINT(safe_copy(one, 1, "abc"), 3);                  CHECK_INT(one[0], '\0');
    char z[2] = {'q', 'q'};
    CHECK_UINT(safe_copy(z, 0, "abc"), 3);                    CHECK_INT(z[0], 'q');
    return CM_DONE();
}
```
- **L4** Measure the source once.
- **L5–L6** A zero-size destination has no room even for the terminator: write nothing, but still report the length.
- **L7** Copy at most `size − 1` characters, keeping one byte for `'\0'`.
- **L8** `memcpy` copies exactly `n` bytes. We already know the length, so there's no need to scan again.
- **L9** Terminate: whatever happened, `dst` is now a valid string.
- **L10** Return the length that **would** have been needed. `safe_copy(b, 8, "overflowing!")` returns 12 ≥ 8, which tells the caller the copy was truncated.
:::

## 8.3 Buffer overflows

When text is copied into a buffer that is too small, the excess bytes overwrite whatever follows the buffer in memory. On the stack, that includes other variables and the **return address**. Attackers have exploited exactly this since the 1988 Morris worm.

```c error
#include <stdio.h>
#include <string.h>

int main(void) {
    char password_ok = 0;
    char buffer[8];
    const char *input = "this input is far too long";
    strcpy(buffer, input);              /* writes 27 bytes into an 8-byte buffer */
    printf("buffer = %s, password_ok = %d\n", buffer, password_ok);
    return 0;
}
```

:::figure Stack smashing: an unbounded copy runs past the buffer and overwrites what sits next to it, up to the saved return address
<svg class="dg" viewBox="0 0 680 220" width="680" role="img">
<text x="20" y="20" class="sm t-mut">lower addresses →                                                                    higher addresses</text>
<rect class="boxa" x="20" y="34" width="200" height="44"/><text x="120" y="61" text-anchor="middle" class="mono">char buffer[8]</text>
<rect class="box" x="220" y="34" width="110" height="44"/><text x="275" y="61" text-anchor="middle" class="mono sm">password_ok</text>
<rect class="box" x="330" y="34" width="130" height="44"/><text x="395" y="61" text-anchor="middle" class="mono sm">saved frame ptr</text>
<rect class="boxr" x="460" y="34" width="150" height="44"/><text x="535" y="61" text-anchor="middle" class="mono sm">return address</text>
<rect class="boxr" x="20" y="110" width="590" height="34" rx="4" style="opacity:.55"/><text x="315" y="132" text-anchor="middle" class="mono sm">t h i s _ i n p u t _ i s _ f a r _ t o o _ l o n g \0</text>
<line class="lnR" x1="20" y1="160" x2="610" y2="160"/><text x="20" y="178" class="sm t-bad">strcpy writes 27 bytes starting at buffer</text>
<text x="20" y="200" class="sm">The layout varies by compiler and flags. With a stack protector a "canary" sits before the return address, and the program aborts with "*** stack smashing detected ***".</text>
</svg>
:::

Rules for safe string code:

1. **Never** use `gets` (removed from C11) or `scanf("%s")` without a width. Read lines with **`fgets(buf, sizeof buf, stdin)`** (Module 13).
2. Prefer **`snprintf`**, or size-tracking helpers like `safe_copy`, to `strcpy`/`strcat`.
3. Every buffer has a capacity. Pass it along with the pointer, as in `(char *buf, size_t size)`.
4. Size buffers for the text **plus 1** for the terminator.

:::quiz single
A buffer must hold user names of up to 20 characters. What is the minimum array size?
- [ ] 20
- [x] 21
- [ ] 19
- [ ] 22
> 20 characters plus one byte for the `'\0'`.
:::

:::quiz multi
Which functions can overflow the destination buffer if used carelessly?
- [x] `strcpy`
- [x] `strcat`
- [x] `sprintf`
- [ ] `snprintf` with the correct buffer size
- [x] `scanf("%s", buf)`
> `scanf("%15s", buf)` with an explicit width (buffer size minus 1) is bounded.
:::

:::exercise Case-insensitive comparison
Write `int equal_ignore_case(const char *a, const char *b)` that returns 1 if the strings are equal when ASCII case is ignored (`"Hello"` equals `"hELLO"`), otherwise 0. Use `tolower` from `<ctype.h>`, casting each character to `unsigned char` first.
```c starter
#include <string.h>

int equal_ignore_case(const char *a, const char *b) {
    return strcmp(a, b) == 0;
}
```
```c solution
#include <ctype.h>

int equal_ignore_case(const char *a, const char *b) {
    while (*a != '\0' && *b != '\0') {
        if (tolower((unsigned char)*a) != tolower((unsigned char)*b))
            return 0;
        a++;
        b++;
    }
    return *a == *b;
}
```
```c tests
int main(void) {
    CHECK_INT(equal_ignore_case("Hello", "hELLO"), 1);
    CHECK_INT(equal_ignore_case("", ""), 1);
    CHECK_INT(equal_ignore_case("abc", "abd"), 0);
    CHECK_INT(equal_ignore_case("abc", "abcd"), 0);
    CHECK_INT(equal_ignore_case("abcd", "ABC"), 0);
    CHECK_INT(equal_ignore_case("C-99!", "c-99!"), 1);
    return CM_DONE();
}
```
- **L1** `<ctype.h>` declares `tolower`.
- **L4** Walk both strings while neither has ended.
- **L5–L6** Compare case-folded characters. The `(unsigned char)` cast keeps negative `char` values (bytes ≥ 128 on platforms where `char` is signed) within `tolower`'s defined domain.
- **L7–L8** Advance both cursors.
- **L10** One string ended. They are equal only if **both** ended at the same position (both point to `'\0'`). Otherwise one is a prefix of the other.
:::

## 8.4 Traversing and transforming strings in place

Because a string is an array, you can rewrite it in place: change characters, move the terminator, or shift the contents. The pattern from Module 06 (a read index and a write index) works here too:

```c
#include <stdio.h>
#include <ctype.h>

void remove_spaces(char *s) {
    char *w = s;
    for (const char *r = s; *r != '\0'; r++)
        if (*r != ' ')
            *w++ = *r;
    *w = '\0';                       /* re-terminate at the new end */
}

void to_title_case(char *s) {
    int start = 1;
    for (; *s; s++) {
        unsigned char c = (unsigned char)*s;
        *s = (char)(start ? toupper(c) : tolower(c));
        start = (c == ' ');
    }
}

int main(void) {
    char a[] = "a b  c   d";
    remove_spaces(a);
    char b[] = "hELLO wORLD from c";
    to_title_case(b);
    printf("[%s] [%s]\n", a, b);
    return 0;
}
```

:::mem Removing spaces: the read pointer scans, the write pointer compacts, then the string is re-terminated
```c
void remove_spaces(char *s) {
    char *w = s;
    for (const char *r = s; *r != '\0'; r++)
        if (*r != ' ')
            *w++ = *r;
    *w = '\0';
}
```
@ 2 | start: both pointers at s[0]; the input is "a b c"
stack main
  s : char[6] = 'a' | ' ' | 'b' | ' ' | 'c' | '\0'
stack remove_spaces
  w : char* -> main.s[0] *
  r : const char* -> main.s[0] *
@ 5 | 'a' is kept (copied onto itself); w advances to s[1]
stack main
  s : char[6] = 'a' | ' ' | 'b' | ' ' | 'c' | '\0'
stack remove_spaces
  w : char* -> main.s[1] *
  r : const char* -> main.s[0]
@ 5 | r skipped the space at s[1]; 'b' at s[2] is copied to s[1]
stack main
  s : char[6] = 'a' | 'b' | 'b' | ' ' | 'c' | '\0' *
stack remove_spaces
  w : char* -> main.s[2] *
  r : const char* -> main.s[2] *
@ 5 | r skipped s[3]; 'c' is copied to s[2]
stack main
  s : char[6] = 'a' | 'b' | 'c' | ' ' | 'c' | '\0' *
stack remove_spaces
  w : char* -> main.s[3] *
  r : const char* -> main.s[4] *
@ 6 | r reached '\0'; terminate at w: the string now reads "abc" (the bytes after the new terminator are ignored)
stack main
  s : char[6] = 'a' | 'b' | 'c' | '\0' | 'c' | '\0' *
stack remove_spaces
  w : char* -> main.s[3]
  r : const char* -> main.s[5]
:::

:::quiz single
To truncate a string `s` (a writable array) to its first 3 characters, you write…
- [ ] `strlen(s) = 3;`
- [x] `s[3] = '\0';` (if the string has at least 3 characters)
- [ ] `s = s + 3;`
- [ ] `free(s + 3);`
> The terminator marks the end, so moving it shortens the string.
:::

:::quiz multi
Which functions can operate on a string literal like `"abc"` passed directly as the argument?
- [x] `size_t len(const char *s)`
- [ ] `void upcase(char *s)` (modifies the characters)
- [x] `int count_vowels(const char *s)`
- [ ] `void remove_spaces(char *s)`
> Modifying a string literal is undefined behaviour. Functions that modify text must receive a writable array.
:::

:::exercise Trim whitespace in place
Write `void trim(char *s)` that removes leading and trailing whitespace (`isspace`) from `s` in place, shifting the remaining text to the start. For example `"  hi there \n"` → `"hi there"`. Use `memmove` for the shift (the regions overlap).
```c starter
void trim(char *s) {
}
```
```c solution
#include <ctype.h>
#include <string.h>

void trim(char *s) {
    char *start = s;
    while (*start != '\0' && isspace((unsigned char)*start))
        start++;
    size_t len = strlen(start);
    while (len > 0 && isspace((unsigned char)start[len - 1]))
        len--;
    memmove(s, start, len);
    s[len] = '\0';
}
```
```c tests
int main(void) {
    char a[] = "  hi there \n";  trim(a);  CHECK_STR(a, "hi there");
    char b[] = "nochange";       trim(b);  CHECK_STR(b, "nochange");
    char c[] = "   ";            trim(c);  CHECK_STR(c, "");
    char d[] = "";               trim(d);  CHECK_STR(d, "");
    char e[] = "\t x \t";        trim(e);  CHECK_STR(e, "x");
    return CM_DONE();
}
```
- **L1–L2** `isspace` comes from `<ctype.h>`; `strlen` and `memmove` from `<string.h>`.
- **L5–L7** Find the first non-whitespace character, stopping at the terminator for an all-space string.
- **L8** The length of the remaining text.
- **L9–L10** Drop trailing whitespace by shrinking the length. `len > 0` is checked first so that `start[len - 1]` is never evaluated with `len == 0` (which would read before the string).
- **L11** Shift the kept characters to the front. The source and destination overlap whenever there was leading space, so `memmove` (not `memcpy`) is required.
- **L12** Terminate at the new end.
:::

## 8.5 Tokenising and parsing numbers

**Parsing numbers:** `atoi` cannot report errors (`atoi("abc")` returns 0, and so does `atoi("0")`). Use **`strtol`** (and `strtoul`, `strtod`): it tells you where parsing stopped, and sets `errno` to `ERANGE` on overflow.

```c
#include <stdio.h>
#include <stdlib.h>
#include <errno.h>
#include <string.h>

int parse_long(const char *s, long *out) {
    char *end;
    errno = 0;
    long v = strtol(s, &end, 10);
    if (end == s || *end != '\0' || errno == ERANGE)
        return 0;                            /* nothing parsed, junk after the number, or overflow */
    *out = v;
    return 1;
}

int main(void) {
    const char *inputs[] = {"42", "-17", "12abc", "", "99999999999999999999", "0x1F"};
    for (int i = 0; i < 6; i++) {
        long v;
        if (parse_long(inputs[i], &v))
            printf("%-22s -> %ld\n", inputs[i], v);
        else
            printf("%-22s -> invalid\n", inputs[i]);
    }
    char line[] = "red,green,,blue";
    for (char *tok = strtok(line, ","); tok != NULL; tok = strtok(NULL, ","))
        printf("token: %s\n", tok);
    return 0;
}
```

:::warn strtok's surprises
`strtok` **modifies** its input (it writes `'\0'` over the delimiters), so it can't be used on literals. It keeps hidden static state (so it isn't re-entrant or thread-safe: use POSIX `strtok_r`). It also **merges adjacent delimiters**: `"green,,blue"` yields no empty field, which is wrong for CSV. For real CSV, write a small scanner with `strchr`.
:::

:::quiz single
After `char *end; long v = strtol("123xyz", &end, 10);`, what are `v` and `*end`?
- [ ] 0 and `'1'`
- [x] 123 and `'x'`
- [ ] 123 and `'\0'`
- [ ] It sets `errno` to `EINVAL`
> `strtol` parses as many digits as it can and stores in `end` the position where it stopped. Checking `*end != '\0'` detects trailing junk.
:::

:::quiz multi
Which statements about `strtok` are true?
- [x] It writes `'\0'` bytes into the string it tokenises
- [x] Later calls pass `NULL` to continue with the same string
- [ ] It returns empty tokens between consecutive delimiters
- [x] It is not safe to use from two threads at once
> Use `strtok_r` (POSIX) or your own scanner when you need re-entrancy or empty fields.
:::

:::exercise Count words
Write `int count_words(const char *s)` that returns the number of words, where a word is a maximal run of non-whitespace characters. Example: `"  the quick\tbrown\n fox "` has 4 words. Don't modify the input (it may be a literal).
```c starter
int count_words(const char *s) {
    int n = 0;
    for (; *s; s++)
        if (*s == ' ')
            n++;
    return n;
}
```
```c solution
#include <ctype.h>

int count_words(const char *s) {
    int count = 0, in_word = 0;
    for (; *s != '\0'; s++) {
        if (isspace((unsigned char)*s)) {
            in_word = 0;
        } else if (!in_word) {
            in_word = 1;
            count++;
        }
    }
    return count;
}
```
```c tests
int main(void) {
    CHECK_INT(count_words("  the quick\tbrown\n fox "), 4);
    CHECK_INT(count_words(""), 0);
    CHECK_INT(count_words("     "), 0);
    CHECK_INT(count_words("one"), 1);
    CHECK_INT(count_words("a,b c"), 2);
    return CM_DONE();
}
```
- **L4** A tiny **state machine**: `in_word` remembers whether the previous character was part of a word.
- **L5** Scan to the terminator.
- **L6–L7** Whitespace ends any current word.
- **L8–L10** A non-space character *after* whitespace (or at the start) begins a new word, so count it. The starter counted spaces, which is wrong for multiple, leading and trailing spaces, and for tabs.
:::

## 8.6 Text encodings: bytes are not characters

ASCII covers only 128 characters. Modern text is **Unicode**, almost always stored as **UTF-8**, which encodes each code point in 1–4 bytes:

| Code points | Bytes | Byte pattern |
|---|---|---|
| U+0000–U+007F (ASCII) | 1 | `0xxxxxxx` |
| U+0080–U+07FF (é, ß, Ω) | 2 | `110xxxxx 10xxxxxx` |
| U+0800–U+FFFF (€, 中) | 3 | `1110xxxx 10xxxxxx 10xxxxxx` |
| U+10000–U+10FFFF (😀) | 4 | `11110xxx 10xxxxxx 10xxxxxx 10xxxxxx` |

UTF-8 is ASCII-compatible and never contains a 0 byte except for U+0000, so C's NUL-terminated functions work on it. But **`strlen` counts bytes, not characters**, and indexing `s[i]` can land in the middle of a character.

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    const char *s = "café €5 😀";
    printf("strlen = %zu bytes\n", strlen(s));
    printf("bytes:");
    for (const unsigned char *p = (const unsigned char *)s; *p; p++)
        printf(" %02X", *p);
    printf("\n");
    return 0;
}
```

:::quiz single
How many bytes does the UTF-8 encoding of `"é"` (U+00E9) take?
- [ ] 1
- [x] 2
- [ ] 3
- [ ] 4
> U+0080…U+07FF take two bytes: `C3 A9`.
:::

:::quiz multi
Which statements about UTF-8 are true?
- [x] Every ASCII string is also valid UTF-8 with the same bytes
- [x] Continuation bytes always have the form `10xxxxxx`
- [ ] `strlen` returns the number of characters a user sees
- [x] A multi-byte character never contains a byte with value 0
> UTF-8 was designed to be safe for NUL-terminated C strings and byte-oriented tools.
:::

:::exercise Count UTF-8 characters
Write `size_t utf8_length(const char *s)` that returns the number of **code points** in a valid UTF-8 string. Hint: count every byte that is **not** a continuation byte (`(b & 0xC0) != 0x80`).
```c starter
#include <string.h>

size_t utf8_length(const char *s) {
    return strlen(s);
}
```
```c solution
#include <stddef.h>

size_t utf8_length(const char *s) {
    size_t count = 0;
    for (const unsigned char *p = (const unsigned char *)s; *p != 0; p++) {
        if ((*p & 0xC0u) != 0x80u)
            count++;
    }
    return count;
}
```
```c tests
int main(void) {
    CHECK_UINT(utf8_length(""), 0);
    CHECK_UINT(utf8_length("abc"), 3);
    CHECK_UINT(utf8_length("caf\xC3\xA9"), 4);
    CHECK_UINT(utf8_length("\xE2\x82\xAC" "5"), 2);
    CHECK_UINT(utf8_length("\xF0\x9F\x98\x80!"), 2);
    return CM_DONE();
}
```
- **L1** Only `size_t` is needed, from `<stddef.h>`.
- **L5** Walk the bytes as `unsigned char`, so that bytes ≥ 0x80 are positive values and the masking is well defined.
- **L6–L7** `b & 0xC0` keeps the top two bits. A continuation byte has `10` there (0x80). Every other byte, an ASCII byte or a lead byte (`0`, `110`, `1110`, `11110`), starts a new code point, so count it. (The test strings use `\x` escapes. Adjacent literals like `"\xAC" "5"` are concatenated, which stops the hex escape from swallowing the `5`.)
:::

## Module project: a text-statistics tool

**Goal.** Analyse a passage of text and report:

- characters, letters, words, sentences and lines;
- average word length, and the longest word;
- the **top 10 words** by frequency (case-insensitive, punctuation stripped), with a bar chart.

Store the words in an array of `struct { char word[32]; int count; }` with linear search. (Hash tables arrive in Module 15. Measuring how slow linear search gets is a good preview.)

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <string.h>
#include <ctype.h>

#define MAX_WORDS 512
#define WORD_LEN 32

struct entry {
    char word[WORD_LEN];
    int count;
};

static struct entry table[MAX_WORDS];
static int n_entries = 0;

static void add_word(const char *w) {
    for (int i = 0; i < n_entries; i++) {
        if (strcmp(table[i].word, w) == 0) {
            table[i].count++;
            return;
        }
    }
    if (n_entries < MAX_WORDS) {
        snprintf(table[n_entries].word, WORD_LEN, "%s", w);
        table[n_entries].count = 1;
        n_entries++;
    }
}

static void sort_by_count(void) {
    for (int i = 1; i < n_entries; i++) {
        struct entry key = table[i];
        int j = i - 1;
        while (j >= 0 && (table[j].count < key.count ||
                          (table[j].count == key.count && strcmp(table[j].word, key.word) > 0))) {
            table[j + 1] = table[j];
            j--;
        }
        table[j + 1] = key;
    }
}

int main(void) {
    const char *text =
        "It was the best of times, it was the worst of times, it was the age of wisdom,\n"
        "it was the age of foolishness, it was the epoch of belief, it was the epoch of\n"
        "incredulity, it was the season of Light, it was the season of Darkness. It was\n"
        "the spring of hope, it was the winter of despair! We had everything before us;\n"
        "we had nothing before us. Were we all going direct to Heaven?\n";

    int chars = 0, letters = 0, words = 0, sentences = 0, lines = 0, total_word_len = 0;
    char longest[WORD_LEN] = "";
    char current[WORD_LEN];
    int len = 0;

    for (const char *p = text; ; p++) {
        unsigned char c = (unsigned char)*p;
        if (c != '\0') {
            chars++;
            if (c == '\n') lines++;
            if (c == '.' || c == '!' || c == '?') sentences++;
        }
        if (isalpha(c) || (c == '\'' && len > 0)) {
            letters += isalpha(c) ? 1 : 0;
            if (len < WORD_LEN - 1)
                current[len++] = (char)tolower(c);
        } else if (len > 0) {
            current[len] = '\0';
            words++;
            total_word_len += len;
            if (len > (int)strlen(longest))
                memcpy(longest, current, (size_t)len + 1);
            add_word(current);
            len = 0;
        }
        if (c == '\0')
            break;
    }

    printf("characters %d, letters %d, words %d, sentences %d, lines %d\n",
           chars, letters, words, sentences, lines);
    printf("average word length %.2f, longest word \"%s\", distinct words %d\n",
           words ? (double)total_word_len / words : 0.0, longest, n_entries);

    sort_by_count();
    int top = n_entries < 10 ? n_entries : 10;
    int maxc = top > 0 ? table[0].count : 1;
    printf("\nTop %d words:\n", top);
    for (int i = 0; i < top; i++) {
        printf("%-12s %3d ", table[i].word, table[i].count);
        int bar = table[i].count * 40 / maxc;
        for (int b = 0; b < bar; b++)
            putchar('#');
        putchar('\n');
    }
    return 0;
}
```
- **L5–L11** Capacity constants and the record type: a fixed-size word buffer (31 characters + NUL) and a counter. `struct` is covered fully in Module 10. Here it simply groups the two fields.
- **L13–L14** The table and its fill level, `static` at file scope (zero-initialised and private to this file).
- **L16–L28** `add_word` does a linear search. If the word exists, increment its count and return. Otherwise append it, using `snprintf` as a bounded copy (it can never overflow `word`). The capacity check silently ignores new words once the table is full, which is acceptable for a demo; a real tool would grow the table (Module 09).
- **L30–L41** `sort_by_count`: **insertion sort**, descending by count, with ties broken alphabetically by `strcmp`. Each `key` slides left past entries that should come after it. Struct assignment (`table[j + 1] = table[j]`) copies the whole record, including the char array. Arrays can't be assigned, but structs containing arrays can.
- **L44–L49** The sample text. Adjacent string literals are concatenated by the compiler into one long string with embedded `\n`s.
- **L51–L54** Counters, the longest word so far (initially empty) and a buffer for the word being read, with its current length.
- **L56** An unbounded loop over the text. We process the terminating `'\0'` too (and `break` after it), so that a word ending exactly at the end of the text gets flushed by the same code path.
- **L57–L62** Classify every non-NUL character: count it, and count newlines and sentence-ending punctuation.
- **L63–L66** A letter, or an apostrophe inside a word (`it's`), extends the current word. It's lower-cased so that "It" and "it" count as the same word. The length check truncates absurdly long words instead of overflowing `current`.
- **L67–L75** Any other character ends a non-empty word: terminate it, update the statistics, remember it if it is the longest so far (copying `len + 1` bytes to include the NUL), and record it in the table.
- **L76–L77** Stop after handling the terminator.
- **L80–L83** Print the summary. The conditional avoids dividing by zero for empty input.
- **L85–L95** Sort, then print the top 10 with bars scaled so that the most frequent word gets 40 `#`s (multiply before dividing to keep integer precision).
:::
