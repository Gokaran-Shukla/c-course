---
title: Operators, Expressions and Bit Manipulation
part: Part I · Foundations
focus: ★★★ Core
time: 8 h
summary: Arithmetic with integer division and remainder; comparison and logical operators with short-circuit evaluation; bitwise operators, shifts and masks; assignment, increment and side effects; precedence and associativity; evaluation order and the undefined behaviour of unsequenced modifications. Project: a bit-packing toolkit for dates and RGB565 colours.
---

An **expression** computes a value: `a + b * 2`, `x > 0 && y > 0`, `flags & MASK`. C has about 45 operators. Most behave as you'd expect, but a few (integer division, shifts, `++`, precedence surprises) are where real bugs live. This module also teaches **bit manipulation**, the core skill of systems and embedded programming.

## 3.1 Arithmetic: +, −, *, /, %

| Operator | Meaning | Notes |
|---|---|---|
| `a + b`, `a - b`, `a * b` | sum, difference, product | overflow rules from Module 02 apply |
| `a / b` | quotient | **integer operands → integer division, truncated toward zero** |
| `a % b` | remainder | integers only. The result has the **sign of `a`**, and `(a/b)*b + a%b == a` |
| `-a`, `+a` | negation, unary plus | |

```c
#include <stdio.h>

int main(void) {
    printf(" 7 / 2 = %d    7 %% 3 = %d\n", 7 / 2, 7 % 3);
    printf("-7 / 2 = %d   -7 %% 3 = %d   (truncation toward zero)\n", -7 / 2, -7 % 3);
    printf(" 7 / 2.0 = %.2f (one double operand → floating division)\n", 7 / 2.0);
    int seconds = 3725;
    printf("%d s = %d h %d min %d s\n", seconds, seconds / 3600, seconds % 3600 / 60, seconds % 60);
    int n = 12345;
    printf("last digit of %d is %d, remaining %d\n", n, n % 10, n / 10);
    printf("is %d even? %s\n", n, n % 2 == 0 ? "yes" : "no");
    return 0;
}
```

:::warn Division by zero
`x / 0` and `x % 0` with integers are **undefined behaviour**: on x86 they usually kill the program with `SIGFPE` ("Floating point exception", despite the name). `INT_MIN / -1` overflows and is UB as well. Check the divisor first.
:::

:::quiz single
What are `-17 / 5` and `-17 % 5` in C?
- [ ] −4 and 3
- [x] −3 and −2
- [ ] −3 and 2
- [ ] −4 and −3
> C truncates toward zero: −17 / 5 = −3.4 → −3. The remainder satisfies (−3)·5 + r = −17, so r = −2. Python's `//` would give −4 and 3.
:::

:::quiz multi
Which expressions evaluate to exactly 2?
- [x] `5 / 2`
- [ ] `5 / 2.0`
- [x] `-5 / -2`
- [x] `17 % 5`
- [ ] `2 / 5 * 5`
> `2 / 5` is 0, so `2 / 5 * 5` is 0. Always look at the operand types before reading a division.
:::

