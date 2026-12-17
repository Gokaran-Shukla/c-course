---
title: Data in Memory: Integers, Floating Point and Characters
part: Part I · Foundations
focus: ★★★ Core
time: 9 h
summary: Bits and bytes; the integer types and their ranges; binary, hexadecimal and two's complement; overflow (unsigned wraparound vs signed undefined behaviour); IEEE-754 floating point and why 0.1 + 0.2 != 0.3; characters and ASCII; implicit conversions and casts. Project: a number inspector that dumps the bits of integers and floats.
---

Everything in a computer's memory is **bytes**. A *type* tells the compiler how many bytes a value occupies and how to interpret their bits. The same 4 bytes can be the integer 1078530011, the float 3.14159274 or the four characters `"\xdb\x0f\x49\x40"`. This module shows you the bits, because once you can see the bits, overflow, rounding errors and conversion bugs stop being mysterious.

## 2.1 Bits, bytes and the integer types

A **bit** is 0 or 1. A **byte** is 8 bits and can hold 2⁸ = 256 different patterns. Memory is one huge array of bytes, each with a numeric **address**. A variable occupies `sizeof(type)` consecutive bytes, starting at its address.

:::cells
unsigned char memory[8] = 0x2A 0x00 0x00 0x00 0x41 0x42 0x43 0x00
base=0x7ffc1000
hl=0,1,2,3
caption: Eight bytes of memory. The highlighted four hold an `int` with value 42 (least significant byte first on x86-64); the next four hold the characters "ABC" followed by a 0 byte
:::

The integer types, from smallest to largest. The sizes shown are for 64-bit Linux and macOS; the C standard only guarantees *minimum* sizes.

| Type | Typical size | Signed range | Unsigned range | `printf` |
|---|---|---|---|---|
| `char` | 1 byte | −128 … 127 | 0 … 255 | `%c` / `%hhd` |
| `short` | 2 bytes | −32 768 … 32 767 | 0 … 65 535 | `%hd` / `%hu` |
| `int` | 4 bytes | −2 147 483 648 … 2 147 483 647 | 0 … 4 294 967 295 | `%d` / `%u` |
| `long` | 8 bytes* | ±9.22 × 10¹⁸ | 0 … 1.8 × 10¹⁹ | `%ld` / `%lu` |
| `long long` | 8 bytes | ±9.22 × 10¹⁸ | 0 … 1.8 × 10¹⁹ | `%lld` / `%llu` |

\* `long` is 4 bytes on 64-bit **Windows**. When the exact size matters (file formats, network protocols, hardware registers), use the **fixed-width types** from `<stdint.h>`: `int8_t`, `uint8_t`, `int16_t`, `uint32_t`, `int64_t`, …, and `size_t` for sizes and counts (unsigned, as wide as a pointer).

```c
#include <stdio.h>
#include <limits.h>
#include <stdint.h>

int main(void) {
    printf("char %zu, short %zu, int %zu, long %zu, long long %zu bytes\n",
           sizeof(char), sizeof(short), sizeof(int), sizeof(long), sizeof(long long));
    printf("int range:   [%d, %d]\n", INT_MIN, INT_MAX);
    printf("unsigned:    [0, %u]\n", UINT_MAX);
    printf("long range:  [%ld, %ld]\n", LONG_MIN, LONG_MAX);
    printf("int8_t:      [%d, %d]\n", INT8_MIN, INT8_MAX);
    printf("uint64_t max: %llu\n", (unsigned long long)UINT64_MAX);
    printf("size_t is %zu bytes\n", sizeof(size_t));
    return 0;
}
```

:::tip Literal suffixes
`42` is an `int`. `42u` is `unsigned`, `42L` is `long`, `42LL` is `long long`, `42.0` is a `double` and `42.0f` is a `float`. `0x2A` is hexadecimal, `052` is **octal** (a leading zero!) and `0b101010` is binary (a C23 feature, also a long-standing GCC extension).
:::

:::quiz single
On 64-bit Linux, which type is guaranteed by `<stdint.h>` to be exactly 32 bits on *every* platform where it exists?
- [ ] `int`
- [ ] `long`
- [x] `int32_t`
- [ ] `short`
> `int` is 32 bits on mainstream platforms, but the standard only guarantees at least 16. `long` is 64 bits on Linux and 32 on Windows. Fixed-width types are exact.
:::

:::quiz multi
Which statements are true?
- [x] `sizeof(char)` is 1 by definition
- [x] An `unsigned int` of 4 bytes can hold values from 0 to 4 294 967 295
- [ ] `long` is 8 bytes on every operating system
- [x] `010` is the octal literal for eight
> A leading zero makes an integer literal octal, a classic source of bugs: `int code = 0755;` is 493.
:::

