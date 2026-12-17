---
title: "C in Practice: Variadics, Non-local Jumps, Unicode, Modern C and Embedded"
part: Part V · Professional C
focus: ★★☆ Advanced
time: 10 h
summary: The remaining tools of everyday professional C — variadic functions with stdarg.h and how printf-style APIs are built and checked; setjmp/longjmp for non-local error handling and its rules; Unicode and UTF-8 encoding, decoding and validation; modern C from C11 to C23 (_Generic, static_assert, alignas, typeof, nullptr, constexpr, checked arithmetic); and embedded-systems C (volatile memory-mapped registers, bit manipulation, fixed-point arithmetic, no heap). Project: mini_printf, a complete printf-family formatter checked case by case against the C library.
---

This module collects the techniques that turn up in real C codebases but didn't fit earlier: functions that take any number of arguments, jumping out of deeply nested calls, handling international text, the newest language features, and the constrained world of microcontrollers.

## 25.1 Variadic functions

`printf` takes any number of arguments. You can write such functions with `<stdarg.h>`: after at least one named parameter, `...` accepts more; `va_start` begins walking them, `va_arg(ap, T)` fetches the next one **as type T**, and `va_end` finishes.

:::figure How a variadic call works. The callee has no idea how many arguments there are or what types they have: it must be told — by a count, a sentinel (NULL) or a format string
<svg class="dg" viewBox="0 0 680 160" width="680" role="img">
<defs><marker id="ah251" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<text x="20" y="24" class="mono sm">log_msg("user %s has %d items", name, count)</text>
<g class="mono sm">
<rect class="boxa" x="20" y="44" width="200" height="32"/><text x="120" y="65" text-anchor="middle">fmt (named)</text>
<rect class="boxg" x="220" y="44" width="150" height="32"/><text x="295" y="65" text-anchor="middle">char *name</text>
<rect class="boxg" x="370" y="44" width="130" height="32"/><text x="435" y="65" text-anchor="middle">int count</text>
<rect class="boxw" x="500" y="44" width="160" height="32"/><text x="580" y="65" text-anchor="middle">??? (no end marker)</text>
</g>
<line class="lnA" x1="250" y1="110" x2="250" y2="80" marker-end="url(#ah251)"/><text x="250" y="126" text-anchor="middle" class="sm t-acc">va_arg(ap, char *) — %s says so</text>
<line class="lnA" x1="435" y1="110" x2="435" y2="80" marker-end="url(#ah251)"/><text x="470" y="126" text-anchor="middle" class="sm t-acc">va_arg(ap, int) — %d says so</text>
<text x="20" y="152" class="sm t-bad">asking for the wrong type, or one argument too many, is undefined behaviour</text>
</svg>
:::

Two rules bite everyone:

- **Default argument promotions**: in the `...` part, `char` and `short` are passed as `int`, and `float` as `double`. So you write `va_arg(ap, int)` for a `char`, and `va_arg(ap, double)` for a `float` — never `va_arg(ap, char)` or `va_arg(ap, float)`.
- The compiler can't check variadic calls — unless you tell it the function is printf-like with `__attribute__((format(printf, 1, 2)))` (GCC and Clang). Then `-Wall` checks every call's arguments against the format string.

```c
#include <stdarg.h>
#include <stdio.h>
#include <time.h>

__attribute__((format(printf, 2, 3)))
static void log_msg(const char *level, const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    fprintf(stdout, "[%-5s] ", level);
    vfprintf(stdout, fmt, ap);               /* the v-variants take a va_list */
    fputc('\n', stdout);
    va_end(ap);
}

static double average(int count, ...) {
    va_list ap;
    va_start(ap, count);
    double sum = 0;
    for (int i = 0; i < count; i++)
        sum += va_arg(ap, double);           /* floats would have been promoted to double */
    va_end(ap);
    return count ? sum / count : 0.0;
}

int main(void) {
    log_msg("info", "server started on port %d", 8080);
    log_msg("warn", "%s is %.1f%% full", "/var", 93.5);
    printf("average = %.2f\n", average(4, 1.0, 2.5, 4.0, 8.5));
    return 0;
}
```

To walk the arguments twice (say, once to measure and once to copy), use `va_copy` to duplicate the `va_list` — a `va_list` can't be reused after it has been read.

:::quiz single
A variadic function receives a `float` argument passed as `f(1, 2.5f)`. How must it fetch it?
- [ ] `va_arg(ap, float)`
- [x] `va_arg(ap, double)`, because floats are promoted to double in variadic calls
- [ ] `va_arg(ap, int)`
- [ ] It can't
> `va_arg(ap, float)` is undefined behaviour; GCC even warns about it.
:::

:::quiz multi
Which statements about variadic functions are true?
- [x] There must be at least one named parameter before `...` (before C23)
- [x] The function can't find out how many arguments were passed on its own
- [x] `__attribute__((format(printf, …)))` lets the compiler check calls against the format
- [ ] `va_arg` checks that the requested type matches the actual argument
> Nothing is checked at run time: a mismatch is silent undefined behaviour.
:::