:::exercise Floor division and modulo
Mathematics (and Python) defines `floor(a / b)` and a modulo that always has the sign of `b`. Write `int floor_div(int a, int b)` and `int floor_mod(int a, int b)` with those semantics, built from C's truncating `/` and `%`. For example `floor_div(-7, 2) == -4` and `floor_mod(-7, 2) == 1`. Assume `b != 0`, and that the result does not overflow.
```c starter
int floor_div(int a, int b) {
    return a / b;
}

int floor_mod(int a, int b) {
    return a % b;
}
```
```c solution
int floor_div(int a, int b) {
    int q = a / b;
    if ((a % b != 0) && ((a < 0) != (b < 0)))
        q = q - 1;
    return q;
}

int floor_mod(int a, int b) {
    int r = a % b;
    if (r != 0 && ((r < 0) != (b < 0)))
        r = r + b;
    return r;
}
```
```c tests
int main(void) {
    CHECK_INT(floor_div(7, 2), 3);     CHECK_INT(floor_mod(7, 2), 1);
    CHECK_INT(floor_div(-7, 2), -4);   CHECK_INT(floor_mod(-7, 2), 1);
    CHECK_INT(floor_div(7, -2), -4);   CHECK_INT(floor_mod(7, -2), -1);
    CHECK_INT(floor_div(-7, -2), 3);   CHECK_INT(floor_mod(-7, -2), -1);
    CHECK_INT(floor_div(-6, 3), -2);   CHECK_INT(floor_mod(-6, 3), 0);
    CHECK_INT(floor_div(0, 5), 0);     CHECK_INT(floor_mod(0, 5), 0);
    return CM_DONE();
}
```
- **L2** Start from C's truncated quotient.
- **L3–L4** Truncation and floor differ only when the division is **inexact** (non-zero remainder) **and** the true quotient is negative (the operands have opposite signs). Then truncation rounded *up* toward zero, so subtract 1. `(a < 0) != (b < 0)` is a compact "signs differ" test.
- **L5** Return the floored quotient.
- **L9** C's remainder has the sign of `a`.
- **L10–L11** If it is non-zero and its sign differs from `b`'s, shift it into the right range by adding `b`. This keeps the identity `floor_div(a,b) * b + floor_mod(a,b) == a`.
- **L12** Return it. `floor_mod` is what you need for wrap-around indexing, such as `(i - 1)` modulo the length of a circular buffer.
:::

## 3.2 Comparison, logic and short-circuit evaluation

Comparisons (`==`, `!=`, `<`, `<=`, `>`, `>=`) produce the `int` **1** or **0**. Logical operators treat **0 as false and anything else as true**:

- `a && b`: 1 if both are true. **If `a` is false, `b` is not evaluated.**
- `a || b`: 1 if either is true. **If `a` is true, `b` is not evaluated.**
- `!a`: 1 if `a` is 0, else 0. (`!!x` normalises any value to 0 or 1.)

Short-circuiting is a feature: it lets the left operand guard the right one.

```c
#include <stdio.h>

static int calls = 0;
static int expensive_check(int x) {
    calls++;
    return x > 100;
}

int main(void) {
    int n = 0, total = 50;
    if (n != 0 && total / n > 3)               /* the guard prevents a division by zero */
        printf("average above 3\n");
    else
        printf("no items (or average <= 3)\n");
    int ok = 1 || expensive_check(500);        /* right side never runs */
    printf("ok=%d, expensive_check ran %d times\n", ok, calls);
    printf("!0=%d !7=%d !!7=%d  (3 < 5)=%d  (3 > 5)=%d\n", !0, !7, !!7, 3 < 5, 3 > 5);
    return 0;
}
```

:::figure Short-circuit evaluation of `p != NULL && p->count > 0`: the second test only runs if the first one passed
<svg class="dg" viewBox="0 0 640 170" width="640" role="img">
<defs><marker id="ah31" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fM"/></marker></defs>
<rect class="boxa" x="10" y="55" width="150" height="44" rx="8"/><text x="85" y="82" text-anchor="middle" class="mono">p != NULL ?</text>
<line class="ln2" x1="160" y1="77" x2="236" y2="77" marker-end="url(#ah31)"/><text x="198" y="70" text-anchor="middle" class="sm t-good">true</text>
<rect class="boxa" x="240" y="55" width="170" height="44" rx="8"/><text x="325" y="82" text-anchor="middle" class="mono">p->count > 0 ?</text>
<line class="ln2" x1="410" y1="77" x2="486" y2="45" marker-end="url(#ah31)"/><text x="440" y="50" class="sm t-good">true</text>
<rect class="boxg" x="490" y="22" width="130" height="40" rx="8"/><text x="555" y="47" text-anchor="middle" class="b">result 1</text>
<line class="ln2" x1="410" y1="85" x2="486" y2="112" marker-end="url(#ah31)"/><text x="440" y="118" class="sm t-bad">false</text>
<rect class="boxr" x="490" y="94" width="130" height="40" rx="8"/><text x="555" y="119" text-anchor="middle" class="b">result 0</text>
<path class="ln2" d="M85,99 C85,150 400,150 486,122" marker-end="url(#ah31)"/><text x="200" y="152" class="sm t-bad">false: skip the right side (no NULL dereference!)</text>
</svg>
:::

