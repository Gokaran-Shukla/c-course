---
title: Linking, Libraries and the ABI
part: Part V · Professional C
focus: ★★☆ Advanced
time: 10 h
summary: What happens after compilation — symbols, linkage and how the linker resolves references (and why "undefined reference" and "multiple definition" happen); the ELF object-file format; static archives, shared libraries, position-independent code, rpath and dlopen plugins; the x86-64 System V calling convention and reading compiler-generated assembly; designing stable C APIs and calling C from Python with ctypes. Project: elfpeek, a bounds-checked mini readelf that inspects its own executable.
---

Module 1 showed the four build stages; module 12 split programs into files. This module opens up the last stage — **linking** — and the binary formats and conventions that let code compiled separately, by different compilers, in different languages, work together. This knowledge is what you need when a build fails with a baffling linker error, when a library won't load, or when you want to call your fast C code from Python.

## 23.1 Symbols, linkage and the linker

Every object file has a **symbol table**: the names it **defines** (functions and global variables it contains) and the names it **references** but doesn't define. The linker's job is to match every reference to exactly one definition.

```text
$ nm -C vec.o main.o
vec.o:
0000000000000000 T vec_push        T = defined, in the text (code) section, external
0000000000000040 t grow            t = defined, but static (local to this file)
                 U realloc         U = undefined: must come from elsewhere
0000000000000000 D vec_count       D = defined, initialised data
main.o:
0000000000000000 T main
                 U vec_push
                 U printf
```

:::figure Symbol resolution. Each U (undefined) reference must match exactly one T or D definition among the object files and libraries on the command line
<svg class="dg" viewBox="0 0 680 200" width="680" role="img">
<defs><marker id="ah231" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<rect class="boxw" x="20" y="20" width="180" height="110" rx="8"/><text x="110" y="40" text-anchor="middle" class="b">main.o</text>
<g class="mono sm"><text x="35" y="65">T main</text><text x="35" y="88" class="t-acc">U vec_push</text><text x="35" y="111" class="t-acc">U printf</text></g>
<rect class="boxw" x="250" y="20" width="180" height="110" rx="8"/><text x="340" y="40" text-anchor="middle" class="b">vec.o</text>
<g class="mono sm"><text x="265" y="65" class="t-good">T vec_push</text><text x="265" y="88" class="t-mut">t grow (static)</text><text x="265" y="111" class="t-acc">U realloc</text></g>
<rect class="boxg" x="480" y="20" width="180" height="110" rx="8"/><text x="570" y="40" text-anchor="middle" class="b">libc.so</text>
<g class="mono sm"><text x="495" y="65" class="t-good">T printf</text><text x="495" y="88" class="t-good">T realloc</text><text x="495" y="111" class="t-mut">… thousands more</text></g>
<path class="lnA" d="M120,84 C170,84 210,62 260,62" fill="none" marker-end="url(#ah231)"/>
<path class="lnA" d="M110,116 C200,170 470,170 492,70" fill="none" marker-end="url(#ah231)"/>
<path class="lnA" d="M350,106 C400,106 440,90 490,88" fill="none" marker-end="url(#ah231)"/>
<text x="340" y="190" text-anchor="middle" class="sm t-mut">no match → "undefined reference to …"; two T definitions of one name → "multiple definition of …"</text>
</svg>
:::

**Linkage** decides which names the linker sees:

| Declaration at file scope | Linkage | Visible to other files |
|---|---|---|
| `int counter = 0;` / `void f(void) {…}` | external | yes — exported |
| `static int counter;` / `static void f(void)` | internal | no — private to the file |
| `extern int counter;` | declares an external name defined elsewhere | — |
| `inline` function in a header (C99) | needs exactly one `extern inline` definition somewhere | — |

Make everything `static` unless other files need it: it prevents name clashes, and lets the compiler inline and remove unused code. The most common linker errors are a missing object file or library (**undefined reference**), and a variable or function *defined* in a header that two `.c` files include (**multiple definition** — headers should only *declare*, with `extern`).

:::quiz single
Two files both contain `int buffer_size = 4096;` at file scope. What happens when they are linked together (GCC 10+)?
- [ ] The linker silently keeps one of them
- [x] A "multiple definition of buffer_size" error
- [ ] Each file gets its own private copy
- [ ] It compiles but crashes at run time
> Make one of them `static`, or define it in one file and declare it `extern` in a header.
:::

:::quiz multi
Which statements about symbols are true?
- [x] A `static` function doesn't appear as an external symbol, so another file can use the same name
- [x] `nm` shows undefined symbols with the letter U
- [x] The order of libraries on the command line matters for static archives: put libraries after the objects that use them
- [ ] Local variables inside functions appear in the symbol table
> Static archives are scanned once, left to right, for symbols that are undefined so far.
:::