:::exercise Join any number of strings
Write `char *str_join(const char *sep, ...)` that joins a **NULL-terminated** list of strings with `sep` between them, returning a newly malloc'd string (the caller frees it), or NULL if allocation fails. `str_join(", ", "a", "b", "c", (char *)NULL)` returns `"a, b, c"`; with no strings it returns `""`. Walk the arguments twice — first to measure, then to copy — using `va_copy`.
```c starter
#include <stdarg.h>
#include <stdlib.h>
#include <string.h>

char *str_join(const char *sep, ...) {
    char *out = malloc(256);
    out[0] = '\0';
    va_list ap;
    va_start(ap, sep);
    const char *s;
    while ((s = va_arg(ap, const char *)) != NULL) {
        strcat(out, s);
        strcat(out, sep);
    }
    va_end(ap);
    return out;
}
```
```c solution
#include <stdarg.h>
#include <stdlib.h>
#include <string.h>

char *str_join(const char *sep, ...) {
    va_list ap, ap2;
    va_start(ap, sep);
    va_copy(ap2, ap);
    size_t seplen = strlen(sep), total = 1, count = 0;
    const char *s;
    while ((s = va_arg(ap, const char *)) != NULL) {
        total += strlen(s);
        count++;
    }
    va_end(ap);
    if (count > 1)
        total += (count - 1) * seplen;
    char *out = malloc(total);
    if (out != NULL) {
        char *w = out;
        for (size_t i = 0; (s = va_arg(ap2, const char *)) != NULL; i++) {
            if (i > 0) {
                memcpy(w, sep, seplen);
                w += seplen;
            }
            size_t len = strlen(s);
            memcpy(w, s, len);
            w += len;
        }
        *w = '\0';
    }
    va_end(ap2);
    return out;
}
```
```c tests
#include <stdlib.h>
#include <string.h>
int main(void) {
    char *a = str_join(", ", "alpha", "beta", "gamma", (char *)NULL);
    CHECK_STR(a, "alpha, beta, gamma");
    char *b = str_join("/", "usr", (char *)NULL);
    CHECK_STR(b, "usr");
    char *c = str_join("-", (char *)NULL);
    CHECK_STR(c, "");
    char big[300];
    memset(big, 'x', 299); big[299] = '\0';
    char *d = str_join("+", big, big, (char *)NULL);
    CHECK_UINT(strlen(d), 599);
    free(a); free(b); free(c); free(d);
    return CM_DONE();
}
```
- **L6–L8** Start walking, and immediately make a copy of the position for the second pass.
- **L9–L15** Pass 1: count the strings and their total length (plus 1 for the terminator). The NULL sentinel marks the end — it must be passed as `(char *)NULL`, since a plain `NULL` may be an `int`-sized 0 in a variadic call.
- **L16–L17** One separator between each pair of strings, not after the last one (the starter appended a trailing separator).
- **L18** Allocate exactly the right size. The starter used a fixed 256 bytes and `strcat`, so the 600-character test overflowed the heap block.
- **L19–L31** Pass 2 with the copy: write separators between strings and copy each string with `memcpy`, keeping a write pointer instead of re-scanning with `strcat` (which made the starter O(n²)).
- **L32–L33** Every `va_start` and `va_copy` needs a matching `va_end`.
:::

## 25.2 Non-local jumps: setjmp and longjmp