:::quiz single
`int i = 0; int r = (i > 0) && (10 / i > 1);` What happens?
- [ ] Division by zero, undefined behaviour
- [x] `r` is 0, and the division is never evaluated
- [ ] `r` is 1
- [ ] Compile error
> `i > 0` is false, so `&&` short-circuits and never evaluates `10 / i`.
:::

:::quiz multi
Which expressions evaluate to 1?
- [x] `!!42`
- [x] `5 > 3 && 2 > 1`
- [ ] `0 || (3 == 4)`
- [x] `(1 < 2) + (2 < 3) == 2`
- [ ] `!(7 != 0)`
> Comparisons yield 0 or 1, so you can add them: (1) + (1) == 2 is true.
:::

:::exercise Leap years
Write `int is_leap(int year)`: in the Gregorian calendar a year is a leap year if it is divisible by 4, **except** century years, which must be divisible by 400. (2000 was a leap year, 1900 was not.) Use one expression with `&&` and `||`.
```c starter
int is_leap(int year) {
    return year % 4 == 0;
}
```
```c solution
int is_leap(int year) {
    return (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
}
```
```c tests
int main(void) {
    CHECK_INT(is_leap(2024), 1);
    CHECK_INT(is_leap(2023), 0);
    CHECK_INT(is_leap(1900), 0);
    CHECK_INT(is_leap(2000), 1);
    CHECK_INT(is_leap(2100), 0);
    CHECK_INT(is_leap(2400), 1);
    return CM_DONE();
}
```
- **L2** Read the rule aloud: "divisible by 4 and not a century, *or* divisible by 400". The parentheses make the grouping explicit (`&&` binds tighter than `||` anyway, but spelling it out costs nothing). Short-circuiting means that for 2000, `year % 400 == 0` is only evaluated after the left side failed. The expression's value (0 or 1) is returned directly.
:::

## 3.3 Bitwise operators, shifts and masks

Bitwise operators work on each bit independently:

| Operator | Name | Bit rule | Typical use |
|---|---|---|---|
| `a & b` | AND | 1 if both are 1 | **test** or **clear** bits (masking) |
| `a \| b` | OR | 1 if either is 1 | **set** bits |
| `a ^ b` | XOR | 1 if they differ | **toggle** bits |
| `~a` | NOT | invert every bit | build "all except" masks |
| `a << n` | left shift | move bits up, fill with 0 | multiply by 2ⁿ, build masks `1u << n` |
| `a >> n` | right shift | move bits down | divide by 2ⁿ, extract fields |

Experiment: choose an operator and change the operands:

:::widget bitops a=182 b=108 op=&
:::

The four idioms to know by heart (for bit `n` of an unsigned `x`):

```c
#include <stdio.h>

static void show(const char *label, unsigned x) {
    printf("%-22s", label);
    for (int i = 7; i >= 0; i--)
        putchar((x >> i) & 1u ? '1' : '0');
    printf("  (%u)\n", x);
}

int main(void) {
    unsigned x = 0x52;                          /* 0101 0010 */
    show("x", x);
    show("set bit 0:  x | 1u<<0", x | (1u << 0));
    show("clear bit 4: x & ~(1u<<4)", x & ~(1u << 4));
    show("toggle bit 7: x ^ 1u<<7", x ^ (1u << 7));
    printf("test bit 6: (x >> 6) & 1 = %u\n", (x >> 6) & 1u);
    show("low nibble: x & 0xF", x & 0xFu);
    show("high nibble: x >> 4", x >> 4);
    return 0;
}
```

:::warn Shift rules
- Shifting by a negative amount, or by **≥ the width of the type** (`1u << 32` for a 32-bit `unsigned`), is undefined behaviour.
- Left-shifting a 1 into or past the sign bit of a **signed** int is UB: write `1u << 31`, not `1 << 31`.
- Right-shifting a **negative** signed value is implementation-defined (arithmetic shift on all mainstream compilers: `-8 >> 1 == -4`). **Do bit manipulation on unsigned types.**
:::

