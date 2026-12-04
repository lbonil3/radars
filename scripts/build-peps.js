#!/usr/bin/env node
/* Builds radar/data/peps.json: TxDOT PEPS "Selection Results" for consultant procurements (FY2022 on).
   Each result lists every responsive firm, the selected teams in rank order with their subproviders, and HUB / DBE marks.
   This is the evidence behind the Intel room: who submits, who wins, and who teams with whom. Nothing is inferred here.

   Run in GitHub Actions (weekly; needs pdftotext from poppler-utils, and unzip). Documents already read are kept and not
   fetched again, except recent ones (TxDOT sometimes posts a revised result).
   Offline: `node scripts/build-peps.js --from <dir>` reads <dir>/page.html and <dir>/peps/*.txt instead of the web. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const M = require('../texas/model.js'), PP = require('./peps-parse.js');

const PAGE = 'https://www.txdot.gov/business/peps/opportunities/consultants-selected-for-negotiations.html';
const OUT = path.join(__dirname, '..', 'radar', 'data', 'peps.json');
const RAW = path.join(__dirname, '..', 'radar', 'data', 'peps-raw.json');   // parsed results, so later runs skip old documents
const UA = 'Mozilla/5.0 (compatible; radars-opportunity/1.1; weekly public-data refresh; +https://lbonil3.github.io/radars/)';
const REFETCH_DAYS = 120;   // results selected within this many days are read again (revisions)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Rows of the page's fiscal-year tables: { id, closed, fy, wave, type, sc, url } */
function pageRows(html) {
  const out = [], seen = {};
  M.htmlTables(html).forEach((rows) => {
    if (!rows.length || !/project id/i.test(rows[0].cells[0] || '')) return;
    const head = rows[0].cells.map((c) => c.toLowerCase());
    const iWave = head.indexOf('wave'), iFY = head.indexOf('fiscal year');
    const iType = head.findIndex((h) => /work type|type of work/.test(h)), iSC = head.findIndex((h) => /service center/.test(h));
    rows.slice(1).forEach((r) => {
      const m = /(\d{2,3}c?t\w?\d{6,})/i.exec(r.cells[0] || ''); if (!m) return;
      const id = m[1].toUpperCase().replace(/^60CTT/, '601CT'); if (seen[id]) return; seen[id] = 1;
      const wave = iWave >= 0 ? r.cells[iWave] : '';
      let fy = iFY >= 0 ? r.cells[iFY] : ''; if (!fy) { const w = /FY-?(\d{4})/i.exec(wave); if (w) fy = w[1]; }
      out.push({ id, closed: PP.mdy(r.cells[1]), fy: fy || null, wave: (/(\d)\s*$/.exec(wave) || [])[1] || null, type: (r.cells[iType] || '').replace(/&amp;/g, '&').trim() || null,
        sc: (r.cells[iSC] || '').trim() || null, url: r.href ? new URL(r.href.replace(/ /g, '%20'), PAGE).href : null, cancelled: /cancel/i.test(r.cells.join(' ')) });
    });
  });
  return out;
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA } }); if (!res.ok) throw new Error('HTTP ' + res.status);
  const tmp = path.join(os.tmpdir(), 'peps-doc' + (/\.pdf$/i.test(url) ? '.pdf' : '.docx'));
  fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
  if (/\.pdf$/i.test(tmp)) return execFileSync('pdftotext', ['-layout', tmp, '-']).toString();
  return execFileSync('unzip', ['-p', tmp, 'word/document.xml']).toString().replace(/<\/w:p>/g, '\n').replace(/<\/w:tc>/g, '\t').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
}