:::exercise Does it fit in 16 bits?
Write `int fits_int16(long x)` that returns 1 if `x` can be stored in an `int16_t` without changing its value, and 0 otherwise. Use the constants `INT16_MIN` and `INT16_MAX` from `<stdint.h>`.
```c starter
#include <stdint.h>

int fits_int16(long x) {
    return 1;
}
```
```c solution
#include <stdint.h>

int fits_int16(long x) {
    return x >= INT16_MIN && x <= INT16_MAX;
}
```
```c tests
int main(void) {
    CHECK_INT(fits_int16(0), 1);
    CHECK_INT(fits_int16(32767), 1);
    CHECK_INT(fits_int16(32768), 0);
    CHECK_INT(fits_int16(-32768), 1);
    CHECK_INT(fits_int16(-32769), 0);
    CHECK_INT(fits_int16(1000000), 0);
    return CM_DONE();
}
```
- **L1** `<stdint.h>` defines the fixed-width types and their limit macros: `INT16_MIN` is −32768 and `INT16_MAX` is 32767.
- **L4** A comparison in C evaluates to the `int` **1** (true) or **0** (false), and `&&` combines two conditions. So the expression itself is the answer, and no `if` is needed. The constants are converted to `long` for the comparison, so no value is lost.
:::

## 2.2 Binary, hexadecimal and two's complement

An unsigned integer is a plain binary number: bit *i* has weight 2ⁱ. With 8 bits, `10110110` = 128 + 32 + 16 + 4 + 2 = 182.

**Hexadecimal** groups 4 bits into one digit 0–F, so a byte is exactly two hex digits: `1011 0110` = `0xB6`. Programmers use hex because converting it to bits is easy to do in your head.

**Signed** integers use **two's complement**. The top bit has a *negative* weight (−2⁷ for 8 bits), so `10110110` read as `int8_t` is −128 + 32 + 16 + 4 + 2 = **−74**. Its properties:

- There is exactly one zero, and the range is −2ⁿ⁻¹ … 2ⁿ⁻¹ − 1 (one more negative value than positive).
- **Negation = invert all bits, then add 1**: 5 = `00000101` → `11111010` + 1 = `11111011` = −5.
- Addition and subtraction use the *same hardware* for signed and unsigned values. Only the interpretation differs.
- −1 is all ones: `11111111` (0xFF) = 255 when read as unsigned.

Try it: click the bits, type negative numbers and press *negate*:

:::widget intbits bits=8 value=182
:::

:::figure The 4-bit two's-complement wheel: adding 1 moves clockwise. Unsigned values wrap from 15 to 0; signed values jump from +7 to −8
<svg class="dg" viewBox="0 0 560 330" width="560" role="img">
<circle cx="165" cy="165" r="118" class="ln2"/>
<g class="mono">
<text x="165" y="40" text-anchor="middle" class="b">0000</text><text x="165" y="64" text-anchor="middle" class="sm t-acc">0 | 0</text>
<text x="252" y="76" text-anchor="middle" class="b">0001</text><text x="244" y="96" text-anchor="middle" class="sm t-acc">1 | 1</text>
<text x="290" y="168" text-anchor="middle" class="b">0100</text><text x="262" y="186" text-anchor="middle" class="sm t-acc">4 | 4</text>
<text x="252" y="262" text-anchor="middle" class="b">0110</text><text x="236" y="240" text-anchor="middle" class="sm t-acc">6 | 6</text>
<text x="205" y="300" text-anchor="middle" class="b">0111</text><text x="198" y="278" text-anchor="middle" class="sm t-acc">7 | 7</text>
<text x="125" y="300" text-anchor="middle" class="b">1000</text><text x="132" y="278" text-anchor="middle" class="sm t-bad">8 | −8</text>
<text x="78" y="262" text-anchor="middle" class="b">1010</text><text x="96" y="240" text-anchor="middle" class="sm t-bad">10 | −6</text>
<text x="40" y="168" text-anchor="middle" class="b">1100</text><text x="72" y="186" text-anchor="middle" class="sm t-bad">12 | −4</text>
<text x="78" y="76" text-anchor="middle" class="b">1111</text><text x="88" y="96" text-anchor="middle" class="sm t-bad">15 | −1</text>
</g>
<line x1="165" y1="282" x2="165" y2="310" class="lnR"/><text x="165" y="324" text-anchor="middle" class="sm t-bad">signed overflow boundary (+7 → −8)</text>
<line x1="165" y1="20" x2="165" y2="48" class="lnA"/><text x="165" y="14" text-anchor="middle" class="sm t-acc">unsigned wrap (15 → 0)</text>
<text x="330" y="70" class="b">How to read it</text>
<text x="330" y="96" class="sm">bit pattern, then  unsigned | signed</text>
<text x="330" y="122" class="sm">same bits, two interpretations</text>
<text x="330" y="148" class="sm">−x = ~x + 1  (invert, add one)</text>
<text x="330" y="174" class="sm">1111 + 0001 = 0000 (carry discarded)</text>
<text x="330" y="200" class="sm">unsigned: 15 + 1 = 0  (defined: mod 16)</text>
<text x="330" y="226" class="sm t-bad">signed: 7 + 1 → undefined behaviour in C</text>
</svg>
:::

