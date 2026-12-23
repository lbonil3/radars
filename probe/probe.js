#!/usr/bin/env node
/* TEMPORARY (removed before the pull request): asks each address in probe/urls.txt once, from a GitHub runner, with the readers' own
   User-Agent, and saves what came back under probe/out/. It answers one question: which public record sites answer the weekly refresh. */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; radars-opportunity/1.1; daily public-data refresh; +https://lbonil3.github.io/radars/)' };
const OUT = path.join(__dirname, 'out');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const lines = fs.readFileSync(path.join(__dirname, 'urls.txt'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && l[0] !== '#');
  const rows = [], lastHit = {};
  for (let li = 0; li < lines.length; li++) {
    const l = lines[li];
    const [name, url, follow] = l.split(/\s+/);
    const host = new URL(url).host, wait = 1500 - (Date.now() - (lastHit[host] || 0));
    if (wait > 0) await sleep(wait);
    let row = name + '\t';
    try {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 45000);
      const r = await fetch(url, { headers: UA, redirect: 'follow', signal: ctl.signal });
      const buf = Buffer.from(await r.arrayBuffer()); clearTimeout(t);
      const ct = r.headers.get('content-type') || '', isPdf = /pdf/i.test(ct) || buf.slice(0, 5).toString() === '%PDF-';
      const ext = isPdf ? 'pdf' : /json/i.test(ct) ? 'json' : /html/i.test(ct) ? 'html' : /xml/i.test(ct) ? 'xml' : 'txt';
      row += [r.status, ct.split(';')[0], buf.length, r.headers.get('server') || '', r.url !== url ? r.url : ''].join('\t');
      if (buf.length <= 6e6) {
        const f = path.join(OUT, name + '.' + ext);
        if (isPdf) {
          const tmp = path.join(OUT, name + '.pdf'); fs.writeFileSync(tmp, buf);
          try { cp.execFileSync('pdftotext', ['-layout', tmp, path.join(OUT, name + '.layout.txt')]); cp.execFileSync('pdftotext', [tmp, path.join(OUT, name + '.plain.txt')]); } catch (e) { row += '\tpdftotext failed'; }
          fs.unlinkSync(tmp);
        } else fs.writeFileSync(f, buf);
      }
      // "follow=N": also ask the agenda of the first N meetings the page lists (/videos/<id>/agenda)
      if (follow && /^follow=\d+$/.test(follow)) {
        const seen = {}, re = /href="(\/videos\/\d+\/agenda)"/g; let m, n = 0;
        while ((m = re.exec(buf.toString('utf8'))) && n < +follow.slice(7)) { if (seen[m[1]]) continue; seen[m[1]] = 1; n++; lines.splice(li + n, 0, name + '-a' + n + ' ' + new URL(m[1], url).href); }
      }
    } catch (e) { row += 'ERR\t' + String(e && (e.cause && e.cause.code || e.message)).slice(0, 120); }
    lastHit[host] = Date.now();
    console.log(row); rows.push(row);
  }
  fs.writeFileSync(path.join(OUT, '_summary.tsv'), 'name\tstatus\ttype\tbytes\tserver\tredirected to\n' + rows.join('\n') + '\n');
})();
