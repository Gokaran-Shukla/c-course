#!/usr/bin/env python3
"""Compile and run every C example in the course with GCC + sanitizers, validate exercises,
and sanity-check **Ln** line references in answers.

usage: tools/check.py [glob]      e.g.  tools/check.py "07-*"
"""
from __future__ import annotations
import re, subprocess, sys, tempfile, os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HARNESS = (ROOT / "assets" / "harness.h").read_text()
BASE = ["gcc", "-std=c17", "-Wall", "-Wextra", "-g", "-O0", "-fno-omit-frame-pointer"]
SAN = ["-fsanitize=address,undefined", "-fno-sanitize-recover=all"]
LIBS = ["-lm", "-pthread"]
ENV = dict(os.environ, ASAN_OPTIONS="detect_leaks=1:abort_on_error=0", UBSAN_OPTIONS="print_stacktrace=1")


def compile_run(src: str, flags: list[str], stdin: str = "", timeout: int = 20):
    with tempfile.TemporaryDirectory() as d:
        c, exe = Path(d) / "prog.c", Path(d) / "prog"
        c.write_text(src)
        cp = subprocess.run(BASE + flags + [str(c), "-o", str(exe)] + LIBS, capture_output=True, text=True)
        if cp.returncode != 0:
            return {"compiled": False, "cerr": cp.stderr}
        try:
            rp = subprocess.run([str(exe)], input=stdin, capture_output=True, text=True, timeout=timeout, env=ENV, cwd=d)
            return {"compiled": True, "cerr": cp.stderr, "code": rp.returncode, "out": rp.stdout, "err": rp.stderr}
        except subprocess.TimeoutExpired:
            return {"compiled": True, "cerr": cp.stderr, "code": "timeout", "out": "", "err": ""}


def blocks(text: str):
    """yield (kind, mode, code, stdin, lineno) for fenced blocks outside exercises/mem; exercises separately"""
    lines = text.splitlines()
    i, in_ex = 0, False
    out, exercises = [], []
    while i < len(lines):
        l = lines[i]
        if l.startswith(":::exercise"):
            j = i + 1; parts = {}; walk = []
            while lines[j].strip() != ":::":
                m = re.match(r"^```c\s+(starter|solution|tests)\s*$", lines[j])
                if m:
                    k = j + 1; body = []
                    while not lines[k].startswith("```"):
                        body.append(lines[k]); k += 1
                    parts[m.group(1)] = "\n".join(body); j = k + 1; continue
                if "solution" in parts:
                    walk.append(lines[j])
                j += 1
            exercises.append((l[11:].strip(), parts, walk, i + 1))
            i = j + 1; continue
        if l.startswith(":::mem"):
            while lines[i].strip() != ":::":
                i += 1
            i += 1; continue
        m = re.match(r"^```(\w+)?\s*(\w+)?\s*$", l)
        if m:
            lang, mode = m.group(1) or "", m.group(2) or ""
            j = i + 1; body = []
            while not lines[j].startswith("```"):
                body.append(lines[j]); j += 1
            stdin = ""
            k = j + 1
            while k < len(lines) and not lines[k].strip():
                k += 1
            if k < len(lines) and lines[k].strip() == "```stdin":
                s = k + 1; sl = []
                while not lines[s].startswith("```"):
                    sl.append(lines[s]); s += 1
                stdin = "\n".join(sl) + "\n"
            out.append((lang, mode, "\n".join(body), stdin, i + 1))
            i = j + 1; continue
        i += 1
    return out, exercises


def check_refs(fname: str, text: str) -> list[str]:
    """In each :::answer block (and exercise walkthrough), **Ln** refs must point at non-blank code lines."""
    warns = []
    for m in re.finditer(r"^:::(answer|exercise)[^\n]*\n(.*?)^:::\s*$", text, re.S | re.M):
        body = m.group(2)
        if m.group(1) == "exercise":
            cm = re.search(r"```c solution\n(.*?)\n```", body, re.S)
            tail = body[cm.end():] if cm else ""
        else:
            cm = re.search(r"```c(?: \w+)?\n(.*?)\n```", body, re.S)
            tail = body[cm.end():] if cm else ""
        if not cm:
            continue
        code = cm.group(1).split("\n")
        for r in re.finditer(r"\*\*L(\d+)(?:[–-]L?(\d+))?\*\*", tail):
            a = int(r.group(1)); b = int(r.group(2) or a)
            for n in (a, b):
                if n < 1 or n > len(code):
                    warns.append(f"{fname}: L{n} out of range (code has {len(code)} lines) in block starting '{code[0][:40]}'")
                elif not code[n - 1].strip():
                    warns.append(f"{fname}: L{n} -> blank line in block starting '{code[0][:40]}'")
    return warns