:::quiz single
Which expression clears bit 3 of `unsigned x` and leaves the others unchanged?
- [ ] `x | (1u << 3)`
- [x] `x & ~(1u << 3)`
- [ ] `x ^ (1u << 3)`
- [ ] `x & (1u << 3)`
> `~(1u << 3)` is all ones except bit 3, and AND with it forces bit 3 to 0. Choice 1 sets the bit, choice 3 toggles it, and choice 4 *extracts* it.
:::

:::quiz multi
For `unsigned x = 0xF0` (1111 0000), which statements are true?
- [x] `x >> 4 == 0x0F`
- [x] `(x & 0x10) != 0`
- [ ] `(x | 0x0F) == 0xF0`
- [x] `(x ^ 0xFF) == 0x0F`
- [ ] `~x == 0x0F` for a 32-bit `unsigned`
> `~x` flips all 32 bits, giving `0xFFFFFF0F`. Mask it with `& 0xFF` if you only care about the low byte.
:::

:::exercise Rotate left
CPUs have rotate instructions, and hash functions and cryptography use them constantly. Write `uint32_t rotl32(uint32_t x, unsigned k)` that rotates `x` left by `k` bits: bits shifted out at the top re-enter at the bottom. `k` can be any value, so rotate by `k % 32`. Avoid undefined behaviour when the rotation is 0 (shifting a 32-bit value by 32 is UB).
```c starter
#include <stdint.h>

uint32_t rotl32(uint32_t x, unsigned k) {
    return x << k;
}
```
```c solution
#include <stdint.h>

uint32_t rotl32(uint32_t x, unsigned k) {
    k %= 32u;
    if (k == 0)
        return x;
    return (x << k) | (x >> (32u - k));
}
```
```c tests
#include <stdint.h>
int main(void) {
    CHECK_UINT(rotl32(0x80000001u, 1), 0x00000003u);
    CHECK_UINT(rotl32(0x12345678u, 8), 0x34567812u);
    CHECK_UINT(rotl32(0x12345678u, 0), 0x12345678u);
    CHECK_UINT(rotl32(0x12345678u, 32), 0x12345678u);
    CHECK_UINT(rotl32(0x12345678u, 36), 0x23456781u);
    CHECK_UINT(rotl32(1u, 31), 0x80000000u);
    return CM_DONE();
}
```
- **L1** `uint32_t` guarantees exactly 32 bits, so the rotation width is fixed.
- **L4** Reduce the count: rotating by 32 is a full turn. `%=` is compound assignment (§3.4).
- **L5–L6** A rotation by 0 returns `x` unchanged. Without this check, the next line would compute `x >> 32`, which is undefined behaviour.
- **L7** The bits that leave on the left (`x << k` drops them) come back on the right via `x >> (32 - k)`, which moves the top `k` bits to the bottom. OR combines the two halves. Optimising compilers recognise this pattern and emit a single `rol` instruction.
:::

## 3.4 Assignment, increment and side effects

Assignment is an *expression*: `a = b` stores the value and evaluates to the stored value, so `a = b = 0` works (right to left). **Compound assignment** `x += 3`, `x *= 2`, `x <<= 1`, `x &= mask` and so on means `x = x op (value)`, with `x` evaluated once.

`++x` (pre-increment) adds 1 and evaluates to the **new** value. `x++` (post-increment) adds 1 and evaluates to the **old** value.

:::mem Pre- vs post-increment
```c
int main(void) {
    int x = 5;
    int a = x++;
    int b = ++x;
    x += 10;
    return 0;
}
```
@ 2 | x starts at 5
stack main
  x : int = 5 *
  a : int = ?
  b : int = ?
@ 3 | x++ evaluates to the OLD value (5), which goes into a; then x becomes 6
stack main
  x : int = 6 *
  a : int = 5 *
  b : int = ?
@ 4 | ++x increments first (x = 7) and evaluates to the NEW value, so b = 7
stack main
  x : int = 7 *
  a : int = 5
  b : int = 7 *
@ 5 | compound assignment: x = x + 10
stack main
  x : int = 17 *
  a : int = 5
  b : int = 7