:::exercise A tiny linker's symbol check
Simulate the linker's resolution step. Each `Obj` lists the symbols it defines and the symbols it references. `int link_check(const Obj *objs, int n, const char *const *lib, int nlib, char *report, size_t size)` must report, one line each, every symbol **defined by more than one object** (`multiple definition of NAME`, once per name, in order of the second definition) and then every reference that no object or library defines (`undefined reference to NAME`, once per name, in order of first reference). It returns the number of lines reported.
```c starter
#include <stdio.h>
#include <string.h>

typedef struct { const char *defs[8]; int ndefs; const char *refs[8]; int nrefs; } Obj;

int link_check(const Obj *objs, int n, const char *const *lib, int nlib, char *report, size_t size) {
    (void)lib; (void)nlib;
    int errors = 0;
    report[0] = '\0';
    for (int i = 0; i < n; i++)
        for (int r = 0; r < objs[i].nrefs; r++) {
            int found = 0;
            for (int d = 0; d < objs[i].ndefs; d++)
                if (strcmp(objs[i].defs[d], objs[i].refs[r]) == 0) found = 1;
            if (!found) {
                size_t used = strlen(report);
                snprintf(report + used, size - used, "undefined reference to %s\n", objs[i].refs[r]);
                errors++;
            }
        }
    return errors;
}
```
```c solution
#include <stdio.h>
#include <string.h>

typedef struct { const char *defs[8]; int ndefs; const char *refs[8]; int nrefs; } Obj;

static int defined_count(const Obj *objs, int upto, const char *name) {
    int c = 0;
    for (int i = 0; i < upto; i++)
        for (int d = 0; d < objs[i].ndefs; d++)
            if (strcmp(objs[i].defs[d], name) == 0) c++;
    return c;
}

static void add_line(char *report, size_t size, size_t *used, const char *what, const char *name) {
    int w = snprintf(report + *used, size - *used, "%s %s\n", what, name);
    if (w > 0 && (size_t)w < size - *used) *used += (size_t)w;
}

int link_check(const Obj *objs, int n, const char *const *lib, int nlib, char *report, size_t size) {
    size_t used = 0;
    int errors = 0;
    report[0] = '\0';
    for (int i = 0; i < n; i++)
        for (int d = 0; d < objs[i].ndefs; d++) {
            const char *name = objs[i].defs[d];
            int before = defined_count(objs, i, name);
            if (before == 1) {
                add_line(report, size, &used, "multiple definition of", name);
                errors++;
            }
        }
    for (int i = 0; i < n; i++)
        for (int r = 0; r < objs[i].nrefs; r++) {
            const char *name = objs[i].refs[r];
            int seen = 0;
            for (int j = 0; j <= i && !seen; j++)
                for (int k = 0; k < (j < i ? objs[j].nrefs : r); k++)
                    if (strcmp(objs[j].refs[k], name) == 0) seen = 1;
            if (seen || defined_count(objs, n, name) > 0) continue;
            int in_lib = 0;
            for (int l = 0; l < nlib; l++)
                if (strcmp(lib[l], name) == 0) in_lib = 1;
            if (!in_lib) {
                add_line(report, size, &used, "undefined reference to", name);
                errors++;
            }
        }
    return errors;
}
```
```c tests
#include <string.h>
int main(void) {
    const char *libc[] = {"printf", "malloc", "free"};
    Obj ok[2] = {{{"main"}, 1, {"vec_push", "printf"}, 2}, {{"vec_push", "grow"}, 2, {"malloc", "grow"}, 2}};
    char rep[256];
    CHECK_INT(link_check(ok, 2, libc, 3, rep, sizeof rep), 0);
    CHECK_STR(rep, "");
    Obj bad[3] = {{{"main", "helper"}, 2, {"vec_push", "log_msg", "printf"}, 3},
                  {{"vec_push", "helper"}, 2, {"log_msg", "realloc"}, 2},
                  {{"helper"}, 1, {"free"}, 1}};
    CHECK_INT(link_check(bad, 3, libc, 3, rep, sizeof rep), 3);
    CHECK_STR(rep, "multiple definition of helper\nundefined reference to log_msg\nundefined reference to realloc\n");
    return CM_DONE();
}
```
- **L6–L12** How many of the first `upto` objects define `name`. Used both to detect duplicates and to resolve references.
- **L14–L17** Append one bounded line to the report.
- **L23–L31** Pass 1, duplicates: when object `i` defines a name that exactly **one** earlier object already defines, that's the second definition — report it. A third definition finds two earlier ones and stays quiet, so each name is reported once (`helper` is defined three times in the test but appears once).
- **L32–L39** Pass 2, references. Skip a name that an earlier reference already handled (each undefined name is reported once — real linkers also list every place it was used), or that some object defines. The starter only looked inside the referencing object itself, so `vec_push` (defined in another file) and `printf` (in libc) were wrongly reported.
- **L40–L46** Otherwise the libraries get a chance; if none defines it, it's an undefined reference. This is the linker's view of the world: names only, no types — which is why calling a function with the wrong prototype links fine and fails at run time.
:::

## 23.2 The ELF object format

On Linux and most Unix systems, object files, executables, shared libraries and core dumps all use **ELF** (Executable and Linkable Format). An ELF file starts with a 64-byte header (for 64-bit files) that identifies it and points to two tables: **section headers** (named pieces used by the linker: `.text` code, `.data`, `.rodata`, `.bss`, `.symtab`, debug info) and **program headers** (segments the loader maps into memory).

:::figure The ELF64 header. Every multi-byte field is stored in the byte order given by EI_DATA, so a reader must not assume its own CPU's order
<svg class="dg" viewBox="0 0 680 160" width="680" role="img">
<g class="mono sm">
<rect class="boxr" x="10" y="20" width="100" height="40"/><text x="60" y="38" text-anchor="middle">7F 'E' 'L' 'F'</text><text x="60" y="54" text-anchor="middle" class="t-mut">0–3 magic</text>
<rect class="boxa" x="110" y="20" width="70" height="40"/><text x="145" y="38" text-anchor="middle">class</text><text x="145" y="54" text-anchor="middle" class="t-mut">4: 1=32 2=64</text>
<rect class="boxa" x="180" y="20" width="80" height="40"/><text x="220" y="38" text-anchor="middle">data</text><text x="220" y="54" text-anchor="middle" class="t-mut">5: 1=LE 2=BE</text>
<rect class="boxw" x="260" y="20" width="120" height="40"/><text x="320" y="44" text-anchor="middle">version, ABI, pad</text>
<rect class="boxg" x="380" y="20" width="70" height="40"/><text x="415" y="38" text-anchor="middle">e_type</text><text x="415" y="54" text-anchor="middle" class="t-mut">16</text>
<rect class="boxg" x="450" y="20" width="80" height="40"/><text x="490" y="38" text-anchor="middle">e_machine</text><text x="490" y="54" text-anchor="middle" class="t-mut">18</text>
<rect class="box" x="530" y="20" width="140" height="40"/><text x="600" y="38" text-anchor="middle">e_entry</text><text x="600" y="54" text-anchor="middle" class="t-mut">24 (8 bytes)</text>
<rect class="box" x="10" y="80" width="150" height="40"/><text x="85" y="98" text-anchor="middle">e_phoff</text><text x="85" y="114" text-anchor="middle" class="t-mut">32</text>
<rect class="box" x="160" y="80" width="150" height="40"/><text x="235" y="98" text-anchor="middle">e_shoff</text><text x="235" y="114" text-anchor="middle" class="t-mut">40</text>
<rect class="boxw" x="310" y="80" width="200" height="40"/><text x="410" y="104" text-anchor="middle">flags, sizes, phnum</text>
<rect class="boxg" x="510" y="80" width="80" height="40"/><text x="550" y="98" text-anchor="middle">e_shnum</text><text x="550" y="114" text-anchor="middle" class="t-mut">60</text>
<rect class="box" x="590" y="80" width="80" height="40"/><text x="630" y="98" text-anchor="middle">shstrndx</text><text x="630" y="114" text-anchor="middle" class="t-mut">62</text>
</g>
<text x="10" y="148" class="sm t-mut">e_type: 1 relocatable (.o), 2 executable, 3 shared object / PIE · e_machine: 62 = x86-64, 183 = AArch64</text>
</svg>
:::