/** Firm identity: the legal name before any "DBA", without punctuation or entity suffixes. */
function firmKey(n) {
  return String(n || '').toUpperCase().split(/\s+\(?D\/?B\/?A\)?\s+/)[0].replace(/&/g, ' AND ')
    .replace(/\b(INC|INCORPORATED|LLC|L\s?L\s?C|LLP|L\s?L\s?P|PLLC|PC|P\s?C|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|LP|L\s?P|GROUP|THE)\b\.?/g, ' ')
    .replace(/[^A-Z0-9]+/g, ' ').trim();
}
const UPPER = /^(llc|llp|pllc|usa|lp|jv|bge|lja|aecom|icf|iea|aig|ars|kci|hr|ae|sue|esp|raba|ram|sam|tedsi|us|ii|iii|gc|ptp|rods|idcus|tam|ttl|cea|mesa|rek|aci)$/i;
const SMALL = /^(and|of|the|for|de|at)$/i;
function nice(n) {
  if (/[a-z]/.test(n)) return n;
  return n.toLowerCase().split(/(\s+|-|\/|\()/).map((w, i) => {
    if (!/[a-z0-9]/.test(w)) return w;
    if (UPPER.test(w.replace(/[.,]/g, '')) || /\d/.test(w) || /&/.test(w) || (!/[aeiouy]/.test(w.replace(/[^a-z]/g, '')) && /[a-z]/.test(w))) return w.toUpperCase();
    if (i && SMALL.test(w)) return w;
    if (/^mc[a-z]{2,}/.test(w)) return 'Mc' + w.charAt(2).toUpperCase() + w.slice(3);
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join('').replace(/\bL\.l\.c\./gi, 'L.L.C.').replace(/\bL\.l\.p\./gi, 'L.L.P.').replace(/\bP\.c\./g, 'P.C.').replace(/'S\b/g, "'s").replace(/^Atkinsrealis/, 'AtkinsRéalis');
}

/** Pack parsed results into the snapshot: a firm table and compact per-procurement records. */
function edit1(a, b) {   // true when a and b differ by one inserted, deleted or changed letter
  if (a === b || Math.abs(a.length - b.length) > 1) return a === b;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}
function pack(docs) {
  const byKey = {}, firms = [];
  // a typo in one TxDOT document ("Engineeering") should not split a firm in two: fold near-identical long keys together
  const seen = {}; docs.forEach((d) => { (d.teams || []).forEach((t) => [t.prime].concat(t.subs).forEach((x) => { const k = firmKey(x.n); seen[k] = (seen[k] || 0) + 1; })); (d.others || []).forEach((x) => { const k = firmKey(x.n); seen[k] = (seen[k] || 0) + 1; }); });
  const alias = {}, keys = Object.keys(seen).sort((a, b) => seen[b] - seen[a]);
  keys.forEach((k, i) => { if (k.length < 10 || alias[k]) return; for (let j = 0; j < i; j++) { const m = keys[j]; if (!alias[m] && m.split(' ')[0] === k.split(' ')[0] && edit1(m, k)) { alias[k] = m; break; } } });
  function idx(f) {
    let k = firmKey(f.n); if (!k) return -1; k = alias[k] || k;
    let e = byKey[k]; if (!e) { e = byKey[k] = { i: firms.length, names: {} }; firms.push(e); }
    e.names[f.n] = (e.names[f.n] || 0) + 1;
    return e.i;
  }
  const flag = (f) => (f.hub ? 1 : 0) | (f.dbe ? 2 : 0);
  const recs = docs.map((d) => ({
    id: d.id, fy: d.fy, wave: d.wave, type: d.type, sc: d.sc, closed: d.closed || d.closedDoc || null, selected: d.selected || null,
    total: d.total, totalText: d.totalText, process: d.process, responsive: d.responsive, received: d.received, contracts: d.contracts, url: d.url,
    cancelled: d.cancelled || undefined,
    teams: (d.teams || []).map((t) => ({ r: t.rank, p: [idx(t.prime), flag(t.prime)], s: t.subs.map((s) => [idx(s), flag(s)]).filter((x) => x[0] >= 0) })),
    others: (d.others || []).map((o) => [idx(o), flag(o), o.rank || null, o.short ? 1 : 0]).filter((x) => x[0] >= 0)
  }));
  const names = firms.map((e) => {
    const vs = Object.keys(e.names).sort((a, b) => (/[a-z]/.test(b) - /[a-z]/.test(a)) || e.names[b] - e.names[a] || a.length - b.length);
    // prefer the most common full spelling; a column-cut variant is never longer than the full one
    const odd = (n) => (/([A-Za-z])\1\1/.test(n) ? 1 : 0);   // a tripled letter is a typo
    const best = Object.keys(e.names).sort((a, b) => odd(a) - odd(b) || e.names[b] - e.names[a] || b.length - a.length)[0];
    return nice(best || vs[0]);
  });
  return { firms: names, recs };
}

async function main() {
  const from = process.argv.indexOf('--from') > 0 ? process.argv[process.argv.indexOf('--from') + 1] : null;
  const prevDocs = {};
  if (fs.existsSync(RAW)) JSON.parse(fs.readFileSync(RAW, 'utf8')).forEach((d) => { prevDocs[d.id] = d; });
  const html = from ? fs.readFileSync(path.join(from, 'page.html'), 'utf8') : await (await fetch(PAGE, { headers: { 'user-agent': UA } })).text();
  const rows = pageRows(html);
  if (rows.length < 100) throw new Error('Only ' + rows.length + ' rows on the TxDOT selections page; the page layout may have changed.');
  const localFiles = from ? fs.readdirSync(path.join(from, 'peps')) : [];
  const today = new Date().toISOString().slice(0, 10), problems = [];
  let fetched = 0;
  const docs = [];
  for (const row of rows) {
    const old = prevDocs[row.id];
    const recent = old && old.selected && (Date.parse(today) - Date.parse(old.selected)) / 864e5 < REFETCH_DAYS;
    let d = null;
    if (old && !recent) d = old;
    else if (row.url) {
      try {
        let text;
        if (from) { const f = localFiles.find((x) => x.toUpperCase().replace(/^60CTT/, '601CT').startsWith(row.id)); if (!f) throw new Error('no local text'); text = fs.readFileSync(path.join(from, 'peps', f), 'utf8'); }
        else { text = await fetchText(row.url); fetched++; await sleep(600); }
        d = PP.parse(text);
      } catch (e) { problems.push(row.id + ': ' + e.message); d = old || null; }
    }
    if (!d) { if (row.cancelled) docs.push(Object.assign({ teams: [], others: [] }, row, { cancelled: true })); continue; }
    const fromDoc = { id: d.id, selected: d.selected, closedDoc: d.closed, total: d.total, totalText: d.totalText, process: d.process, responsive: d.responsive, received: d.received, contracts: d.contracts, teams: d.teams, others: d.others, cancelled: d.cancelled || row.cancelled };
    docs.push(Object.assign({}, fromDoc, row, { id: row.id, cancelled: fromDoc.cancelled }));
  }
  PP.splitMerged(docs.filter((d) => d.teams));
  const counts = { procurements: docs.length, cancelled: docs.filter((d) => d.cancelled).length, teams: 0, firmsRead: 0, reconciled: 0 };
  docs.forEach((d) => {
    if (d.cancelled) return; counts.teams += d.teams.length;
    const n = d.teams.length + d.others.length; counts.firmsRead += n;
    if (!d.responsive || n === d.responsive) counts.reconciled++; else problems.push(d.id + ': read ' + n + ' firms; the document says ' + d.responsive + ' responsive');
  });
  const packed = pack(docs);
  const out = {
    generatedAt: new Date().toISOString(), source: PAGE,
    note: 'TxDOT PEPS selection results as published. Firms are grouped by legal name (a "dba" name is grouped with its company). HUB and DBE marks are as printed on each result. Values are total contract capacity for the whole procurement when TxDOT states one.',
    counts: Object.assign(counts, { firms: packed.firms.length, fetchedThisRun: fetched }), problems: problems.slice(0, 80),
    firms: packed.firms, recs: packed.recs
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  fs.writeFileSync(RAW, JSON.stringify(docs));
  console.log('peps:', JSON.stringify(out.counts), problems.length ? '\n  ' + problems.slice(0, 20).join('\n  ') : '');
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { pageRows, firmKey, nice, pack, edit1 };