`setjmp(env)` saves the current execution context and returns 0. A later `longjmp(env, v)` — from any function called below it — **jumps back** to that `setjmp`, which then returns `v` a second time. It's C's closest thing to throwing an exception: deeply nested parsers and interpreters use it (Lua's error handling, libpng, and many embedded bootloaders do).

:::figure longjmp unwinds several stack frames at once, straight back to the setjmp point. The skipped functions don't get to clean up — their malloc'd memory and open files are simply abandoned unless tracked elsewhere
<svg class="dg" viewBox="0 0 680 210" width="680" role="img">
<defs><marker id="ah252" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<g class="mono sm">
<rect class="boxg" x="40" y="160" width="260" height="34" rx="5"/><text x="170" y="182" text-anchor="middle">parse(): if (setjmp(env) == 0) …</text>
<rect class="box" x="40" y="120" width="260" height="34" rx="5"/><text x="170" y="142" text-anchor="middle">expr()</text>
<rect class="box" x="40" y="80" width="260" height="34" rx="5"/><text x="170" y="102" text-anchor="middle">term()</text>
<rect class="boxr" x="40" y="40" width="260" height="34" rx="5"/><text x="170" y="62" text-anchor="middle">primary(): longjmp(env, 1)</text>
</g>
<path class="lnA" d="M300,57 C420,57 420,177 304,177" fill="none" marker-end="url(#ah252)"/>
<text x="430" y="110" class="sm t-acc">setjmp "returns" 1</text>
<text x="430" y="128" class="sm t-acc">→ report the error</text>
<text x="40" y="28" class="sm t-mut">stack (top = innermost call)</text>
</svg>
:::

The rules that make it safe:

1. The function containing `setjmp` must still be running when `longjmp` is called (you can't jump into a finished function).
2. Local variables of that function that are **modified after `setjmp`** have indeterminate values after the jump unless declared `volatile`.
3. Only use `setjmp` in simple contexts: `if (setjmp(env) == 0)`, `switch`, or a comparison — not inside larger expressions.
4. Everything the jumped-over functions allocated must be tracked somewhere (an arena, a list) or it leaks.

```c
#include <setjmp.h>
#include <stdio.h>

static jmp_buf on_error;

static int checked_div(int a, int b) {
    if (b == 0) longjmp(on_error, 1);       /* "throw" */
    return a / b;
}

static int compute(int x) { return checked_div(100, x) + checked_div(x, 2); }

int main(void) {
    int inputs[] = {5, 0, 20};
    for (int i = 0; i < 3; i++) {
        if (setjmp(on_error) == 0)          /* "try" */
            printf("compute(%d) = %d\n", inputs[i], compute(inputs[i]));
        else                                /* "catch" */
            printf("compute(%d) failed: division by zero\n", inputs[i]);
    }
    return 0;
}
```

:::quiz single
After `longjmp` returns control to `setjmp`, a local `int count` that was incremented after the `setjmp` call has an unreliable value. What fixes it?
- [ ] Making it `static const`
- [x] Declaring it `volatile`, so the compiler keeps it in memory rather than a register that the jump restores
- [ ] Calling `setjmp` twice
- [ ] Nothing can fix it
> `longjmp` restores the saved registers, which may hold a stale copy of the variable.
:::

:::quiz multi
Which statements about setjmp/longjmp are true?
- [x] `setjmp` returns 0 when called directly, and the value passed to `longjmp` when jumped to
- [x] Functions skipped by `longjmp` don't run any cleanup code
- [ ] You can `longjmp` into a function that has already returned
- [x] `longjmp(env, 0)` makes `setjmp` return 1, so the two cases can't be confused
> The standard turns a 0 into 1 for exactly that reason.
:::

:::exercise An evaluator that bails out with longjmp
Write `int safe_eval(const char *s, long *out)` evaluating integer expressions with `+`, `*`, parentheses and non-negative integers (no spaces). Use recursive descent, and on **any** error — an unexpected character, a missing `)`, or nesting deeper than 50 parentheses — `longjmp` straight back to `safe_eval`, which then returns 0. On success return 1 and the value.
```c starter
#include <setjmp.h>

static const char *p;

static long expr(void);

static long primary(void) {
    if (*p == '(') { p++; long v = expr(); p++; return v; }
    long v = 0;
    while (*p >= '0' && *p <= '9') v = v * 10 + (*p++ - '0');
    return v;
}

static long term(void) { long v = primary(); while (*p == '*') { p++; v *= primary(); } return v; }
static long expr(void) { long v = term(); while (*p == '+') { p++; v += term(); } return v; }

int safe_eval(const char *s, long *out) {
    p = s;
    *out = expr();
    return 1;
}
```
```c solution
#include <setjmp.h>

static const char *p;
static jmp_buf fail;
static int depth;

static long expr(void);

static long primary(void) {
    if (*p == '(') {
        if (++depth > 50)
            longjmp(fail, 1);
        p++;
        long v = expr();
        if (*p != ')')
            longjmp(fail, 1);
        p++;
        depth--;
        return v;
    }
    if (*p < '0' || *p > '9')
        longjmp(fail, 1);
    long v = 0;
    while (*p >= '0' && *p <= '9')
        v = v * 10 + (*p++ - '0');
    return v;
}

static long term(void) {
    long v = primary();
    while (*p == '*') { p++; v *= primary(); }
    return v;
}

static long expr(void) {
    long v = term();
    while (*p == '+') { p++; v += term(); }
    return v;
}

int safe_eval(const char *s, long *out) {
    p = s;
    depth = 0;
    if (setjmp(fail) != 0)
        return 0;
    long v = expr();
    if (*p != '\0')
        return 0;
    *out = v;
    return 1;
}
```
```c tests
#include <string.h>
int main(void) {
    long v = -1;
    CHECK_INT(safe_eval("2+3*4", &v), 1); CHECK_INT(v, 14);
    CHECK_INT(safe_eval("(2+3)*4", &v), 1); CHECK_INT(v, 20);
    CHECK_INT(safe_eval("((7))", &v), 1); CHECK_INT(v, 7);
    CHECK_INT(safe_eval("2+", &v), 0);
    CHECK_INT(safe_eval("(1+2", &v), 0);
    CHECK_INT(safe_eval("3*x", &v), 0);
    CHECK_INT(safe_eval("1+2)", &v), 0);
    char deep[200];
    memset(deep, '(', 60); deep[60] = '1'; memset(deep + 61, ')', 60); deep[121] = '\0';
    CHECK_INT(safe_eval(deep, &v), 0);
    CHECK_INT(safe_eval("((((1))))+1", &v), 1); CHECK_INT(v, 2);
    return CM_DONE();
}
```
- **L3–L5** Parser state: the input cursor, the jump buffer and the current nesting depth.
- **L9–L19** A parenthesised expression: check the depth limit (protecting the C stack from inputs like 100 000 `(`), parse the inner expression and require the closing parenthesis. Any problem jumps straight out of every active `primary`, `term` and `expr` call at once — no error codes have to be passed back up through each level.
- **L21–L22** Anything that isn't a digit where a number is required is an error. The starter treated a missing number as 0, so `2+` "evaluated" to 2.
- **L23–L26** Read the number.
- **L29–L39** The usual left-associative loops for `*` and `+` (§21.2).
- **L41–L45** Reset the state and set the jump point. `setjmp` returns 0 now; if anything below calls `longjmp(fail, 1)`, execution resumes here with 1, and we report failure. Since the parser allocates nothing, the jump can't leak anything.
- **L46–L50** Parse, then require that all input was consumed (`1+2)` fails here).
:::

## 25.3 Unicode and UTF-8

**Unicode** assigns a number — a **code point**, from U+0000 to U+10FFFF — to every character in every script. **UTF-8** encodes each code point as 1 to 4 bytes, and is the encoding of the web, Linux and most file formats:

:::figure UTF-8 encoding. The first byte's leading bits give the sequence length; every continuation byte starts with 10. ASCII is unchanged, so old C string functions keep working byte by byte
<svg class="dg" viewBox="0 0 680 190" width="680" role="img">
<g class="mono sm">
<text x="20" y="24" class="b">code points</text><text x="200" y="24" class="b">bytes</text><text x="520" y="24" class="b">example</text>
<text x="20" y="52">U+0000–U+007F</text><rect class="boxg" x="200" y="36" width="80" height="26"/><text x="240" y="54" text-anchor="middle">0xxxxxxx</text><text x="520" y="54">A = 41</text>
<text x="20" y="88">U+0080–U+07FF</text><rect class="boxa" x="200" y="72" width="80" height="26"/><text x="240" y="90" text-anchor="middle">110xxxxx</text><rect class="boxw" x="285" y="72" width="80" height="26"/><text x="325" y="90" text-anchor="middle">10xxxxxx</text><text x="520" y="90">é = C3 A9</text>
<text x="20" y="124">U+0800–U+FFFF</text><rect class="boxa" x="200" y="108" width="80" height="26"/><text x="240" y="126" text-anchor="middle">1110xxxx</text><rect class="boxw" x="285" y="108" width="80" height="26"/><text x="325" y="126" text-anchor="middle">10xxxxxx</text><rect class="boxw" x="370" y="108" width="80" height="26"/><text x="410" y="126" text-anchor="middle">10xxxxxx</text><text x="520" y="126">€ = E2 82 AC</text>
<text x="20" y="160">U+10000–U+10FFFF</text><rect class="boxa" x="200" y="144" width="80" height="26"/><text x="240" y="162" text-anchor="middle">11110xxx</text><rect class="boxw" x="285" y="144" width="80" height="26"/><text x="325" y="162" text-anchor="middle">10xxxxxx</text><rect class="boxw" x="370" y="144" width="80" height="26"/><text x="410" y="162" text-anchor="middle">10xxxxxx</text><rect class="boxw" x="455" y="144" width="56" height="26"/><text x="483" y="162" text-anchor="middle">10…</text><text x="520" y="162">😀 = F0 9F 98 80</text>
</g>
<text x="20" y="184" class="sm t-bad">invalid: overlong forms (C0 80 for U+0000), surrogates U+D800–DFFF, values above U+10FFFF, stray continuation bytes</text>
</svg>
:::

Consequences for C programmers:

- `strlen` counts **bytes**, not characters: `strlen("€")` is 3.
- Never cut a string at an arbitrary byte index — you may split a character. Truncate at a character boundary (a byte that isn't `10xxxxxx`).
- **Validate** UTF-8 from untrusted sources. Overlong encodings were used in real attacks to smuggle `/` and `..` past filters that only looked for the one-byte forms.
- `wchar_t` and the `<wchar.h>` functions are platform-dependent (16 bits on Windows, 32 on Linux); most modern code keeps UTF-8 in `char` arrays and decodes to `uint32_t` code points when needed.

```c
#include <stdio.h>
#include <string.h>

int main(void) {
    const char *s = "naïve café €5 😀";
    size_t bytes = strlen(s), chars = 0;
    for (const unsigned char *p = (const unsigned char *)s; *p; p++)
        if ((*p & 0xC0) != 0x80)              /* count bytes that START a character */
            chars++;
    printf("%zu bytes, %zu characters\n", bytes, chars);
    printf("bytes of the euro sign:");
    for (const unsigned char *p = (const unsigned char *)"€"; *p; p++)
        printf(" %02X", *p);
    putchar('\n');
    return 0;
}
```

:::quiz single
How many bytes does UTF-8 use for the character 'é' (U+00E9)?
- [ ] 1
- [x] 2
- [ ] 3
- [ ] 4
> U+0080 to U+07FF take two bytes: C3 A9.
:::

:::quiz multi
Which statements about UTF-8 are true?
- [x] Every ASCII string is also a valid UTF-8 string with the same bytes
- [x] A continuation byte always has the bit pattern 10xxxxxx
- [x] You can find the start of the previous character by moving back over continuation bytes
- [ ] `strlen` returns the number of characters in a UTF-8 string
> UTF-8 is self-synchronising: from any position you can find the next character boundary.
:::

:::exercise Decode and validate one UTF-8 character
Write `int utf8_decode(const unsigned char *s, size_t n, uint32_t *cp)`, which decodes the character at the start of `s` (with `n` bytes available), stores its code point and returns its length in bytes (1–4), or returns −1 if the bytes are not valid UTF-8: a continuation byte or `0xF8`–`0xFF` as the first byte, a sequence cut short by `n`, a missing continuation byte, an **overlong** encoding (a code point that would fit in fewer bytes), a surrogate (U+D800–U+DFFF) or a value above U+10FFFF.
```c starter
#include <stddef.h>
#include <stdint.h>

int utf8_decode(const unsigned char *s, size_t n, uint32_t *cp) {
    (void)n;
    if (s[0] < 0x80) { *cp = s[0]; return 1; }
    if (s[0] < 0xE0) { *cp = (uint32_t)(s[0] & 0x1F) << 6 | (s[1] & 0x3F); return 2; }
    if (s[0] < 0xF0) { *cp = (uint32_t)(s[0] & 0x0F) << 12 | (uint32_t)(s[1] & 0x3F) << 6 | (s[2] & 0x3F); return 3; }
    *cp = (uint32_t)(s[0] & 0x07) << 18 | (uint32_t)(s[1] & 0x3F) << 12 | (uint32_t)(s[2] & 0x3F) << 6 | (s[3] & 0x3F);
    return 4;
}
```
```c solution
#include <stddef.h>
#include <stdint.h>

int utf8_decode(const unsigned char *s, size_t n, uint32_t *cp) {
    if (n == 0)
        return -1;
    unsigned char b = s[0];
    int len;
    uint32_t v, min;
    if (b < 0x80) { *cp = b; return 1; }
    else if ((b & 0xE0) == 0xC0) { len = 2; v = b & 0x1F; min = 0x80; }
    else if ((b & 0xF0) == 0xE0) { len = 3; v = b & 0x0F; min = 0x800; }
    else if ((b & 0xF8) == 0xF0) { len = 4; v = b & 0x07; min = 0x10000; }
    else return -1;
    if (n < (size_t)len)
        return -1;
    for (int i = 1; i < len; i++) {
        if ((s[i] & 0xC0) != 0x80)
            return -1;
        v = v << 6 | (s[i] & 0x3F);
    }
    if (v < min || v > 0x10FFFF || (v >= 0xD800 && v <= 0xDFFF))
        return -1;
    *cp = v;
    return len;
}
```
```c tests
#include <stdint.h>
int main(void) {
    uint32_t cp = 0;
    CHECK_INT(utf8_decode((const unsigned char *)"A", 1, &cp), 1); CHECK_UINT(cp, 0x41);
    CHECK_INT(utf8_decode((const unsigned char *)"\xC3\xA9", 2, &cp), 2); CHECK_UINT(cp, 0xE9);
    CHECK_INT(utf8_decode((const unsigned char *)"\xE2\x82\xAC", 3, &cp), 3); CHECK_UINT(cp, 0x20AC);
    CHECK_INT(utf8_decode((const unsigned char *)"\xF0\x9F\x98\x80", 4, &cp), 4); CHECK_UINT(cp, 0x1F600);
    CHECK_INT(utf8_decode((const unsigned char *)"\xC0\xAF", 2, &cp), -1);
    CHECK_INT(utf8_decode((const unsigned char *)"\xE0\x80\xAF", 3, &cp), -1);
    CHECK_INT(utf8_decode((const unsigned char *)"\xED\xA0\x80", 3, &cp), -1);
    CHECK_INT(utf8_decode((const unsigned char *)"\xF4\x90\x80\x80", 4, &cp), -1);
    CHECK_INT(utf8_decode((const unsigned char *)"\x80", 1, &cp), -1);
    CHECK_INT(utf8_decode((const unsigned char *)"\xE2\x82", 2, &cp), -1);
    CHECK_INT(utf8_decode((const unsigned char *)"\xC3(", 2, &cp), -1);
    CHECK_INT(utf8_decode((const unsigned char *)"\xFF", 1, &cp), -1);
    return CM_DONE();
}
```
- **L5–L6** Nothing to decode.
- **L10** ASCII: one byte, itself.
- **L11–L14** The lead byte's high bits give the length; keep its payload bits and remember the **smallest** code point that genuinely needs this length. Continuation bytes (10xxxxxx) and 0xF8–0xFF can't start a character. The starter treated every byte below 0xE0 — including continuation bytes like 0x80 — as a two-byte lead.
- **L15–L16** The whole sequence must be inside the buffer. The starter read past the end of the truncated `E2 82` input.
- **L17–L21** Each following byte must be a continuation byte; append its 6 payload bits.
- **L22–L23** Reject overlong forms (`C0 AF` is an overlong `/`, a classic directory-traversal trick), surrogates (they're reserved for UTF-16 and invalid in UTF-8) and values beyond Unicode's range.
- **L24–L25** Success.
:::

## 25.4 Modern C: C11, C17 and C23

C keeps evolving. This course uses C17 (C11 plus bug fixes), but you'll meet these features in modern code:

| Feature | Standard | Example |
|---|---|---|
| `_Static_assert` / `static_assert` | C11 | `static_assert(sizeof(Header) == 16, "wire format");` |
| `_Alignas`, `_Alignof` | C11 | `alignas(64) char cache_line[64];` |
| `_Noreturn` | C11 | `_Noreturn void die(const char *msg);` |
| anonymous structs and unions | C11 | `struct V { union { struct { float x, y; }; float v[2]; }; };` |
| `_Generic` type dispatch | C11 | below |
| threads and atomics | C11 | modules 19 |
| `bool`, `true`, `false`, `static_assert` as keywords | C23 | no header needed |
| `nullptr` | C23 | a real null pointer constant with its own type |
| `typeof`, `typeof_unqual` | C23 | `#define SWAP(a, b) do { typeof(a) t = a; a = b; b = t; } while (0)` |
| `constexpr` objects | C23 | `constexpr int N = 64;` usable as an array size |
| `[[nodiscard]]`, `[[maybe_unused]]`, `[[deprecated]]` | C23 | attributes in standard syntax |
| digit separators, binary literals | C23 | `1'000'000`, `0b1010` |
| `#embed` | C23 | `static const unsigned char logo[] = { #embed "logo.png" };` |
| checked arithmetic `<stdckdint.h>` | C23 | `if (ckd_add(&sum, a, b)) /* overflow */` |

`_Generic` selects an expression by the **type** of its controlling expression at compile time — C's form of overloading, used by `<tgmath.h>` to make `sqrt(x)` call `sqrtf`, `sqrt` or `sqrtl`:

```c
#include <stdio.h>

#define type_name(x) _Generic((x),          \
    int: "int", long: "long", double: "double", float: "float", \
    char *: "char *", const char *: "const char *", default: "something else")

#define print_val(x) _Generic((x),          \
    int: print_int, double: print_double, char *: print_str)(x)

static void print_int(int v) { printf("int %d\n", v); }
static void print_double(double v) { printf("double %g\n", v); }
static void print_str(char *s) { printf("string \"%s\"\n", s); }

int main(void) {
    char name[] = "Ada";
    printf("%s, %s, %s, %s\n", type_name(42), type_name(4.2), type_name(42L), type_name(name));
    print_val(7);
    print_val(2.5);
    print_val(name);
    return 0;
}
```

:::quiz single
What does `_Generic` choose its result by?
- [ ] The run-time value of the expression
- [x] The compile-time type of the controlling expression
- [ ] The size of the expression in bytes
- [ ] Which function was called last
> It's resolved entirely by the compiler; there's no run-time cost.
:::

:::quiz multi
Which of these are standard in C23?
- [x] `nullptr`
- [x] `typeof`
- [x] `constexpr` for objects
- [ ] Classes and templates
> C23 stays a small language; it borrows only a few ideas from C++.
:::

:::exercise A type-generic MAX
Write three functions — `int max_i(int a, int b)`, `double max_d(double a, double b)` and `const char *max_s(const char *a, const char *b)` (the string that sorts later by `strcmp`) — and a macro `MAX(a, b)` that uses `_Generic` on its **first** argument to call the right one. For strings, both `char *` and `const char *` must work.
```c starter
#include <string.h>

int max_i(int a, int b) { return a > b ? a : b; }
double max_d(double a, double b) { return a > b ? a : b; }
const char *max_s(const char *a, const char *b) { return a > b ? a : b; }

#define MAX(a, b) ((a) > (b) ? (a) : (b))
```
```c solution
#include <string.h>

int max_i(int a, int b) { return a > b ? a : b; }
double max_d(double a, double b) { return a > b ? a : b; }
const char *max_s(const char *a, const char *b) { return strcmp(a, b) >= 0 ? a : b; }

#define MAX(a, b) _Generic((a),       \
    int: max_i,                       \
    double: max_d,                    \
    char *: max_s,                    \
    const char *: max_s)((a), (b))
```
```c tests
#include <string.h>
int main(void) {
    CHECK_INT(MAX(3, 9), 9);
    CHECK_INT(MAX(-4, -7), -4);
    CHECK_DBL(MAX(2.5, 1.25), 2.5, 0);
    char apple[] = "apple", pear[] = "pear";
    CHECK_STR(MAX(apple, pear), "pear");
    const char *z = "zebra";
    CHECK_STR(MAX(z, "aardvark"), "zebra");
    char b1[] = "same", b2[] = "same";
    CHECK(MAX(b1, b2) == b1);
    int i = 1;
    CHECK_INT(MAX(i++, 0), 1);
    CHECK_INT(i, 2);
    return CM_DONE();
}
```
- **L5** String comparison must compare **contents** with `strcmp`. The starter compared pointer values — whichever array happens to sit at the higher address "wins". On ties, the first argument is returned.
- **L7–L11** `_Generic` picks a **function** by the type of `a`, and the selected function is then called with both arguments. Each argument is evaluated exactly once, so `MAX(i++, 0)` increments `i` once — the classic ternary macro evaluates the winning argument twice. Note that a `char[]` array argument is converted to `char *` before selection, matching the `char *` branch.
:::

## 25.5 C for embedded systems

On microcontrollers (Arduino-class AVR, ARM Cortex-M, RISC-V), C talks directly to hardware. There's usually no operating system, kilobytes of RAM, often no floating-point unit — and no tolerance for undefined behaviour.

- **Memory-mapped registers**: peripherals appear at fixed addresses. Access them through `volatile` pointers so the compiler performs every read and write exactly as written:

```c norun
#define GPIOA_ODR (*(volatile uint32_t *)0x40020014u)   /* output data register */
#define LED_PIN   5u

GPIOA_ODR |= 1u << LED_PIN;        /* LED on  (read-modify-write) */
GPIOA_ODR &= ~(1u << LED_PIN);     /* LED off */
while (!(USART2_SR & (1u << 7)))   /* wait until the transmit register is empty */
    ;                              /* without volatile, this loop could be optimised into an infinite loop */
```

- **Interrupt handlers** set `volatile` flags (or use atomics) that the main loop polls — the same discipline as signal handlers (§20.5).
- **No heap**: memory is allocated statically, so it can't fragment or fail at run time.
- **Fixed-point arithmetic** instead of floating point: store a value as an integer scaled by 2¹⁶ (the **Q16.16** format), so `1.5` is `98304`. Additions are ordinary integer additions; multiplication needs a 64-bit intermediate and a shift back.

:::figure The Q16.16 fixed-point format in a 32-bit integer: 16 integer bits (including the sign, in two's complement) and 16 fraction bits. The resolution is 1/65536 ≈ 0.0000153; the range is about ±32768
<svg class="dg" viewBox="0 0 680 110" width="680" role="img">
<g class="mono sm">
<rect class="boxa" x="40" y="30" width="300" height="36"/><text x="190" y="53" text-anchor="middle">integer part: 0000 0000 0000 0001</text>
<rect class="boxg" x="340" y="30" width="300" height="36"/><text x="490" y="53" text-anchor="middle">fraction: 1000 0000 0000 0000</text>
</g>
<text x="340" y="22" text-anchor="middle" class="sm t-acc">binary point</text><line class="lnA" x1="340" y1="25" x2="340" y2="72"/>
<text x="40" y="92" class="sm">1.5 = 0x00018000 = 98304 = 1.5 × 65536 · multiply: (a × b) &gt;&gt; 16 computed in 64 bits · divide: (a &lt;&lt; 16) / b</text>
</svg>
:::

:::quiz single
Why must a register pointer like `*(uint32_t *)0x40020014` be declared `volatile`?
- [ ] To make it atomic
- [x] So the compiler doesn't cache, merge or remove reads and writes, because the hardware may change the value or react to each access
- [ ] To make it faster
- [ ] Because the address is a constant
> Without volatile, polling a status bit in a loop can compile to one read followed by an infinite loop.
:::

:::quiz multi
Which practices are typical of embedded C?
- [x] Static allocation instead of `malloc`
- [x] Fixed-point arithmetic on chips without a floating-point unit
- [x] Bit manipulation with masks and shifts to control individual register bits
- [ ] Using recursion freely
> Stacks are tiny (often a few KB), so recursion depth must be bounded or avoided.
:::

:::exercise Q16.16 fixed-point arithmetic
Implement Q16.16 helpers on `int32_t`: `fx_from_double(double)` (round to nearest), `fx_to_double(fx)`, `fx_mul(a, b)` and `fx_div(a, b)`. Multiplication and division must use a 64-bit intermediate and **round to nearest** (ties away from zero); `fx_div` by zero returns `INT32_MAX` or `INT32_MIN` according to the sign of `a` (0/0 gives 0). Results that don't fit are **saturated** to `INT32_MIN`/`INT32_MAX` instead of overflowing.
```c starter
#include <stdint.h>

typedef int32_t fx;
fx fx_from_double(double d) { return (fx)(d * 65536.0); }
double fx_to_double(fx a) { return a / 65536.0; }
fx fx_mul(fx a, fx b) { return (a * b) >> 16; }
fx fx_div(fx a, fx b) { return (a << 16) / b; }
```
```c solution
#include <stdint.h>

typedef int32_t fx;

static fx saturate(int64_t v) {
    if (v > INT32_MAX) return INT32_MAX;
    if (v < INT32_MIN) return INT32_MIN;
    return (fx)v;
}

static int64_t div_round(int64_t num, int64_t den) {
    int64_t q = num / den, r = num % den;
    if (2 * (r < 0 ? -r : r) >= (den < 0 ? -den : den))
        q += ((num < 0) == (den < 0)) ? 1 : -1;
    return q;
}

fx fx_from_double(double d) {
    double scaled = d * 65536.0;
    scaled += scaled >= 0 ? 0.5 : -0.5;
    if (scaled >= 2147483647.0) return INT32_MAX;
    if (scaled <= -2147483648.0) return INT32_MIN;
    return (fx)scaled;
}

double fx_to_double(fx a) { return a / 65536.0; }

fx fx_mul(fx a, fx b) {
    return saturate(div_round((int64_t)a * b, 65536));
}

fx fx_div(fx a, fx b) {
    if (b == 0)
        return a > 0 ? INT32_MAX : a < 0 ? INT32_MIN : 0;
    return saturate(div_round((int64_t)a * 65536, b));
}
```
```c tests
#include <stdint.h>
int main(void) {
    fx a = fx_from_double(1.5), b = fx_from_double(-2.25);
    CHECK_INT(a, 98304);
    CHECK_DBL(fx_to_double(b), -2.25, 0);
    CHECK_DBL(fx_to_double(fx_mul(a, b)), -3.375, 0);
    CHECK_INT(fx_div(a, b), -43691);
    CHECK_INT(fx_mul(fx_from_double(200.0), fx_from_double(300.0)), INT32_MAX);
    CHECK_INT(fx_mul(fx_from_double(-200.0), fx_from_double(300.0)), INT32_MIN);
    CHECK_INT(fx_div(a, 0), INT32_MAX);
    CHECK_INT(fx_div(fx_from_double(-1), 0), INT32_MIN);
    CHECK_INT(fx_div(fx_from_double(1000.0), fx_from_double(0.01)), INT32_MAX);
    CHECK_INT(fx_mul(1, 32768), 1);
    CHECK_INT(fx_from_double(0.1), 6554);
    return CM_DONE();
}
```
- **L5–L9** Clamp a 64-bit result into the 32-bit range — saturation is the standard embedded answer to overflow (a motor controller should hit full scale, not wrap to full reverse).
- **L11–L16** Integer division rounded to nearest with ties away from zero. C's `/` truncates towards zero, so if the remainder is at least half the divisor, move the quotient one step further from zero in the direction of the true result's sign.
- **L18–L24** Convert from double by scaling and rounding, clamping out-of-range values before the cast (casting an out-of-range double to an integer is undefined behaviour). 0.1 can't be represented exactly: the nearest Q16.16 value is 6554/65536 ≈ 0.100006.
- **L26** Converting back is a division by 2¹⁶.
- **L28–L30** The product of two Q16.16 values carries 32 fraction bits, so divide by 2¹⁶, rounding. The 64-bit intermediate is essential: the starter's `a * b` in 32 bits overflowed for anything above about 1.0 × 1.0 (UBSan reports signed overflow), and its `>> 16` floors towards minus infinity instead of rounding.
- **L32–L36** Division pre-scales the dividend by 2¹⁶ (in 64 bits — the starter's `a << 16` overflowed), then divides with rounding. Division by zero saturates instead of trapping.
:::

## Module project: mini_printf

**Goal.** Implement the heart of `printf` yourself: `int mini_snprintf(char *buf, size_t size, const char *fmt, ...)` and the `va_list` version it's built on. Support:

- conversions `%d %i %u %x %X %c %s %f %%`, with the `l` length modifier for `long`;
- flags `-` (left-justify), `0` (zero padding) and `+` (always show a sign);
- a field width, given as a number or as `*` (taken from the arguments);
- a precision: minimum digits for integers, maximum characters for `%s`, digits after the point for `%f` (default 6), with correct rounding;
- C's `snprintf` contract: never write more than `size` bytes, always NUL-terminate when `size > 0`, and **return the length the full output would have had** (so callers can detect truncation).

Then compare it with the real `snprintf` on a table of test cases and report any mismatch.

:::answer Full solution with line-by-line explanation
```c
#include <math.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct { char *buf; size_t size, len; } Out;

static void put(Out *o, char c) {
    if (o->len + 1 < o->size) o->buf[o->len] = c;
    o->len++;
}

static void put_padded(Out *o, const char *s, size_t n, int width, int left, char pad) {
    int fill = width > (int)n ? width - (int)n : 0;
    if (!left && pad == '0' && n > 0 && (s[0] == '-' || s[0] == '+')) {
        put(o, *s++);
        n--;
    }
    if (!left) while (fill-- > 0) put(o, pad);
    for (size_t i = 0; i < n; i++) put(o, s[i]);
    if (left) while (fill-- > 0) put(o, ' ');
}

static size_t utoa_base(uint64_t v, unsigned base, int upper, char *tmp) {
    const char *digits = upper ? "0123456789ABCDEF" : "0123456789abcdef";
    char rev[24];
    size_t n = 0;
    do { rev[n++] = digits[v % base]; v /= base; } while (v);
    for (size_t i = 0; i < n; i++) tmp[i] = rev[n - 1 - i];
    return n;
}

static size_t format_int(char *tmp, int64_t v, int prec, int plus) {
    size_t n = 0;
    uint64_t mag = v < 0 ? (uint64_t)0 - (uint64_t)v : (uint64_t)v;
    char digits[24];
    size_t nd = prec == 0 && mag == 0 ? 0 : utoa_base(mag, 10, 0, digits);
    if (v < 0) tmp[n++] = '-';
    else if (plus) tmp[n++] = '+';
    for (int z = (int)nd; z < prec; z++) tmp[n++] = '0';
    memcpy(tmp + n, digits, nd);
    return n + nd;
}

static size_t format_fixed(char *tmp, double x, int prec) {
    size_t n = 0;
    if (x != x) { memcpy(tmp, "nan", 3); return 3; }
    if (signbit(x)) { tmp[n++] = '-'; x = -x; }
    uint64_t scale = 1;
    for (int i = 0; i < prec; i++) scale *= 10;
    if (isinf(x)) { memcpy(tmp + n, "inf", 3); return n + 3; }
    if ((long double)x * scale >= 1.8e19L) { memcpy(tmp + n, "#ovf", 4); return n + 4; }
    long double scaled = (long double)x * scale + 0.5L;
    uint64_t total = (uint64_t)scaled;
    if ((long double)total == scaled && (total & 1)) total--;
    uint64_t ip = total / scale, fp = total % scale;
    n += utoa_base(ip, 10, 0, tmp + n);
    if (prec > 0) {
        tmp[n++] = '.';
        for (int i = prec - 1; i >= 0; i--) { tmp[n + (size_t)i] = (char)('0' + fp % 10); fp /= 10; }
        n += (size_t)prec;
    }
    return n;
}

int mini_vsnprintf(char *buf, size_t size, const char *fmt, va_list ap) {
    Out o = {buf, size, 0};
    char tmp[96];
    for (const char *p = fmt; *p; p++) {
        if (*p != '%') { put(&o, *p); continue; }
        p++;
        int left = 0, plus = 0, width = 0, prec = -1, lng = 0;
        char pad = ' ';
        for (;; p++) {
            if (*p == '-') left = 1;
            else if (*p == '0') pad = '0';
            else if (*p == '+') plus = 1;
            else break;
        }
        if (*p == '*') { width = va_arg(ap, int); if (width < 0) { left = 1; width = -width; } p++; }
        else while (*p >= '0' && *p <= '9') width = width * 10 + (*p++ - '0');
        if (*p == '.') {
            p++;
            prec = 0;
            while (*p >= '0' && *p <= '9') prec = prec * 10 + (*p++ - '0');
        }
        while (*p == 'l') { lng++; p++; }
        size_t n;
        switch (*p) {
        case 'd': case 'i': {
            int64_t v = lng ? (int64_t)va_arg(ap, long) : va_arg(ap, int);
            n = format_int(tmp, v, prec, plus);
            put_padded(&o, tmp, n, width, left, prec >= 0 ? ' ' : pad);
            break;
        }
        case 'u': case 'x': case 'X': {
            uint64_t v = lng ? (uint64_t)va_arg(ap, unsigned long) : va_arg(ap, unsigned);
            n = utoa_base(v, *p == 'u' ? 10 : 16, *p == 'X', tmp);
            put_padded(&o, tmp, n, width, left, pad);
            break;
        }
        case 'c':
            tmp[0] = (char)va_arg(ap, int);
            put_padded(&o, tmp, 1, width, left, ' ');
            break;
        case 's': {
            const char *s = va_arg(ap, const char *);
            if (!s) s = "(null)";
            size_t len = strlen(s);
            if (prec >= 0 && (size_t)prec < len) len = (size_t)prec;
            put_padded(&o, s, len, width, left, ' ');
            break;
        }
        case 'f':
            n = format_fixed(tmp, va_arg(ap, double), prec < 0 ? 6 : prec > 9 ? 9 : prec);
            put_padded(&o, tmp, n, width, left, pad);
            break;
        case '%':
            put(&o, '%');
            break;
        default:
            put(&o, '%');
            if (*p) put(&o, *p); else p--;
        }
    }
    if (size > 0) buf[o.len < size ? o.len : size - 1] = '\0';
    return (int)o.len;
}

int mini_snprintf(char *buf, size_t size, const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    int n = mini_vsnprintf(buf, size, fmt, ap);
    va_end(ap);
    return n;
}

#define CASE(...) do {                                                        \
        char a[64], b[64];                                                    \
        int ra = mini_snprintf(a, sizeof a, __VA_ARGS__);                     \
        int rb = snprintf(b, sizeof b, __VA_ARGS__);                          \
        int same = ra == rb && strcmp(a, b) == 0;                             \
        total++; ok += same;                                                  \
        printf("%-24s -> [%s]%s\n", #__VA_ARGS__, a, same ? "" : "  MISMATCH"); \
    } while (0)

int main(void) {
    int total = 0, ok = 0;
    CASE("%d|%i|%d", 42, -17, 0);
    CASE("[%5d] [%-5d] [%05d]", 42, 42, -42);
    CASE("%+d %.3d %ld", 7, 5, -1234567890123L);
    CASE("%u %x %X %lx", 4000000000u, 255u, 48879u, 0xdeadbeefUL);
    CASE("[%c][%3c][%-3c]", 'A', 'B', 'C');
    CASE("[%s] [%8s] [%-8s] [%.3s]", "hi", "right", "left", "truncate");
    CASE("%f %.2f %.0f", 3.14159, -2.675, 2.5);
    CASE("[%10.3f] [%-8.1f] [%08.2f]", 3.14159, 2.25, -1.5);
    CASE("%*d|%-*d|", 6, 99, 4, 7);
    CASE("100%% done, %s", "ok");
    char tiny[8];
    int r = mini_snprintf(tiny, sizeof tiny, "%s", "overflowing");
    printf("truncation: [%s], returned %d (needed %d)\n", tiny, r, (int)strlen("overflowing"));
    printf("%d/%d cases match the C library's snprintf\n", ok, total);
    return ok == total ? 0 : 1;
}
```
- **L7–L12** The output sink. `put` writes a character only while there is room (keeping one byte for the terminator), but **always** counts it. That single rule gives `snprintf`'s contract: a truncated buffer, plus a return value equal to the full length.
- **L14–L23** Padding to a field width. Zero padding goes **after** the sign (`-0042`, not `00-42`), so the sign is emitted first; left-justified fields pad on the right with spaces.
- **L25–L32** Convert an unsigned 64-bit value to digits in base 10 or 16: produce digits least-significant first, then reverse them. The `do … while` makes 0 print as `"0"`.
- **L34–L44** Signed integers. The magnitude is computed in unsigned arithmetic (`0 − (uint64_t)v`), so even the most negative value is safe — `-v` would overflow. A precision sets the minimum number of digits (`%.3d` of 5 is `005`), and precision 0 with the value 0 prints no digits at all, as the C standard specifies.
- **L46–L65** Fixed-point formatting of a double. Scale by 10^prec, add 0.5 and truncate to round to nearest; if the value was **exactly** halfway (the sum is an integer), round to even instead — which is what glibc does (`%.0f` of 2.5 is `2`, `%.1f` of 2.25 is `2.2`). `long double` gives extra precision during scaling. Then split into integer and fractional parts and print the fraction with leading zeros. Values beyond what a 64-bit integer can hold after scaling print `#ovf` — a limitation of this simple approach; real implementations use multi-precision arithmetic.
- **L67–L69** The `va_list` version does all the work; `tmp` holds one formatted field.
- **L70–L72** Copy ordinary characters; a `%` starts a conversion specification.
- **L73–L80** Parse the flags, in any order.
- **L81–L82** The width: either digits, or `*` meaning "take an `int` from the arguments" — a negative value there means left-justify.
- **L83–L87** An optional precision after `.`.
- **L88** Count `l` length modifiers (one is enough to mean `long`).
- **L91–L96** `%d` / `%i`: fetch an `int` or a `long` (`short` and `char` arguments arrive promoted to `int`). When a precision is given, the `0` flag is ignored — another rule from the standard.
- **L97–L102** Unsigned decimal and hexadecimal.
- **L103–L106** `%c` fetches an `int` (promotion again) and prints one character.
- **L107–L114** `%s`: a precision limits how many characters are printed (`%.3s`). Printing `(null)` for a NULL pointer matches glibc, but it's undefined behaviour in standard C — never rely on it.
- **L115–L118** `%f` with a default precision of 6, capped at 9 so that the scale fits in 64 bits.
- **L119–L125** `%%` prints a percent sign. An unknown conversion is printed literally; a `%` at the very end of the format string is handled without reading past the terminator.
- **L127–L128** Terminate inside the buffer — at the end of the text, or at the last byte if it was truncated — and return the full length.
- **L131–L137** The variadic front end packages its arguments into a `va_list`, exactly as the real `snprintf` calls `vsnprintf`.
- **L139–L146** The test macro formats the same arguments with both implementations and compares both the text and the return value. `#__VA_ARGS__` turns the arguments into a string for the report.
- **L148–L165** The test table covers each conversion, flag, width and precision, `*` widths, `%%`, rounding (including the classic `-2.675` that prints `-2.67` because 2.675 isn't exactly representable in binary) and truncation into an 8-byte buffer.

Output:

```text
"%d|%i|%d", 42, -17, 0   -> [42|-17|0]
"[%5d] [%-5d] [%05d]", 42, 42, -42 -> [[   42] [42   ] [-0042]]
"%+d %.3d %ld", 7, 5, -1234567890123L -> [+7 005 -1234567890123]
"%u %x %X %lx", 4000000000u, 255u, 48879u, 0xdeadbeefUL -> [4000000000 ff BEEF deadbeef]
"[%c][%3c][%-3c]", 'A', 'B', 'C' -> [[A][  B][C  ]]
"[%s] [%8s] [%-8s] [%.3s]", "hi", "right", "left", "truncate" -> [[hi] [   right] [left    ] [tru]]
"%f %.2f %.0f", 3.14159, -2.675, 2.5 -> [3.141590 -2.67 2]
"[%10.3f] [%-8.1f] [%08.2f]", 3.14159, 2.25, -1.5 -> [[     3.142] [2.2     ] [-0001.50]]
"%*d|%-*d|", 6, 99, 4, 7 -> [    99|7   |]
"100%% done, %s", "ok"   -> [100% done, ok]
truncation: [overflo], returned 11 (needed 11)
10/10 cases match the C library's snprintf
```
:::
