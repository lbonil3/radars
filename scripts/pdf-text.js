// The text of a PDF, page by page and line by line, with Node's own modules only (zlib).
// Written for the short lists agencies publish as PDF (a projected contracts list is one or two pages of text).
// It reads what such files need and no more: Flate, ASCII85 and ASCIIHex streams, object streams, the page tree, simple and
// two-byte fonts with a ToUnicode map or a standard encoding, and the text operators. It does not read scanned pages
// (pictures of text), encrypted files, or LZW streams; for those it throws an error that says so.
// Run: node scripts/pdf-text.js file.pdf
'use strict';
const zlib = require('zlib');

// ---- reading PDF syntax (the file is handled as a Latin-1 string, one character a byte) ----
const WS = { '\x00': 1, '\t': 1, '\n': 1, '\f': 1, '\r': 1, ' ': 1 };
const DELIM = { '(': 1, ')': 1, '<': 1, '>': 1, '[': 1, ']': 1, '{': 1, '}': 1, '/': 1, '%': 1 };
function Lexer(s, pos) { this.s = s; this.pos = pos || 0; }
Lexer.prototype.skip = function () {
  const s = this.s;
  for (;;) {
    while (this.pos < s.length && WS[s[this.pos]]) this.pos++;
    if (s[this.pos] !== '%') return;
    while (this.pos < s.length && s[this.pos] !== '\n' && s[this.pos] !== '\r') this.pos++;
  }
};
Lexer.prototype.next = function () {
  this.skip();
  const s = this.s; let i = this.pos;
  if (i >= s.length) return null;
  const c = s[i];
  if (c === '/') {
    let j = i + 1; while (j < s.length && !WS[s[j]] && !DELIM[s[j]]) j++;
    this.pos = j;
    return { t: 'name', v: s.slice(i + 1, j).replace(/#([0-9A-Fa-f]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16))) };
  }
  if (c === '(') {
    let depth = 1, out = '', j = i + 1;
    while (j < s.length && depth > 0) {
      const ch = s[j];
      if (ch === '\\') {
        const n = s[j + 1];
        if (n === 'n') { out += '\n'; j += 2; } else if (n === 'r') { out += '\r'; j += 2; } else if (n === 't') { out += '\t'; j += 2; }
        else if (n === 'b') { out += '\b'; j += 2; } else if (n === 'f') { out += '\f'; j += 2; }
        else if (n >= '0' && n <= '7') { let k = j + 1, o = ''; while (k < j + 4 && s[k] >= '0' && s[k] <= '7') o += s[k++]; out += String.fromCharCode(parseInt(o, 8) & 255); j = k; }
        else if (n === '\r') { j += s[j + 2] === '\n' ? 3 : 2; } else if (n === '\n') { j += 2; }
        else { out += n === undefined ? '' : n; j += 2; }
      } else if (ch === '(') { depth++; out += ch; j++; }
      else if (ch === ')') { depth--; if (depth > 0) out += ch; j++; }
      else { out += ch; j++; }
    }
    this.pos = j;
    return { t: 'str', v: out };
  }
  if (c === '<' && s[i + 1] === '<') { this.pos = i + 2; return { t: '<<' }; }
  if (c === '>' && s[i + 1] === '>') { this.pos = i + 2; return { t: '>>' }; }
  if (c === '<') {
    const j = s.indexOf('>', i); const end = j < 0 ? s.length : j;
    let hex = s.slice(i + 1, end).replace(/[^0-9A-Fa-f]/g, ''); if (hex.length % 2) hex += '0';
    let out = ''; for (let k = 0; k < hex.length; k += 2) out += String.fromCharCode(parseInt(hex.substr(k, 2), 16));
    this.pos = end + 1;
    return { t: 'str', v: out, hex: true };
  }
  if (c === '[' || c === ']' || c === '{' || c === '}') { this.pos = i + 1; return { t: c }; }
  if (c === ')' || c === '>') { this.pos = i + 1; return this.next(); }   // stray closer in a damaged file
  let j = i; while (j < s.length && !WS[s[j]] && !DELIM[s[j]]) j++;
  this.pos = j;
  const w = s.slice(i, j);
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) return { t: 'num', v: Number(w) };
  return { t: 'op', v: w };
};
/** One PDF value at the lexer's position: number, string, name, array, dictionary, or a reference { ref: n }. */
function parseValue(lex, tok) {
  tok = tok || lex.next();
  if (!tok) return null;
  if (tok.t === 'num') {
    if (Number.isInteger(tok.v) && tok.v >= 0) {           // "12 0 R" is a reference
      const save = lex.pos, a = lex.next();
      if (a && a.t === 'num' && Number.isInteger(a.v)) { const b = lex.next(); if (b && b.t === 'op' && b.v === 'R') return { ref: tok.v }; }
      lex.pos = save;
    }
    return tok.v;
  }
  if (tok.t === 'name') return { name: tok.v };
  if (tok.t === 'str') return { str: tok.v };
  if (tok.t === '[') { const arr = []; for (;;) { const t = lex.next(); if (!t || t.t === ']') break; arr.push(parseValue(lex, t)); } return arr; }
  if (tok.t === '<<') {
    const d = {};
    for (;;) { const k = lex.next(); if (!k || k.t === '>>') break; if (k.t !== 'name') continue; d[k.v] = parseValue(lex); }
    return { dict: d };
  }
  if (tok.t === 'op') return tok.v === 'true' ? true : tok.v === 'false' ? false : tok.v === 'null' ? null : { op: tok.v };
  return null;
}
const nameOf = (v) => (v && v.name !== undefined ? v.name : null);
const dictOf = (v) => (v && v.dict ? v.dict : null);

// ---- stream filters ----
function ascii85(s) {
  const out = []; let group = [], i = 0;
  const end = s.indexOf('~>'); if (end >= 0) s = s.slice(0, end);
  for (; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 122 && !group.length) { out.push(0, 0, 0, 0); continue; }   // z
    if (c < 33 || c > 117) continue;
    group.push(c - 33);
    if (group.length === 5) { let v = 0; group.forEach((g) => { v = v * 85 + g; }); out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); group = []; }
  }
  if (group.length > 1) { const n = group.length; while (group.length < 5) group.push(84); let v = 0; group.forEach((g) => { v = v * 85 + g; }); const b = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; for (let k = 0; k < n - 1; k++) out.push(b[k]); }
  return Buffer.from(out);
}
function inflate(buf) {
  try { return zlib.inflateSync(buf); } catch (e) { /* a few writers leave the end of the stream off */ }
  try { return zlib.inflateSync(buf, { finishFlush: zlib.constants.Z_SYNC_FLUSH }); } catch (e) { /* or the zlib header */ }
  return zlib.inflateRawSync(buf, { finishFlush: zlib.constants.Z_SYNC_FLUSH });
}
function decodeStream(dict, raw) {
  let f = dict.Filter, data = raw;
  const filters = Array.isArray(f) ? f.map(nameOf) : f ? [nameOf(f)] : [];
  for (const name of filters) {
    if (name === 'FlateDecode' || name === 'Fl') data = inflate(data);
    else if (name === 'ASCII85Decode' || name === 'A85') data = ascii85(data.toString('latin1'));
    else if (name === 'ASCIIHexDecode' || name === 'AHx') data = Buffer.from(data.toString('latin1').replace(/[^0-9A-Fa-f]/g, ''), 'hex');
    else throw new Error('stream filter ' + name + ' is not read');
  }
  return data;
}