```text
$ readelf -h ./app
  Class:                             ELF64
  Data:                              2's complement, little endian
  Type:                              DYN (Position-Independent Executable file)
  Machine:                           Advanced Micro Devices X86-64
  Entry point address:               0x1060
  Number of section headers:         31
$ objdump -d --no-show-raw-insn app | less     # disassemble
$ size app                                      # text / data / bss sizes
```

:::quiz single
Why does a robust ELF parser read multi-byte fields with shifts instead of `memcpy`ing them into `uint32_t` variables?
- [ ] memcpy is slower
- [x] The file declares its own byte order, which may differ from the CPU reading it (for example inspecting an ARM big-endian binary on x86)
- [ ] ELF fields are not aligned
- [ ] memcpy can't copy integers
> The same reasoning as portable serialisation in module 13.
:::

:::quiz multi
Which statements about ELF are true?
- [x] Object files, executables, shared libraries and core dumps all use it
- [x] `.bss` occupies no space in the file — it's just a size, zero-filled at load time
- [x] Stripping a binary removes `.symtab` and debug sections but keeps what's needed to run
- [ ] The entry point is always `main`
> The entry point is `_start` in the C runtime, which sets things up and then calls `main`.
:::

:::exercise Parse an ELF header
Write `int elf_parse(const unsigned char *b, size_t n, ElfInfo *out)` that validates and decodes an ELF header from a byte buffer. Check the magic bytes, the class (1 = 32-bit, 2 = 64-bit) and the data encoding (1 = little-endian, 2 = big-endian), and that the buffer is long enough for the header (52 bytes for 32-bit, 64 for 64-bit). Decode `e_type` (offset 16) and `e_machine` (18), both 2 bytes; `e_entry` at 24 (4 bytes in 32-bit files, 8 in 64-bit files); and `e_shnum` (at 48 in 32-bit files, 60 in 64-bit files) — all **in the file's byte order**. Return 0 on success, −1 if invalid.
```c starter
#include <stdint.h>
#include <string.h>

typedef struct { int is64, little; unsigned type, machine, shnum; uint64_t entry; } ElfInfo;

int elf_parse(const unsigned char *b, size_t n, ElfInfo *out) {
    if (n < 64 || memcmp(b, "\x7f" "ELF", 4) != 0) return -1;
    uint16_t t, m, sh;
    uint64_t e;
    memcpy(&t, b + 16, 2); memcpy(&m, b + 18, 2); memcpy(&e, b + 24, 8); memcpy(&sh, b + 60, 2);
    *out = (ElfInfo){b[4] == 2, b[5] == 1, t, m, sh, e};
    return 0;
}
```
```c solution
#include <stdint.h>
#include <string.h>

typedef struct { int is64, little; unsigned type, machine, shnum; uint64_t entry; } ElfInfo;

static uint64_t rd(const unsigned char *p, int nbytes, int little) {
    uint64_t v = 0;
    for (int i = 0; i < nbytes; i++) {
        int idx = little ? nbytes - 1 - i : i;
        v = v << 8 | p[idx];
    }
    return v;
}

int elf_parse(const unsigned char *b, size_t n, ElfInfo *out) {
    if (n < 16 || memcmp(b, "\x7f" "ELF", 4) != 0)
        return -1;
    if ((b[4] != 1 && b[4] != 2) || (b[5] != 1 && b[5] != 2))
        return -1;
    int is64 = b[4] == 2, little = b[5] == 1;
    if (n < (is64 ? 64u : 52u))
        return -1;
    out->is64 = is64;
    out->little = little;
    out->type = (unsigned)rd(b + 16, 2, little);
    out->machine = (unsigned)rd(b + 18, 2, little);
    out->entry = rd(b + 24, is64 ? 8 : 4, little);
    out->shnum = (unsigned)rd(b + (is64 ? 60 : 48), 2, little);
    return 0;
}
```
```c tests
#include <string.h>
int main(void) {
    unsigned char h[64] = {0x7f, 'E', 'L', 'F', 2, 1, 1};
    h[16] = 3; h[18] = 62; h[24] = 0x60; h[25] = 0x10; h[60] = 31;
    ElfInfo e;
    CHECK_INT(elf_parse(h, 64, &e), 0);
    CHECK(e.is64 && e.little && e.type == 3 && e.machine == 62 && e.shnum == 31);
    CHECK_UINT(e.entry, 0x1060);
    unsigned char be[52] = {0x7f, 'E', 'L', 'F', 1, 2, 1};
    be[17] = 2; be[19] = 8; be[24] = 0x00; be[25] = 0x40; be[26] = 0x01; be[27] = 0x20; be[49] = 12;
    CHECK_INT(elf_parse(be, 52, &e), 0);
    CHECK(!e.is64 && !e.little && e.type == 2 && e.machine == 8 && e.shnum == 12);
    CHECK_UINT(e.entry, 0x00400120);
    CHECK_INT(elf_parse(be, 40, &e), -1);
    unsigned char bad[64] = {0x7f, 'E', 'L', 'X', 2, 1};
    CHECK_INT(elf_parse(bad, 64, &e), -1);
    h[4] = 7;
    CHECK_INT(elf_parse(h, 64, &e), -1);
    return CM_DONE();
}
```
- **L6–L13** Read an `nbytes`-wide unsigned integer in either byte order. Building the value with shifts gives the same result on any CPU. For little-endian data the **last** byte is the most significant, so we consume the bytes from the end.
- **L16–L17** At least the 16 identification bytes are needed to read the magic number, class and data encoding.
- **L18–L19** Reject unknown classes and encodings instead of guessing — the starter treated anything that wasn't "64-bit" as 32-bit, and so on.
- **L20–L22** Now we know the header size, so check the buffer is big enough **before** reading the fields: the starter required 64 bytes even for 32-bit files (rejecting valid ones) and never checked the class.
- **L23–L28** Decode each field at its class-dependent offset and width, in the file's byte order. The starter `memcpy`'d native-order integers, which produced garbage for the big-endian test file (a 32-bit MIPS executable header).
:::

## 23.3 Static libraries, shared libraries and plugins

A **static library** (`libvec.a`) is just an archive of object files; the linker copies the needed objects **into** your executable. A **shared library** (`libvec.so`) is loaded at run time by the dynamic loader and shared between processes.

