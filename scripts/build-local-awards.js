#!/usr/bin/env node
/* Builds radar/data/local-awards.json: engineering-type awards by Harris County Commissioners Court (Jan 2022 on, from the
   county's Legistar web API) and by Houston City Council (from the PrimeGov agendas the city publishes, 2024 on).
   These name the winning firm only: neither source lists the other firms that submitted or the subconsultants.
   Run in GitHub Actions (the build container cannot reach these sites).
   Offline: `node scripts/build-local-awards.js --from <dir>` reads <dir>/hc/*.json and <dir>/hou3/*.html instead of the web. */
'use strict';
const fs = require('fs'), path = require('path');
const LP = require('./local-awards-parse.js'), BP = require('./build-peps.js');

const OUT = path.join(__dirname, '..', 'radar', 'data', 'local-awards.json');
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; radars-opportunity/1.1; daily public-data refresh; +https://lbonil3.github.io/radars/)' };
const LEGISTAR = 'https://webapi.legistar.com/v1/harriscountytx';
const PRIMEGOV = 'https://houstontx.primegov.com';
const SINCE = '2022-01-01', HOU_FROM_YEAR = 2024, REFETCH_DAYS = 21;
const WORDS = ['ngineering', 'nspection', 'urvey', 'rchitect', 'esign', 'eotechnical', 'aterials testing'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(url) { const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url.slice(0, 100)); return r.json(); }
async function text(url) { const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url.slice(0, 100)); return r.text(); }

