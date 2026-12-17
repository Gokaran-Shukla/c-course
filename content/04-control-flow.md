---
title: Control Flow: Decisions and Loops
part: Part I · Foundations
focus: ★★ Essential
time: 7 h
summary: if/else chains and the dangling-else trap; switch with fall-through; while, do-while and for loops; loop invariants and off-by-one errors; break, continue and goto for cleanup; common loop patterns (accumulate, search, count, nest). Project: an ASCII-art Mandelbrot set renderer with an iteration histogram.
---

Programs make decisions and repeat work. C has a small, explicit set of control statements: `if`, `switch`, `while`, `do … while`, `for`, `break`, `continue`, `return` and `goto`. Every loop you will ever write, from a hash-table probe to a physics simulation step, is built from them.

## 4.1 if, else if, else

```c
#include <stdio.h>

int main(void) {
    int temperature = 23;
    if (temperature < 0) {
        printf("freezing\n");
    } else if (temperature < 15) {
        printf("cold\n");
    } else if (temperature < 25) {
        printf("pleasant\n");          /* the first true condition wins; the rest are skipped */
    } else {
        printf("hot\n");
    }
    int x = 7;
    if (x)                              /* any non-zero value counts as true */
        printf("x is non-zero\n");
    return 0;
}
```

:::figure An if / else-if chain tests conditions top to bottom and runs exactly one branch
<svg class="dg" viewBox="0 0 660 200" width="660" role="img">
<defs><marker id="ah41" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fM"/></marker></defs>
<rect class="boxa" x="10" y="20" width="110" height="40" rx="18"/><text x="65" y="45" text-anchor="middle" class="mono sm">t &lt; 0 ?</text>
<rect class="boxa" x="170" y="20" width="110" height="40" rx="18"/><text x="225" y="45" text-anchor="middle" class="mono sm">t &lt; 15 ?</text>
<rect class="boxa" x="330" y="20" width="110" height="40" rx="18"/><text x="385" y="45" text-anchor="middle" class="mono sm">t &lt; 25 ?</text>
<rect class="box" x="490" y="20" width="110" height="40" rx="8"/><text x="545" y="45" text-anchor="middle">"hot"</text>
<line class="ln2" x1="120" y1="40" x2="166" y2="40" marker-end="url(#ah41)"/><text x="143" y="33" text-anchor="middle" class="sm t-bad">no</text>
<line class="ln2" x1="280" y1="40" x2="326" y2="40" marker-end="url(#ah41)"/><text x="303" y="33" text-anchor="middle" class="sm t-bad">no</text>
<line class="ln2" x1="440" y1="40" x2="486" y2="40" marker-end="url(#ah41)"/><text x="463" y="33" text-anchor="middle" class="sm t-bad">no</text>
<rect class="box" x="10" y="100" width="110" height="36" rx="8"/><text x="65" y="123" text-anchor="middle">"freezing"</text>
<rect class="box" x="170" y="100" width="110" height="36" rx="8"/><text x="225" y="123" text-anchor="middle">"cold"</text>
<rect class="boxg" x="330" y="100" width="110" height="36" rx="8"/><text x="385" y="123" text-anchor="middle" class="b">"pleasant"</text>
<line class="ln2" x1="65" y1="60" x2="65" y2="96" marker-end="url(#ah41)"/><line class="ln2" x1="225" y1="60" x2="225" y2="96" marker-end="url(#ah41)"/><line class="lnA" x1="385" y1="60" x2="385" y2="96" marker-end="url(#ah41)"/>
<text x="75" y="83" class="sm t-good">yes</text><text x="235" y="83" class="sm t-good">yes</text><text x="395" y="83" class="sm t-good">yes (t = 23)</text>
<line class="ln2" x1="20" y1="170" x2="620" y2="170"/><text x="320" y="190" text-anchor="middle" class="sm t-mut">all branches continue after the if statement</text>
</svg>
:::