```c
#include <stdio.h>
#include <stdint.h>

int main(void) {
    uint8_t u = 0xB6;                 /* 1011 0110 */
    int8_t s = (int8_t)u;             /* same bits, signed interpretation */
    printf("bits 0xB6: unsigned %u, signed %d\n", u, s);
    int x = 5;
    printf("-x = %d, ~x + 1 = %d\n", -x, ~x + 1);
    printf("-1 as unsigned 32-bit: %u = 0x%X\n", (unsigned)-1, (unsigned)-1);
    printf("255 = 0x%X = %o (octal)\n", 255, 255);
    return 0;
}
```

:::quiz single
What is the value of the 8-bit two's-complement pattern `11111110`?
- [ ] 254
- [x] −2
- [ ] −126
- [ ] −1
> −128 + 64 + 32 + 16 + 8 + 4 + 2 = −2. Check: invert the bits (`00000001`), add 1 (`00000010` = 2), so the value is −2.
:::

:::quiz multi
Which statements about two's complement are correct?
- [x] An n-bit signed integer ranges from −2ⁿ⁻¹ to 2ⁿ⁻¹ − 1
- [x] −x can be computed as `~x + 1`
- [ ] It has two representations of zero, +0 and −0
- [x] Adding two numbers uses the same bit operation whether they are signed or unsigned
> Two's complement replaced sign-magnitude and ones' complement because of these properties. C23 finally *requires* it.
:::

:::exercise Binary string
Write `void to_binary8(unsigned char v, char out[9])` that writes the 8 bits of `v`, most significant first, as the characters `'0'`/`'1'` into `out`, followed by the terminating `'\0'`. For example, 182 → `"10110110"`.
```c starter
void to_binary8(unsigned char v, char out[9]) {
    out[0] = '\0';
}
```
```c solution
void to_binary8(unsigned char v, char out[9]) {
    for (int i = 0; i < 8; i++) {
        int bit = (v >> (7 - i)) & 1;
        out[i] = (char)('0' + bit);
    }
    out[8] = '\0';
}
```
```c tests
int main(void) {
    char b[9];
    to_binary8(182, b);  CHECK_STR(b, "10110110");
    to_binary8(0, b);    CHECK_STR(b, "00000000");
    to_binary8(255, b);  CHECK_STR(b, "11111111");
    to_binary8(1, b);    CHECK_STR(b, "00000001");
    to_binary8(128, b);  CHECK_STR(b, "10000000");
    return CM_DONE();
}
```
- **L2** Fill the 8 character positions. Position 0 holds the **most significant** bit (bit 7).
- **L3** `v >> (7 - i)` shifts bit number `7 - i` down to position 0, and `& 1` masks off every other bit, so `bit` is 0 or 1. (Module 03 covers shifts and masks in depth.)
- **L4** Characters are small integers: `'0'` is 48 and `'1'` is 49, so `'0' + bit` is the right digit character. The cast to `char` makes the narrowing explicit.
- **L6** Terminate the string. Every C string ends with a `'\0'` byte, which is why the buffer needs 9 bytes for 8 digits.
:::

## 2.3 Overflow: wraparound and undefined behaviour

What happens when a result does not fit in its type?

- **Unsigned** arithmetic is defined to **wrap around** modulo 2ⁿ: `UINT_MAX + 1u == 0` and `0u - 1u == UINT_MAX`. That is well defined and used deliberately in hashes and checksums.
- **Signed** overflow is **undefined behaviour (UB)**: `INT_MAX + 1` is not "−2147483648". It is a broken program. The optimiser *assumes* signed overflow never happens and may remove your checks or produce any result.

```c error
#include <stdio.h>
#include <limits.h>

int main(void) {
    unsigned int u = UINT_MAX;
    u = u + 1;                        /* fine: wraps to 0 */
    printf("UINT_MAX + 1 = %u\n", u);
    int big = INT_MAX;
    int boom = big + 1;               /* signed overflow: undefined behaviour */
    printf("INT_MAX + 1 = %d\n", boom);
    return 0;
}
```

Run it with sanitizers on: UBSan stops the program at line 9 with `signed integer overflow: 2147483647 + 1 cannot be represented in type 'int'`.

:::warn Why UB is worse than a wrong answer
Because the compiler assumes signed overflow cannot happen, it may turn `if (x + 1 < x)` ("did it overflow?") into `if (0)` and delete your check. **Test for overflow before doing the operation**, using the limits: `if (b > 0 && a > INT_MAX - b) /* would overflow */`.
:::