```text
# static
$ gcc -c vec.c parse.c && ar rcs libvec.a vec.o parse.o
$ gcc main.c -L. -lvec -o app                      # vec code copied into app

# shared: code must be position-independent
$ gcc -fPIC -shared vec.c parse.c -o libvec.so
$ gcc main.c -L. -lvec -Wl,-rpath,'$ORIGIN' -o app  # rpath: find libvec.so next to app
$ ldd ./app                                        # which shared libraries will be loaded
	libvec.so => /home/me/proj/libvec.so
	libc.so.6 => /lib/x86_64-linux-gnu/libc.so.6
```

| | Static library | Shared library |
|---|---|---|
| Linked | at build time, into the executable | at load time, by `ld.so` |
| Executable size | larger | smaller |
| Updates (security fixes) | must rebuild every program | replace the `.so` once |
| Deployment | single self-contained file | the `.so` must be found (`rpath`, `LD_LIBRARY_PATH`, system paths) |
| Memory with many processes | each has its own copy | code pages shared |

**Plugins** go one step further: the program loads a library chosen at run time with **`dlopen`**, and looks up functions by name with **`dlsym`**. Here the program loads the math library dynamically and calls `cos` through a function pointer:

```c
#include <dlfcn.h>
#include <stdio.h>

int main(void) {
    void *lib = dlopen("libm.so.6", RTLD_NOW);
    if (!lib) { fprintf(stderr, "dlopen: %s\n", dlerror()); return 1; }
    double (*fn)(double);
    *(void **)&fn = dlsym(lib, "cos");          /* POSIX-blessed way to convert to a function pointer */
    if (!fn) { fprintf(stderr, "dlsym: %s\n", dlerror()); dlclose(lib); return 1; }
    printf("cos(0) = %.3f, cos(3.14159265) = %.3f\n", fn(0.0), fn(3.14159265));
    dlclose(lib);
    return 0;
}
```

:::quiz single
Why must code in a shared library be compiled with `-fPIC`?
- [ ] To make it faster
- [x] The library is loaded at a different address in each process, so its code must work at any address (position-independent code)
- [ ] To include debug information
- [ ] Static libraries need it too
> Calls to other libraries go through the PLT and globals through the GOT, which the loader fills in.
:::

:::quiz multi
A program fails at start-up with "error while loading shared libraries: libvec.so: cannot open shared object file". Which fixes work?
- [x] Link with `-Wl,-rpath,'$ORIGIN'` and ship libvec.so next to the program
- [x] Install the library in a system directory and run `ldconfig`
- [x] Set `LD_LIBRARY_PATH` to the library's directory (fine for testing)
- [ ] Recompile with `-O2`
> Or link statically and avoid run-time lookup altogether.
:::