// ---- the objects of a file ----
function readObjects(buf) {
  const s = buf.toString('latin1'), objs = {};
  const re = /(\d+)\s+(\d+)\s+obj\b/g; let m;
  const pending = [];
  while ((m = re.exec(s))) {
    const num = +m[1], lex = new Lexer(s, m.index + m[0].length);
    let val;
    try { val = parseValue(lex); } catch (e) { continue; }
    const o = { num, val, stream: null, raw: null };
    const d = dictOf(val);
    if (d) {
      lex.skip();
      if (s.startsWith('stream', lex.pos)) {
        let st = lex.pos + 6;
        if (s[st] === '\r' && s[st + 1] === '\n') st += 2; else if (s[st] === '\n' || s[st] === '\r') st += 1;
        let en = -1;
        if (typeof d.Length === 'number' && /^\s*endstream/.test(s.substr(st + d.Length, 20))) en = st + d.Length;
        if (en < 0) { en = s.indexOf('endstream', st); if (en < 0) en = s.length; if (s[en - 1] === '\n') en--; if (s[en - 1] === '\r') en--; }
        o.raw = buf.subarray(st, en);
        re.lastIndex = en;                                   // the bytes of a stream are not syntax
      }
    }
    objs[num] = o;                                           // a later definition of the same object replaces an earlier one
    if (d && nameOf(d.Type) === 'ObjStm') pending.push(o);
  }
  // objects kept inside object streams
  pending.forEach((o) => {
    let data; try { data = decodeStream(o.val.dict, o.raw).toString('latin1'); } catch (e) { return; }
    const n = o.val.dict.N || 0, first = o.val.dict.First || 0, head = new Lexer(data, 0), pairs = [];
    for (let i = 0; i < n; i++) { const a = head.next(), b = head.next(); if (!a || !b) break; pairs.push([a.v, b.v]); }
    pairs.forEach((p) => {
      if (objs[p[0]] && objs[p[0]].raw) return;
      try { objs[p[0]] = { num: p[0], val: parseValue(new Lexer(data, first + p[1])), stream: null, raw: null }; } catch (e) { /* skip one bad object */ }
    });
  });
  return { s, objs };
}
function Doc(buf) {
  if (buf.subarray(0, 1024).toString('latin1').indexOf('%PDF-') < 0) throw new Error('not a PDF file (no %PDF- header in the first 1,024 bytes)');
  const r = readObjects(buf);
  this.objs = r.objs;
  if (/\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(r.s.slice(Math.max(0, r.s.length - 4096))) || Object.keys(this.objs).some((k) => { const d = dictOf(this.objs[k].val); return d && nameOf(d.Type) === 'XRef' && d.Encrypt; })) throw new Error('the PDF is encrypted and is not read');
}
Doc.prototype.get = function (v, depth) {
  depth = depth || 0;
  while (v && v.ref !== undefined && depth++ < 20) { const o = this.objs[v.ref]; v = o ? o.val : null; }
  return v;
};
Doc.prototype.dict = function (v) { return dictOf(this.get(v)); };
Doc.prototype.streamOf = function (v) {
  if (!v || v.ref === undefined) return null;
  const o = this.objs[v.ref];
  if (!o || !o.raw) return null;
  if (o.stream === null) { try { o.stream = decodeStream(o.val.dict, o.raw); } catch (e) { o.stream = false; o.err = e.message; } }
  return o.stream || null;
};
Doc.prototype.pages = function () {
  const out = [], seen = {}, self = this;
  function walk(ref, inherited) {
    if (!ref || ref.ref === undefined || seen[ref.ref]) return;
    seen[ref.ref] = 1;
    const d = self.dict(ref); if (!d) return;
    const res = d.Resources ? d.Resources : inherited;
    if (nameOf(d.Type) === 'Pages' || (d.Kids && !d.Contents)) (self.get(d.Kids) || []).forEach((k) => walk(k, res));
    else out.push({ dict: d, resources: res });
  }
  const cat = Object.keys(this.objs).map((k) => this.objs[k]).find((o) => { const d = dictOf(o.val); return d && nameOf(d.Type) === 'Catalog' && d.Pages; });
  if (cat) walk(cat.val.dict.Pages, null);
  if (!out.length) Object.keys(this.objs).map(Number).sort((a, b) => a - b).forEach((k) => { const d = dictOf(this.objs[k].val); if (d && nameOf(d.Type) === 'Page') out.push({ dict: d, resources: d.Resources || null }); });
  return out;
};