:::

A **side effect** is a change of state (modifying a variable, doing I/O) that happens while an expression is evaluated. C only orders side effects at **sequence points**: the end of a full expression (`;`), `&&`, `||`, `?:`, the comma operator, and a function call (after its arguments are evaluated). **Modifying a variable twice, or modifying and reading it, without a sequence point in between is undefined behaviour.**

```c warn
#include <stdio.h>

int main(void) {
    int i = 1;
    i = i++ + ++i;            /* undefined behaviour: i modified twice, unsequenced */
    printf("i = %d (meaningless: any value, or anything else, is allowed)\n", i);
    int a[3] = {0, 0, 0};
    int k = 0;
    a[k] = k++;               /* also undefined: k read and modified without sequencing */
    printf("a = {%d, %d, %d}\n", a[0], a[1], a[2]);
    return 0;
}
```

:::tip Rule of thumb
Use `++` and `--` as **stand-alone statements** (`i++;`) or in the increment part of a `for` loop. If a variable is modified in an expression, don't mention it anywhere else in that expression.
:::

:::quiz single
After `int x = 3; int y = x++ * 2;`, what are `x` and `y`?
- [ ] x = 3, y = 8
- [x] x = 4, y = 6
- [ ] x = 4, y = 8
- [ ] Undefined behaviour
> `x++` yields the old value 3, so y = 6, and x becomes 4. This is well defined: `x` is modified only once and not read anywhere else in the expression.
:::

:::quiz multi
Which statements contain undefined behaviour?
- [x] `i = i++;`
- [ ] `i = i + 1;`
- [x] `a[i] = i++;`
- [ ] `if (i++ > 0 && i < 10)` (`&&` is a sequence point)
- [x] `printf("%d %d", i++, i++);`
> Function arguments are not sequenced relative to each other, so two `i++` in one call is UB. `&&` *does* sequence its left and right operands.
:::

:::exercise Count the set bits
Write `int popcount32(uint32_t x)` that returns the number of 1 bits in `x`. Use Kernighan's trick: `x &= x - 1` clears the **lowest** set bit, so the loop runs once per set bit. Hint: `while (x != 0) { ... }` repeats while the condition holds (Module 04 covers loops).
```c starter
#include <stdint.h>

int popcount32(uint32_t x) {
    return 0;
}
```
```c solution
#include <stdint.h>

int popcount32(uint32_t x) {
    int count = 0;
    while (x != 0) {
        x &= x - 1u;
        count++;
    }
    return count;
}
```
```c tests
#include <stdint.h>
int main(void) {
    CHECK_INT(popcount32(0), 0);
    CHECK_INT(popcount32(1), 1);
    CHECK_INT(popcount32(0xFFu), 8);
    CHECK_INT(popcount32(0xF0F0F0F0u), 16);
    CHECK_INT(popcount32(0xFFFFFFFFu), 32);
    CHECK_INT(popcount32(0x80000000u), 1);
    return CM_DONE();
}
```
- **L4** The counter starts at 0.
- **L5** Loop while any bit is still set.
- **L6** Why `x & (x − 1)` clears the lowest 1 bit: subtracting 1 flips that bit to 0 and turns all the 0 bits below it into 1s (for example `10100` − 1 = `10011`). AND-ing with the original keeps the higher bits and zeroes everything from the lowest 1 downwards (`10100 & 10011 = 10000`). The `u` suffix keeps the arithmetic unsigned. When `x` is 0 we never get here, so `0 - 1` never happens.
- **L7** One bit removed, one counted. The loop runs exactly popcount(x) times, which is faster than testing all 32 positions. (GCC also offers `__builtin_popcount`, which compiles to a single `popcnt` instruction on modern CPUs.)
:::

## 3.5 Precedence, associativity and the conditional operator

Precedence decides how an expression without parentheses is grouped. The levels you need, from tightest to loosest:

| Level | Operators | Associativity |
|---|---|---|
| 1 | `()` `[]` `->` `.` postfix `++ --` | left |
| 2 | prefix `++ --`, unary `+ - ! ~`, `*` (deref), `&` (address), `sizeof`, casts | **right** |
| 3 | `* / %` | left |
| 4 | `+ -` | left |
| 5 | `<< >>` | left |
| 6 | `< <= > >=` | left |
| 7 | `== !=` | left |
| 8–10 | `&` then `^` then `\|` | left |
| 11–12 | `&&` then `\|\|` | left |
| 13 | `?:` | **right** |
| 14 | `= += -= …` | **right** |
| 15 | `,` | left |

:::figure How the compiler groups `a + b * c > d && !e`: multiplication binds tightest, `&&` loosest
<svg class="dg" viewBox="0 0 520 250" width="520" role="img">
<g class="ln2"><line x1="260" y1="42" x2="150" y2="88"/><line x1="260" y1="42" x2="380" y2="88"/><line x1="150" y1="110" x2="90" y2="148"/><line x1="150" y1="110" x2="220" y2="148"/><line x1="90" y1="170" x2="40" y2="208"/><line x1="90" y1="170" x2="140" y2="208"/><line x1="380" y1="110" x2="380" y2="148"/><line x1="140" y1="230" x2="110" y2="238"/></g>
<circle cx="260" cy="30" r="20" class="boxr"/><text x="260" y="35" text-anchor="middle" class="mono b">&amp;&amp;</text>
<circle cx="150" cy="98" r="20" class="boxw"/><text x="150" y="103" text-anchor="middle" class="mono b">&gt;</text>
<circle cx="380" cy="98" r="20" class="boxw"/><text x="380" y="103" text-anchor="middle" class="mono b">!</text>
<circle cx="90" cy="160" r="20" class="boxa"/><text x="90" y="165" text-anchor="middle" class="mono b">+</text>
<rect x="200" y="148" width="40" height="26" rx="5" class="box"/><text x="220" y="166" text-anchor="middle" class="mono">d</text>
<rect x="360" y="148" width="40" height="26" rx="5" class="box"/><text x="380" y="166" text-anchor="middle" class="mono">e</text>
<rect x="20" y="208" width="40" height="26" rx="5" class="box"/><text x="40" y="226" text-anchor="middle" class="mono">a</text>
<circle cx="140" cy="220" r="20" class="boxg"/><text x="140" y="225" text-anchor="middle" class="mono b">*</text>
<text x="200" y="226" class="mono sm t-mut">(b, c)</text>
<text x="420" y="30" class="sm t-mut">evaluated last</text><text x="190" y="246" class="sm t-mut">evaluated first</text>
</svg>
:::

The classic precedence traps:

```c warn
#include <stdio.h>

int main(void) {
    unsigned flags = 6;                  /* 0110 */
    if (flags & 1 == 0)                  /* parsed as flags & (1 == 0) → flags & 0 → 0 */
        printf("even (never printed!)\n");
    if ((flags & 1) == 0)                /* what was meant */
        printf("flags is even\n");
    int shifted = 1 << 2 + 1;            /* + binds tighter: 1 << 3 = 8, not (1 << 2) + 1 = 5 */
    printf("1 << 2 + 1 = %d\n", shifted);
    int a = 5, b = 9;
    int max = a > b ? a : b;             /* conditional operator: cond ? if_true : if_false */
    printf("max = %d\n", max);
    return 0;
}
```

**When in doubt, add parentheses.** In particular, always parenthesise mixtures of bitwise operators with comparisons or arithmetic.

:::quiz single
How does C parse `x = y == z;`?
- [ ] `(x = y) == z`
- [x] `x = (y == z)`, so `x` becomes 0 or 1
- [ ] It is a syntax error
- [ ] `x = y; x == z;`
> `==` has higher precedence than `=`, so the comparison happens first and its 0/1 result is assigned.
:::

:::quiz multi
Which expressions need parentheses to mean what their author probably intended?
- [x] `if (mask & FLAG != 0)`, meant to test a flag
- [x] `int y = x << 1 + 1;`, meant to double `x` and then add 1
- [ ] `int z = a * b + c;`, meant to multiply and then add
- [x] `if (a < b < c)`, meant to test whether b lies between a and c
> `a < b < c` parses as `(a < b) < c`, comparing 0 or 1 with `c`. Write `a < b && b < c`.
:::