:::warn Always use braces
Without braces, an `if` controls only the **next statement**. Adding a second, indented line does not put it inside the `if`, and the indentation lies. The **dangling else** problem: in `if (a) if (b) x(); else y();` the `else` belongs to the *nearest* `if` (the `if (b)`), whatever the indentation suggests. Braces make the structure explicit. (Apple's famous 2014 "goto fail" TLS bug was a missing pair of braces.)
:::

:::quiz single
What does this print?
```c norun
int a = 0, b = 1;
if (a)
    if (b) printf("X");
else printf("Y");
```
- [ ] `Y`
- [x] Nothing
- [ ] `X`
- [ ] `XY`
> The `else` binds to the nearest `if`, the inner `if (b)`. Since `a` is 0, the whole inner `if`/`else` is skipped and nothing prints.
:::

:::quiz multi
Which conditions are true for `int n = -3;`?
- [x] `if (n)`
- [ ] `if (!n)`
- [x] `if (n < 0 && n % 2 != 0)`
- [ ] `if (n > -3)`
> Any non-zero value is true. −3 % 2 is −1, which is `!= 0`.
:::

:::exercise Letter grade
Write `const char *grade(int score)` that returns `"A"` for 90–100, `"B"` for 80–89, `"C"` for 70–79, `"D"` for 60–69, `"F"` for 0–59, and `"invalid"` for anything outside 0–100. Returning a string literal is safe: literals live for the whole program.
```c starter
const char *grade(int score) {
    return "F";
}
```
```c solution
const char *grade(int score) {
    if (score < 0 || score > 100)
        return "invalid";
    if (score >= 90)
        return "A";
    if (score >= 80)
        return "B";
    if (score >= 70)
        return "C";
    if (score >= 60)
        return "D";
    return "F";
}
```
```c tests
int main(void) {
    CHECK_STR(grade(100), "A");  CHECK_STR(grade(90), "A");
    CHECK_STR(grade(89), "B");   CHECK_STR(grade(80), "B");
    CHECK_STR(grade(75), "C");   CHECK_STR(grade(60), "D");
    CHECK_STR(grade(59), "F");   CHECK_STR(grade(0), "F");
    CHECK_STR(grade(-1), "invalid"); CHECK_STR(grade(101), "invalid");
    return CM_DONE();
}
```
- **L2–L3** Reject invalid input first. This *guard clause* keeps the rest of the function simple.
- **L4–L11** Test the thresholds from the top down. Each `return` leaves the function, so reaching a later test implies the earlier ones failed: at `score >= 80` we already know `score < 90`. No `else` is needed after a `return`.
- **L12** Everything left is 0–59.
:::

## 4.2 switch

`switch` jumps to the `case` label whose constant matches an integer expression. Execution then **falls through** into the following cases until a `break`.

```c
#include <stdio.h>

int main(void) {
    for (int day = 1; day <= 7; day++) {
        printf("day %d: ", day);
        switch (day) {
        case 6:
        case 7:                        /* two labels share one body (deliberate fall-through) */
            printf("weekend");
            break;
        case 5:
            printf("Friday, ");
            /* fall through */          /* intentional: say so in a comment */
        default:
            printf("workday");
            break;
        }
        printf("\n");
    }
    return 0;
}
```

Rules: the case labels must be **integer constant expressions** (no strings, no variables), each label is unique, and `default` catches everything else. Forgetting `break` is a classic bug, and GCC's `-Wimplicit-fallthrough` (part of `-Wextra`) warns about it unless a comment or `__attribute__((fallthrough))` marks it as intentional.

:::quiz single
In a `switch`, what happens after the code for the matching `case` runs if there is no `break`?
- [ ] The switch ends automatically
- [x] Execution continues into the next case's statements
- [ ] The default case runs, then the switch ends
- [ ] Compile error
> This is fall-through. It is useful for grouping labels, and a bug when unintended.
:::

:::quiz multi
Which can be used as a `case` label?
- [x] `case 42:`
- [x] `case 'q':`
- [ ] `case "quit":`
- [ ] `case n:` where `n` is an `int` variable
- [x] `case RED:` where `RED` is an enum constant
> Labels must be integer constant expressions. Character literals and enum constants are integers. Strings must be compared with `strcmp` in an `if` chain.
:::

:::exercise Days in a month
Write `int days_in_month(int month, int leap)` using a `switch` with grouped (fall-through) cases: months 4, 6, 9 and 11 have 30 days, February has 28 or 29 (`leap` is 1 in a leap year), the rest have 31, and an invalid month returns −1.
```c starter
int days_in_month(int month, int leap) {
    return 31;
}
```
```c solution
int days_in_month(int month, int leap) {
    switch (month) {
    case 4: case 6: case 9: case 11:
        return 30;
    case 2:
        return leap ? 29 : 28;
    case 1: case 3: case 5: case 7: case 8: case 10: case 12:
        return 31;
    default:
        return -1;
    }
}
```
```c tests
int main(void) {
    CHECK_INT(days_in_month(1, 0), 31);  CHECK_INT(days_in_month(4, 0), 30);
    CHECK_INT(days_in_month(2, 0), 28);  CHECK_INT(days_in_month(2, 1), 29);
    CHECK_INT(days_in_month(11, 1), 30); CHECK_INT(days_in_month(12, 0), 31);
    CHECK_INT(days_in_month(0, 0), -1);  CHECK_INT(days_in_month(13, 0), -1);
    return CM_DONE();
}
```
- **L2** Dispatch on the month number.
- **L3–L4** Four labels share one body. Since the body is a `return`, no `break` is needed: `return` leaves the function, and therefore the switch.
- **L5–L6** February depends on `leap`. The conditional operator picks 29 or 28.
- **L7–L8** The 31-day months are listed explicitly, so invalid numbers do *not* land here.
- **L9–L10** Everything else is invalid.
:::

## 4.3 while and do-while

```c
#include <stdio.h>

int main(void) {
    unsigned n = 9875, sum = 0;
    while (n > 0) {                 /* test first: the body may run zero times */
        sum += n % 10;              /* take the last digit */
        n /= 10;                    /* drop it */
    }
    printf("digit sum = %u\n", sum);

    int tries = 0, value;
    do {                            /* body first, test after: runs at least once */
        value = tries * tries;
        tries++;
    } while (value < 50);
    printf("first square >= 50 is %d (after %d tries)\n", value, tries);
    return 0;
}
```

A loop needs three things: **initialisation** before it, a **condition** that eventually becomes false, and **progress** in the body that moves toward that point. Forget the progress and you have an infinite loop (on this site the compiler service stops it after a few seconds).

:::quiz single
How many times does the body of `do { x--; } while (x > 10);` run if `x` starts at 5?
- [ ] 0
- [x] 1
- [ ] 5
- [ ] Forever
> `do … while` always runs once before testing. After the first pass x is 4, and the condition is false.
:::

:::quiz multi
Which loops terminate, starting from `unsigned u = 10;`?
- [x] `while (u > 0) u--;`
- [ ] `while (u >= 0) u--;`
- [x] `while (u != 0) u /= 2;`
- [ ] `while (u < 20) u = u;`
> An unsigned value is always `>= 0`, so the second loop never ends: when `u` reaches 0, `u--` wraps to `UINT_MAX`. GCC warns that the comparison is always true.
:::

:::exercise Collatz steps
The Collatz rule: if n is even, n → n/2; otherwise n → 3n + 1. Write `int collatz_steps(unsigned long n)` that returns how many steps it takes to reach 1 (0 if n is already 1). Assume n ≥ 1.
```c starter
int collatz_steps(unsigned long n) {
    return 0;
}
```
```c solution
int collatz_steps(unsigned long n) {
    int steps = 0;
    while (n != 1) {
        if (n % 2 == 0)
            n /= 2;
        else
            n = 3 * n + 1;
        steps++;
    }
    return steps;
}
```
```c tests
int main(void) {
    CHECK_INT(collatz_steps(1), 0);
    CHECK_INT(collatz_steps(2), 1);
    CHECK_INT(collatz_steps(6), 8);
    CHECK_INT(collatz_steps(27), 111);
    CHECK_INT(collatz_steps(837799), 524);
    return CM_DONE();
}
```
- **L2** Count the steps taken.
- **L3** Repeat until we reach 1. `while` tests first, so `n == 1` gives 0 steps.
- **L4–L7** Apply the rule. `unsigned long` (64-bit) gives headroom: from 837799 the sequence climbs above 2.9 billion, which would overflow a 32-bit type.
- **L8** One step done.
- **L10** Return the count. (Whether every starting value reaches 1 is the famous unsolved Collatz conjecture.)
:::

## 4.4 for loops

`for (init; condition; step) body` is shorthand for a `while` loop with the three ingredients in one place:

```c
#include <stdio.h>

int main(void) {
    int sum = 0;
    for (int i = 1; i <= 5; i++)       /* i exists only inside the loop (C99) */
        sum += i;
    printf("1+2+3+4+5 = %d\n", sum);

    for (int row = 1; row <= 4; row++) {          /* nested loops: a multiplication table */
        for (int col = 1; col <= 6; col++)
            printf("%4d", row * col);
        printf("\n");
    }
    for (int i = 10; i > 0; i -= 3)    /* any step, any direction */
        printf("%d ", i);
    printf("\n");
    return 0;
}
```

Step through the first loop and watch `i` and `sum` evolve:

:::mem A for loop, iteration by iteration
```c
int main(void) {
    int sum = 0;
    for (int i = 1; i <= 3; i++)
        sum += i;
    return 0;
}
```
@ 2 | sum starts at 0
stack main
  sum : int = 0 *
@ 3 | init: i = 1; test 1 <= 3 is true, so the body runs
stack main
  sum : int = 0
  i : int = 1 *
@ 4 | body: sum += i → 1
stack main
  sum : int = 1 *
  i : int = 1
@ 3 | step: i++ → 2; test 2 <= 3 is true
stack main
  sum : int = 1
  i : int = 2 *
@ 4 | body: sum = 3
stack main
  sum : int = 3 *
  i : int = 2
@ 3 | i++ → 3; 3 <= 3 is true
stack main
  sum : int = 3
  i : int = 3 *
@ 4 | body: sum = 6
stack main
  sum : int = 6 *
  i : int = 3
@ 3 | i++ → 4; 4 <= 3 is false, so the loop ends and i goes out of scope
stack main
  sum : int = 6
  i : int = 4 *
@ 5 | after the loop: only sum remains
stack main
  sum : int = 6
:::

:::tip Off-by-one errors
For *n* iterations over indices 0…n−1, write `for (int i = 0; i < n; i++)`: start at 0, compare with `<`. Arrays (Module 06) are indexed from 0, so `i <= n` reads one element past the end, a buffer overflow.
:::

:::quiz single
How many times does `for (int i = 3; i < 10; i += 2)` iterate?
- [ ] 3
- [x] 4
- [ ] 5
- [ ] 7
> i takes the values 3, 5, 7, 9, then 11 fails the test: 4 iterations.
:::

:::quiz multi
Which loops run exactly 10 times?
- [x] `for (int i = 0; i < 10; i++)`
- [ ] `for (int i = 0; i <= 10; i++)`
- [x] `for (int i = 10; i > 0; i--)`
- [x] `for (int i = 1; i <= 10; i++)`
- [ ] `for (int i = 0; i < 10; i += 2)`
> `i <= 10` from 0 runs 11 times, and stepping by 2 runs 5 times.
:::

:::exercise Primality test
Write `int is_prime(unsigned n)`: returns 1 if `n` is prime, otherwise 0. Use trial division by 2 and then by odd numbers `i` while `i <= n / i` (that is `i*i <= n`, written so that `i*i` cannot overflow). 0 and 1 are not prime.
```c starter
int is_prime(unsigned n) {
    return n % 2 == 1;
}
```
```c solution
int is_prime(unsigned n) {
    if (n < 2)
        return 0;
    if (n % 2 == 0)
        return n == 2;
    for (unsigned i = 3; i <= n / i; i += 2) {
        if (n % i == 0)
            return 0;
    }
    return 1;
}
```
```c tests
int main(void) {
    CHECK_INT(is_prime(0), 0);  CHECK_INT(is_prime(1), 0);
    CHECK_INT(is_prime(2), 1);  CHECK_INT(is_prime(3), 1);
    CHECK_INT(is_prime(9), 0);  CHECK_INT(is_prime(97), 1);
    CHECK_INT(is_prime(1000003), 1);  CHECK_INT(is_prime(1000001), 0);
    CHECK_INT(is_prime(4294967291u), 1);
    return CM_DONE();
}
```
- **L2–L3** 0 and 1 are not prime by definition.
- **L4–L5** Handle the even numbers in one step: 2 is the only even prime. `n == 2` evaluates to 1 or 0.
- **L6** Try odd divisors only. If `n` has a divisor above √n, it also has one below √n, so stopping at √n is enough. `i <= n / i` is equivalent to `i * i <= n` but cannot overflow: for n near 2³², `i * i` would wrap around.
- **L7–L8** Found a divisor: not prime.
- **L10** No divisor up to √n: prime. The largest 32-bit prime, 4294967291, needs about 32768 iterations, which is instant.
:::

## 4.5 break, continue and goto

- `break` exits the innermost loop (or `switch`) immediately.
- `continue` skips the rest of the current iteration and goes on with the next one (in a `for` loop, it runs the step expression first).
- `goto label;` jumps to `label:` in the same function. Avoid it for ordinary control flow. In C, its one idiomatic use is **centralised cleanup on error**, which you will see in Module 09.

```c
#include <stdio.h>

int main(void) {
    for (int i = 1; i <= 10; i++) {
        if (i % 3 == 0)
            continue;                 /* skip multiples of 3 */
        if (i > 8)
            break;                    /* stop the loop completely */
        printf("%d ", i);
    }
    printf("\n");

    int grid[3][3] = {{1, 2, 3}, {4, 42, 6}, {7, 8, 9}};
    int found_r = -1, found_c = -1;
    for (int r = 0; r < 3; r++) {
        for (int c = 0; c < 3; c++) {
            if (grid[r][c] == 42) {
                found_r = r;
                found_c = c;
                goto done;            /* break only leaves the inner loop; goto leaves both */
            }
        }
    }
done:
    printf("42 found at row %d, column %d\n", found_r, found_c);
    return 0;
}
```

:::quiz single
In a nested loop, `break` inside the inner loop…
- [x] exits only the inner loop; the outer loop continues
- [ ] exits both loops
- [ ] exits the function
- [ ] skips to the next iteration of the inner loop
> `break` affects the innermost enclosing loop or switch only. To leave several loops, use a flag, `return` from a helper function, or `goto`.
:::

:::quiz multi
Which statements are true?
- [x] `continue` in a `for` loop still executes the step expression (e.g. `i++`)
- [x] `break` inside a `switch` that is inside a loop leaves only the `switch`
- [ ] `goto` can jump into another function
- [x] Moving a nested search into its own function and using `return` is often cleaner than `goto`
> `goto` is limited to labels in the same function.
:::

:::exercise Greatest common divisor
Write `unsigned gcd(unsigned a, unsigned b)` using Euclid's algorithm: while `b` is non-zero, replace `(a, b)` with `(b, a % b)`, then return `a`. Define `gcd(0, 0) = 0`.
```c starter
unsigned gcd(unsigned a, unsigned b) {
    return 1;
}
```
```c solution
unsigned gcd(unsigned a, unsigned b) {
    while (b != 0) {
        unsigned r = a % b;
        a = b;
        b = r;
    }
    return a;
}
```
```c tests
int main(void) {
    CHECK_UINT(gcd(12, 18), 6u);
    CHECK_UINT(gcd(17, 5), 1u);
    CHECK_UINT(gcd(0, 9), 9u);
    CHECK_UINT(gcd(9, 0), 9u);
    CHECK_UINT(gcd(0, 0), 0u);
    CHECK_UINT(gcd(1071, 462), 21u);
    CHECK_UINT(gcd(4294967295u, 65535u), 65535u);
    return CM_DONE();
}
```
- **L2** Euclid's invariant: gcd(a, b) = gcd(b, a mod b). Repeat until the second number is 0.
- **L3** Compute the remainder first, because the next line overwrites `a`.
- **L4–L5** Shift the pair: the new `a` is the old `b`, and the new `b` is the remainder. (A swap through a temporary variable, since C has no tuple assignment.)
- **L7** gcd(a, 0) = a. If both inputs are 0 the loop never runs and 0 is returned, matching our definition. The remainders shrink at least as fast as the Fibonacci numbers, so Euclid needs at most about 47 iterations for 32-bit inputs.
:::

## 4.6 Loop patterns

Most loops are one of a few patterns:

| Pattern | Shape | Example |
|---|---|---|
| **Accumulate** | `total = 0; for (...) total += f(i);` | sums, products, string building |
| **Count** | `count = 0; for (...) if (cond) count++;` | matches, vowels, primes |
| **Search** | `for (...) if (cond) { found = i; break; }` | first match, membership |
| **Extremum** | `best = first; for (...) if (x > best) best = x;` | max, min, argmax |
| **Nested** | `for (r ...) for (c ...)` | grids, tables, pairs |
| **Until convergence** | `do { x = step(x); } while (fabs(change) > tol);` | Newton's method, simulations |

```c
#include <stdio.h>
#include <math.h>

int main(void) {
    double x = 2.0, guess = 1.0, prev;
    int iterations = 0;
    do {                                         /* Newton's method for sqrt(x) */
        prev = guess;
        guess = 0.5 * (guess + x / guess);
        iterations++;
    } while (fabs(guess - prev) > 1e-15);
    printf("sqrt(2) ~ %.15f after %d iterations (library: %.15f)\n", guess, iterations, sqrt(2.0));

    for (int row = 0; row < 5; row++) {          /* nested: a right-aligned triangle */
        for (int s = 0; s < 4 - row; s++)
            putchar(' ');
        for (int k = 0; k <= row; k++)
            printf("* ");
        putchar('\n');
    }
    return 0;
}
```

:::quiz single
Which pattern finds the index of the largest element?
- [ ] Accumulate
- [x] Extremum (keeping the best value *and* its index)
- [ ] Count
- [ ] Until convergence
> Track `best_value` and `best_index`, updating both whenever a larger value is found.
:::

:::quiz multi
For a search loop that stops at the first match, which statements are good practice?
- [x] Initialise a result variable to a "not found" value (such as −1) before the loop
- [x] `break` (or `return`) as soon as the match is found
- [ ] Keep looping after a match, in case a better one appears
- [x] Check the result after the loop to tell "found" from "not found"
> "First match" means stop at the first one. If you want the *best* match, that is the extremum pattern, which must scan everything.
:::

:::exercise Sum of multiples
Write `long long sum_multiples(int limit, int a, int b)` that returns the sum of all positive integers **below** `limit` that are divisible by `a` **or** by `b` (each number counted once). For example `sum_multiples(10, 3, 5) = 3+5+6+9 = 23`. Assume `a, b ≥ 1`.
```c starter
long long sum_multiples(int limit, int a, int b) {
    return 0;
}
```
```c solution
long long sum_multiples(int limit, int a, int b) {
    long long total = 0;
    for (int n = 1; n < limit; n++) {
        if (n % a == 0 || n % b == 0)
            total += n;
    }
    return total;
}
```
```c tests
int main(void) {
    CHECK_INT(sum_multiples(10, 3, 5), 23);
    CHECK_INT(sum_multiples(1000, 3, 5), 233168);
    CHECK_INT(sum_multiples(1, 3, 5), 0);
    CHECK_INT(sum_multiples(16, 3, 3), 45);
    CHECK_INT(sum_multiples(1000000, 7, 11), 110389889610LL);
    return CM_DONE();
}
```
- **L2** The accumulator is `long long`, because for large limits the sum exceeds 2³¹ (the last test sums to about 1.1 × 10¹¹).
- **L3** Visit every candidate below the limit. The `<` comparison excludes `limit` itself, as specified.
- **L4–L5** `||` counts a number once even when it is a multiple of both (15 for 3 and 5). Adding inside a single `if` avoids double counting.
- **L7** Return the total. (There is also an O(1) formula using arithmetic series and inclusion–exclusion: S(a) + S(b) − S(lcm(a, b)).)
:::

## Module project: an ASCII Mandelbrot renderer

**Goal.** Render the Mandelbrot set as ASCII art, using only loops, conditions and floating-point arithmetic. For each character cell, map it to a complex number c = x + iy, iterate z → z² + c starting from z = 0, and count how many iterations it takes for |z| to exceed 2 (maximum 80). Points that never escape are in the set (`@`). Others get a character from a "palette" according to how fast they escaped. Finally, print a histogram of the escape counts.

:::answer Full solution with line-by-line explanation
```c
#include <stdio.h>

#define W 72
#define H 28
#define MAX_ITER 80

int main(void) {
    const char *palette = " .:-=+*#%";
    int levels = 9;
    double x_min = -2.2, x_max = 0.8, y_min = -1.2, y_max = 1.2;
    long histogram[10] = {0};

    for (int row = 0; row < H; row++) {
        double ci = y_max - (y_max - y_min) * row / (H - 1);
        for (int col = 0; col < W; col++) {
            double cr = x_min + (x_max - x_min) * col / (W - 1);
            double zr = 0.0, zi = 0.0;
            int iter = 0;
            while (iter < MAX_ITER && zr * zr + zi * zi <= 4.0) {
                double new_zr = zr * zr - zi * zi + cr;
                zi = 2.0 * zr * zi + ci;
                zr = new_zr;
                iter++;
            }
            if (iter == MAX_ITER) {
                putchar('@');
                histogram[9]++;
            } else {
                int level = iter * levels / MAX_ITER;
                putchar(palette[level]);
                histogram[level]++;
            }
        }
        putchar('\n');
    }

    long total = (long)W * H, max_count = 0;
    for (int k = 0; k < 10; k++)
        if (histogram[k] > max_count)
            max_count = histogram[k];
    printf("\nEscape-speed histogram (%ld cells):\n", total);
    for (int k = 0; k < 10; k++) {
        printf("%c %5ld |", k < 9 ? palette[k] : '@', histogram[k]);
        int bar = (int)(histogram[k] * 50 / max_count);
        for (int b = 0; b < bar; b++)
            putchar('#');
        putchar('\n');
    }
    return 0;
}
```
- **L3–L5** The image size in characters and the iteration cap. More iterations give finer detail at the set's boundary.
- **L8–L9** The palette, from fast escape (space) to slow (`%`). `palette[k]` indexes a string literal like an array. There are 9 levels plus `@` for "inside".
- **L10** The rectangle of the complex plane to draw. The interesting part of the set lies within −2.2…0.8 on the real axis.
- **L11** `histogram[10] = {0}` creates a 10-element array, all zeros (Module 06). Slot 9 counts the points inside the set.
- **L13–L14** Outer loop over rows. Map the row index to the imaginary part `ci`: row 0 is the top (`y_max`), row H−1 the bottom. `(y_max - y_min) * row / (H - 1)` is evaluated left to right in `double` because the first operand is a `double`.
- **L15–L16** Inner loop over columns, mapping each one to the real part `cr`.
- **L17–L18** Start the iteration at z = 0 with zero iterations counted.
- **L19** Loop while we haven't hit the cap **and** |z|² ≤ 4 (|z| ≤ 2). Comparing squared magnitudes avoids a square root. Once |z| > 2 the sequence is guaranteed to escape to infinity. `&&` short-circuits, so the cap is checked first.
- **L20–L22** Complex squaring by hand: (a + bi)² = a² − b² + 2abi, plus c. The new real part goes into a temporary first, because computing `zi` still needs the **old** `zr`. Updating `zr` in place would be a subtle bug.
- **L23** Count the iteration.
- **L25–L27** Never escaped: a point of the set. Print `@` and count it in slot 9.
- **L28–L31** Escaped after `iter` steps: scale 0…79 to 0…8 with integer arithmetic, print that palette character and count it.
- **L34** End of the row.
- **L37–L40** Find the largest histogram bucket so the bars can be scaled to at most 50 characters (the extremum pattern). `(long)W * H` makes sure the multiplication is done in `long`.
- **L41–L48** Print one bar per bucket: the palette character, the count, then a scaled bar. `histogram[k] * 50 / max_count` multiplies **before** dividing, which keeps precision in integer arithmetic.
:::