:::quiz single
`unsigned char c = 250; c = c + 10;` What is `c` afterwards?
- [ ] 260
- [x] 4
- [ ] 255 (it saturates)
- [ ] It is undefined behaviour
> The sum is computed in `int` (260), then converted to `unsigned char`, which keeps the value modulo 256: 260 − 256 = 4. Conversion to an unsigned type is always well defined.
:::

:::quiz multi
Which of these are undefined behaviour for `int` values on a 32-bit `int` platform?
- [x] `INT_MAX + 1`
- [ ] `UINT_MAX + 1u`
- [x] `INT_MIN - 1`
- [x] `-INT_MIN`
- [ ] `(unsigned)INT_MAX + 1u`
> `-INT_MIN` overflows because +2147483648 does not fit. The unsigned expressions wrap legally.
:::

:::exercise Overflow-safe addition
Write `int safe_add(int a, int b, int *result)`. If `a + b` fits in an `int`, store the sum in `*result` and return 1. If it would overflow, leave `*result` unchanged and return 0. **You must not perform an overflowing addition** (the tests run with UBSan, which will catch you).
```c starter
int safe_add(int a, int b, int *result) {
    *result = a + b;
    return 1;
}
```
```c solution
#include <limits.h>

int safe_add(int a, int b, int *result) {
    if (b > 0 && a > INT_MAX - b)
        return 0;
    if (b < 0 && a < INT_MIN - b)
        return 0;
    *result = a + b;
    return 1;
}
```
```c tests
#include <limits.h>
int main(void) {
    int r = -7;
    CHECK_INT(safe_add(2, 3, &r), 1);              CHECK_INT(r, 5);
    CHECK_INT(safe_add(INT_MAX, 0, &r), 1);        CHECK_INT(r, INT_MAX);
    r = -7;
    CHECK_INT(safe_add(INT_MAX, 1, &r), 0);        CHECK_INT(r, -7);
    CHECK_INT(safe_add(INT_MIN, -1, &r), 0);       CHECK_INT(r, -7);
    CHECK_INT(safe_add(INT_MIN, INT_MAX, &r), 1);  CHECK_INT(r, -1);
    CHECK_INT(safe_add(-5, INT_MIN + 10, &r), 1);  CHECK_INT(r, INT_MIN + 5);
    return CM_DONE();
}
```
- **L1** `<limits.h>` provides `INT_MAX` and `INT_MIN`.
- **L3** `int *result` is a **pointer** parameter: the caller passes the address of its variable (`&r`), so the function can store a result there (Module 07). The return value reports success.
- **L4–L5** With a positive `b`, the sum overflows exactly when `a > INT_MAX - b`. The subtraction `INT_MAX - b` cannot overflow because `b > 0`.
- **L6–L7** With a negative `b`, the sum underflows when `a < INT_MIN - b`. Again `INT_MIN - b` is safe because `b < 0`.
- **L8–L9** Only now is the addition known to be safe. `*result = ...` writes through the pointer into the caller's variable.
:::

## 2.4 Floating point: IEEE-754

`float` (32 bits) and `double` (64 bits) store numbers in binary **scientific notation**: value = (−1)^sign × 1.fraction × 2^(exponent − bias).

| | sign | exponent | fraction | precision | range |
|---|---|---|---|---|---|
| `float` | 1 bit | 8 bits (bias 127) | 23 bits | ~7 decimal digits | ±3.4 × 10³⁸ |
| `double` | 1 bit | 11 bits (bias 1023) | 52 bits | ~15–16 digits | ±1.8 × 10³⁰⁸ |

Only numbers whose denominator is a power of 2 are exact. **0.1 cannot be represented exactly**: in binary it is 0.000110011001100…, repeating forever, so the stored value is the nearest representable number. Type `0.1` into the widget and look at the "exact" value:

:::widget floatbits value=0.1
:::

```c
#include <stdio.h>
#include <math.h>
#include <float.h>

int main(void) {
    double a = 0.1 + 0.2;
    printf("0.1 + 0.2 = %.17g\n", a);
    printf("0.1 + 0.2 == 0.3 ? %s\n", a == 0.3 ? "yes" : "no");
    printf("|diff| < 1e-12 ? %s\n", fabs(a - 0.3) < 1e-12 ? "yes" : "no");
    float big = 16777217.0f;          /* 2^24 + 1 does not fit in 24 bits of precision */
    printf("16777217 as float = %.1f\n", big);
    printf("float epsilon = %g, double epsilon = %g\n", FLT_EPSILON, DBL_EPSILON);
    printf("1.0/0.0 = %f, sqrt(-1) = %f, 0.0/0.0 == itself? %d\n", 1.0 / 0.0, sqrt(-1.0), (0.0 / 0.0) == (0.0 / 0.0));
    return 0;
}
```

Rules for floating point:

1. **Never compare with `==`** after any arithmetic. Compare with a tolerance, preferably a *relative* one.
2. Use **`double`** by default. `float` only saves memory in large arrays (graphics, ML).
3. Don't use floating point for **money**: use integer cents.
4. Special values: `inf`, `-inf` and `NaN` ("not a number"). **NaN compares unequal to everything, including itself**, so `x != x` is true exactly when `x` is NaN. Use `isnan(x)` and `isinf(x)` from `<math.h>`.
5. Adding numbers of very different sizes loses the small one: in `float`, `1e8f + 1.0f == 1e8f`.

:::quiz single
Why does `0.1 + 0.2 == 0.3` evaluate to false in C?
- [ ] Because of a bug in the CPU
- [x] Because 0.1, 0.2 and 0.3 have no exact binary representation; the rounded values of 0.1 + 0.2 and of 0.3 differ in the last bit
- [ ] Because `==` cannot compare doubles
- [ ] Because C uses decimal floating point
> The sum is 0.30000000000000004 and the literal 0.3 is 0.29999999999999999. They differ by one *unit in the last place*.
:::

:::quiz multi
Which statements about IEEE-754 doubles are true?
- [x] Every integer up to 2⁵³ in magnitude is represented exactly
- [x] `NaN == NaN` is false
- [ ] `float` has about 15 significant decimal digits
- [x] Dividing a positive number by 0.0 gives `+inf`, not a crash
> `float` has about 7 significant digits. Integer division by zero (`1 / 0`) *is* undefined behaviour; floating-point division by zero is defined by IEEE-754.
:::

:::exercise Approximately equal
Write `int nearly_equal(double a, double b, double rel_tol)` that returns 1 if `|a − b| ≤ rel_tol × max(|a|, |b|)`, or if `|a − b|` is at most `1e-12` (an absolute floor, so that values near zero compare sensibly), and 0 otherwise. NaN is never equal to anything.
```c starter
int nearly_equal(double a, double b, double rel_tol) {
    return a == b;
}
```
```c solution
#include <math.h>

int nearly_equal(double a, double b, double rel_tol) {
    if (isnan(a) || isnan(b))
        return 0;
    double diff = fabs(a - b);
    if (diff <= 1e-12)
        return 1;
    double scale = fmax(fabs(a), fabs(b));
    return diff <= rel_tol * scale;
}
```
```c tests
#include <math.h>
int main(void) {
    CHECK_INT(nearly_equal(0.1 + 0.2, 0.3, 1e-9), 1);
    CHECK_INT(nearly_equal(1e20, 1e20 + 1e5, 1e-9), 1);
    CHECK_INT(nearly_equal(1.0, 1.001, 1e-9), 0);
    CHECK_INT(nearly_equal(1e-15, 0.0, 1e-9), 1);
    CHECK_INT(nearly_equal(1e-6, 0.0, 1e-9), 0);
    CHECK_INT(nearly_equal(NAN, NAN, 1e-9), 0);
    CHECK_INT(nearly_equal(-2.0, -2.0000000001, 1e-9), 1);
    return CM_DONE();
}
```
- **L1** `<math.h>` declares `fabs`, `fmax` and `isnan`. (When building locally, link with `-lm`.)
- **L4–L5** NaN must never compare equal. Check it explicitly first, because `fabs(NaN)` comparisons are always false and we want a clear rule.
- **L6** The absolute difference.
- **L7–L8** An **absolute floor**: values that are both essentially zero count as equal. A purely relative test would demand `diff <= rel_tol * 1e-15`, which is practically never satisfied.
- **L9** The scale is the larger magnitude, so the tolerance grows with the numbers: 10²⁰ and 10²⁰ + 10⁵ differ by 10⁵, which is tiny *relative* to 10²⁰.
- **L10** The relative test. It returns 1 or 0 directly.
:::

## 2.5 Characters and ASCII

A `char` is just a small integer. The character literal `'A'` is the number 65 in **ASCII**, the 7-bit encoding that every modern system uses for the first 128 characters (UTF-8 is a superset, Module 08). Arithmetic on characters works because the letters and the digits are each **contiguous**:

- `'0'`…`'9'` are 48…57, so `c - '0'` turns a digit character into its value.
- `'A'`…`'Z'` are 65…90 and `'a'`…`'z'` are 97…122. Lower case = upper case + 32 (one bit: `0x20`).

:::widget ascii
:::

```c
#include <stdio.h>
#include <ctype.h>

int main(void) {
    char c = 'A';
    printf("'%c' has code %d (0x%X)\n", c, c, c);
    printf("'%c' + 2 = '%c'\n", c, c + 2);
    char d = '7';
    printf("digit '%c' has value %d\n", d, d - '0');
    printf("lower of 'Q' via +32: '%c', via tolower: '%c'\n", 'Q' + 32, tolower('Q'));
    printf("isdigit('5')=%d isalpha('5')=%d isspace('\\n')=%d\n", !!isdigit('5'), !!isalpha('5'), !!isspace('\n'));
    for (char ch = 'a'; ch <= 'e'; ch++)
        printf("%c=%d ", ch, ch);
    printf("\n");
    return 0;
}
```