// ---- fonts: which character a code stands for, and how wide it is ----
const CP1252 = { 128: 0x20ac, 130: 0x201a, 131: 0x192, 132: 0x201e, 133: 0x2026, 134: 0x2020, 135: 0x2021, 136: 0x2c6, 137: 0x2030, 138: 0x160, 139: 0x2039, 140: 0x152, 142: 0x17d, 145: 0x2018, 146: 0x2019, 147: 0x201c, 148: 0x201d, 149: 0x2022, 150: 0x2013, 151: 0x2014, 152: 0x2dc, 153: 0x2122, 154: 0x161, 155: 0x203a, 156: 0x153, 158: 0x17e, 159: 0x178 };
const GLYPH = { space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: "'", parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-', minus: '-', period: '.', slash: '/', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', colon: ':', semicolon: ';', less: '<', equal: '=', greater: '>', question: '?', at: '@', bracketleft: '[', backslash: '\\', bracketright: ']', asciicircum: '^', underscore: '_', grave: '`', braceleft: '{', bar: '|', braceright: '}', asciitilde: '~', bullet: '•', endash: '–', emdash: '—', quoteleft: '‘', quoteright: '’', quotedblleft: '“', quotedblright: '”', ellipsis: '…', fi: 'fi', fl: 'fl', nbspace: ' ', nonbreakingspace: ' ', periodcentered: '·', degree: '°', section: '§', copyright: '©', registered: '®', trademark: '™' };
function glyphChar(n) { if (GLYPH[n] !== undefined) return GLYPH[n]; if (/^[A-Za-z]$/.test(n)) return n; const u = /^uni([0-9A-Fa-f]{4})$/.exec(n); return u ? String.fromCharCode(parseInt(u[1], 16)) : null; }
// widths of the two standard faces a file may use without stating widths (codes 32 to 126, in thousandths of the font size)
const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const TIMES = [250, 333, 408, 500, 500, 833, 778, 180, 333, 333, 500, 564, 250, 333, 250, 278, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 278, 278, 564, 564, 564, 444, 921, 722, 667, 667, 722, 611, 556, 722, 722, 333, 389, 722, 611, 889, 722, 722, 556, 722, 667, 556, 611, 722, 722, 944, 722, 722, 611, 333, 278, 333, 469, 500, 333, 444, 500, 444, 500, 444, 333, 500, 500, 278, 278, 500, 278, 778, 500, 500, 500, 500, 333, 389, 278, 500, 500, 722, 500, 500, 444, 480, 200, 480, 541];
function utf16(bytes) { let out = ''; for (let i = 0; i + 1 < bytes.length; i += 2) out += String.fromCharCode((bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1)); return out; }
function codeOf(bytes) { let v = 0; for (let i = 0; i < bytes.length; i++) v = v * 256 + bytes.charCodeAt(i); return v; }
function parseToUnicode(text) {
  const map = {}; let bytes = 0, m;
  const sec = /begin(bfchar|bfrange)([\s\S]*?)end\1/g;
  while ((m = sec.exec(text))) {
    const lex = new Lexer(m[2], 0), toks = []; let t;
    while ((t = lex.next())) toks.push(t);
    if (m[1] === 'bfchar') {
      for (let i = 0; i + 1 < toks.length; i += 2) { if (toks[i].t !== 'str' || toks[i + 1].t !== 'str') continue; map[codeOf(toks[i].v)] = utf16(toks[i + 1].v); bytes = Math.max(bytes, toks[i].v.length); }
    } else {
      let i = 0;
      while (i + 2 < toks.length) {
        const lo = toks[i], hi = toks[i + 1], dst = toks[i + 2];
        if (lo.t !== 'str' || hi.t !== 'str') { i++; continue; }
        const a = codeOf(lo.v), b = Math.min(codeOf(hi.v), a + 65535); bytes = Math.max(bytes, lo.v.length);
        if (dst.t === 'str') {
          const base = utf16(dst.v), last = base.charCodeAt(base.length - 1);
          for (let c = a; c <= b; c++) map[c] = base.slice(0, -1) + String.fromCharCode(last + (c - a));
          i += 3;
        } else if (dst.t === '[') {
          let j = i + 3, c = a;
          while (j < toks.length && toks[j].t !== ']') { if (toks[j].t === 'str') map[c++] = utf16(toks[j].v); j++; }
          i = j + 1;
        } else i += 3;
      }
    }
  }
  return { map, bytes };
}
function loadFont(doc, ref) {
  const d = doc.dict(ref) || {}, sub = nameOf(d.Subtype), base = nameOf(d.BaseFont) || '';
  const font = { two: sub === 'Type0', map: null, enc: {}, widths: {}, dw: sub === 'Type0' ? 1000 : 500, known: false };
  const tu = d.ToUnicode ? doc.streamOf(d.ToUnicode) : null;
  if (tu) { const p = parseToUnicode(tu.toString('latin1')); if (Object.keys(p.map).length) { font.map = p.map; font.known = true; if (p.bytes === 2) font.two = true; } }
  if (font.two) {
    const desc = doc.dict((doc.get(d.DescendantFonts) || [])[0]) || {};
    if (typeof desc.DW === 'number') font.dw = desc.DW;
    const w = doc.get(desc.W) || [];
    for (let i = 0; i < w.length;) {
      const c = w[i], nx = doc.get(w[i + 1]);
      if (Array.isArray(nx)) { nx.forEach((x, k) => { font.widths[c + k] = x; }); i += 2; }
      else { for (let k = c; k <= nx && k < c + 70000; k++) font.widths[k] = w[i + 2]; i += 3; }
    }
  } else {
    const enc = doc.get(d.Encoding), ed = dictOf(enc);
    if (ed && Array.isArray(doc.get(ed.Differences))) { let code = 0; doc.get(ed.Differences).forEach((x) => { if (typeof x === 'number') code = x; else if (nameOf(x) !== null) { const ch = glyphChar(nameOf(x)); if (ch !== null) font.enc[code] = ch; code++; } }); }
    if (!font.map) font.known = sub !== 'Type3' || Object.keys(font.enc).length > 0;
    const fc = typeof d.FirstChar === 'number' ? d.FirstChar : 0, ws = doc.get(d.Widths);
    if (Array.isArray(ws)) ws.forEach((x, k) => { if (typeof doc.get(x) === 'number') font.widths[fc + k] = doc.get(x); });
    else { const std = /courier/i.test(base) ? null : /times/i.test(base) ? TIMES : HELV; if (/courier/i.test(base)) font.dw = 600; if (std) std.forEach((x, k) => { font.widths[32 + k] = x; }); }
  }
  return font;
}
function charOf(font, code) {
  if (font.map && font.map[code] !== undefined) return font.map[code];
  if (font.two) return font.map ? '' : null;
  if (font.enc[code] !== undefined) return font.enc[code];
  if (font.map) return '';
  if (CP1252[code]) return String.fromCharCode(CP1252[code]);
  if (code === 127 || code === 129 || code === 141 || code === 143 || code === 144 || code === 157) return '\u2022';   // WinAnsi: an unused code prints as a bullet
  if (code === 160) return ' ';
  return code >= 32 ? String.fromCharCode(code) : '';
}