:::exercise Absolute difference without overflow
Write `unsigned abs_diff(int a, int b)` that returns |a − b| as an `unsigned`. The trap: `a - b` can overflow `int` (for example `INT_MAX - INT_MIN`), which is UB. The true difference always fits in an `unsigned` (at most 2³² − 1). Use the conditional operator and do the subtraction in unsigned arithmetic.
```c starter
unsigned abs_diff(int a, int b) {
    int d = a - b;
    return d < 0 ? -d : d;
}
```
```c solution
unsigned abs_diff(int a, int b) {
    return a > b ? (unsigned)a - (unsigned)b
                 : (unsigned)b - (unsigned)a;
}
```
```c tests
#include <limits.h>
int main(void) {
    CHECK_UINT(abs_diff(10, 3), 7u);
    CHECK_UINT(abs_diff(3, 10), 7u);
    CHECK_UINT(abs_diff(-5, 5), 10u);
    CHECK_UINT(abs_diff(INT_MAX, INT_MIN), 4294967295u);
    CHECK_UINT(abs_diff(INT_MIN, INT_MAX), 4294967295u);
    CHECK_UINT(abs_diff(7, 7), 0u);
    return CM_DONE();
}
```
- **L2–L3** Choose the order so that the result is non-negative: subtract the smaller from the larger. Converting each operand to `unsigned` maps it to its value modulo 2³². The unsigned subtraction is also modulo 2³², and because the true difference lies in 0…2³² − 1, the modular result **is** the true difference. Example: `(unsigned)INT_MAX - (unsigned)INT_MIN = 2147483647 − 2147483648 (mod 2³²) = 4294967295`. No signed arithmetic, so no UB.
:::

## Module project: a bit-packing toolkit

**Goal.** Real file formats squeeze data into bits. Build a small library and demo program that:

1. **Packs a date into 16 bits** in the FAT file-system format: bits 15–9 = year − 1980 (0–127), bits 8–5 = month (1–12), bits 4–0 = day (1–31). It also unpacks and validates.
2. **Converts colours** between 24-bit RGB888 (`0xRRGGBB`) and 16-bit **RGB565** (5 bits red, 6 green, 5 blue), as used by small LCD displays. When expanding back to 8 bits, it replicates the high bits so that white stays white.
3. **Blends two RGB888 colours** with an integer alpha 0–255 (no floating point), and prints a gradient table.

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <stdint.h>

static uint16_t pack_date(int year, int month, int day) {
    return (uint16_t)(((unsigned)(year - 1980) & 0x7Fu) << 9 |
                      ((unsigned)month & 0x0Fu) << 5 |
                      ((unsigned)day & 0x1Fu));
}

static void unpack_date(uint16_t d, int *year, int *month, int *day) {
    *year = (d >> 9) + 1980;
    *month = (d >> 5) & 0x0F;
    *day = d & 0x1F;
}

static int valid_date(int y, int m, int d) {
    static const int mdays[] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
    if (y < 1980 || y > 2107 || m < 1 || m > 12 || d < 1)
        return 0;
    int leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    int max = mdays[m - 1] + (m == 2 && leap);
    return d <= max;
}

static uint16_t rgb888_to_565(uint32_t rgb) {
    unsigned r = (rgb >> 16) & 0xFFu, g = (rgb >> 8) & 0xFFu, b = rgb & 0xFFu;
    return (uint16_t)((r >> 3) << 11 | (g >> 2) << 5 | (b >> 3));
}

static uint32_t rgb565_to_888(uint16_t c) {
    unsigned r5 = (c >> 11) & 0x1Fu, g6 = (c >> 5) & 0x3Fu, b5 = c & 0x1Fu;
    unsigned r = (r5 << 3) | (r5 >> 2);
    unsigned g = (g6 << 2) | (g6 >> 4);
    unsigned b = (b5 << 3) | (b5 >> 2);
    return (uint32_t)(r << 16 | g << 8 | b);
}