:::note Is `char` signed?
Whether plain `char` is signed or unsigned is **implementation-defined** (it is signed on x86, unsigned on ARM Linux). When you store raw bytes, use `unsigned char` or `uint8_t`. The `<ctype.h>` functions require their argument to be representable as `unsigned char` (or `EOF`), so write `isalpha((unsigned char)c)` for arbitrary bytes.
:::

:::quiz single
What does `'7' - '0'` evaluate to?
- [ ] The character `'7'`
- [x] The integer 7
- [ ] 55
- [ ] It is a compile error
> `'7'` is 55 and `'0'` is 48, and 55 − 48 = 7. This works for any decimal digit because the digits are contiguous in ASCII.
:::

:::quiz multi
Which expressions convert the ASCII letter in `c` (assumed to be `'a'`…`'z'`) to upper case?
- [x] `c - 32`
- [x] `c - 'a' + 'A'`
- [x] `toupper(c)`
- [ ] `c + 32`
- [x] `c & ~0x20`
> Upper and lower case differ only in bit 5 (value 32). Prefer `toupper` in real code: it is clearer and also works for locales.
:::

:::exercise Caesar cipher
Write `char caesar(char c, int k)` that shifts letters by `k` positions in the alphabet, wrapping around, and preserves case: `caesar('a', 3) == 'd'`, `caesar('Z', 1) == 'A'`, `caesar('b', -3) == 'y'`. Any non-letter is returned unchanged. `k` may be any integer, including large or negative values.
```c starter
char caesar(char c, int k) {
    return c + k;
}
```
```c solution
char caesar(char c, int k) {
    char base;
    if (c >= 'a' && c <= 'z')
        base = 'a';
    else if (c >= 'A' && c <= 'Z')
        base = 'A';
    else
        return c;
    int shift = k % 26;
    if (shift < 0)
        shift += 26;
    return (char)(base + (c - base + shift) % 26);
}
```
```c tests
int main(void) {
    CHECK_INT(caesar('a', 3), 'd');
    CHECK_INT(caesar('Z', 1), 'A');
    CHECK_INT(caesar('b', -3), 'y');
    CHECK_INT(caesar('m', 26 * 4 + 1), 'n');
    CHECK_INT(caesar('A', -27), 'Z');
    CHECK_INT(caesar('!', 5), '!');
    CHECK_INT(caesar('5', 5), '5');
    return CM_DONE();
}
```
- **L2–L8** Find which alphabet `c` belongs to, and remember its first letter as `base`. Anything else is returned unchanged.
- **L9** Reduce the shift to −25…25. In C, `%` with a negative left operand gives a **negative** remainder (−3 % 26 == −3), unlike Python.
- **L10–L11** Map a negative shift to the equivalent positive one: shifting back 3 equals shifting forward 23.
- **L12** `c - base` is the letter's index 0…25. Add the shift, wrap with `% 26`, and convert back to a character by adding `base`.
:::

## 2.6 Conversions and casts

When operands of different types meet, C converts them, often silently:

1. **Integer promotion:** `char` and `short` operands are first converted to `int`. All arithmetic happens in at least `int`.
2. **Usual arithmetic conversions:** if one operand is `double`, the other becomes `double`. Otherwise the "larger" integer type wins. **If one operand is unsigned and the other signed of the same rank, the signed one becomes unsigned.**
3. **Assignment** converts to the target type. double → int *truncates toward zero*. A wider integer → a narrower one keeps the low bits (for unsigned targets).

The famous trap is rule 2: `-1 < 1u` is **false**, because −1 is converted to `unsigned` and becomes 4 294 967 295.

```c warn
#include <stdio.h>

int main(void) {
    int neg = -1;
    unsigned int one = 1;
    if (neg < one)                         /* -Wsign-compare warns */
        printf("-1 < 1u, as expected\n");
    else
        printf("surprise: -1 >= 1u because -1 became %u\n", (unsigned)neg);
    double d = 3.99;
    int i = (int)d;                        /* explicit cast: truncates toward zero */
    int j = (int)-3.99;
    printf("(int)3.99 = %d, (int)-3.99 = %d\n", i, j);
    unsigned char byte = (unsigned char)300;   /* keeps 300 mod 256 = 44 */
    printf("(unsigned char)300 = %u\n", byte);
    printf("7 / 2 = %d, 7 / 2.0 = %.1f, (double)7 / 2 = %.1f\n", 7 / 2, 7 / 2.0, (double)7 / 2);
    return 0;
}
```

