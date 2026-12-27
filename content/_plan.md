## Study plan and how the course is weighted

The course runs to about **270 hours** and is deliberately **unequal**. C is the language of memory, so the heaviest weight goes to what makes C programmers effective and safe: **how data is laid out in memory, pointers, the heap and ownership, data structures built by hand, undefined behaviour and performance**. Part II (memory and pointers) and Part III (real programs) together make up more than half of the course.

| Part | Modules | Level | Hours |
|---|---|---|---|
| I · Foundations | 01–05 | Beginner | 38 h |
| II · Memory and Pointers ★ | 06–11 | Intermediate | 56 h |
| III · Building Real Programs ★ | 12–18 | Advanced | 70 h |
| IV · Systems and Expert | 19–21 | Expert | 36 h |
| V · Professional C | 22–25 | Expert | 40 h |
| VI · Going Further | 26–29 | Advanced | 32 h |

**Choose a pace**

| Pace | Daily time | Finishes in | Suggested rhythm |
|---|---|---|---|
| Steady | 1 h/day | about 8 months | one section a day, the module project at the weekend |
| Focused | 2 h/day | about 17 weeks | one module per 4–5 days |
| Intensive | 5 h/day | about 7 weeks | one module per 2 days, project included |

**The method that works**

1. **Predict, then run.** Before pressing ▶ Run, write down what you expect the program to print. Wrong predictions are where learning happens.
2. **Break things on purpose.** Remove a `free`, read one element past the end, overflow an `int` — with 🛡 Sanitizers on — and read the report. Learning to read AddressSanitizer output is a core skill.
3. **Step through every 🧠 memory diagram** in Modules 5, 7, 9, 10, 14 and 19 until stack frames, heap blocks and arrows become second nature. Draw your own on paper for the exercises.
4. **Solve every auto-graded exercise** (one per concept): press ▶ Run tests until all pass, then read the line-by-line walkthrough even if you passed — it often shows a subtlety you got right by luck.
5. **Quizzes are not optional.** Retry until you are correct *and* can explain why each wrong option is wrong.
6. **Build each module project yourself first.** Open the solution only to compare — then type it in and run it.
7. **Compile locally too.** Install GCC or Clang and use `-std=c17 -Wall -Wextra -g -fsanitize=address,undefined` for everything you write.
8. **Spaced repetition:** once a week, do 20 questions in the [Practice Arena](arena.html), drawn from your review deck.

**Prerequisites:** none for Part I. Some comfort with another programming language helps but isn't required. Parts III–V assume Parts I and II; Module 20 needs Linux or macOS (or WSL on Windows) to run everything locally.
