---
title: "Capstone: Building a Programming Language"
part: Part IV · Systems and Expert
focus: ★★★ Capstone
time: 14 h
summary: Everything in the course comes together in an interpreter — a lexer that turns characters into tokens; grammars, precedence and recursive-descent parsing; abstract syntax trees as tagged unions; a stack-based virtual machine with a bytecode instruction set; code generation by tree traversal; constant folding as a first optimisation; control flow with jumps and backpatching. Project: Tiny, a complete language with variables, arithmetic, comparisons, if/else and while loops, compiled to bytecode and executed by a VM, with error messages and a disassembler.
---

How does a computer run `while (n < 40) { n = n + 1; }`? Somebody wrote a program that reads that text and makes it happen — and that program is very likely written in C: CPython, Ruby, Lua, PHP, Perl and the JVM's core all are. This capstone builds a complete language implementation, and it exercises nearly everything from the course: strings and parsing (modules 8 and 13), structs, unions and enums (10), recursion (16), dynamic memory and data structures (9, 14, 15), function pointers (11) and careful error handling (17).

:::flow The pipeline of a bytecode interpreter
source text -> [lexer] -> tokens -> [parser] -> syntax tree -> [compiler] -> bytecode -> [VM] -> output
:::

## 21.1 Lexing: from characters to tokens

The **lexer** (scanner) groups characters into **tokens** — the "words" of the language — and throws away whitespace and comments. Each token has a kind, the text it came from and, for numbers, a value:

:::figure The line `let total = 3 * (n + 12);` as a token stream. The parser never looks at characters again — only at token kinds
<svg class="dg" viewBox="0 0 680 120" width="680" role="img">
<g class="mono sm">
<rect class="boxa" x="10" y="20" width="56" height="44" rx="5"/><text x="38" y="40" text-anchor="middle">let</text><text x="38" y="57" text-anchor="middle" class="t-mut" font-size="9.5">LET</text>
<rect class="boxg" x="72" y="20" width="70" height="44" rx="5"/><text x="107" y="40" text-anchor="middle">total</text><text x="107" y="57" text-anchor="middle" class="t-mut" font-size="9.5">IDENT</text>
<rect class="box" x="148" y="20" width="56" height="44" rx="5"/><text x="176" y="40" text-anchor="middle">=</text><text x="176" y="57" text-anchor="middle" class="t-mut" font-size="9.5">ASSIGN</text>
<rect class="boxw" x="210" y="20" width="56" height="44" rx="5"/><text x="238" y="40" text-anchor="middle">3</text><text x="238" y="57" text-anchor="middle" class="t-mut" font-size="9.5">NUM 3</text>
<rect class="box" x="272" y="20" width="50" height="44" rx="5"/><text x="297" y="40" text-anchor="middle">*</text><text x="297" y="57" text-anchor="middle" class="t-mut" font-size="9.5">STAR</text>
<rect class="box" x="328" y="20" width="56" height="44" rx="5"/><text x="356" y="40" text-anchor="middle">(</text><text x="356" y="57" text-anchor="middle" class="t-mut" font-size="9.5">LPAREN</text>
<rect class="boxg" x="390" y="20" width="56" height="44" rx="5"/><text x="418" y="40" text-anchor="middle">n</text><text x="418" y="57" text-anchor="middle" class="t-mut" font-size="9.5">IDENT</text>
<rect class="box" x="452" y="20" width="50" height="44" rx="5"/><text x="477" y="40" text-anchor="middle">+</text><text x="477" y="57" text-anchor="middle" class="t-mut" font-size="9.5">PLUS</text>
<rect class="boxw" x="508" y="20" width="56" height="44" rx="5"/><text x="536" y="40" text-anchor="middle">12</text><text x="536" y="57" text-anchor="middle" class="t-mut" font-size="9.5">NUM 12</text>
<rect class="box" x="570" y="20" width="50" height="44" rx="5"/><text x="595" y="40" text-anchor="middle">)</text><text x="595" y="57" text-anchor="middle" class="t-mut" font-size="9.5">RPAREN</text>
<rect class="box" x="626" y="20" width="44" height="44" rx="5"/><text x="648" y="40" text-anchor="middle">;</text><text x="648" y="57" text-anchor="middle" class="t-mut" font-size="9.5">SEMI</text>
</g>
<text x="10" y="92" class="sm t-mut">Each token also records where it came from (a pointer into the source and a length, plus the line number), so errors can say:</text>
<text x="10" y="110" class="sm mono t-bad">line 3: error at ')': expected an expression</text>
</svg>
:::