:::figure Implicit conversions widen toward the type that can hold both operands; mixing signed and unsigned converts to unsigned
<svg class="dg" viewBox="0 0 680 150" width="680" role="img">
<defs><marker id="ah7" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fM"/></marker></defs>
<rect class="box" x="10" y="20" width="90" height="36" rx="6"/><text x="55" y="43" text-anchor="middle" class="mono">char</text>
<rect class="box" x="10" y="70" width="90" height="36" rx="6"/><text x="55" y="93" text-anchor="middle" class="mono">short</text>
<line class="ln2" x1="100" y1="38" x2="146" y2="60" marker-end="url(#ah7)"/><line class="ln2" x1="100" y1="88" x2="146" y2="70" marker-end="url(#ah7)"/>
<rect class="boxa" x="150" y="46" width="80" height="36" rx="6"/><text x="190" y="69" text-anchor="middle" class="mono b">int</text>
<line class="ln2" x1="230" y1="64" x2="256" y2="64" marker-end="url(#ah7)"/>
<rect class="boxw" x="260" y="46" width="90" height="36" rx="6"/><text x="305" y="69" text-anchor="middle" class="mono">unsigned</text>
<line class="ln2" x1="350" y1="64" x2="376" y2="64" marker-end="url(#ah7)"/>
<rect class="box" x="380" y="46" width="60" height="36" rx="6"/><text x="410" y="69" text-anchor="middle" class="mono">long</text>
<line class="ln2" x1="440" y1="64" x2="466" y2="64" marker-end="url(#ah7)"/>
<rect class="box" x="470" y="46" width="60" height="36" rx="6"/><text x="500" y="69" text-anchor="middle" class="mono">float</text>
<line class="ln2" x1="530" y1="64" x2="556" y2="64" marker-end="url(#ah7)"/>
<rect class="boxg" x="560" y="46" width="80" height="36" rx="6"/><text x="600" y="69" text-anchor="middle" class="mono b">double</text>
<text x="190" y="118" text-anchor="middle" class="sm t-mut">integer promotion</text>
<text x="305" y="118" text-anchor="middle" class="sm t-bad">int + unsigned → unsigned!</text>
<text x="560" y="118" text-anchor="middle" class="sm t-mut">any floating operand → floating</text>
</svg>
:::

:::quiz single
What does `printf("%d", 7 / 2 * 2.0)` print?
- [ ] 7
- [ ] 7.0
- [x] Nothing sensible: the expression is a `double`, so `%d` is the wrong specifier (undefined behaviour). With `%.1f` it would print 6.0
- [ ] 6
> `7 / 2` is integer division (3). Then `3 * 2.0` is a `double` (6.0). Passing a `double` to `%d` is UB, and `-Wall` warns about it.
:::

:::quiz multi
Which comparisons evaluate to 1 (true)?
- [ ] `-1 < 1u`
- [x] `-1 < 1`
- [x] `-1L < 1u` on Linux x86-64 (where `long` is 64 bits)
- [x] `(int)2.9 == 2`
> In `-1L < 1u`, `long` can represent every `unsigned int` value, so the `unsigned` operand converts to `long`, and the comparison is the expected −1 < 1. On Windows (32-bit `long`) it would be false.
:::

:::exercise Saturating conversion to a byte
Image code often needs `uint8_t to_byte(double x)`: round `x` to the nearest integer (halves away from zero, like `lround`) and **clamp** it to 0…255. NaN maps to 0. Converting an out-of-range double straight to an integer type is undefined behaviour, so clamp **before** converting.
```c starter
#include <stdint.h>

uint8_t to_byte(double x) {
    return (uint8_t)x;
}
```
```c solution
#include <stdint.h>
#include <math.h>

uint8_t to_byte(double x) {
    if (isnan(x) || x <= 0.0)
        return 0;
    if (x >= 255.0)
        return 255;
    return (uint8_t)lround(x);
}
```
```c tests
#include <stdint.h>
#include <math.h>
int main(void) {
    CHECK_INT(to_byte(12.4), 12);
    CHECK_INT(to_byte(12.5), 13);
    CHECK_INT(to_byte(254.6), 255);
    CHECK_INT(to_byte(1e9), 255);
    CHECK_INT(to_byte(-3.7), 0);
    CHECK_INT(to_byte(NAN), 0);
    CHECK_INT(to_byte(0.49), 0);
    return CM_DONE();
}
```
- **L2** `<math.h>` declares `isnan` and `lround`.
- **L5–L6** NaN and everything at or below zero map to 0. Comparisons involving NaN are false, so the explicit `isnan` check is required: without it, NaN would fall through to the conversion, which is undefined behaviour.
- **L7–L8** Everything at or above 255 saturates to 255. Converting `1e9` to `uint8_t` directly would be undefined behaviour, so we never do it.
- **L9** Now 0 < x < 255 is guaranteed, so `lround` returns 0…255 (12.5 → 13: halves round away from zero), and the cast to `uint8_t` is safe.
:::

## Module project: a number inspector

**Goal.** Write a program that, for a list of test values, prints how each is stored:

1. For 32-bit integers: decimal, hexadecimal, the bit pattern grouped in bytes, and the byte order in memory.
2. For floats: the sign, exponent and fraction fields, the formula they encode, and the classification (zero / subnormal / normal / infinity / NaN).

