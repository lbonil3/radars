#!/usr/bin/env node
/* TEMPORARY (not part of the app): saves the Louisiana DOTD selection lists as the site serves them, so their reader can be written.
   Removed before the pull request. */
'use strict';
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, '..', '..', 'probe-out');
const UA = 'Mozilla/5.0 (compatible; radars-opportunity/1.1; daily public-data refresh; +https://lbonil3.github.io/radars/)';
(async () => {
  const out = {};
  for (const [k, u] of [['selection', 'https://wwwapps3.dotd.la.gov/Engineering/Contracts/Home/Selection/'], ['shortlist', 'https://wwwapps3.dotd.la.gov/Engineering/Contracts/Home/Shortlist/'], ['apparent', 'https://wwwapps3.dotd.la.gov/Engineering/Contracts/Home/ApparentSelection/'], ['home', 'https://wwwapps3.dotd.la.gov/Engineering/Contracts/']]) {
    try { const r = await fetch(u, { headers: { 'user-agent': UA } }); const t = await r.text(); out[k] = t.slice(0, 400000); out[k + 'Status'] = r.status + ' ' + (r.headers.get('content-type') || '') + ' ' + t.length; }
    catch (e) { out[k + 'Status'] = 'failed: ' + String(e && e.message).slice(0, 200); }
  }
  // a few selection and short-list pages as served, for the reader's test
  out.docs = {};
  for (const k of ['SelectionDocument/282', 'SelectionDocument/281', 'SelectionDocument/278', 'ShortListDocument/283', 'ShortListDocument/282', 'ShortListDocument/281']) {
    try { const r = await fetch('https://wwwapps3.dotd.la.gov/Engineering/Contracts/Home/' + k, { headers: { 'user-agent': UA } }); out.docs[k] = (await r.text()).slice(0, 60000); out['doc ' + k + ' Status'] = r.status + ' ' + (r.headers.get('content-type') || ''); }
    catch (e) { out['doc ' + k + ' Status'] = 'failed: ' + String(e && e.message).slice(0, 200); }
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'ladotd.json'), JSON.stringify(out));
  console.log(Object.keys(out).filter((k) => /Status$/.test(k)).map((k) => k + ': ' + out[k]).join('\n'));
})();