A lexer is a loop with a `switch` on the current character: skip whitespace, read a run of digits as a number, a run of letters as an identifier (then check whether it's a keyword), and one or two characters as an operator (`<` vs `<=`). This is a hand-written **finite-state machine** — exactly how production compilers lex.

:::quiz single
Why does a lexer read `<=` as one token rather than `<` followed by `=`?
- [ ] Because `=` alone is never valid
- [x] The "maximal munch" rule: at each position, take the longest sequence of characters that forms a valid token
- [ ] Because tokens must be two characters long
- [ ] It's an arbitrary convention without consequences
> Maximal munch is why `x+++y` lexes as `x ++ + y` in C.
:::

:::quiz multi
Which are typically the lexer's job?
- [x] Skipping whitespace and comments
- [x] Converting digit sequences into numeric values
- [x] Recognising keywords such as `while`
- [ ] Checking that parentheses are balanced
> Balance and nesting are structure — the parser's job.
:::

:::exercise A lexer for arithmetic
Write `int lex_arith(const char *s, Tok *out, int max)` producing tokens: numbers (`K_NUM`, value in `num`), identifiers (`K_IDENT`: a letter or `_` followed by letters, digits or `_`, stored in `text`, at most 15 characters) and the operators `+ - * / ( )` (`K_OP`, the character in `text`). Skip whitespace. Return the number of tokens, or −1 for an invalid character, an identifier that's too long or more than `max` tokens.
```c starter
#include <ctype.h>
#include <string.h>

typedef enum { K_NUM, K_IDENT, K_OP } Kind;
typedef struct { Kind kind; long num; char text[16]; } Tok;

int lex_arith(const char *s, Tok *out, int max) {
    int n = 0;
    for (; *s && n < max; s++) {
        if (isspace((unsigned char)*s)) continue;
        memset(&out[n], 0, sizeof out[n]);
        if (isdigit((unsigned char)*s)) { out[n].kind = K_NUM; out[n].num = *s - '0'; }
        else { out[n].kind = K_OP; out[n].text[0] = *s; }
        n++;
    }
    return n;
}
```
```c solution
#include <ctype.h>
#include <string.h>

typedef enum { K_NUM, K_IDENT, K_OP } Kind;
typedef struct { Kind kind; long num; char text[16]; } Tok;

int lex_arith(const char *s, Tok *out, int max) {
    int n = 0;
    while (*s) {
        unsigned char c = (unsigned char)*s;
        if (isspace(c)) {
            s++;
            continue;
        }
        if (n == max)
            return -1;
        Tok *t = &out[n];
        memset(t, 0, sizeof *t);
        if (isdigit(c)) {
            t->kind = K_NUM;
            while (isdigit((unsigned char)*s))
                t->num = t->num * 10 + (*s++ - '0');
        } else if (isalpha(c) || c == '_') {
            t->kind = K_IDENT;
            size_t len = 0;
            while (isalnum((unsigned char)*s) || *s == '_') {
                if (len == sizeof t->text - 1)
                    return -1;
                t->text[len++] = *s++;
            }
        } else if (strchr("+-*/()", c)) {
            t->kind = K_OP;
            t->text[0] = *s++;
        } else {
            return -1;
        }
        n++;
    }
    return n;
}
```
```c tests
#include <string.h>
int main(void) {
    Tok t[16];
    CHECK_INT(lex_arith("  12+x_1*( 345 )", t, 16), 7);
    CHECK(t[0].kind == K_NUM && t[0].num == 12);
    CHECK(t[1].kind == K_OP && t[1].text[0] == '+');
    CHECK(t[2].kind == K_IDENT && strcmp(t[2].text, "x_1") == 0);
    CHECK(t[4].kind == K_OP && t[4].text[0] == '(');
    CHECK(t[5].kind == K_NUM && t[5].num == 345);
    CHECK_INT(lex_arith("a % b", t, 16), -1);
    CHECK_INT(lex_arith("averyveryverylongname", t, 16), -1);
    CHECK_INT(lex_arith("1 2 3", t, 2), -1);
    CHECK_INT(lex_arith("   ", t, 16), 0);
    return CM_DONE();
}
```
- **L9–L14** The main loop, with no `s++` in the loop header: each branch consumes exactly as many characters as its token uses. Whitespace is skipped.
- **L15–L16** Check for room **before** writing a token (the starter silently stopped at `max`).
- **L17–L18** Start from a zeroed token, so `text` is always NUL-terminated.
- **L19–L22** A number consumes **all** its digits: maximal munch. The starter made one token per character, so `12` became `1` and `2`.
- **L23–L30** An identifier: letters, digits and underscores, with a length check that leaves room for the terminator.
- **L31–L33** One-character operators. `strchr` is a compact way to test membership of a set of characters (safe here, since `c` is never `'\0'` inside the loop).
- **L34–L36** Anything else, like `%`, is an error, not silently treated as an operator.
:::

## 21.2 Grammars and recursive descent

A **grammar** defines which token sequences are valid programs, and what structure they have. Precedence and associativity are encoded by layering the rules: each level handles one group of operators and calls the next, tighter-binding level for its operands.

```text
expression → term ( ("+" | "-") term )*
term       → unary ( ("*" | "/") unary )*
unary      → "-" unary | primary
primary    → NUMBER | IDENT | "(" expression ")"
```

**Recursive descent** turns each rule into one C function. A `( … )*` repetition becomes a loop, alternatives become `if`s, and a nested rule becomes a call. Because `term` handles `*` before control returns to `expression`, multiplication binds tighter than addition; because each loop folds operands left to right, `10 - 4 - 3` means `(10 − 4) − 3`.

:::figure How the grammar's layering decides the tree shape. The deeper a rule sits in the grammar, the lower its operators sit in the tree — and the earlier they are evaluated
<svg class="dg" viewBox="0 0 680 200" width="680" role="img">
<text x="160" y="20" text-anchor="middle" class="sm b">1 + 2 * 3  →  7</text>
<line class="ln2" x1="160" y1="45" x2="90" y2="100"/><line class="ln2" x1="160" y1="45" x2="230" y2="100"/>
<line class="ln2" x1="230" y1="100" x2="180" y2="160"/><line class="ln2" x1="230" y1="100" x2="280" y2="160"/>
<g class="mono">
<circle class="boxa" cx="160" cy="45" r="18"/><text x="160" y="50" text-anchor="middle">+</text>
<circle class="boxw" cx="90" cy="100" r="18"/><text x="90" y="105" text-anchor="middle">1</text>
<circle class="boxa" cx="230" cy="100" r="18"/><text x="230" y="105" text-anchor="middle">*</text>
<circle class="boxw" cx="180" cy="160" r="18"/><text x="180" y="165" text-anchor="middle">2</text>
<circle class="boxw" cx="280" cy="160" r="18"/><text x="280" y="165" text-anchor="middle">3</text>
</g>
<text x="500" y="20" text-anchor="middle" class="sm b">(1 + 2) * 3  →  9</text>
<line class="ln2" x1="500" y1="45" x2="430" y2="100"/><line class="ln2" x1="500" y1="45" x2="570" y2="100"/>
<line class="ln2" x1="430" y1="100" x2="380" y2="160"/><line class="ln2" x1="430" y1="100" x2="480" y2="160"/>
<g class="mono">
<circle class="boxa" cx="500" cy="45" r="18"/><text x="500" y="50" text-anchor="middle">*</text>
<circle class="boxa" cx="430" cy="100" r="18"/><text x="430" y="105" text-anchor="middle">+</text>
<circle class="boxw" cx="570" cy="100" r="18"/><text x="570" y="105" text-anchor="middle">3</text>
<circle class="boxw" cx="380" cy="160" r="18"/><text x="380" y="165" text-anchor="middle">1</text>
<circle class="boxw" cx="480" cy="160" r="18"/><text x="480" y="165" text-anchor="middle">2</text>
</g>
<text x="340" y="195" text-anchor="middle" class="sm t-mut">parentheses go back to the top rule (expression) from deep inside primary — that's what lets them override precedence</text>
</svg>
:::

:::quiz single
In the grammar above, why is `10 - 4 - 3` evaluated as `(10 − 4) − 3`?
- [ ] Because subtraction is commutative
- [x] Because `expression` parses the first `term`, then loops, combining each new term with the result so far — which makes the operators left-associative
- [ ] Because the lexer reads from left to right
- [ ] It's evaluated as 10 − (4 − 3)
> A right-recursive rule (`expression → term "-" expression`) would give the wrong, right-associative result.
:::

:::quiz multi
Which statements about recursive descent are true?
- [x] Each grammar rule becomes a function
- [x] Operator precedence comes from which rule calls which
- [x] Deeply nested input can overflow the C stack unless nesting depth is limited
- [ ] It requires a parser-generator tool
> It's the method behind the hand-written parsers of GCC, Clang, Go and many others.
:::

:::exercise A recursive-descent calculator
Write `int eval_expr(const char *s, long *out)` that evaluates an integer expression with `+ - * /`, parentheses, unary minus and spaces, with the usual precedence and left associativity, following the grammar above (without identifiers). Return 1 and the value on success, or 0 for a syntax error (including trailing junk) or a division by zero.
```c starter
#include <ctype.h>

int eval_expr(const char *s, long *out) {
    long v = 0;
    char op = '+';
    while (*s) {
        if (isspace((unsigned char)*s)) { s++; continue; }
        if (isdigit((unsigned char)*s)) {
            long n = 0;
            while (isdigit((unsigned char)*s)) n = n * 10 + (*s++ - '0');
            if (op == '+') v += n; else if (op == '-') v -= n;
            else if (op == '*') v *= n; else if (op == '/') v /= n;
        } else op = *s++;
    }
    *out = v;
    return 1;
}
```
```c solution
#include <ctype.h>

static const char *p;
static int ok;

static long expr(void);

static void skip(void) {
    while (isspace((unsigned char)*p)) p++;
}

static long primary(void) {
    skip();
    if (*p == '(') {
        p++;
        long v = expr();
        skip();
        if (*p == ')') p++; else ok = 0;
        return v;
    }
    if (*p == '-') {
        p++;
        return -primary();
    }
    if (isdigit((unsigned char)*p)) {
        long v = 0;
        while (isdigit((unsigned char)*p)) v = v * 10 + (*p++ - '0');
        return v;
    }
    ok = 0;
    return 0;
}

static long term(void) {
    long v = primary();
    for (;;) {
        skip();
        if (*p == '*') { p++; v *= primary(); }
        else if (*p == '/') {
            p++;
            long d = primary();
            if (d == 0) { ok = 0; return 0; }
            v /= d;
        } else return v;
    }
}

static long expr(void) {
    long v = term();
    for (;;) {
        skip();
        if (*p == '+') { p++; v += term(); }
        else if (*p == '-') { p++; v -= term(); }
        else return v;
    }
}

int eval_expr(const char *s, long *out) {
    p = s;
    ok = 1;
    long v = expr();
    skip();
    if (!ok || *p != '\0')
        return 0;
    *out = v;
    return 1;
}
```
```c tests
int main(void) {
    long v = 0;
    CHECK(eval_expr("2+3*4", &v) && v == 14);
    CHECK(eval_expr("(2+3)*4", &v) && v == 20);
    CHECK(eval_expr("10 - 4 - 3", &v) && v == 3);
    CHECK(eval_expr("100 / 7 * 7", &v) && v == 98);
    CHECK(eval_expr("-(2+3)*-2", &v) && v == 10);
    CHECK(eval_expr("  7 ", &v) && v == 7);
    CHECK_INT(eval_expr("8/(3-3)", &v), 0);
    CHECK_INT(eval_expr("2+", &v), 0);
    CHECK_INT(eval_expr("2 3", &v), 0);
    CHECK_INT(eval_expr("(1+2", &v), 0);
    return CM_DONE();
}
```
- **L3–L4** The parser's state: the current position in the input, and an "everything is fine" flag that any rule can clear.
- **L6** A forward declaration, because the grammar is recursive (`primary` calls `expr`).
- **L12–L32** `primary`: a parenthesised expression (which must be closed), a unary minus applied to another primary, or a number. Anything else is a syntax error.
- **L34–L46** `term`: one operand, then a loop over `*` and `/`, folding left to right. Division by zero is reported as an error rather than executed.
- **L48–L56** `expr`: the same pattern one level up, for `+` and `-`. Since its operands come from `term`, `*` and `/` have already been applied inside them — precedence falls out of the call structure.
- **L58–L67** Start at the beginning, parse one expression, and insist that **all** input was consumed — `2 3` parses `2` and then stops at `3`, which is trailing junk. The starter applied operators strictly left to right (`2+3*4` gave 20), ignored parentheses, and accepted anything.
:::

## 21.3 Abstract syntax trees

Evaluating while parsing works for a calculator, but a real language needs to analyse and transform the program first. The parser therefore builds an **abstract syntax tree** (AST): a tree of nodes whose kind is a tag, with children for the operands — the tagged-union pattern of module 10. Step through the tree for `2 * (3 + 4)`:

:::mem The AST for 2 * (3 + 4) as heap nodes
```c
#include <stdlib.h>

typedef enum { N_NUM, N_ADD, N_MUL } Kind;
typedef struct Node { Kind kind; long value; struct Node *left, *right; } Node;

static Node *mk(Kind k, long v, Node *l, Node *r) {
    Node *n = malloc(sizeof *n);
    *n = (Node){k, v, l, r};
    return n;
}

int main(void) {
    Node *sum = mk(N_ADD, 0, mk(N_NUM, 3, NULL, NULL), mk(N_NUM, 4, NULL, NULL));
    Node *root = mk(N_MUL, 0, mk(N_NUM, 2, NULL, NULL), sum);
    (void)root;
    return 0;
}
```
@ 13 | the leaves 3 and 4 are built first, then the + node that owns them
stack main
  sum : Node* -> #n3 *
heap
  #n1 : Node = kind=NUM | value=3 | left->NULL | right->NULL *
  #n2 : Node = kind=NUM | value=4 | left->NULL | right->NULL *
  #n3 : Node = kind=ADD | value=0 | left->#n1 | right->#n2 *
@ 14 | the root * node: its left child is the leaf 2, its right child the whole (3 + 4) subtree
stack main
  sum : Node* -> #n3
  root : Node* -> #n5 *
heap
  #n5 : Node = kind=MUL | value=0 | left->#n4 | right->#n3 *
  #n4 : Node = kind=NUM | value=2 | left->NULL | right->NULL *
  #n3 : Node = kind=ADD | value=0 | left->#n1 | right->#n2
  #n1 : Node = kind=NUM | value=3 | left->NULL | right->NULL
  #n2 : Node = kind=NUM | value=4 | left->NULL | right->NULL
:::

The parentheses are gone — the tree's **shape** records the grouping. Every later phase (type checking, optimisation, code generation) is a recursive walk over this tree. Compilers usually allocate all nodes from one **arena** (a big block, handed out sequentially and freed all at once) instead of thousands of individual `malloc`s.

:::quiz single
Why does an AST have no nodes for parentheses?
- [ ] Parentheses are removed by the lexer
- [x] Their only job is to group, and the tree structure already represents the grouping
- [ ] They become comment nodes
- [ ] Parentheses are not allowed in expressions
> That's what "abstract" means: the tree keeps meaning and drops syntax.
:::

:::quiz multi
Which statements about AST design in C are true?
- [x] A `kind` enum plus a `switch` in every pass is the classic design
- [x] Allocating nodes from an arena makes freeing the whole tree a single operation
- [x] A postorder traversal visits operands before their operator — the order needed for evaluation
- [ ] An AST must be a binary tree
> Statement lists, function calls and blocks have any number of children.
:::

:::exercise Evaluate an AST
Write `long ast_eval(const Node *n, int *err)` that evaluates a tree of `N_NUM`, `N_NEG` (operand in `left`), `N_ADD`, `N_SUB`, `N_MUL` and `N_DIV` nodes. On division by zero set `*err = 1` and return 0 (otherwise leave `*err` unchanged).
```c starter
typedef enum { N_NUM, N_NEG, N_ADD, N_SUB, N_MUL, N_DIV } NodeKind;
typedef struct Node { NodeKind kind; long value; const struct Node *left, *right; } Node;

long ast_eval(const Node *n, int *err) {
    switch (n->kind) {
    case N_NUM: return n->value;
    case N_NEG: return -ast_eval(n->left, err);
    case N_ADD: return ast_eval(n->left, err) + ast_eval(n->right, err);
    case N_SUB: return ast_eval(n->right, err) - ast_eval(n->left, err);
    case N_MUL: return ast_eval(n->left, err) * ast_eval(n->right, err);
    case N_DIV: return ast_eval(n->left, err) / ast_eval(n->right, err);
    }
    return 0;
}
```
```c solution
typedef enum { N_NUM, N_NEG, N_ADD, N_SUB, N_MUL, N_DIV } NodeKind;
typedef struct Node { NodeKind kind; long value; const struct Node *left, *right; } Node;

long ast_eval(const Node *n, int *err) {
    if (n->kind == N_NUM)
        return n->value;
    if (n->kind == N_NEG)
        return -ast_eval(n->left, err);
    long a = ast_eval(n->left, err);
    long b = ast_eval(n->right, err);
    switch (n->kind) {
    case N_ADD: return a + b;
    case N_SUB: return a - b;
    case N_MUL: return a * b;
    case N_DIV:
        if (b == 0) {
            *err = 1;
            return 0;
        }
        return a / b;
    default:
        return 0;
    }
}
```
```c tests
#define NUM(v) (&(Node){N_NUM, (v), 0, 0})
#define BIN(k, l, r) (&(Node){(k), 0, (l), (r)})
int main(void) {
    int err = 0;
    CHECK_INT(ast_eval(BIN(N_MUL, NUM(2), BIN(N_ADD, NUM(3), NUM(4))), &err), 14);
    CHECK_INT(ast_eval(BIN(N_SUB, BIN(N_SUB, NUM(10), NUM(4)), NUM(3)), &err), 3);
    CHECK_INT(ast_eval(BIN(N_DIV, NUM(7), NUM(2)), &err), 3);
    CHECK_INT(ast_eval(BIN(N_NEG, BIN(N_SUB, NUM(1), NUM(5)), NULL), &err), 4);
    CHECK_INT(err, 0);
    CHECK_INT(ast_eval(BIN(N_ADD, NUM(1), BIN(N_DIV, NUM(1), NUM(0))), &err), 1);
    CHECK_INT(err, 1);
    return CM_DONE();
}
```
- **L5–L8** Leaves and the unary node first: they don't have two operands.
- **L9–L10** Evaluate both children — a **postorder** traversal: operands before operator. Computing them into named variables also fixes the evaluation order (left first), which matters once expressions can have side effects. The starter's `N_SUB` subtracted in the wrong order.
- **L11–L14** Combine according to the node's kind.
- **L15–L20** Division by zero is reported through `*err` instead of crashing the interpreter (the starter divided anyway — a crash, and undefined behaviour). Whatever is returned is ignored by a caller that checks `err`, so the enclosing additions just continue harmlessly.
- **L21–L22** The `default` keeps the compiler's `-Wswitch` happy and handles corrupted trees.
:::

## 21.4 A stack-based virtual machine

Walking the tree for every evaluation is slow: it chases pointers and recurses. Most interpreters (CPython, Lua, the JVM, WebAssembly engines) first **compile** to **bytecode** — a flat array of compact instructions for an imaginary machine — and run it in a tight loop. A **stack machine** keeps intermediate values on a stack, so most instructions need no operands: `ADD` pops two values and pushes their sum.

:::figure Running the bytecode for 2 + 3 * 4. Each instruction pops its operands from the top of the stack and pushes its result. The final value is left on top
<svg class="dg" viewBox="0 0 680 200" width="680" role="img">
<g class="mono sm">
<text x="60" y="20" text-anchor="middle">CONST 2</text><text x="170" y="20" text-anchor="middle">CONST 3</text><text x="280" y="20" text-anchor="middle">CONST 4</text><text x="400" y="20" text-anchor="middle" class="t-acc">MUL</text><text x="520" y="20" text-anchor="middle" class="t-acc">ADD</text>
<rect class="boxw" x="30" y="150" width="60" height="30"/><text x="60" y="170" text-anchor="middle">2</text>
<rect class="boxw" x="140" y="150" width="60" height="30"/><text x="170" y="170" text-anchor="middle">2</text>
<rect class="boxg" x="140" y="120" width="60" height="30"/><text x="170" y="140" text-anchor="middle">3</text>
<rect class="boxw" x="250" y="150" width="60" height="30"/><text x="280" y="170" text-anchor="middle">2</text>
<rect class="boxw" x="250" y="120" width="60" height="30"/><text x="280" y="140" text-anchor="middle">3</text>
<rect class="boxg" x="250" y="90" width="60" height="30"/><text x="280" y="110" text-anchor="middle">4</text>
<rect class="boxw" x="370" y="150" width="60" height="30"/><text x="400" y="170" text-anchor="middle">2</text>
<rect class="boxa" x="370" y="120" width="60" height="30"/><text x="400" y="140" text-anchor="middle">12</text>
<rect class="boxa" x="490" y="150" width="60" height="30"/><text x="520" y="170" text-anchor="middle">14</text>
</g>
<text x="400" y="70" text-anchor="middle" class="sm t-mut">pop 4 and 3, push 12</text>
<text x="520" y="100" text-anchor="middle" class="sm t-mut">pop 12 and 2, push 14</text>
<text x="600" y="170" class="sm t-good">result</text>
<text x="20" y="195" class="sm t-mut">stack bottom</text>
</svg>
:::

The VM itself is a loop around a `switch` on the opcode — the **dispatch loop**. Jumps make loops and conditionals possible: `JMP target` sets the program counter; `JZ target` pops a value and jumps only if it is zero (false).

:::quiz single
Which bytecode computes `(1 + 2) * 3` on a stack machine?
- [ ] `CONST 1, CONST 2, CONST 3, ADD, MUL`
- [x] `CONST 1, CONST 2, ADD, CONST 3, MUL`
- [ ] `ADD, MUL, CONST 1, CONST 2, CONST 3`
- [ ] `CONST 3, MUL, CONST 1, CONST 2, ADD`
> The first sequence would compute 1 + (2 × 3) = 7.
:::

:::quiz multi
Which statements about bytecode VMs are true?
- [x] Bytecode is compact and cache-friendly compared with walking an AST
- [x] Operands such as constants or jump targets can be stored inline after the opcode
- [x] The stack depth at each instruction is fixed by the program structure, so a compiler can compute the maximum needed
- [ ] A VM must be implemented in assembly language
> Production VMs add tricks like computed-goto dispatch (a GCC extension), but the structure is this loop.
:::

:::exercise A bytecode VM with jumps
Implement `long vm_run(const long *code)` for this instruction set and return the value on top of the stack at `HALT` (or 0 if the stack is empty): `CONST v` (push v), `LOAD i` / `STORE i` (push or pop into variable i of 8, initially 0), `ADD`, `SUB`, `MUL`, `LT` (pop b, pop a, push a < b), `JZ t` (pop; jump to t if the value is 0), `JMP t` and `HALT`. Operands follow their opcode in the array.
```c starter
enum { CONST, LOAD, STORE, ADD, SUB, MUL, LT, JZ, JMP, HALT };

long vm_run(const long *code) {
    long stack[64], vars[8] = {0};
    int sp = 0, pc = 0;
    for (;;) {
        switch (code[pc++]) {
        case CONST: stack[sp++] = code[pc++]; break;
        case LOAD: stack[sp++] = vars[code[pc++]]; break;
        case STORE: vars[code[pc++]] = stack[--sp]; break;
        case ADD: sp--; stack[sp - 1] += stack[sp]; break;
        case SUB: sp--; stack[sp - 1] -= stack[sp]; break;
        case MUL: sp--; stack[sp - 1] *= stack[sp]; break;
        case LT: sp--; stack[sp - 1] = stack[sp - 1] < stack[sp]; break;
        case JZ: if (stack[--sp]) pc = (int)code[pc]; else pc++; break;
        case JMP: pc = (int)code[pc]; break;
        case HALT: return sp ? stack[sp - 1] : 0;
        }
    }
}
```
```c solution
enum { CONST, LOAD, STORE, ADD, SUB, MUL, LT, JZ, JMP, HALT };

long vm_run(const long *code) {
    long stack[64], vars[8] = {0};
    int sp = 0, pc = 0;
    for (;;) {
        long op = code[pc++];
        switch (op) {
        case CONST: stack[sp++] = code[pc++]; break;
        case LOAD:  stack[sp++] = vars[code[pc++]]; break;
        case STORE: vars[code[pc++]] = stack[--sp]; break;
        case JZ: {
            long cond = stack[--sp];
            long target = code[pc++];
            if (cond == 0)
                pc = (int)target;
            break;
        }
        case JMP: pc = (int)code[pc]; break;
        case HALT: return sp > 0 ? stack[sp - 1] : 0;
        default: {
            long b = stack[--sp], a = stack[--sp];
            stack[sp++] = op == ADD ? a + b : op == SUB ? a - b : op == MUL ? a * b : a < b;
        }
        }
    }
}
```
```c tests
int main(void) {
    long expr[] = {CONST, 2, CONST, 3, CONST, 4, MUL, ADD, HALT};
    CHECK_INT(vm_run(expr), 14);
    long sub[] = {CONST, 10, CONST, 4, SUB, HALT};
    CHECK_INT(vm_run(sub), 6);
    /* sum = 0; i = 1; while (i < 11) { sum = sum + i; i = i + 1; } result sum */
    long sum[] = {CONST, 0, STORE, 0, CONST, 1, STORE, 1,
                  LOAD, 1, CONST, 11, LT, JZ, 31,
                  LOAD, 0, LOAD, 1, ADD, STORE, 0,
                  LOAD, 1, CONST, 1, ADD, STORE, 1, JMP, 8,
                  LOAD, 0, HALT};
    CHECK_INT(vm_run(sum), 55);
    /* f = 1; n = 10; while (0 < n) { f = f * n; n = n - 1; } result f */
    long fact[] = {CONST, 1, STORE, 0, CONST, 10, STORE, 1,
                   CONST, 0, LOAD, 1, LT, JZ, 31,
                   LOAD, 0, LOAD, 1, MUL, STORE, 0,
                   LOAD, 1, CONST, 1, SUB, STORE, 1, JMP, 8,
                   LOAD, 0, HALT};
    CHECK_INT(vm_run(fact), 3628800);
    long empty[] = {HALT};
    CHECK_INT(vm_run(empty), 0);
    return CM_DONE();
}
```
- **L4–L5** The VM's state: an operand stack, the variables, the stack pointer (number of items) and the program counter (index of the next instruction word).
- **L7** Fetch the opcode and advance past it.
- **L9–L11** Instructions with an inline operand read it with a second `code[pc++]`.
- **L12–L18** `JZ`: pop the condition **and** consume the operand, then jump only if the condition is false. The starter jumped when the value was **non-zero** — inverted logic — so every loop exited immediately, or never exited.
- **L19** An unconditional jump just replaces the program counter.
- **L20** Halt and return the result.
- **L21–L24** The binary operators share one path: pop the right operand **first** (it was pushed last), then the left — the order matters for `SUB` and `LT`.
:::

## 21.5 Code generation

Generating stack bytecode from an AST is a **postorder traversal**: emit code for the left operand, then the right, then the operator. When the operator runs, both values are on the stack, in the right order. This is the same order as **Reverse Polish notation** (`2 3 4 * +`), the notation of old HP calculators — the stack machine is an RPN calculator.

:::quiz single
In what order does code generation visit the nodes of `a - b`?
- [ ] SUB, then a, then b
- [x] a, then b, then SUB
- [ ] b, then a, then SUB
- [ ] It doesn't matter for subtraction
> The left operand must be pushed first so the VM pops it second, as `a`.
:::

:::quiz multi
Which statements about this code generator are true?
- [x] It emits each node's instructions exactly once: linear in the tree size
- [x] The maximum stack depth needed equals a property of the tree computable at compile time
- [ ] It needs to know the variables' run-time values
- [x] Translating `if` and `while` requires jumps whose targets may not be known yet
> Forward-jump targets are filled in later — *backpatching* — as in the module project.
:::

:::exercise Compile an AST to bytecode
Write `int gen(const Node *n, long *code, int pos)` that writes stack bytecode for the tree into `code` starting at index `pos`, and returns the index just after the last instruction written. Node kinds: `N_NUM` → `CONST value`; `N_NEG` → code for the operand, then `NEG`; `N_ADD`, `N_SUB`, `N_MUL` → left operand, right operand, then the operator.
```c starter
typedef enum { N_NUM, N_NEG, N_ADD, N_SUB, N_MUL } NodeKind;
typedef struct Node { NodeKind kind; long value; const struct Node *left, *right; } Node;
enum { CONST, NEG, ADD, SUB, MUL, HALT };

int gen(const Node *n, long *code, int pos) {
    if (n->kind == N_NUM) { code[pos++] = CONST; code[pos++] = n->value; return pos; }
    code[pos++] = n->kind == N_NEG ? NEG : n->kind == N_ADD ? ADD : n->kind == N_SUB ? SUB : MUL;
    pos = gen(n->left, code, pos);
    if (n->right) pos = gen(n->right, code, pos);
    return pos;
}
```
```c solution
typedef enum { N_NUM, N_NEG, N_ADD, N_SUB, N_MUL } NodeKind;
typedef struct Node { NodeKind kind; long value; const struct Node *left, *right; } Node;
enum { CONST, NEG, ADD, SUB, MUL, HALT };

int gen(const Node *n, long *code, int pos) {
    switch (n->kind) {
    case N_NUM:
        code[pos++] = CONST;
        code[pos++] = n->value;
        return pos;
    case N_NEG:
        pos = gen(n->left, code, pos);
        code[pos++] = NEG;
        return pos;
    default:
        pos = gen(n->left, code, pos);
        pos = gen(n->right, code, pos);
        code[pos++] = n->kind == N_ADD ? ADD : n->kind == N_SUB ? SUB : MUL;
        return pos;
    }
}
```
```c tests
#define NUM(v) (&(Node){N_NUM, (v), 0, 0})
#define BIN(k, l, r) (&(Node){(k), 0, (l), (r)})
static long run(const long *c) {
    long st[32]; int sp = 0;
    for (int pc = 0;;) {
        long op = c[pc++];
        if (op == CONST) st[sp++] = c[pc++];
        else if (op == NEG) st[sp - 1] = -st[sp - 1];
        else if (op == HALT) return st[sp - 1];
        else { long b = st[--sp], a = st[--sp]; st[sp++] = op == ADD ? a + b : op == SUB ? a - b : a * b; }
    }
}
int main(void) {
    long code[64];
    int n = gen(BIN(N_ADD, NUM(2), BIN(N_MUL, NUM(3), NUM(4))), code, 0);
    CHECK_INT(n, 8);
    CHECK(code[0] == CONST && code[1] == 2 && code[6] == MUL && code[7] == ADD);
    code[n] = HALT;
    CHECK_INT(run(code), 14);
    n = gen(BIN(N_SUB, BIN(N_NEG, NUM(5), NULL), BIN(N_SUB, NUM(1), NUM(10))), code, 0);
    code[n] = HALT;
    CHECK_INT(run(code), 4);
    n = gen(NUM(42), code, 3);
    CHECK_INT(n, 5);
    return CM_DONE();
}
```
- **L7–L10** A leaf becomes a two-word `CONST` instruction; return the new position, so callers can chain.
- **L11–L14** Unary minus: first the code that leaves the operand on the stack, then `NEG`, which negates the top in place.
- **L15–L19** Binary operators in **postorder**: left, right, operator. Threading `pos` through the recursive calls appends each piece after the previous one. The starter emitted the operator **first** (preorder, Polish notation), which a stack machine can't execute.
:::

## 21.6 Optimisation: constant folding

Compilers improve programs by **transforming the tree** before generating code. The simplest and most universal transformation is **constant folding**: an operator whose operands are both constants is replaced by its result at compile time, so `x * (60 * 60 * 24)` multiplies by 86 400 directly. Algebraic identities add more: `x + 0` → `x`, `x * 1` → `x`, and `x * 0` → `0` (safe for integers, as long as `x` has no side effects).

:::figure Folding works bottom-up: after the children are folded, a node may itself become foldable
<svg class="dg" viewBox="0 0 680 190" width="680" role="img">
<defs><marker id="ah211" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<line class="ln2" x1="150" y1="35" x2="90" y2="90"/><line class="ln2" x1="150" y1="35" x2="210" y2="90"/>
<line class="ln2" x1="210" y1="90" x2="170" y2="150"/><line class="ln2" x1="210" y1="90" x2="250" y2="150"/>
<g class="mono">
<circle class="boxa" cx="150" cy="35" r="18"/><text x="150" y="40" text-anchor="middle">*</text>
<circle class="boxg" cx="90" cy="90" r="18"/><text x="90" y="95" text-anchor="middle">x</text>
<circle class="boxa" cx="210" cy="90" r="18"/><text x="210" y="95" text-anchor="middle">*</text>
<circle class="boxw" cx="170" cy="150" r="18"/><text x="170" y="155" text-anchor="middle">60</text>
<circle class="boxw" cx="250" cy="150" r="18"/><text x="250" y="155" text-anchor="middle">60</text>
</g>
<line class="lnA" x1="300" y1="95" x2="380" y2="95" marker-end="url(#ah211)"/><text x="340" y="85" text-anchor="middle" class="sm t-acc">fold</text>
<line class="ln2" x1="500" y1="60" x2="440" y2="120"/><line class="ln2" x1="500" y1="60" x2="560" y2="120"/>
<g class="mono">
<circle class="boxa" cx="500" cy="60" r="18"/><text x="500" y="65" text-anchor="middle">*</text>
<circle class="boxg" cx="440" cy="120" r="18"/><text x="440" y="125" text-anchor="middle">x</text>
<circle class="boxw" cx="560" cy="120" r="22"/><text x="560" y="125" text-anchor="middle">3600</text>
</g>
<text x="500" y="175" text-anchor="middle" class="sm t-mut">5 nodes → 3; at run time one MUL instead of two</text>
</svg>
:::

:::quiz single
Why must folding process the children before the parent?
- [ ] For performance only
- [x] Because a parent like `(2 + 3) * 4` becomes foldable only after its child `2 + 3` has been replaced by the constant 5
- [ ] Because the root can never be folded
- [ ] To avoid stack overflow
> Postorder again: the same traversal order as evaluation and code generation.
:::

:::quiz multi
Which rewrites are always valid for integer expressions without side effects?
- [x] `x + 0` → `x`
- [x] `x * 1` → `x`
- [ ] `x / x` → `1`
- [ ] `x % 1` → `x`
> `x / x` is wrong for x = 0, and `x % 1` is always 0, not x.
:::

:::exercise Constant folding with identities
Write `Node *fold(Node *n)`, which folds the tree **in place** and returns the root of the result (possibly one of `n`'s children). Kinds: `N_NUM` (constant), `N_VAR` (a variable, never folded), `N_ADD` and `N_MUL`. Rules, applied bottom-up: if both operands are constants, turn the node into an `N_NUM` with the result; `e + 0` and `0 + e` → `e`; `e * 1` and `1 * e` → `e`; `e * 0` and `0 * e` → the constant 0.
```c starter
typedef enum { N_NUM, N_VAR, N_ADD, N_MUL } NodeKind;
typedef struct Node { NodeKind kind; long value; struct Node *left, *right; } Node;

Node *fold(Node *n) {
    if ((n->kind == N_ADD || n->kind == N_MUL) && n->left->kind == N_NUM && n->right->kind == N_NUM) {
        n->value = n->kind == N_ADD ? n->left->value + n->right->value : n->left->value * n->right->value;
        n->kind = N_NUM;
    }
    return n;
}
```
```c solution
typedef enum { N_NUM, N_VAR, N_ADD, N_MUL } NodeKind;
typedef struct Node { NodeKind kind; long value; struct Node *left, *right; } Node;

static int is_const(const Node *n, long v) {
    return n->kind == N_NUM && n->value == v;
}

Node *fold(Node *n) {
    if (n->kind != N_ADD && n->kind != N_MUL)
        return n;
    n->left = fold(n->left);
    n->right = fold(n->right);
    Node *l = n->left, *r = n->right;
    if (l->kind == N_NUM && r->kind == N_NUM) {
        n->value = n->kind == N_ADD ? l->value + r->value : l->value * r->value;
        n->kind = N_NUM;
        n->left = n->right = 0;
        return n;
    }
    if (n->kind == N_ADD) {
        if (is_const(r, 0)) return l;
        if (is_const(l, 0)) return r;
    } else {
        if (is_const(r, 1)) return l;
        if (is_const(l, 1)) return r;
        if (is_const(l, 0) || is_const(r, 0)) {
            n->kind = N_NUM;
            n->value = 0;
            n->left = n->right = 0;
        }
    }
    return n;
}
```
```c tests
#define NUM(v) (&(Node){N_NUM, (v), 0, 0})
#define VAR() (&(Node){N_VAR, 0, 0, 0})
#define BIN(k, l, r) (&(Node){(k), 0, (l), (r)})
int main(void) {
    Node *x = VAR();
    Node *r = fold(BIN(N_MUL, x, BIN(N_MUL, NUM(60), NUM(60))));
    CHECK(r->kind == N_MUL && r->left == x && r->right->kind == N_NUM && r->right->value == 3600);
    r = fold(BIN(N_MUL, BIN(N_ADD, NUM(2), NUM(3)), NUM(4)));
    CHECK(r->kind == N_NUM && r->value == 20);
    CHECK(fold(BIN(N_ADD, x, BIN(N_MUL, NUM(0), NUM(9)))) == x);
    CHECK(fold(BIN(N_MUL, BIN(N_ADD, NUM(1), NUM(0)), x)) == x);
    r = fold(BIN(N_MUL, x, BIN(N_ADD, NUM(-3), NUM(3))));
    CHECK(r->kind == N_NUM && r->value == 0);
    CHECK(fold(x) == x);
    return CM_DONE();
}
```
- **L4–L6** A helper: is this node the constant v?
- **L9–L10** Only operator nodes can change; constants and variables are returned as they are.
- **L11–L12** Fold the children **first** and store the (possibly replaced) results back into the node. The starter never recursed, so `x * (60 * 60)` stayed unfolded at depth 2, and `(2 + 3) * 4` couldn't fold at all.
- **L14–L18** Both operands constant: compute now, and turn this node into a constant in place.
- **L20–L22** Additive identity: return the other operand itself — the `+` node simply disappears from the tree. (In a real compiler using an arena, the dropped node costs nothing; with `malloc` it would need freeing.)
- **L24–L25** Multiplicative identity.
- **L26–L30** Annihilator: anything times zero is zero. This is valid here because our expressions have no side effects; a call like `f() * 0` must still call `f`.
:::

## Module project: Tiny — a complete bytecode language

**Goal.** Implement **Tiny**, a small but real programming language:

```text
program    → statement*
statement  → "let" IDENT "=" expression ";"
           | IDENT "=" expression ";"
           | "print" expression ";"
           | "if" "(" expression ")" block ( "else" block )?
           | "while" "(" expression ")" block
block      → "{" statement* "}"
expression → sum ( ("==" | "!=" | "<" | "<=" | ">" | ">=") sum )?
sum        → product ( ("+" | "-") product )*
product    → unary ( ("*" | "/" | "%") unary )*
unary      → ("-" | "!") unary | primary
primary    → NUMBER | IDENT | "(" expression ")"
```

The implementation is a **single-pass compiler**, as in Lua and in Crafting Interpreters' clox: the recursive-descent parser emits bytecode **as it recognises** each construct, without building an AST. Variables are resolved to slot numbers at compile time. Control flow uses jumps whose forward targets aren't known when the jump is emitted, so they are **backpatched**:

:::figure Compiling while (cond) { body }. The exit jump's target isn't known until the body has been compiled, so a placeholder is emitted and patched afterwards
<svg class="dg" viewBox="0 0 680 230" width="680" role="img">
<defs><marker id="ah212" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<g class="mono sm">
<rect class="boxw" x="150" y="15" width="260" height="34" rx="4"/><text x="280" y="37" text-anchor="middle">code for cond</text>
<rect class="boxr" x="150" y="55" width="260" height="34" rx="4"/><text x="280" y="77" text-anchor="middle">JUMP_IF_FALSE  ???  → patched</text>
<rect class="boxw" x="150" y="95" width="260" height="60" rx="4"/><text x="280" y="130" text-anchor="middle">code for body</text>
<rect class="boxa" x="150" y="161" width="260" height="34" rx="4"/><text x="280" y="183" text-anchor="middle">JUMP  loop_start</text>
<rect class="boxg" x="150" y="201" width="260" height="26" rx="4"/><text x="280" y="219" text-anchor="middle">next statement…</text>
</g>
<text x="20" y="37" class="sm t-acc">loop_start →</text>
<path class="lnA" d="M410,178 C480,178 480,32 414,32" fill="none" marker-end="url(#ah212)"/><text x="490" y="105" class="sm t-acc">back to the test</text>
<path class="lnA" d="M150,72 C80,72 80,214 146,214" fill="none" marker-end="url(#ah212)"/><text x="8" y="144" class="sm t-bad">exit if false</text>
<text x="495" y="72" class="sm t-mut">exit_patch = index of ???</text>
<text x="430" y="222" class="sm t-mut">code[exit_patch] = ncode</text>
</svg>
:::

Requirements: error messages with line numbers for lexical, syntax and semantic errors (undefined or redeclared variables); run-time errors for division by zero; wrapping (not undefined) 64-bit arithmetic; a step limit to stop runaway loops; and a disassembler.

:::answer Full solution with line-by-line explanation
```c
#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* ---------------------------------------------------------------- lexer */
typedef enum {
    T_NUM, T_IDENT, T_LET, T_PRINT, T_WHILE, T_IF, T_ELSE,
    T_LPAREN, T_RPAREN, T_LBRACE, T_RBRACE, T_SEMI, T_ASSIGN,
    T_PLUS, T_MINUS, T_STAR, T_SLASH, T_PERCENT,
    T_EQ, T_NE, T_LT, T_LE, T_GT, T_GE, T_NOT, T_EOF, T_ERROR
} TokKind;

typedef struct { TokKind kind; const char *start; int len; long value; int line; } Token;

static const char *src;
static int line = 1;

static Token make(TokKind k, const char *start, int len) {
    return (Token){k, start, len, 0, line};
}

static Token next_token(void) {
    for (;;) {
        while (*src == ' ' || *src == '\t' || *src == '\r' || *src == '\n') {
            if (*src == '\n') line++;
            src++;
        }
        if (src[0] == '/' && src[1] == '/') {
            while (*src && *src != '\n') src++;
            continue;
        }
        break;
    }
    const char *s = src;
    if (*s == '\0') return make(T_EOF, s, 0);
    if (isdigit((unsigned char)*s)) {
        long v = 0;
        while (isdigit((unsigned char)*src)) {
            if (v > (1L << 50)) { Token e = make(T_ERROR, s, (int)(src - s)); e.value = 1; return e; }
            v = v * 10 + (*src++ - '0');
        }
        Token t = make(T_NUM, s, (int)(src - s));
        t.value = v;
        return t;
    }
    if (isalpha((unsigned char)*s) || *s == '_') {
        while (isalnum((unsigned char)*src) || *src == '_') src++;
        int n = (int)(src - s);
        static const struct { const char *w; TokKind k; } kw[] = {
            {"let", T_LET}, {"print", T_PRINT}, {"while", T_WHILE}, {"if", T_IF}, {"else", T_ELSE}};
        for (size_t i = 0; i < sizeof kw / sizeof kw[0]; i++)
            if ((int)strlen(kw[i].w) == n && strncmp(s, kw[i].w, (size_t)n) == 0) return make(kw[i].k, s, n);
        return make(T_IDENT, s, n);
    }
    src++;
    switch (*s) {
    case '(': return make(T_LPAREN, s, 1);
    case ')': return make(T_RPAREN, s, 1);
    case '{': return make(T_LBRACE, s, 1);
    case '}': return make(T_RBRACE, s, 1);
    case ';': return make(T_SEMI, s, 1);
    case '+': return make(T_PLUS, s, 1);
    case '-': return make(T_MINUS, s, 1);
    case '*': return make(T_STAR, s, 1);
    case '/': return make(T_SLASH, s, 1);
    case '%': return make(T_PERCENT, s, 1);
    case '=': if (*src == '=') { src++; return make(T_EQ, s, 2); } return make(T_ASSIGN, s, 1);
    case '!': if (*src == '=') { src++; return make(T_NE, s, 2); } return make(T_NOT, s, 1);
    case '<': if (*src == '=') { src++; return make(T_LE, s, 2); } return make(T_LT, s, 1);
    case '>': if (*src == '=') { src++; return make(T_GE, s, 2); } return make(T_GT, s, 1);
    }
    return make(T_ERROR, s, 1);
}

/* ---------------------------------------------------------------- bytecode */
typedef enum {
    OP_CONST, OP_LOAD, OP_STORE, OP_ADD, OP_SUB, OP_MUL, OP_DIV, OP_MOD, OP_NEG, OP_NOT,
    OP_EQ, OP_NE, OP_LT, OP_LE, OP_GT, OP_GE, OP_JUMP, OP_JUMP_IF_FALSE, OP_PRINT, OP_HALT
} Op;

static const char *op_name[] = {"CONST", "LOAD", "STORE", "ADD", "SUB", "MUL", "DIV", "MOD", "NEG", "NOT",
                                "EQ", "NE", "LT", "LE", "GT", "GE", "JUMP", "JUMP_IF_FALSE", "PRINT", "HALT"};

static int has_operand(int op) { return op == OP_CONST || op == OP_LOAD || op == OP_STORE || op == OP_JUMP || op == OP_JUMP_IF_FALSE; }

#define MAX_CODE 4096
#define MAX_VARS 64

static long code[MAX_CODE];
static int ncode;
static char var_name[MAX_VARS][32];
static int nvars;

/* ---------------------------------------------------------------- compiler (single pass) */
static Token cur, prev;
static int had_error;

static void error_at(Token t, const char *msg) {
    if (had_error) return;
    had_error = 1;
    if (t.kind == T_EOF) fprintf(stderr, "line %d: error at end: %s\n", t.line, msg);
    else fprintf(stderr, "line %d: error at '%.*s': %s\n", t.line, t.len, t.start, msg);
}

static void advance(void) {
    prev = cur;
    cur = next_token();
    if (cur.kind == T_ERROR) error_at(cur, cur.value ? "number too large" : "unexpected character");
}

static int match(TokKind k) {
    if (cur.kind != k) return 0;
    advance();
    return 1;
}

static void expect(TokKind k, const char *msg) {
    if (!match(k)) error_at(cur, msg);
}

static int emit(long v) {
    if (ncode == MAX_CODE) { error_at(cur, "program too large"); return ncode - 1; }
    code[ncode] = v;
    return ncode++;
}

static int find_var(Token t) {
    for (int i = 0; i < nvars; i++)
        if ((int)strlen(var_name[i]) == t.len && strncmp(var_name[i], t.start, (size_t)t.len) == 0) return i;
    return -1;
}

static void expression(void);

static void primary(void) {
    if (match(T_NUM)) { emit(OP_CONST); emit(prev.value); }
    else if (match(T_IDENT)) {
        int v = find_var(prev);
        if (v < 0) error_at(prev, "undefined variable");
        emit(OP_LOAD); emit(v);
    } else if (match(T_LPAREN)) {
        expression();
        expect(T_RPAREN, "expected ')'");
    } else error_at(cur, "expected an expression");
}

static void unary(void) {
    if (match(T_MINUS)) { unary(); emit(OP_NEG); }
    else if (match(T_NOT)) { unary(); emit(OP_NOT); }
    else primary();
}

static void factor(void) {
    unary();
    for (;;) {
        Op op;
        if (match(T_STAR)) op = OP_MUL;
        else if (match(T_SLASH)) op = OP_DIV;
        else if (match(T_PERCENT)) op = OP_MOD;
        else return;
        unary();
        emit(op);
    }
}

static void term(void) {
    factor();
    for (;;) {
        Op op;
        if (match(T_PLUS)) op = OP_ADD;
        else if (match(T_MINUS)) op = OP_SUB;
        else return;
        factor();
        emit(op);
    }
}

static int depth;

static void expression(void) {
    if (++depth > 200) { error_at(cur, "expression nested too deeply"); depth--; return; }
    term();
    static const struct { TokKind t; Op op; } cmp[] = {
        {T_EQ, OP_EQ}, {T_NE, OP_NE}, {T_LT, OP_LT}, {T_LE, OP_LE}, {T_GT, OP_GT}, {T_GE, OP_GE}};
    for (size_t i = 0; i < sizeof cmp / sizeof cmp[0]; i++)
        if (match(cmp[i].t)) { term(); emit(cmp[i].op); break; }
    depth--;
}

static void statement(void);

static void block(void) {
    expect(T_LBRACE, "expected '{'");
    while (cur.kind != T_RBRACE && cur.kind != T_EOF && !had_error) statement();
    expect(T_RBRACE, "expected '}'");
}

static void statement(void) {
    if (match(T_LET)) {
        expect(T_IDENT, "expected a variable name");
        Token name = prev;
        if (had_error) return;
        if (find_var(name) >= 0) { error_at(name, "variable already declared"); return; }
        if (nvars == MAX_VARS || name.len >= 32) { error_at(name, "too many variables or name too long"); return; }
        expect(T_ASSIGN, "expected '='");
        expression();
        snprintf(var_name[nvars], sizeof var_name[nvars], "%.*s", name.len, name.start);
        emit(OP_STORE); emit(nvars++);
        expect(T_SEMI, "expected ';'");
    } else if (match(T_PRINT)) {
        expression();
        emit(OP_PRINT);
        expect(T_SEMI, "expected ';'");
    } else if (match(T_WHILE)) {
        int loop_start = ncode;
        expect(T_LPAREN, "expected '('");
        expression();
        expect(T_RPAREN, "expected ')'");
        emit(OP_JUMP_IF_FALSE);
        int exit_patch = emit(0);
        block();
        emit(OP_JUMP); emit(loop_start);
        code[exit_patch] = ncode;
    } else if (match(T_IF)) {
        expect(T_LPAREN, "expected '('");
        expression();
        expect(T_RPAREN, "expected ')'");
        emit(OP_JUMP_IF_FALSE);
        int else_patch = emit(0);
        block();
        if (match(T_ELSE)) {
            emit(OP_JUMP);
            int end_patch = emit(0);
            code[else_patch] = ncode;
            block();
            code[end_patch] = ncode;
        } else {
            code[else_patch] = ncode;
        }
    } else if (match(T_IDENT)) {
        int v = find_var(prev);
        if (v < 0) { error_at(prev, "undefined variable"); return; }
        expect(T_ASSIGN, "expected '='");
        expression();
        emit(OP_STORE); emit(v);
        expect(T_SEMI, "expected ';'");
    } else {
        error_at(cur, "expected a statement");
    }
}

static int compile(const char *text) {
    src = text; line = 1; ncode = 0; nvars = 0; had_error = 0; depth = 0;
    advance();
    while (cur.kind != T_EOF && !had_error) statement();
    emit(OP_HALT);
    return had_error ? -1 : 0;
}

/* ---------------------------------------------------------------- disassembler and VM */
static void disassemble(int limit) {
    for (int pc = 0, k = 0; pc < ncode && k < limit; k++) {
        int op = (int)code[pc];
        if (has_operand(op)) { printf("  %04d  %-14s %ld\n", pc, op_name[op], code[pc + 1]); pc += 2; }
        else { printf("  %04d  %s\n", pc, op_name[op]); pc++; }
    }
}

static int run(long *executed) {
    long stack[256], vars[MAX_VARS] = {0};
    int sp = 0, pc = 0;
    long steps = 0;
    for (;;) {
        if (++steps > 10000000) { fprintf(stderr, "runtime error: step limit exceeded\n"); return -1; }
        int op = (int)code[pc++];
        if (sp > 250) { fprintf(stderr, "runtime error: stack overflow\n"); return -1; }
        switch (op) {
        case OP_CONST: stack[sp++] = code[pc++]; break;
        case OP_LOAD: stack[sp++] = vars[code[pc++]]; break;
        case OP_STORE: vars[code[pc++]] = stack[--sp]; break;
        case OP_NEG: stack[sp - 1] = (long)(0UL - (unsigned long)stack[sp - 1]); break;
        case OP_NOT: stack[sp - 1] = !stack[sp - 1]; break;
        case OP_JUMP: pc = (int)code[pc]; break;
        case OP_JUMP_IF_FALSE: { long c = stack[--sp]; pc = c ? pc + 1 : (int)code[pc]; break; }
        case OP_PRINT: printf("%ld\n", stack[--sp]); break;
        case OP_HALT: *executed = steps; return 0;
        default: {
            long b = stack[--sp], a = stack[--sp], r = 0;
            switch (op) {
            case OP_ADD: r = (long)((unsigned long)a + (unsigned long)b); break;
            case OP_SUB: r = (long)((unsigned long)a - (unsigned long)b); break;
            case OP_MUL: r = (long)((unsigned long)a * (unsigned long)b); break;
            case OP_DIV:
            case OP_MOD:
                if (b == 0) { fprintf(stderr, "runtime error: division by zero\n"); return -1; }
                if (b == -1) r = op == OP_DIV ? (long)(0UL - (unsigned long)a) : 0;
                else r = op == OP_DIV ? a / b : a % b;
                break;
            case OP_EQ: r = a == b; break;
            case OP_NE: r = a != b; break;
            case OP_LT: r = a < b; break;
            case OP_LE: r = a <= b; break;
            case OP_GT: r = a > b; break;
            case OP_GE: r = a >= b; break;
            }
            stack[sp++] = r;
        }
        }
    }
}

int main(void) {
    static char text[65536];
    size_t n = fread(text, 1, sizeof text - 1, stdin);
    text[n] = '\0';
    if (compile(text) != 0) return 65;
    printf("compiled to %d words of bytecode, %d variables; first instructions:\n", ncode, nvars);
    disassemble(12);
    puts("--- output ---");
    long steps = 0;
    if (run(&steps) != 0) return 70;
    printf("--- %ld instructions executed ---\n", steps);
    return 0;
}
```

```stdin
// primes below 40, then the first ten Fibonacci numbers
let n = 2;
let count = 0;
while (n < 40) {
    let d = 2;
    let prime = 1;
    while (d * d <= n) {
        if (n % d == 0) { prime = 0; }
        d = d + 1;
    }
    if (prime) { print n; count = count + 1; }
    n = n + 1;
}
print count;
let a = 0;
let b = 1;
let i = 0;
while (i < 10) {
    if (i % 2 == 0) { print a; } else { print -a; }
    let t = a + b;
    a = b;
    b = t;
    i = i + 1;
}
```
- **L6–L14** Token kinds: literals, identifiers, five keywords, punctuation and operators, plus `T_EOF` and `T_ERROR`. A token points into the source text (`start`, `len`) instead of copying it, and records its line.
- **L16–L21** The lexer's state is just a cursor into the source and the current line number; `make` builds a token at the current line.
- **L23–L34** Skip whitespace (counting newlines) and `//` comments. Comments can be followed by more whitespace and more comments, hence the outer loop.
- **L35–L36** End of input produces an endless supply of `T_EOF` tokens, so the parser can always look at the current token safely.
- **L37–L46** Numbers: digits accumulate into a `long`. Values above 2⁵⁰ are rejected **before** the multiplication that could overflow, and the error token's `value` field marks "number too large".
- **L47–L55** Identifiers and keywords: scan the word, then compare it against the keyword table. Words that aren't keywords are identifiers.
- **L56–L73** Operators: single characters, plus the two-character `==`, `!=`, `<=` and `>=` by peeking at the next character (maximal munch). Anything else is an error token.
- **L76–L85** The instruction set. `op_name` gives the disassembler a printable name for each opcode, and `has_operand` says which opcodes are followed by an inline operand (a constant, a variable slot or a jump target).
- **L87–L93** The output of compilation: a bytecode array of `long` words (opcodes and operands share it), and the table of declared variable names, whose index is the variable's slot.
- **L96–L104** Parser state: the current and previous tokens, and an error flag. `error_at` reports only the **first** error, with its line and the offending token — later errors are usually just consequences of the first.
- **L106–L120** The three parsing primitives: `advance` moves to the next token (reporting lexical errors), `match` consumes the current token if it has the expected kind, and `expect` is a `match` that must succeed.
- **L122–L126** `emit` appends one word and returns its index — which is how jump placeholders are remembered for patching.
- **L128–L132** Resolve a variable name to its slot by linear search.
- **L136–L146** `primary`: a number compiles to `CONST value`; a variable to `LOAD slot` (an undeclared name is a **compile-time** error, before anything runs); parentheses just compile the inner expression — they leave no trace in the bytecode.
- **L148–L152** Unary operators compile their operand first, then `NEG` or `NOT`: postorder, as in §21.5.
- **L154–L177** `factor` and `term`: the left-associative loops of §21.2, emitting each operator **after** both of its operands' code.
- **L179–L189** `expression` adds at most one comparison (so `a < b < c` is a syntax error, avoiding a classic confusion). The depth counter limits nesting to 200 levels, so input like 100 000 opening parentheses produces an error message instead of overflowing the C stack.
- **L193–L197** A block is a brace-delimited list of statements.
- **L199–L210** `let`: the name must be new; the initialiser is compiled **before** the name is registered, so `let x = x;` is rejected as using an undefined variable. Then `STORE` into the new slot.
- **L211–L214** `print`: evaluate, then `PRINT` pops and prints.
- **L215–L224** `while`, compiled to the layout in the figure: remember where the condition starts, compile it, emit `JUMP_IF_FALSE` with a placeholder operand, compile the body, jump back to the condition, and finally **patch** the placeholder with the address just past the loop.
- **L225–L240** `if`/`else` uses two patches: the false branch jumps over the then-block to the else-block, and the then-block ends with a jump over the else-block. Without `else`, the false branch simply jumps past the then-block.
- **L241–L247** Assignment to an existing variable: compile the value, then `STORE`.
- **L253–L259** Compile a whole program: reset all state, prime the first token, compile statements until EOF, and terminate the bytecode with `HALT`.
- **L262–L268** The disassembler decodes the bytecode back into readable instructions, stepping over inline operands — essential for debugging any compiler.
- **L270–L277** The VM: an operand stack, the variable slots (all initially 0), the program counter and a step counter. The step limit turns an accidental infinite loop into an error; the stack check guards the fixed-size stack.
- **L278–L287** Instructions with special behaviour: push a constant or variable, store, negate and logical not in place, jumps (`JUMP_IF_FALSE` pops the condition and either skips its operand or jumps to it), print and halt.
- **L282** Negation computes `0 − x` in **unsigned** arithmetic, so negating the most negative value wraps instead of invoking undefined behaviour in the interpreter itself.
- **L288–L308** All binary operators: pop the right operand, then the left, compute and push. Addition, subtraction and multiplication also use unsigned arithmetic, giving Tiny defined two's-complement wrapping on overflow. Division checks for zero, and handles division by −1 separately, because `LONG_MIN / -1` overflows in C. Comparisons push 1 or 0.
- **L313–L325** Read the whole program from stdin, compile (exit status 65 on compile errors, following the BSD `EX_DATAERR` convention), show the bytecode size and the first instructions, run (status 70 on run-time errors), and report how many instructions were executed.

Things to try next: add `&&` and `||` with short-circuit jumps; functions with a call stack of frames; strings with a garbage collector; or replace the `switch` dispatch with GCC's computed `goto` (labels as values) and measure the speed-up.
:::