async function harris(from) {
  const byId = {};
  if (from) {
    fs.readdirSync(path.join(from, 'hc')).filter((f) => /^eng/.test(f)).forEach((f) => JSON.parse(fs.readFileSync(path.join(from, 'hc', f), 'utf8')).forEach((m) => { byId[m.MatterId] = m; }));
  } else {
    for (const w of WORDS) {
      for (let skip = 0; skip < 20000; skip += 1000) {
        const q = "$filter=substringof('" + w + "',MatterTitle) and MatterIntroDate ge datetime'" + SINCE + "'&$top=1000&$skip=" + skip;
        const page = await json(LEGISTAR + '/matters?' + encodeURI(q).replace(/'/g, '%27'));
        page.forEach((m) => { byId[m.MatterId] = m; });
        await sleep(400);
        if (page.length < 1000) break;
      }
    }
  }
  const all = Object.keys(byId).map((k) => byId[k]);
  return { matters: all.length, awards: all.map(LP.harrisMatter).filter(Boolean) };
}

async function houston(from, prev) {
  const recs = [], done = {}, meetings = [];
  if (from) {
    fs.readdirSync(path.join(from, 'hou3')).filter((f) => /^\d{4}-\d{2}-\d{2}-\d+\.html$/.test(f)).forEach((f) => {
      const s = fs.readFileSync(path.join(from, 'hou3', f), 'utf8'), id = f.split('-')[3].replace('.html', '');
      meetings.push(id); recs.push.apply(recs, LP.houstonAgenda(s, { date: f.slice(0, 10), url: s.split('\n')[0], docId: id }));
    });
    return { meetings: meetings.length, awards: LP.tidyHouston(recs), docs: meetings };
  }
  const today = new Date().toISOString().slice(0, 10);
  (prev && prev.houstonDocs || []).forEach((d) => { done[d.id] = d; });
  unpack(prev, 'hou').forEach((a) => recs.push(a));
  for (let y = HOU_FROM_YEAR; y <= +today.slice(0, 4); y++) {
    const list = await json(PRIMEGOV + '/api/v2/PublicPortal/ListArchivedMeetings?year=' + y);
    for (const mt of list) {
      if (mt.committeeId !== 1 && !/city council/i.test(mt.title || '')) continue;
      const doc = (mt.documentList || []).find((d) => d.templateName === 'HTML Agenda'); if (!doc) continue;
      const date = String(mt.dateTime || '').slice(0, 10), old = done[doc.id];
      if (old && (Date.parse(today) - Date.parse(date)) / 864e5 > REFETCH_DAYS) { meetings.push(old); continue; }
      const url = PRIMEGOV + '/Portal/Meeting?compiledMeetingDocumentFileId=' + doc.id;
      try {
        const got = LP.houstonAgenda(await text(url), { date, url, docId: doc.id });
        for (let i = recs.length - 1; i >= 0; i--) if (recs[i] && String(recs[i].id).indexOf('hou:' + doc.id + ':') === 0) recs.splice(i, 1);
        recs.push.apply(recs, got); meetings.push({ id: doc.id, date });
      } catch (e) { console.warn('houston', url, e.message); if (old) meetings.push(old); }
      await sleep(500);
    }
  }
  return { meetings: meetings.length, awards: LP.tidyHouston(recs.filter(Boolean)), docs: meetings };
}

function unpack(prev, c) {
  return prev ? prev.awards.filter((a) => a.c === c).map((a) => ({ client: c === 'hc' ? 'Harris County' : 'City of Houston', dept: a.d, date: a.t, firms: a.f.map((i) => prev.firms[i]), kind: a.k, amount: a.a, fam: a.w, title: a.x, url: a.u, id: a.id })) : [];
}

/** Pack: one firm table (grouped by legal name, like the TxDOT data) and compact awards. */
function pack(list) {
  const byKey = {}, firms = [];
  function idx(n) {
    const k = BP.firmKey(String(n).replace(/\./g, '')); if (!k) return -1;
    let e = byKey[k]; if (!e) { e = byKey[k] = { i: firms.length, names: {} }; firms.push(e); }
    e.names[n] = (e.names[n] || 0) + 1; return e.i;
  }
  const awards = list.map((r) => ({ c: r.client === 'Harris County' ? 'hc' : 'hou', d: r.dept, t: r.date, f: r.firms.map(idx).filter((i) => i >= 0), k: r.kind, a: r.amount, w: r.fam, x: String(r.title || '').slice(0, 180), u: r.url, id: r.client === 'City of Houston' ? r.id : undefined }))
    .filter((a) => a.f.length);
  const names = firms.map((e) => {
    const best = Object.keys(e.names).sort((a, b) => (/[a-z]/.test(b) - /[a-z]/.test(a)) || e.names[b] - e.names[a] || a.length - b.length)[0];
    return BP.nice(best.replace(/\s*,?\s*(?:d\/b\/a|dba)\b.*$/i, '').replace(/,\s*$/, ''));
  });
  return { firms: names, awards };
}

async function main() {
  const from = process.argv.indexOf('--from') > 0 ? process.argv[process.argv.indexOf('--from') + 1] : null;
  const prev = !from && fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : null;
  const problems = [];
  let hc = null, hou = null;
  try { hc = await harris(from); } catch (e) { problems.push('Harris County: ' + e.message); }
  try { hou = await houston(from, prev); } catch (e) { problems.push('Houston: ' + e.message); }
  // a source that fails keeps its previous records
  const list = (hc ? hc.awards : unpack(prev, 'hc')).concat(hou ? hou.awards : unpack(prev, 'hou'));
  if (!list.length) throw new Error('No local awards read: ' + problems.join('; '));
  const packed = pack(list);
  const dates = (c) => packed.awards.filter((a) => a.c === c).map((a) => a.t).filter(Boolean).sort();
  const out = {
    generatedAt: new Date().toISOString(),
    sources: {
      hc: { name: 'Harris County Commissioners Court', page: 'https://harriscountytx.legistar.com/Legislation.aspx', api: LEGISTAR, read: hc ? hc.matters : null, awards: packed.awards.filter((a) => a.c === 'hc').length, from: dates('hc')[0] || null, to: dates('hc').pop() || null, stale: !hc },
      hou: { name: 'Houston City Council agendas', page: PRIMEGOV + '/public/portal', read: hou ? hou.meetings : null, awards: packed.awards.filter((a) => a.c === 'hou').length, from: dates('hou')[0] || null, to: dates('hou').pop() || null, stale: !hou }
    },
    note: 'Approved engineering-type contracts, amendments and selections, read from the items\' own wording. Winners only: these records do not list the other firms that submitted or the subconsultants.',
    problems, firms: packed.firms, awards: packed.awards, houstonDocs: hou ? hou.docs.filter((d) => d && d.id) : (prev && prev.houstonDocs) || []
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log('local awards:', JSON.stringify(out.sources), problems.length ? '\n  ' + problems.join('\n  ') : '');
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { pack };