static uint32_t blend(uint32_t c1, uint32_t c2, unsigned alpha) {
    uint32_t out = 0;
    for (int shift = 16; shift >= 0; shift -= 8) {
        unsigned a = (c1 >> shift) & 0xFFu, b = (c2 >> shift) & 0xFFu;
        unsigned mixed = (a * (255u - alpha) + b * alpha + 127u) / 255u;
        out |= (uint32_t)mixed << shift;
    }
    return out;
}

int main(void) {
    int dates[][3] = {{1980, 1, 1}, {2024, 2, 29}, {2023, 2, 29}, {2107, 12, 31}, {1999, 13, 1}};
    for (size_t i = 0; i < sizeof dates / sizeof dates[0]; i++) {
        int y = dates[i][0], m = dates[i][1], d = dates[i][2];
        if (!valid_date(y, m, d)) {
            printf("%04d-%02d-%02d  invalid\n", y, m, d);
            continue;
        }
        uint16_t packed = pack_date(y, m, d);
        int y2, m2, d2;
        unpack_date(packed, &y2, &m2, &d2);
        printf("%04d-%02d-%02d  -> 0x%04X -> %04d-%02d-%02d\n", y, m, d, packed, y2, m2, d2);
    }
    uint32_t colours[] = {0xFFFFFF, 0x000000, 0xFF8000, 0x3366CC, 0x123456};
    printf("\nRGB888   -> RGB565 -> RGB888 (round trip)\n");
    for (size_t i = 0; i < sizeof colours / sizeof colours[0]; i++) {
        uint16_t c565 = rgb888_to_565(colours[i]);
        printf("#%06X  -> 0x%04X -> #%06X\n", (unsigned)colours[i], c565, (unsigned)rgb565_to_888(c565));
    }
    printf("\nGradient #FF0000 -> #0000FF\n");
    for (unsigned alpha = 0; alpha <= 255; alpha += 51)
        printf("alpha %3u: #%06X\n", alpha, (unsigned)blend(0xFF0000, 0x0000FF, alpha));
    return 0;
}
```
- **L4–L8** `pack_date` masks each field to its width (7, 4 and 5 bits) so that out-of-range input cannot corrupt neighbouring fields, shifts it into position (year at bit 9, month at bit 5, day at bit 0) and ORs the three together. The arithmetic is done in `unsigned`, then narrowed to `uint16_t` with an explicit cast.
- **L10–L14** `unpack_date` reverses the process: shift each field down to bit 0 and mask away the higher bits. The results are returned through **pointer parameters** (Module 07), since a function can only return one value.
- **L16–L23** `valid_date` checks the representable year range (1980 + 0…127), the month and the day, using a `static const` table of month lengths. February gets one extra day in leap years: `(m == 2 && leap)` is 0 or 1 and is added directly.
- **L25–L28** RGB888 → RGB565: extract each 8-bit channel, keep its top 5 (red, blue) or 6 (green: the eye is most sensitive to green) bits with `>> 3` / `>> 2`, and pack them at bits 11, 5 and 0.
- **L30–L36** RGB565 → RGB888: extract the fields, then **bit-replicate** to 8 bits. Shifting a 5-bit value left by 3 and filling the low 3 bits with its own top bits maps 0 → 0 and 31 → 255 exactly. Plain `<< 3` would turn white into 0xF8F8F8.
- **L38–L46** `blend` processes the three channels (shifts 16, 8, 0). Each output channel is the weighted average `(a·(255−α) + b·α) / 255`. Adding 127 before dividing rounds to nearest. The largest intermediate value is 255·255 + 127, well within `unsigned`. Each channel is ORed into its position.
- **L49–L60** Test dates, including invalid ones (29 February 2023, month 13). `continue` skips to the next iteration. Valid dates are packed, unpacked and printed, proving the round trip. The 2-D array `dates[][3]` is introduced properly in Module 06.
- **L61–L66** Colour round trips. White and black survive exactly. Other colours lose their low bits, which is the precision cost of 16-bit colour.
- **L67–L69** The gradient: alpha from 0 to 255 in steps of 51 gives 6 evenly spaced mixes from pure red to pure blue.
:::