def assemble(user: str, tests: str) -> str:
    return f'#line 1 "your_code.c"\n{user}\n#line 1 "harness.h"\n{HARNESS}\n#line 1 "tests.c"\n{tests}\n'


def main():
    pat = sys.argv[1] if len(sys.argv) > 1 else "*"
    files = sorted((ROOT / "content").glob(f"{pat}.md"))
    nb = ok = 0; ex_ok = ex_n = 0; fails = []; warns = []
    for f in files:
        text = f.read_text()
        bl, exs = blocks(text)
        for lang, mode, code, stdin, ln in bl:
            if lang != "c" or mode == "norun":
                continue
            nb += 1
            where = f"{f.name}:{ln}"
            if mode in ("", "exit"):
                r = compile_run(code, SAN, stdin)
                if not r["compiled"]:
                    fails.append(f"{where}: compile error\n{r['cerr']}"); continue
                if r["cerr"].strip():
                    fails.append(f"{where}: unexpected warning\n{r['cerr']}"); continue
                bad = r["code"] == "timeout" or ("ERROR: " in r["err"] and "Sanitizer" in r["err"]) or "runtime error" in r["err"]
                if mode == "" and r["code"] != 0:
                    bad = True
                if mode == "exit" and (r["code"] == 0 or r["code"] == "timeout"):
                    bad = True
                if bad:
                    fails.append(f"{where}: run failed (exit {r['code']})\n{r['out'][-800:]}\n{r['err'][-1500:]}"); continue
                ok += 1
            elif mode == "warn":
                r = compile_run(code, [], stdin)
                if not r["compiled"] or "warning" not in r["cerr"]:
                    fails.append(f"{where}: expected a compiler warning\n{r.get('cerr','')}"); continue
                ok += 1
            elif mode == "error":
                r = compile_run(code, SAN, stdin)
                if r["compiled"] and r["code"] == 0 and "runtime error" not in r["err"] and "Sanitizer" not in r["err"]:
                    fails.append(f"{where}: expected a compile error or a runtime failure, but it ran cleanly\n{r['out'][-500:]}"); continue
                ok += 1
        for title, parts, walk, ln in exs:
            ex_n += 1
            where = f"{f.name}:{ln} exercise '{title}'"
            if not all(k in parts for k in ("starter", "solution", "tests")):
                fails.append(f"{where}: missing parts"); continue
            r = compile_run(assemble(parts["solution"], parts["tests"]), SAN)
            if not r["compiled"]:
                fails.append(f"{where}: solution does not compile\n{r['cerr']}"); continue
            if r["cerr"].strip():
                fails.append(f"{where}: solution compiles with warnings\n{r['cerr']}"); continue
            if r["code"] != 0 or "@@CM:FAIL@@" in r["out"] or "@@CM:END@@" not in r["out"]:
                fails.append(f"{where}: solution fails its tests (exit {r['code']})\n{r['out'][-1200:]}\n{r['err'][-1200:]}"); continue
            r2 = compile_run(assemble(parts["starter"], parts["tests"]), SAN)
            if r2["compiled"] and r2["code"] == 0 and "@@CM:FAIL@@" not in r2["out"]:
                fails.append(f"{where}: the STARTER already passes all tests"); continue
            ex_ok += 1
        warns += check_refs(f.name, text)
    for x in fails:
        print("✗", x, "\n")
    for w in warns:
        print("⚠", w)
    print(f"{ex_ok}/{ex_n} exercises validated")
    print(f"{ok}/{nb} code blocks OK, {len(warns)} line-ref warnings")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
