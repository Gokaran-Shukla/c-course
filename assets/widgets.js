/* C Mastery – interactive widgets: intbits, floatbits, endian, ptrarith, structpad, ascii, bitops. */
(function () {
  "use strict";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const args = (s) => { const o = {}; (s || "").split(/\s+/).filter(Boolean).forEach((kv) => { const [k, v] = kv.split("="); o[k] = v === undefined ? true : v; }); return o; };
  const W = {};

  /* -------------------------------------------- integer bits & two's complement */
  W.intbits = (el, a) => {
    let bits = +(a.bits || 8);
    let val = BigInt(a.value || 0);
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Integer bits & two's complement</b></div>
      <div class="w-row">Width <select class="w-width">${[8, 16, 32].map((b) => `<option ${b === bits ? "selected" : ""}>${b}</option>`).join("")}</select>
      Type a number <input class="w-in" type="text" value="${val}" size="14"> <button class="cbtn w-inc">+1</button><button class="cbtn w-dec">−1</button>
      <button class="cbtn w-neg">negate (−x)</button><button class="cbtn w-not">~x</button></div>
      <div class="w-bits"></div><div class="w-read"></div><p class="muted small">Click any bit to flip it. The leftmost bit has weight −2<sup>n−1</sup> for signed types, +2<sup>n−1</sup> for unsigned.</p>`;
    const bitsEl = el.querySelector(".w-bits"), read = el.querySelector(".w-read"), inp = el.querySelector(".w-in");
    const mask = () => (1n << BigInt(bits)) - 1n;
    const norm = () => { val = ((val % (1n << BigInt(bits))) + (1n << BigInt(bits))) & mask(); };
    function render() {
      norm();
      const u = val, s = u >= (1n << BigInt(bits - 1)) ? u - (1n << BigInt(bits)) : u;
      let h = "";
      for (let i = bits - 1; i >= 0; i--) {
        const b = (u >> BigInt(i)) & 1n;
        const w = i === bits - 1 ? "−2" : "2";
        h += `<button class="w-bit ${b ? "on" : ""}${i === bits - 1 ? " sign" : ""}${i % 8 === 7 && i !== bits - 1 ? " gap" : ""}" data-i="${i}" title="bit ${i}: weight ${i === bits - 1 ? "−" : ""}2^${i} (signed)"><span class="bv">${b}</span><span class="bw">${w}<sup>${i}</sup></span></button>`;
      }
      bitsEl.innerHTML = h;
      const hex = u.toString(16).toUpperCase().padStart(bits / 4, "0");
      read.innerHTML = `<div><b>unsigned</b> <code>uint${bits}_t</code> = <span class="big">${u}</span></div>
        <div><b>signed</b> <code>int${bits}_t</code> = <span class="big">${s}</span></div>
        <div><b>hex</b> = <code>0x${hex}</code> &nbsp; <b>range</b> signed [${-(1n << BigInt(bits - 1))}, ${(1n << BigInt(bits - 1)) - 1n}], unsigned [0, ${mask()}]</div>`;
      bitsEl.querySelectorAll(".w-bit").forEach((b) => (b.onclick = () => { val ^= 1n << BigInt(+b.dataset.i); inp.value = val; render(); }));
    }
    inp.oninput = () => { try { let t = inp.value.trim(); val = t.startsWith("-") ? -BigInt(t.slice(1).trim() || 0) : BigInt(t || 0); render(); } catch (e) {} };
    el.querySelector(".w-width").onchange = (e) => { bits = +e.target.value; render(); };
    el.querySelector(".w-inc").onclick = () => { val += 1n; render(); inp.value = val; };
    el.querySelector(".w-dec").onclick = () => { val -= 1n; render(); inp.value = val; };
    el.querySelector(".w-neg").onclick = () => { val = -val; render(); inp.value = val; };
    el.querySelector(".w-not").onclick = () => { val = ~val; render(); inp.value = val; };
    render();
  };

  /* -------------------------------------------- IEEE-754 float */
  W.floatbits = (el, a) => {
    const buf = new DataView(new ArrayBuffer(4));
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>IEEE-754 single precision (float)</b></div>
      <div class="w-row">Value <input class="w-in" type="text" value="${esc(a.value || "0.1")}" size="18">
      ${["0.1", "1", "-2.5", "3.14159", "16777217", "1e-45", "inf", "nan"].map((v) => `<button class="cbtn w-pre">${v}</button>`).join("")}</div>
      <div class="w-bits fbits"></div><div class="w-read"></div><p class="muted small">Click bits to flip them. Blue = sign, orange = 8 exponent bits (bias 127), green = 23 fraction bits.</p>`;
    const bitsEl = el.querySelector(".w-bits"), read = el.querySelector(".w-read"), inp = el.querySelector(".w-in");
    function fromNumber(x) { buf.setFloat32(0, x); render(); }
    function render() {
      const u = buf.getUint32(0), f = buf.getFloat32(0);
      let h = "";
      for (let i = 31; i >= 0; i--) {
        const b = (u >>> i) & 1, cls = i === 31 ? "sign" : i >= 23 ? "exp" : "frac";
        h += `<button class="w-bit f ${cls} ${b ? "on" : ""}${i === 30 || i === 22 ? " gap" : ""}" data-i="${i}"><span class="bv">${b}</span></button>`;
      }
      bitsEl.innerHTML = h;
      const s = u >>> 31, e = (u >>> 23) & 0xff, m = u & 0x7fffff;
      let kind, formula;
      if (e === 255) { kind = m ? "NaN" : (s ? "−infinity" : "+infinity"); formula = "exponent all ones"; }
      else if (e === 0) { kind = m ? "subnormal" : "zero"; formula = `(−1)<sup>${s}</sup> × 0.${m.toString(2).padStart(23, "0").replace(/0+$/, "") || "0"}<sub>2</sub> × 2<sup>−126</sup>`; }
      else { kind = "normal"; formula = `(−1)<sup>${s}</sup> × 1.${m.toString(2).padStart(23, "0").replace(/0+$/, "") || "0"}<sub>2</sub> × 2<sup>${e} − 127 = ${e - 127}</sup>`; }
      read.innerHTML = `<div><b>stored value</b> <span class="big">${Number.isNaN(f) ? "NaN" : f === Infinity ? "inf" : f === -Infinity ? "-inf" : f.toPrecision(9).replace(/\.?0+$/, "")}</span> <span class="muted">(exact: ${Number.isFinite(f) ? esc(f.toPrecision(20)) : "—"})</span></div>
        <div><b>hex</b> <code>0x${u.toString(16).toUpperCase().padStart(8, "0")}</code> · <b>${kind}</b> · sign ${s}, exponent ${e}, fraction 0x${m.toString(16)}</div><div class="formula">${formula}</div>`;
      bitsEl.querySelectorAll(".w-bit").forEach((b) => (b.onclick = () => { buf.setUint32(0, (u ^ (1 << +b.dataset.i)) >>> 0); inp.value = buf.getFloat32(0); render(); }));
    }
    const parse = (t) => { t = t.trim().toLowerCase(); return t === "inf" ? Infinity : t === "-inf" ? -Infinity : t === "nan" ? NaN : parseFloat(t); };
    inp.oninput = () => { const x = parse(inp.value); if (!Number.isNaN(x) || inp.value.trim().toLowerCase() === "nan") fromNumber(x); };
    el.querySelectorAll(".w-pre").forEach((b) => (b.onclick = () => { inp.value = b.textContent; fromNumber(parse(b.textContent)); }));
    fromNumber(parse(inp.value));
  };

  /* -------------------------------------------- endianness */
  W.endian = (el, a) => {
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Byte order (endianness)</b></div>
      <div class="w-row"><code>uint32_t x =</code> <input class="w-in" type="text" value="${esc(a.value || "0x12345678")}" size="14"> stored at address <code>0x1000</code></div>
      <div class="w-endian"></div><p class="muted small">x86-64 and most ARM systems are little-endian: the least significant byte comes first in memory. Network protocols use big-endian ("network byte order").</p>`;
    const out = el.querySelector(".w-endian"), inp = el.querySelector(".w-in");
    function render() {
      let v; try { v = Number(BigInt(inp.value.trim()) & 0xffffffffn); } catch (e) { return; }
      const bytes = [3, 2, 1, 0].map((i) => (v >>> (i * 8)) & 0xff);
      const row = (label, order) => `<div class="w-erow"><span class="w-elabel">${label}</span>` + order.map((b, k) => `<span class="w-byte c${bytes.indexOf(b) === -1 ? 0 : [3, 2, 1, 0][bytes.indexOf(b)]}"><span class="ba">0x${(0x1000 + k).toString(16)}</span>${b.toString(16).padStart(2, "0").toUpperCase()}</span>`).join("") + `</div>`;
      const le = [0, 1, 2, 3].map((i) => (v >>> (i * 8)) & 0xff);
      out.innerHTML = row("big-endian", bytes) + row("little-endian", le);
    }
    inp.oninput = render; render();
  };

  /* -------------------------------------------- pointer arithmetic */
  W.ptrarith = (el, a) => {
    const types = { char: 1, short: 2, int: 4, double: 8 };
    let t = a.type || "int", k = 0;
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Pointer arithmetic</b></div>
      <div class="w-row"><code><select class="w-type">${Object.keys(types).map((x) => `<option ${x === t ? "selected" : ""}>${x}</option>`).join("")}</select> a[8];</code>
      <code>p = a + </code><input class="w-k" type="range" min="0" max="7" value="0"> <b class="w-kv">0</b></div>
      <div class="w-ptr"></div><div class="w-read"></div>`;
    const out = el.querySelector(".w-ptr"), read = el.querySelector(".w-read");
    function render() {
      const sz = types[t], base = 0x7ffc1000;
      let h = '<div class="w-mem">';
      for (let b = 0; b < 8 * sz && b < 64; b++) {
        const elem = Math.floor(b / sz);
        h += `<span class="w-mb e${elem % 2} ${elem === k ? "sel" : ""}" title="byte ${b}">${b % sz === 0 ? `<span class="w-ei">a[${elem}]</span>` : ""}</span>`;
      }
      h += "</div>";
      out.innerHTML = h;
      read.innerHTML = `<div><code>p = a + ${k}</code> → address <code>0x${base.toString(16)} + ${k} × sizeof(${t}) = 0x${base.toString(16)} + ${k * sz} = 0x${(base + k * sz).toString(16)}</code></div>
        <div><code>*p</code> is <code>a[${k}]</code>; <code>p + 1</code> skips <b>${sz}</b> byte${sz > 1 ? "s" : ""}; <code>(char *)p + 1</code> always skips 1 byte.</div>`;
    }
    el.querySelector(".w-type").onchange = (e) => { t = e.target.value; render(); };
    el.querySelector(".w-k").oninput = (e) => { k = +e.target.value; el.querySelector(".w-kv").textContent = k; render(); };
    render();
  };

  /* -------------------------------------------- struct padding */
  W.structpad = (el, a) => {
    const T = { char: [1, 1], short: [2, 2], int: [4, 4], float: [4, 4], long: [8, 8], double: [8, 8], "void *": [8, 8] };
    let fields = (a.fields || "char,int,char,double,short").split(",").map((t, i) => ({ t: t.replace("_", " "), n: String.fromCharCode(97 + i) }));
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Struct layout & padding (x86-64)</b></div>
      <div class="w-fields"></div><div class="w-row"><button class="cbtn w-add">+ field</button><button class="cbtn run w-sort">Reorder: largest alignment first</button></div>
      <div class="w-layout"></div><div class="w-read"></div>`;
    const fe = el.querySelector(".w-fields"), lay = el.querySelector(".w-layout"), read = el.querySelector(".w-read");
    const colors = ["#4c8bf5", "#f2a93b", "#3fb57a", "#d9534f", "#8e6bd8", "#21a6b8", "#e36fb0", "#8a9a5b"];
    function render() {
      fe.innerHTML = fields.map((f, i) => `<span class="w-field" style="border-color:${colors[i % 8]}"><select data-i="${i}">${Object.keys(T).map((x) => `<option ${x === f.t ? "selected" : ""}>${x}</option>`).join("")}</select> ${f.n}; <button class="w-x" data-i="${i}" title="remove">×</button></span>`).join("");
      let off = 0, al = 1, cells = [], pad = 0;
      fields.forEach((f, i) => {
        const [sz, a2] = T[f.t]; al = Math.max(al, a2);
        while (off % a2) { cells.push({ pad: true }); off++; pad++; }
        for (let b = 0; b < sz; b++) cells.push({ i, first: b === 0 }); off += sz;
      });
      while (off % al) { cells.push({ pad: true }); off++; pad++; }
      lay.innerHTML = '<div class="w-mem wide">' + cells.map((c, b) => `<span class="w-mb ${c.pad ? "pad" : ""}" style="${c.pad ? "" : "background:" + colors[c.i % 8]}" title="offset ${b}">${c.first ? fields[c.i].n : ""}<span class="w-off">${b}</span></span>`).join("") + "</div>";
      read.innerHTML = `<b>sizeof = ${off}</b> bytes · alignment ${al} · <span class="${pad ? "bad" : "good"}">${pad} padding byte${pad === 1 ? "" : "s"}</span> (${Math.round((pad / off) * 100) || 0}% wasted)`;
      fe.querySelectorAll("select").forEach((s) => (s.onchange = () => { fields[+s.dataset.i].t = s.value; render(); }));
      fe.querySelectorAll(".w-x").forEach((b) => (b.onclick = () => { fields.splice(+b.dataset.i, 1); render(); }));
    }
    el.querySelector(".w-add").onclick = () => { fields.push({ t: "char", n: String.fromCharCode(97 + fields.length) }); render(); };
    el.querySelector(".w-sort").onclick = () => { fields.sort((x, y) => T[y.t][1] - T[x.t][1]); render(); };
    render();
  };

  /* -------------------------------------------- ASCII table */
  W.ascii = (el) => {
    let h = `<div class="w-head"><span class="w-tag">Widget</span><b>ASCII table</b> <span class="muted small">hover or tap a character</span></div><div class="w-ascii">`;
    const names = { 0: "\\0", 7: "\\a", 8: "\\b", 9: "\\t", 10: "\\n", 13: "\\r", 27: "ESC", 32: "space", 127: "DEL" };
    for (let c = 0; c < 128; c++) {
      const label = names[c] || (c < 32 ? "^" + String.fromCharCode(64 + c) : String.fromCharCode(c));
      const cls = c < 32 || c === 127 ? "ctl" : c >= 48 && c <= 57 ? "dig" : (c >= 65 && c <= 90) || (c >= 97 && c <= 122) ? "let" : "pun";
      h += `<span class="w-ac ${cls}" data-c="${c}"><b>${esc(label)}</b><i>${c}</i></span>`;
    }
    h += `</div><div class="w-read">Point at a character.</div>`;
    el.innerHTML = h;
    const read = el.querySelector(".w-read");
    el.querySelectorAll(".w-ac").forEach((s) => {
      const f = () => { const c = +s.dataset.c; read.innerHTML = `<code>'${c >= 32 && c < 127 ? esc(String.fromCharCode(c)) : esc(s.querySelector("b").textContent)}'</code> = decimal <b>${c}</b> = hex <code>0x${c.toString(16).padStart(2, "0")}</code> = binary <code>${c.toString(2).padStart(8, "0")}</code>${c >= 65 && c <= 90 ? ` · lower case is ${c + 32} ('${String.fromCharCode(c + 32)}'): <code>c | 0x20</code>` : ""}${c >= 48 && c <= 57 ? ` · digit value <code>c - '0'</code> = ${c - 48}` : ""}`; };
      s.onmouseenter = f; s.onclick = f;
    });
  };

  /* -------------------------------------------- bitwise operators */
  W.bitops = (el, a) => {
    let x = +(a.a || 0b10110110), y = +(a.b || 0b01101100), op = a.op || "&", sh = 2;
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Bitwise operators on 8-bit values</b></div>
      <div class="w-row"><code>uint8_t a =</code> <input class="w-a" size="6" value="${x}"> <code>b =</code> <input class="w-b" size="6" value="${y}">
      operator <select class="w-op">${["&", "|", "^", "~a", "a << n", "a >> n"].map((o) => `<option ${o === op ? "selected" : ""}>${o}</option>`).join("")}</select>
      <span class="w-shw">n = <input class="w-n" type="number" min="0" max="7" value="${sh}" style="width:3.5em"></span></div><div class="w-ops"></div>`;
    const out = el.querySelector(".w-ops");
    const row = (lab, v, cls = "") => `<div class="w-orow ${cls}"><span class="w-olab">${lab}</span>${[...v.toString(2).padStart(8, "0")].map((b) => `<span class="w-ob ${b === "1" ? "on" : ""}">${b}</span>`).join("")}<span class="w-oval">${v} = 0x${v.toString(16).padStart(2, "0")}</span></div>`;
    function render() {
      x = (+el.querySelector(".w-a").value) & 255; y = (+el.querySelector(".w-b").value) & 255; sh = (+el.querySelector(".w-n").value) & 7;
      op = el.querySelector(".w-op").value;
      el.querySelector(".w-shw").hidden = !op.includes("n");
      let r, rows = row("a", x);
      if (op === "&") r = x & y; else if (op === "|") r = x | y; else if (op === "^") r = x ^ y;
      else if (op === "~a") r = ~x & 255; else if (op === "a << n") r = (x << sh) & 255; else r = x >> sh;
      if (["&", "|", "^"].includes(op)) rows += row("b", y);
      rows += row(op === "~a" ? "~a" : op.replace("n", sh), r, "res");
      out.innerHTML = rows + (op === "a << n" ? `<p class="muted small">Shifting left by ${sh} multiplies by ${1 << sh} (mod 256 here, since bits fall off the top).</p>` :
        op === "a >> n" ? `<p class="muted small">Shifting an unsigned value right by ${sh} divides by ${1 << sh}, rounding down.</p>` :
        op === "&" ? '<p class="muted small">AND keeps a bit only where both have 1: use it to <b>test</b> or <b>clear</b> bits (masking).</p>' :
        op === "|" ? '<p class="muted small">OR sets a bit where either has 1: use it to <b>set</b> bits.</p>' :
        op === "^" ? '<p class="muted small">XOR sets a bit where they differ: use it to <b>toggle</b> bits. a ^ a == 0.</p>' : '<p class="muted small">NOT flips every bit.</p>');
    }
    el.querySelectorAll("input,select").forEach((i) => (i.oninput = render));
    render();
  };

  function init() {
    document.querySelectorAll(".widget").forEach((el) => {
      const f = W[el.dataset.widget];
      if (!f) { el.innerHTML = '<div class="muted">Unknown widget: ' + esc(el.dataset.widget) + "</div>"; return; }
      try { f(el, args(el.dataset.args)); } catch (e) { console.error("[CM] widget", e); el.innerHTML = '<div class="muted">This widget failed to load.</div>'; }
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