// ---- the text operators of a page ----
const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
function pageRuns(doc, content, resources, ctm0, runs, depth, stats) {
  const res = doc.dict(resources) || {}, fontDict = doc.dict(res.Font) || {}, xobj = doc.dict(res.XObject) || {}, fonts = {};
  const fontOf = (name) => { if (!fonts[name]) fonts[name] = loadFont(doc, fontDict[name]); return fonts[name]; };
  const lex = new Lexer(content, 0), stack = [], saved = [];
  let ctm = ctm0, tm = [1, 0, 0, 1, 0, 0], tlm = tm, font = null, size = 0, tc = 0, tw = 0, tz = 1, tl = 0, rise = 0;
  function show(bytes) {
    if (!font) return;
    const step = font.two ? 2 : 1;
    const full = mul(tm, ctm), scale = Math.hypot(full[0], full[1]) || 1;
    const x0 = rise * full[2] + full[4], y0 = rise * full[3] + full[5];
    let text = '', adv = 0;
    for (let i = 0; i + step <= bytes.length; i += step) {
      const code = step === 2 ? (bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1) : bytes.charCodeAt(i);
      const ch = charOf(font, code);
      stats.glyphs++; if (ch === null) { stats.unknown++; } else text += ch;
      const w = font.widths[code] !== undefined ? font.widths[code] : font.dw;
      adv += (w / 1000 * size + tc + (step === 1 && code === 32 ? tw : 0)) * tz;
    }
    if (text) runs.push({ x: x0, y: y0, w: adv * scale, size: Math.abs(size) * scale, text });
    tm = mul([1, 0, 0, 1, adv, 0], tm);
  }
  for (;;) {
    const t = lex.next();
    if (!t) break;
    if (t.t !== 'op') { stack.push(t.t === '[' ? parseValue(lex, t) : t.t === '<<' ? parseValue(lex, t) : t.t === 'num' ? t.v : t.t === 'name' ? { name: t.v } : t.t === 'str' ? { str: t.v } : null); continue; }
    const op = t.v, a = stack.splice(0);
    const n = (i) => (typeof a[i] === 'number' ? a[i] : 0);
    if (op === 'q') saved.push([ctm, font, size, tc, tw, tz, tl, rise]);
    else if (op === 'Q') { const g = saved.pop(); if (g) { ctm = g[0]; font = g[1]; size = g[2]; tc = g[3]; tw = g[4]; tz = g[5]; tl = g[6]; rise = g[7]; } }
    else if (op === 'cm') ctm = mul([n(0), n(1), n(2), n(3), n(4), n(5)], ctm);
    else if (op === 'BT') { tm = [1, 0, 0, 1, 0, 0]; tlm = tm; }
    else if (op === 'Tf') { font = a[0] && a[0].name !== undefined ? fontOf(a[0].name) : font; size = n(1); }
    else if (op === 'Td') { tlm = mul([1, 0, 0, 1, n(0), n(1)], tlm); tm = tlm; }
    else if (op === 'TD') { tl = -n(1); tlm = mul([1, 0, 0, 1, n(0), n(1)], tlm); tm = tlm; }
    else if (op === 'Tm') { tlm = [n(0), n(1), n(2), n(3), n(4), n(5)]; tm = tlm; }
    else if (op === 'T*') { tlm = mul([1, 0, 0, 1, 0, -tl], tlm); tm = tlm; }
    else if (op === 'TL') tl = n(0);
    else if (op === 'Tc') tc = n(0);
    else if (op === 'Tw') tw = n(0);
    else if (op === 'Tz') tz = n(0) / 100;
    else if (op === 'Ts') rise = n(0);
    else if (op === 'Tj') { if (a[0] && a[0].str !== undefined) show(a[0].str); }
    else if (op === "'") { tlm = mul([1, 0, 0, 1, 0, -tl], tlm); tm = tlm; if (a[0] && a[0].str !== undefined) show(a[0].str); }
    else if (op === '"') { tw = n(0); tc = n(1); tlm = mul([1, 0, 0, 1, 0, -tl], tlm); tm = tlm; if (a[2] && a[2].str !== undefined) show(a[2].str); }
    else if (op === 'TJ') { (Array.isArray(a[0]) ? a[0] : []).forEach((x) => { if (x && x.str !== undefined) show(x.str); else if (typeof x === 'number') tm = mul([1, 0, 0, 1, -x / 1000 * size * tz, 0], tm); }); }
    else if (op === 'Do') {
      const ref = a[0] && a[0].name !== undefined ? xobj[a[0].name] : null, xd = doc.dict(ref);
      if (xd && nameOf(xd.Subtype) === 'Form' && depth < 6) {
        const data = doc.streamOf(ref), mx = doc.get(xd.Matrix);
        if (data) pageRuns(doc, data.toString('latin1'), xd.Resources || resources, Array.isArray(mx) && mx.length === 6 ? mul(mx, ctm) : ctm, runs, depth + 1, stats);
      }
    } else if (op === 'BI') {                                  // an inline picture: its bytes are not operators
      const id = /\sID[\s]/.exec(content.slice(lex.pos)); if (!id) break;
      const from = lex.pos + id.index + id[0].length, ei = /[\s]EI(?=[\s]|$)/.exec(content.slice(from)); if (!ei) break;
      lex.pos = from + ei.index + ei[0].length;
    }
  }
}
/** Runs of text into lines: same height on the page is one line, left to right; a wide gap is a tab, a small one a space. */
function linesOf(runs) {
  const rows = [];
  runs.slice().sort((p, q) => q.y - p.y || p.x - q.x).forEach((r) => {
    const row = rows.find((w) => Math.abs(w.y - r.y) <= Math.max(1.5, 0.35 * Math.min(w.size, r.size || w.size)));
    if (row) row.runs.push(r); else rows.push({ y: r.y, size: r.size || 10, runs: [r] });
  });
  return rows.map((row) => {
    let out = '', end = null;
    row.runs.sort((p, q) => p.x - q.x).forEach((r) => {
      if (end !== null) {
        const gap = r.x - end, em = r.size || row.size || 10;
        if (gap > 2 * em) out = out.replace(/\s+$/, '') + '\t';
        else if (gap > 0.18 * em && !/\s$/.test(out) && !/^\s/.test(r.text)) out += ' ';
      }
      out += r.text; end = Math.max(end === null ? -Infinity : end, r.x + r.w);
    });
    return out.replace(/[  ]+/g, ' ').replace(/ ?\t ?/g, '\t').trim();
  }).filter(Boolean);
}
/** { pages: [[line, ...], ...], lines: [...] } for a PDF held in a Buffer. Throws when the file has no text this reader can read. */
function pdfText(buf) {
  const doc = new Doc(Buffer.isBuffer(buf) ? buf : Buffer.from(buf));
  const pages = doc.pages(), out = [], stats = { glyphs: 0, unknown: 0 };
  if (!pages.length) throw new Error('no pages found in the PDF');
  pages.forEach((p) => {
    const c = doc.get(p.dict.Contents), refs = Array.isArray(c) ? c : p.dict.Contents ? [p.dict.Contents] : [];
    const content = refs.map((r) => { const d = doc.streamOf(r); return d ? d.toString('latin1') : ''; }).join('\n');
    const runs = [];
    pageRuns(doc, content, p.resources, [1, 0, 0, 1, 0, 0], runs, 0, stats);
    out.push(linesOf(runs));
  });
  const lines = [].concat.apply([], out);
  if (!lines.length) throw new Error('the PDF has ' + pages.length + ' page(s) but no text this reader can read (a scanned page is a picture, not text)');
  if (stats.unknown > stats.glyphs / 2) throw new Error('the PDF uses fonts without a character map, so its text cannot be read (' + stats.unknown + ' of ' + stats.glyphs + ' characters)');
  return { pages: out, lines };
}
module.exports = { pdfText, parseToUnicode, ascii85, Lexer, parseValue };
if (require.main === module) {
  const r = pdfText(require('fs').readFileSync(process.argv[2]));
  r.pages.forEach((p, i) => { console.log('--- page ' + (i + 1)); p.forEach((l) => console.log(l.replace(/\t/g, ' | '))); });
}