Use `memcpy` to reinterpret the bytes of a `float` as a `uint32_t`. That is the well-defined way, whereas pointer casts violate C's aliasing rules (Module 18).

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>
#include <stdint.h>
#include <string.h>
#include <math.h>

static void print_bits32(uint32_t v) {
    for (int i = 31; i >= 0; i--) {
        putchar((v >> i) & 1u ? '1' : '0');
        if (i % 8 == 0 && i != 0)
            putchar(' ');
    }
}

static void inspect_int(int32_t x) {
    uint32_t u = (uint32_t)x;
    unsigned char bytes[4];
    memcpy(bytes, &x, sizeof bytes);
    printf("int32 %11d | hex 0x%08X | bits ", x, u);
    print_bits32(u);
    printf(" | memory:");
    for (int i = 0; i < 4; i++)
        printf(" %02X", bytes[i]);
    putchar('\n');
}

static const char *classify(uint32_t exp, uint32_t frac) {
    if (exp == 0)
        return frac ? "subnormal" : "zero";
    if (exp == 255)
        return frac ? "NaN" : "infinity";
    return "normal";
}

static void inspect_float(float f) {
    uint32_t u;
    memcpy(&u, &f, sizeof u);
    uint32_t sign = u >> 31;
    uint32_t exp = (u >> 23) & 0xFFu;
    uint32_t frac = u & 0x7FFFFFu;
    const char *kind = classify(exp, frac);
    printf("float %-14.9g| %-9s | sign %u exp %3u frac 0x%06X", (double)f, kind, sign, exp, frac);
    if (exp != 0 && exp != 255)
        printf(" = %s1.%06X(hex) x 2^%d", sign ? "-" : "+", frac << 1, (int)exp - 127);
    else if (exp == 0 && frac != 0)
        printf(" = %s0.%06X(hex) x 2^-126", sign ? "-" : "+", frac << 1);
    putchar('\n');
}

int main(void) {
    int32_t ints[] = {0, 1, -1, 42, -42, INT32_MAX, INT32_MIN, 0x12345678};
    for (size_t i = 0; i < sizeof ints / sizeof ints[0]; i++)
        inspect_int(ints[i]);
    putchar('\n');
    float floats[] = {0.0f, -0.0f, 1.0f, -2.5f, 0.1f, 3.14159265f, 1e-45f, 16777217.0f, INFINITY, NAN};
    for (size_t i = 0; i < sizeof floats / sizeof floats[0]; i++)
        inspect_float(floats[i]);
    return 0;
}
```
- **L1–L4** Headers: `stdint.h` for the exact-width types, `string.h` for `memcpy`, and `math.h` for `INFINITY` and `NAN`.
- **L6–L12** `print_bits32` prints bit 31 down to bit 0. `(v >> i) & 1u` isolates bit `i`, the conditional operator picks the character, and a space after every 8th bit (except the last) groups the output into bytes.
- **L14–L24** `inspect_int`: converting `int32_t` to `uint32_t` is **always defined** (modulo 2³²), so `u` has the same bit pattern as `x`. `memcpy` copies the 4 bytes of `x` exactly as they sit in memory. On x86-64 the least significant byte comes first (little-endian), so 0x12345678 appears as `78 56 34 12`. `%08X` prints 8 hex digits with leading zeros.
- **L26–L32** `classify` applies the IEEE-754 rules: exponent 0 means zero or subnormal, exponent 255 means infinity or NaN, and anything else is a normal number.
- **L34–L40** `inspect_float`: `memcpy` from a `float` into a `uint32_t` reinterprets the bits without breaking C's type rules. Shifts and masks extract the fields: the sign is bit 31, the exponent is bits 30–23 (`>> 23`, then mask 8 bits), and the fraction is the low 23 bits (`& 0x7FFFFF`).
- **L41** Print the value with 9 significant digits (enough to identify any float uniquely), its class and the raw fields. `(double)f` makes the default promotion explicit for `printf`.
- **L42–L45** For normal numbers, show the formula with the hidden leading 1 and the unbiased exponent `exp − 127`. `frac << 1` turns the 23 fraction bits into 24 bits, exactly 6 hex digits after the point. Subnormals have no hidden 1 and a fixed exponent of −126.
- **L50–L52** Inspect a set of integers that show the interesting cases: −1 is all ones, `INT32_MIN` is `0x80000000`, and `0x12345678` reveals the byte order. `sizeof ints / sizeof ints[0]` counts the elements, and `size_t` is the right type for an index.
- **L54–L56** The floats demonstrate the cases: −0.0 (sign bit set, otherwise zero), 0.1 (not exact: the fraction is a repeating hex pattern `0x4CCCCD`), the smallest subnormal `1e-45`, `16777217` rounding to 16777216, and the specials.
:::