:::exercise A plugin registry
Plugins usually register their functions with the host program by name. Implement a registry of up to 16 functions of type `double (*)(double)`: `int reg_add(const char *name, UnaryFn f)` (returns 0, or −1 if full, if `name` is already registered, or if the name is longer than 31 characters), `UnaryFn reg_find(const char *name)` (NULL if absent) and `int reg_apply(const char *name, double x, double *out)` (returns 0 and stores `f(x)`, or −1 if `name` is unknown).
```c starter
#include <string.h>

typedef double (*UnaryFn)(double);
static struct { char name[32]; UnaryFn f; } reg[16];
static int nreg;

int reg_add(const char *name, UnaryFn f) {
    strcpy(reg[nreg].name, name);
    reg[nreg++].f = f;
    return 0;
}

UnaryFn reg_find(const char *name) {
    (void)name;
    return nreg ? reg[0].f : NULL;
}

int reg_apply(const char *name, double x, double *out) {
    *out = reg_find(name)(x);
    return 0;
}
```
```c solution
#include <string.h>

typedef double (*UnaryFn)(double);
static struct { char name[32]; UnaryFn f; } reg[16];
static int nreg;

UnaryFn reg_find(const char *name) {
    for (int i = 0; i < nreg; i++)
        if (strcmp(reg[i].name, name) == 0)
            return reg[i].f;
    return NULL;
}

int reg_add(const char *name, UnaryFn f) {
    size_t len = strlen(name);
    if (nreg == 16 || len >= sizeof reg[0].name || f == NULL || reg_find(name) != NULL)
        return -1;
    memcpy(reg[nreg].name, name, len + 1);
    reg[nreg].f = f;
    nreg++;
    return 0;
}

int reg_apply(const char *name, double x, double *out) {
    UnaryFn f = reg_find(name);
    if (f == NULL)
        return -1;
    *out = f(x);
    return 0;
}
```
```c tests
static double twice(double x) { return 2 * x; }
static double square(double x) { return x * x; }
int main(void) {
    CHECK_INT(reg_add("twice", twice), 0);
    CHECK_INT(reg_add("square", square), 0);
    CHECK_INT(reg_add("twice", square), -1);
    CHECK_INT(reg_add("a_name_that_is_far_too_long_to_fit", twice), -1);
    double r = 0;
    CHECK_INT(reg_apply("square", 3.0, &r), 0); CHECK_DBL(r, 9.0, 1e-12);
    CHECK_INT(reg_apply("twice", 3.0, &r), 0); CHECK_DBL(r, 6.0, 1e-12);
    CHECK_INT(reg_apply("cube", 3.0, &r), -1);
    CHECK(reg_find("square") == square);
    char nm[8];
    for (int i = 0; i < 14; i++) { nm[0] = 'f'; nm[1] = (char)('a' + i); nm[2] = 0; CHECK_INT(reg_add(nm, twice), 0); }
    CHECK_INT(reg_add("overflow", twice), -1);
    return CM_DONE();
}
```
- **L4–L5** A fixed table of (name, function pointer) pairs — the same shape as `dlsym`'s view of a library's dynamic symbol table, which maps names to addresses.
- **L7–L12** Lookup by name. The starter always returned the first function, so applying "square" called "twice".
- **L14–L22** Registration validates everything **before** touching the table: capacity (the starter wrote past the end on the 17th registration), name length (the starter's `strcpy` overflowed on long names), a NULL function and duplicates. Returning an error instead of silently replacing a duplicate protects against two plugins fighting over one name.
- **L24–L30** Apply looks the function up and reports unknown names instead of calling through a NULL pointer, which is what the starter did for "cube".
:::

## 23.4 Calling conventions and reading assembly

Compiled code from different compilers can call each other because they follow the same **ABI** (Application Binary Interface). On Linux, macOS and the BSDs on x86-64, that's the **System V AMD64 ABI**:

| Item | Convention |
|---|---|
| integer/pointer arguments 1–6 | `rdi`, `rsi`, `rdx`, `rcx`, `r8`, `r9` |
| floating-point arguments 1–8 | `xmm0`–`xmm7` |
| more arguments | on the stack |
| return value | `rax` (and `rdx` for 128-bit), `xmm0` for floating point |
| caller-saved (may be clobbered by a call) | `rax rcx rdx rsi rdi r8–r11` |
| callee-saved (a function must restore them) | `rbx rbp r12–r15` |
| stack alignment | 16 bytes at each `call` |

Reading the assembly the compiler produces — with `gcc -S -O2 -masm=intel` or at [godbolt.org](https://godbolt.org) — is how you check what the optimiser did. A few patterns cover most code:

```text
sum_array:                       ; long sum_array(const int *a, long n)
        test    rsi, rsi         ; n == 0 ?
        jle     .Lempty          ;   yes → return 0
        lea     rdx, [rdi+rsi*4] ; end = a + n   (scaled-index addressing: 4-byte ints)
        xor     eax, eax         ; sum = 0       (xor is the idiomatic way to zero)
.Lloop:
        movsx   rcx, DWORD PTR [rdi] ; load a[i], sign-extend to 64 bits
        add     rdi, 4           ; a++
        add     rax, rcx         ; sum += a[i]
        cmp     rdi, rdx         ; a != end ?
        jne     .Lloop
        ret                      ; result in rax
.Lempty:
        xor     eax, eax
        ret
```

:::figure A function's stack frame on x86-64. call pushes the return address; the callee may save rbp and reserve space for locals. Arguments beyond the sixth are above the return address
<svg class="dg" viewBox="0 0 680 220" width="680" role="img">
<text x="40" y="20" class="sm t-mut">higher addresses</text>
<g class="mono sm">
<rect class="boxw" x="40" y="28" width="250" height="28"/><text x="165" y="47" text-anchor="middle">argument 7, 8, … (if any)</text>
<rect class="boxr" x="40" y="56" width="250" height="28"/><text x="165" y="75" text-anchor="middle">return address (pushed by call)</text>
<rect class="box" x="40" y="84" width="250" height="28"/><text x="165" y="103" text-anchor="middle">saved rbp (optional)</text>
<rect class="boxa" x="40" y="112" width="250" height="56"/><text x="165" y="136" text-anchor="middle">locals, spilled registers</text><text x="165" y="154" text-anchor="middle" class="t-mut">callee-saved regs it uses</text>
<rect class="boxg" x="40" y="168" width="250" height="28"/><text x="165" y="187" text-anchor="middle">outgoing call area</text>
</g>
<text x="300" y="103" class="sm">← rbp (frame pointer, if kept)</text>
<text x="300" y="187" class="sm">← rsp (16-byte aligned at the next call)</text>
<text x="40" y="214" class="sm t-mut">lower addresses (stack grows ↓) · the first 6 integer arguments arrive in rdi rsi rdx rcx r8 r9, not on the stack</text>
</svg>
:::

:::quiz single
On x86-64 Linux, in which register does `long f(long a, long b, long c)` receive `c`?
- [ ] rcx
- [x] rdx
- [ ] rax
- [ ] On the stack
> Order: rdi, rsi, rdx, rcx, r8, r9.
:::

:::quiz multi
Which statements about the System V x86-64 ABI are true?
- [x] A function may freely overwrite rax, rcx and rdx without saving them
- [x] A function that uses rbx must restore it before returning
- [x] Writing to a 32-bit register like eax zeroes the upper 32 bits of rax
- [ ] Windows x64 uses the same argument registers
> Windows passes the first four arguments in rcx, rdx, r8, r9.
:::

:::exercise Run a tiny x86-like program
Simulate a few x86-64 instructions to see exactly what compiled code does. Registers are `RAX, RDI, RSI, RDX, RCX` (indices 0–4). Implement `long run_asm(const Insn *prog, long rdi, long rsi)`: start with all registers 0 except `rdi` and `rsi`, which hold the two arguments, execute instructions in order and return `rax` at `RET`. Like x86, operations are **two-operand and destructive**: `ADD dst, src` means `dst = dst + src`.
- `MOV_RR`: dst = src · `MOV_RI`: dst = imm · `ADD_RR`: dst += src · `ADD_RI`: dst += imm
- `SUB_RR`: dst −= src · `IMUL_RR`: dst *= src · `LEA`: dst = src + imm (address arithmetic, no flags) · `RET`
```c starter
enum { RAX, RDI, RSI, RDX, RCX };
typedef enum { MOV_RR, MOV_RI, ADD_RR, ADD_RI, SUB_RR, IMUL_RR, LEA, RET } OpK;
typedef struct { OpK op; int dst, src; long imm; } Insn;

long run_asm(const Insn *prog, long rdi, long rsi) {
    long r[5] = {0, rdi, rsi, 0, 0};
    for (const Insn *i = prog;; i++) {
        switch (i->op) {
        case MOV_RR: r[i->dst] = r[i->src]; break;
        case MOV_RI: r[i->dst] = i->imm; break;
        case ADD_RR: r[i->dst] = r[i->src] + r[i->dst]; break;
        case ADD_RI: r[i->dst] += i->imm; break;
        case SUB_RR: r[i->dst] = r[i->src] - r[i->dst]; break;
        case IMUL_RR: r[i->dst] *= r[i->src]; break;
        case LEA: r[i->dst] = r[i->dst] + i->imm; break;
        case RET: return r[RAX];
        }
    }
}
```
```c solution
enum { RAX, RDI, RSI, RDX, RCX };
typedef enum { MOV_RR, MOV_RI, ADD_RR, ADD_RI, SUB_RR, IMUL_RR, LEA, RET } OpK;
typedef struct { OpK op; int dst, src; long imm; } Insn;

long run_asm(const Insn *prog, long rdi, long rsi) {
    long r[5] = {0, rdi, rsi, 0, 0};
    for (const Insn *i = prog;; i++) {
        switch (i->op) {
        case MOV_RR:  r[i->dst] = r[i->src]; break;
        case MOV_RI:  r[i->dst] = i->imm; break;
        case ADD_RR:  r[i->dst] += r[i->src]; break;
        case ADD_RI:  r[i->dst] += i->imm; break;
        case SUB_RR:  r[i->dst] -= r[i->src]; break;
        case IMUL_RR: r[i->dst] *= r[i->src]; break;
        case LEA:     r[i->dst] = r[i->src] + i->imm; break;
        case RET:     return r[RAX];
        }
    }
}
```
```c tests
int main(void) {
    /* int square_plus_one(int x) { return x * x + 1; }  ->  imul edi, edi ; lea eax, [rdi+1] ; ret */
    Insn sq[] = {{IMUL_RR, RDI, RDI, 0}, {LEA, RAX, RDI, 1}, {RET, 0, 0, 0}};
    CHECK_INT(run_asm(sq, 7, 0), 50);
    /* long diff(long a, long b) { return a - b; }  ->  mov rax, rdi ; sub rax, rsi ; ret */
    Insn diff[] = {{MOV_RR, RAX, RDI, 0}, {SUB_RR, RAX, RSI, 0}, {RET, 0, 0, 0}};
    CHECK_INT(run_asm(diff, 10, 3), 7);
    /* long poly(long x, long y) { return 3*x + y + 5; } */
    Insn poly[] = {{MOV_RR, RAX, RDI, 0}, {ADD_RR, RAX, RDI, 0}, {ADD_RR, RAX, RDI, 0},
                   {ADD_RR, RAX, RSI, 0}, {ADD_RI, RAX, 0, 5}, {RET, 0, 0, 0}};
    CHECK_INT(run_asm(poly, 4, 10), 27);
    Insn zero[] = {{MOV_RI, RAX, 0, 0}, {RET, 0, 0, 0}};
    CHECK_INT(run_asm(zero, 99, 99), 0);
    return CM_DONE();
}
```
- **L6** The arguments arrive in `rdi` and `rsi` per the calling convention; `rax` starts as 0 here (real registers would hold garbage).
- **L7–L8** Fetch and execute one instruction at a time, like the CPU.
- **L9–L14** Destructive two-operand forms: the destination is also the first operand. The starter's `SUB_RR` computed `src − dst`, so `diff(10, 3)` returned −7 — the reversed-operand mistake is also the most common one when reading AT&T-syntax assembly (`sub %rsi, %rax`), which lists the operands the other way round.
- **L15** `LEA` (load effective address) computes an address expression **without accessing memory** — compilers use it as a free three-operand add: `lea eax, [rdi+1]` is `eax = rdi + 1`. The starter used the destination instead of the source.
- **L16** The return value is whatever is in `rax`.
:::

## 23.5 Stable C APIs and calling C from Python

C's ABI is so simple and stable that nearly every language can call it: Python (`ctypes`, `cffi`, C extensions), Rust, Go, Julia, Java, C#… This is why fast numerical kernels and system libraries are written in C. To make a library easy to call from anywhere, design its API like this:

- **Opaque handles**: expose `typedef struct Stats Stats;` and functions that take `Stats *`, never the struct layout. You can then change the struct without breaking callers.
- **Plain types only** across the boundary: integers, doubles, `const char *`, pointers to arrays plus lengths. No macros or inline functions that callers must compile.
- **Explicit ownership**: whoever creates an object provides the function that destroys it (`stats_new` / `stats_free`).
- **Error codes**, not crashes, for bad input; no global state, so the library can be used from several threads.

```c norun
/* stats.h — compiled into libstats.so with: gcc -O2 -fPIC -shared stats.c -o libstats.so */
typedef struct Stats Stats;
Stats  *stats_new(void);
int     stats_push(Stats *s, double x);
double  stats_mean(const Stats *s);
void    stats_free(Stats *s);
```

```text
# Python, using only the standard library:
import ctypes
lib = ctypes.CDLL("./libstats.so")
lib.stats_new.restype = ctypes.c_void_p
lib.stats_push.argtypes = [ctypes.c_void_p, ctypes.c_double]
lib.stats_mean.argtypes = [ctypes.c_void_p]
lib.stats_mean.restype = ctypes.c_double
lib.stats_free.argtypes = [ctypes.c_void_p]

s = lib.stats_new()
for x in [2.0, 4.0, 9.0]:
    lib.stats_push(s, x)
print(lib.stats_mean(s))        # 5.0
lib.stats_free(s)
```

Setting `restype` and `argtypes` matters: by default ctypes assumes every function returns `int`, which truncates a 64-bit pointer to 32 bits — a classic crash.

:::quiz single
Why does a stable C API hand out opaque pointers instead of exposing struct definitions in its header?
- [ ] Opaque pointers are faster
- [x] Callers can't depend on the layout, so the library can add or reorder fields without recompiling or breaking existing programs
- [ ] Structs can't be passed between languages
- [ ] To save memory
> This is how `FILE *` works — your program never sees inside a FILE.
:::

:::quiz multi
Which design choices make a C library easy to call from Python, Rust or Julia?
- [x] Functions that take and return plain integers, doubles and pointers
- [x] Paired create/destroy functions with documented ownership
- [x] Returning error codes instead of calling `exit()`
- [ ] Exposing the main features as macros
> Macros exist only for the C preprocessor; other languages can't see them.
:::

:::exercise An FFI-friendly statistics object
Implement the opaque `Stats` API for running statistics: `Stats *stats_new(void)`, `int stats_push(Stats *s, double x)` (returns 0; −1 for NULL `s` or a non-finite `x`), `size_t stats_count(const Stats *s)`, `double stats_mean(const Stats *s)` and `double stats_stddev(const Stats *s)` (the **sample** standard deviation, dividing by n − 1; 0 when n < 2), and `void stats_free(Stats *s)`. Use **Welford's algorithm**, which stays accurate when the values are large and close together — the tests push values around 10⁹ that differ by tiny amounts, which breaks the naive sum-of-squares formula.
```c starter
#include <math.h>
#include <stdlib.h>

typedef struct Stats { size_t n; double sum, sumsq; } Stats;

Stats *stats_new(void) { return calloc(1, sizeof(Stats)); }
int stats_push(Stats *s, double x) { s->n++; s->sum += x; s->sumsq += x * x; return 0; }
size_t stats_count(const Stats *s) { return s->n; }
double stats_mean(const Stats *s) { return s->sum / s->n; }
double stats_stddev(const Stats *s) {
    double m = s->sum / s->n;
    return sqrt((s->sumsq - s->n * m * m) / (s->n - 1));
}
void stats_free(Stats *s) { free(s); }
```
```c solution
#include <math.h>
#include <stdlib.h>

typedef struct Stats { size_t n; double mean, m2; } Stats;

Stats *stats_new(void) {
    return calloc(1, sizeof(Stats));
}

int stats_push(Stats *s, double x) {
    if (s == NULL || !isfinite(x))
        return -1;
    s->n++;
    double delta = x - s->mean;
    s->mean += delta / (double)s->n;
    s->m2 += delta * (x - s->mean);
    return 0;
}

size_t stats_count(const Stats *s) { return s ? s->n : 0; }

double stats_mean(const Stats *s) { return s && s->n ? s->mean : 0.0; }

double stats_stddev(const Stats *s) {
    if (s == NULL || s->n < 2)
        return 0.0;
    return sqrt(s->m2 / (double)(s->n - 1));
}

void stats_free(Stats *s) { free(s); }
```
```c tests
#include <math.h>
int main(void) {
    Stats *s = stats_new();
    CHECK(s != NULL);
    CHECK_DBL(stats_mean(s), 0.0, 0);
    CHECK_DBL(stats_stddev(s), 0.0, 0);
    double v[] = {2, 4, 4, 4, 5, 5, 7, 9};
    for (int i = 0; i < 8; i++) CHECK_INT(stats_push(s, v[i]), 0);
    CHECK_UINT(stats_count(s), 8);
    CHECK_DBL(stats_mean(s), 5.0, 1e-12);
    CHECK_DBL(stats_stddev(s), 2.138089935299395, 1e-12);
    CHECK_INT(stats_push(s, NAN), -1);
    CHECK_INT(stats_push(NULL, 1.0), -1);
    stats_free(s);
    Stats *b = stats_new();
    for (int i = 0; i < 1000; i++) stats_push(b, 1e9 + (i % 2 ? 0.001 : -0.001));
    CHECK_DBL(stats_mean(b), 1e9, 1e-6);
    CHECK_DBL(stats_stddev(b), 0.0010005, 1e-6);
    stats_free(b);
    stats_free(NULL);
    return CM_DONE();
}
```
- **L4** The struct is defined only in the `.c` file; callers see just `typedef struct Stats Stats;`. It holds the count, the running mean and `m2`, the running sum of squared deviations from the mean.
- **L6–L8** `calloc` gives a zeroed, valid empty object.
- **L10–L18** Welford's update: move the mean towards `x` by `delta / n`, and add `delta × (x − new mean)` to `m2`. Every quantity stays the size of the deviations, so no precision is lost. The starter's sum of squares accumulated values around 10¹⁸, and subtracting two such numbers to get a variance of about 10⁻⁶ cancelled every significant digit (it even produced the square root of a negative number). It also divided by zero for an empty object and accepted NaN, which then poisons every later result.
- **L20–L22** Accessors are NULL-safe and well defined for empty objects — important when the caller is Python and a crash takes the whole interpreter down.
- **L24–L28** The sample standard deviation divides by n − 1.
- **L30** `free(NULL)` is a no-op, so freeing a NULL handle is safe too.
:::

## Module project: elfpeek, a mini readelf

**Goal.** Write `elfpeek`, which reads an ELF64 little-endian file (by default its **own executable**, via `/proc/self/exe`) and prints:

1. the file type, machine, entry point and number of sections;
2. the sections that are at least 1 KiB, or are symbol tables, with their types and sizes;
3. the number of symbols, and the eight **largest functions** (from `.symtab`, or `.dynsym` if the binary is stripped).

The file is untrusted input, so **every** offset and size read from it must be bounds-checked before use — malformed and malicious binaries are a common attack on tools like this.

:::answer Full solution with line-by-line explanation
```c
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct { const unsigned char *data; size_t size; } Image;

static int in_bounds(const Image *im, uint64_t off, uint64_t len) {
    return off <= im->size && len <= im->size - off;
}

static uint16_t rd16(const unsigned char *p) { return (uint16_t)(p[0] | p[1] << 8); }
static uint32_t rd32(const unsigned char *p) { return (uint32_t)rd16(p) | (uint32_t)rd16(p + 2) << 16; }
static uint64_t rd64(const unsigned char *p) { return (uint64_t)rd32(p) | (uint64_t)rd32(p + 4) << 32; }

typedef struct {
    uint32_t name, type;
    uint64_t offset, size, link, entsize;
} Section;

static int section_at(const Image *im, uint64_t shoff, uint16_t shentsize, unsigned i, Section *s) {
    uint64_t off = shoff + (uint64_t)i * shentsize;
    if (shentsize < 64 || shoff > im->size || !in_bounds(im, off, 64)) return -1;
    const unsigned char *p = im->data + off;
    *s = (Section){rd32(p), rd32(p + 4), rd64(p + 24), rd64(p + 32), rd32(p + 40), rd64(p + 56)};
    return 0;
}

static const char *str_at(const Image *im, const Section *strtab, uint64_t idx) {
    if (idx >= strtab->size || !in_bounds(im, strtab->offset, strtab->size)) return "?";
    const char *s = (const char *)im->data + strtab->offset + idx;
    return memchr(s, '\0', strtab->size - idx) ? s : "?";
}

static const char *type_name(uint32_t t) {
    switch (t) {
    case 1: return "PROGBITS"; case 2: return "SYMTAB"; case 3: return "STRTAB";
    case 4: return "RELA"; case 6: return "DYNAMIC"; case 8: return "NOBITS";
    case 11: return "DYNSYM"; default: return "other";
    }
}

typedef struct { const char *name; uint64_t size; } Sym;

static int by_size(const void *a, const void *b) {
    uint64_t x = ((const Sym *)a)->size, y = ((const Sym *)b)->size;
    return (x < y) - (x > y);
}

int main(int argc, char **argv) {
    const char *path = argc > 1 ? argv[1] : "/proc/self/exe";
    FILE *f = fopen(path, "rb");
    if (!f) { perror(path); return 1; }
    size_t cap = 1 << 20, n = 0, r;
    unsigned char *buf = malloc(cap);
    while (buf && (r = fread(buf + n, 1, cap - n, f)) > 0) {
        n += r;
        if (n == cap) {
            unsigned char *nb = realloc(buf, cap * 2);
            if (!nb) { free(buf); buf = NULL; break; }
            buf = nb;
            cap *= 2;
        }
    }
    fclose(f);
    if (!buf) { fputs("out of memory\n", stderr); return 1; }
    Image im = {buf, n};

    if (n < 64 || memcmp(buf, "\x7f" "ELF", 4) != 0 || buf[4] != 2 || buf[5] != 1) {
        fprintf(stderr, "%s: not a 64-bit little-endian ELF file\n", path);
        free(buf);
        return 1;
    }
    uint16_t type = rd16(buf + 16), machine = rd16(buf + 18);
    uint64_t entry = rd64(buf + 24), shoff = rd64(buf + 40);
    uint16_t shentsize = rd16(buf + 58), shnum = rd16(buf + 60), shstrndx = rd16(buf + 62);
    printf("file: %s (%zu bytes)\n", path, n);
    printf("type: %s, machine: %s, entry: 0x%llx, %u sections\n",
           type == 2 ? "EXEC" : type == 3 ? "DYN (PIE or shared object)" : "other",
           machine == 62 ? "x86-64" : machine == 183 ? "AArch64" : "other",
           (unsigned long long)entry, shnum);

    Section names;
    if (shstrndx >= shnum || section_at(&im, shoff, shentsize, shstrndx, &names) != 0) {
        fprintf(stderr, "bad section header table\n");
        free(buf);
        return 1;
    }
    Section symtab = {0}, strtab = {0};
    int have_sym = 0;
    printf("\n%-20s %-9s %10s\n", "section", "type", "size");
    for (unsigned i = 0; i < shnum; i++) {
        Section s;
        if (section_at(&im, shoff, shentsize, i, &s) != 0) break;
        const char *nm = str_at(&im, &names, s.name);
        if (s.size >= 1024 || s.type == 2 || s.type == 11)
            printf("%-20s %-9s %10llu\n", nm, type_name(s.type), (unsigned long long)s.size);
        if ((s.type == 2 || (s.type == 11 && !have_sym)) &&
            section_at(&im, shoff, shentsize, (unsigned)s.link, &strtab) == 0) {
            symtab = s;
            have_sym = 1;
        }
    }
    if (!have_sym || symtab.entsize < 24 || !in_bounds(&im, symtab.offset, symtab.size)) {
        puts("\nno symbol table (stripped binary)");
        free(buf);
        return 0;
    }
    size_t nsyms = symtab.size / symtab.entsize, nfunc = 0;
    Sym *funcs = malloc((nsyms ? nsyms : 1) * sizeof *funcs);
    if (!funcs) { free(buf); return 1; }
    for (size_t i = 0; i < nsyms; i++) {
        const unsigned char *p = buf + symtab.offset + i * symtab.entsize;
        uint64_t size = rd64(p + 16);
        if ((p[4] & 0xf) == 2 && size > 0)
            funcs[nfunc++] = (Sym){str_at(&im, &strtab, rd32(p)), size};
    }
    qsort(funcs, nfunc, sizeof *funcs, by_size);
    printf("\n%zu symbols, %zu functions; largest functions:\n", nsyms, nfunc);
    for (size_t i = 0; i < nfunc && i < 8; i++)
        printf("  %6llu bytes  %s\n", (unsigned long long)funcs[i].size, funcs[i].name);
    free(funcs);
    free(buf);
    return 0;
}
```
- **L6** The whole file is loaded into memory; `Image` pairs the bytes with their size so every access can be checked.
- **L8–L10** The central safety check: does `[off, off + len)` lie inside the file? It's written as `len <= size − off` (after checking `off <= size`) so that a huge `off + len` can't wrap around and pass. Every offset read from the file goes through here before it's used.
- **L12–L14** Little-endian readers built from bytes (§23.2), safe on any CPU and for unaligned data.
- **L16–L19** The section-header fields we need: the name (an offset into the section-name string table), the type, the file offset and size, the link to an associated section (for a symbol table, its string table) and the size of each entry.
- **L21–L27** Read section header `i` from the table at `shoff`. Rejecting `shoff` beyond the file first means `shoff + i × shentsize` can't overflow (both factors are at most 65 535). The offsets 24, 32, 40 and 56 are the positions of `sh_offset`, `sh_size`, `sh_link` and `sh_entsize` in a 64-byte ELF64 section header.
- **L29–L33** Fetch a string from a string table, defensively: the index must be inside the table, the table inside the file, and a terminating NUL must exist **within the table** (`memchr`), or `printf("%s")` could run off the end of the buffer. Anything suspicious prints as `?`.
- **L35–L41** Human-readable names for the common section types.
- **L43–L48** Function symbols for sorting by size, largest first, with the overflow-safe comparator.
- **L51–L67** Read the whole file. The default path `/proc/self/exe` is a Linux symlink to the running program's own executable. The read loop grows the buffer by doubling with a checked `realloc`.
- **L69–L73** Accept only 64-bit (class 2), little-endian (data 1) ELF files — enough for x86-64 and AArch64 Linux. The 64-byte check also covers every header field read next.
- **L74–L81** Decode and print the header fields: type, machine, entry point and the section-header table location, entry size, count and the index of the section-name string table (`e_shstrndx`).
- **L83–L88** Load the section-name string table, validating its index first.
- **L89–L103** Walk all section headers, printing the interesting ones. Remember the symbol table: `.symtab` (type 2, the full table) is preferred; `.dynsym` (type 11, only the dynamically exported symbols, which survives stripping) is used if there's nothing better. The symbol table's `sh_link` names its string table.
- **L104–L108** No usable symbol table: a fully stripped binary. Also reject a table outside the file or with entries smaller than the 24 bytes of an `Elf64_Sym`.
- **L109–L117** Collect function symbols. An `Elf64_Sym` has the name offset at 0, the info byte at 4 (its low four bits are the type: 2 = FUNC) and the size at 16. Each entry lies within the bounds-checked table, so reading it is safe.
- **L118–L121** Sort by size and print the eight largest. On the course runner, `main` and the sanitizer runtime's functions usually top the list — a quick way to see what a binary actually contains.
- **L122–L124** Free and exit.

Running it on itself (compiled with gcc -O0) prints something like:

```text
file: /proc/self/exe (65536 bytes)
type: DYN (PIE or shared object), machine: x86-64, entry: 0x4460, 38 sections

section              type            size
.dynsym              DYNSYM           984
.rela.dyn            RELA           12240
.text                PROGBITS        9201
…
.symtab              SYMTAB          1968

82 symbols, 12 functions; largest functions:
    5130 bytes  main
    1416 bytes  section_at
```

Try `./elfpeek /bin/ls` (a stripped binary: it falls back to `.dynsym`) or `./elfpeek file.o`.
:::
