#!/usr/bin/env node
/* Builds radar/data/state-awards.json: who state-level clients outside the council records selected, from each client's own public list.
     dc     District of Columbia contract awards (the city's open data: "PASS Contracts", one row per contract period)
     txavn  TxDOT Aviation Division "Selected Consultant" notices (one page per airport project, names the firm)
     cdot   Colorado DOT Consultant Award Summary (one table per year)
     ladotd Louisiana DOTD consultant selections (the department's own selection list)
   Every firm name is copied from the client's record. These lists name the firms selected; none lists the other firms that submitted.
   Run in GitHub Actions (the build container cannot reach these sites; the aviation notices need pdftotext).
   A source that fails keeps its previous records.
   Offline: `node scripts/build-state-awards.js --from <dir>` reads <dir>/dc-contracts.json, <dir>/pages2.json and <dir>/ladotd.json. */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const LP = require('./local-awards-parse.js'), BL = require('./build-local-awards.js');

const OUT = path.join(__dirname, '..', 'radar', 'data', 'state-awards.json');
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; radars-opportunity/1.1; daily public-data refresh; +https://lbonil3.github.io/radars/)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
async function get(url, as) { const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url.slice(0, 90)); return as === 'buf' ? Buffer.from(await r.arrayBuffer()) : as === 'json' ? r.json() : r.text(); }
function cellText(h) {
  return String(h || '').replace(/<br\s*\/?>|<\/(?:p|div|li)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;|&#x27;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ').split('\n').map((s) => s.trim()).filter(Boolean).join('\n');
}
function isoDate(mdy) { const m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(String(mdy || '')); if (!m) return null; const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2); }
function fiveYearsAgo() { const d = new Date(); return (d.getUTCFullYear() - 5) + '-10-01'; }

// ---------- District of Columbia
const DC_API = 'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Government_Operations/MapServer/37/query';
const DC_AE = /engineer|architect|construction management|\bcm\b|inspection|environmental consult|wetland|urban planning|planning, urban|design|survey|stormwater|watershed|stream|restoration|feasibility|geotech|materials testing|\ba\/?e\b|traffic|transportation (?:planning|study)/i;
const DC_NOT = /software|subscription|licens|web ?(?:site|page)|graphic|marketing|personnel|temporary|accounting|audit|legal|training|data\/file|hosting|cloud|communications systems|industrial engineering|power generation|sanitation|energy management|janitor|uniform|vehicle|furniture|printing|sidewalk restoration|pavement restoration, |paving|resurfacing|removal and replacement|sidewalk repair|drain basins|design build|one call|laboratory analysis/i;
const DC_BUILDER = /construction|paving|contractor|contracting|excavat|landscap|plumbing|roofing|asphalt|concrete|electric(?!al eng)|mechanical(?! eng)|safe sidewalks/i;
/** One PASS row -> award record, or null. */
function dcRow(x) {
  const firm = String(x.SUPPLIER || '').replace(/\s+/g, ' ').trim(), title = String(x.TITLE || '').replace(/\s+/g, ' ').trim(), com = String(x.COMMODITYDESCRIPTION || '');
  if (!firm || !title || !x.AGENCY_NAME || !x.AWARDDATE) return null;
  const what = title + ' ' + com;
  if (!DC_AE.test(what) || DC_NOT.test(what)) return null;
  if (DC_BUILDER.test(firm) && !/engineer|consult|architect|associates|design/i.test(firm)) return null;
  const opt = String(x.CURRENTOPTIONPERIOD || ''), base = !opt || /base/i.test(opt);
  return { c: 'dc', client: 'District of Columbia', dept: String(x.AGENCY_NAME).trim(), date: new Date(+x.AWARDDATE).toISOString().slice(0, 10), firms: [firm], kind: !base ? 'renewal' : /^t\.?\s?o\.?\s+no|task order/i.test(title) ? 'task' : 'award',
    amount: x.CONTRACTAMOUNT > 0 ? Math.round(x.CONTRACTAMOUNT) : null, fam: LP.fam(what), title: title, url: x.CONTRACT_DETAILS_LINK || 'https://contracts.ocp.dc.gov/', id: 'dc:' + String(x.CONTRACTNUMBER || '').trim() + (base ? '' : ':' + opt.replace(/\D/g, '')) };
}
/** One record per contract period: PASS repeats a period when it is edited. */
function dcTidy(recs) {
  const seen = {};
  return recs.filter(Boolean).sort((a, b) => (a.date < b.date ? -1 : 1)).filter((r) => { const k = r.id + '|' + r.firms[0].toLowerCase().replace(/[^a-z0-9]/g, ''); if (seen[k]) return false; seen[k] = 1; return true; });
}
async function dc(from) {
  let rows = [];
  if (from) rows = J(path.join(from, 'dc-contracts.json'));
  else {
    const where = "AWARDDATE >= DATE '" + fiveYearsAgo() + "' AND (COMMODITYCODE LIKE '925%' OR COMMODITYCODE LIKE '906%' OR COMMODITYCODE LIKE '907%' OR COMMODITYCODE LIKE '918%' OR COMMODITYCODE LIKE '958%' OR UPPER(TITLE) LIKE '%ENGINEER%' OR UPPER(TITLE) LIKE '%DESIGN%' OR UPPER(TITLE) LIKE '%ARCHITECT%' OR UPPER(TITLE) LIKE '%SURVEY%' OR UPPER(TITLE) LIKE '%INSPECTION%' OR UPPER(TITLE) LIKE '%STORMWATER%' OR UPPER(TITLE) LIKE '%RESTORATION%' OR UPPER(TITLE) LIKE '%WATERSHED%')";
    const fields = 'AGENCY_ACRONYM,AGENCY_NAME,AWARDDATE,CONTRACTAMOUNT,CONTRACTNUMBER,TITLE,SUPPLIER,COMMODITYDESCRIPTION,CURRENTOPTIONPERIOD,CONTRACT_DETAILS_LINK,OBJECTID';
    for (let off = 0; off < 30000; off += 1000) {
      const j = await get(DC_API + '?where=' + encodeURIComponent(where) + '&outFields=' + encodeURIComponent(fields) + '&returnGeometry=false&orderByFields=OBJECTID&resultOffset=' + off + '&resultRecordCount=1000&f=json', 'json');
      if (!j || !Array.isArray(j.features)) throw new Error('unexpected answer from the DC contracts layer');
      j.features.forEach((f) => rows.push(f.attributes));
      if (j.features.length < 1000) break;
      await sleep(300);
    }
  }
  return { read: rows.length, awards: dcTidy(rows.map(dcRow)) };
}

// ---------- TxDOT Aviation
const AVN = 'https://www.dot.state.tx.us/avn/avninfo/award/consult/index.htm';
/** The index table: [{ url, airport, project, date }]. */
function avnIndex(html) {
  const out = [], re = /<tr>\s*<td>\s*<a href="([^"]+\.pdf)"[^>]*>[\s\S]*?<\/a>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>/gi; let m;
  while ((m = re.exec(html || ''))) out.push({ url: new URL(m[1], AVN).href, airport: cellText(m[2]), project: cellText(m[3]), date: isoDate(cellText(m[4])) });
  return out;
}
/** The firm names on one "Selected Consultant" page (pdftotext output). */
function avnFirms(text) {
  const lines = String(text || '').replace(/\f/g, '').split('\n').map((s) => s.trim()).filter(Boolean);
  let i = lines.findIndex((l) => /^(?:selected consultant )?firms?(?: name)?s?\s*:?/i.test(l));
  if (i < 0) return [];
  const first = lines[i].replace(/^(?:selected consultant )?firms?(?: name)?s?\s*:?\s*/i, ''), rest = (first ? [first] : []).concat(lines.slice(i + 1)), out = [];
  rest.forEach((l) => {
    // a name broken over two lines: "Centurion Planning &" / "Design", "KSA a Pape-Dawson" / "Company"
    if (out.length && (/(?:&|,|\band)$/i.test(out[out.length - 1]) || /^(?:company|inc\.?|llc|corporation|corp\.?|design|associates)$/i.test(l))) out[out.length - 1] += ' ' + l; else out.push(l);
  });
  return out.map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 2 && s.length < 80 && /[A-Za-z]{3}/.test(s) && !/^(?:page|txdot|texas department)/i.test(s));
}
function pdfText(buf) { const f = path.join(require('os').tmpdir(), 'avn-' + process.pid + '.pdf'); fs.writeFileSync(f, buf); try { return cp.execFileSync('pdftotext', ['-layout', f, '-'], { maxBuffer: 16 * 1024 * 1024 }).toString('utf8'); } finally { try { fs.unlinkSync(f); } catch (e) { /* nothing to remove */ } } }
async function txavn(from, prev) {
  let index = [], texts = {};
  if (from) { const p = J(path.join(from, 'pages2.json')); index = avnIndex(p.avnHtml); (p.avn || []).forEach((d) => { texts[d.url] = d.text; }); }
  else index = avnIndex(await get(AVN));
  if (!index.length) throw new Error('the aviation list has no rows');
  const old = {}; BL.unpack(prev, 'txavn').forEach((r) => { old[r.id] = r; });
  const awards = [];
  for (const row of index) {
    const id = 'txavn:' + row.project.replace(/[^A-Za-z0-9]/g, '');
    if (old[id] && !from) { awards.push(old[id]); continue; }      // a notice already read does not change
    let text = texts[row.url];
    if (text === undefined && !from) { try { text = pdfText(await get(row.url, 'buf')); } catch (e) { text = ''; } await sleep(400); }
    const firms = avnFirms(text);
    if (!firms.length) continue;
    awards.push({ c: 'txavn', client: 'TxDOT Aviation Division', dept: null, date: row.date, firms, kind: 'selected', amount: null, fam: 'design', title: row.airport + ' (' + row.project + ')', url: row.url, id });
  }
  return { read: index.length, awards };
}

// ---------- Colorado DOT
const CDOT = 'https://www.codot.gov/business/consultants/consultant-award-summary-';
/** One year's table -> records. A cell can hold several firms, one per line, under dollar tiers ("$4 Million"). */
function cdotTable(html, year) {
  const out = [], rows = String(html || '').match(/<tr[\s\S]*?<\/tr>/gi) || [];
  rows.forEach((tr) => {
    const td = (tr.match(/<td[\s\S]*?<\/td>/gi) || []).map(cellText);
    if (td.length < 5) return;
    const date = isoDate(td[1]), desc = td[2].replace(/\n/g, ' '), firms = [];
    td[4].split('\n').forEach((line) => {
      if (/^\$?\s*[\d.,]+\s*(?:million|m\b|k\b)/i.test(line) || /^\$[\d,.]+$/.test(line)) return;
      if (/^(?:tbd|n\/a|pending|none|cancell?ed|not awarded|to be determined)\.?$/i.test(line)) return;
      LP.splitFirms(line.replace(/[;,]\s*$/, '')).forEach((p) => { const f = LP.firmName(p); if (f && firms.indexOf(f) < 0) firms.push(f); });
    });
    if (!date || !desc || !firms.length) return;
    out.push({ c: 'cdot', client: 'Colorado DOT', dept: null, date, firms, kind: 'selected', amount: null, fam: LP.fam(desc), title: desc + (td[3] && !/^n\/a$/i.test(td[3]) ? ' (' + td[3].replace(/\n/g, ' ') + ')' : ''), url: CDOT + year, id: 'cdot:' + year + ':' + date + ':' + desc.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 40) });
  });
  return out;
}
async function cdot(from, prev) {
  const thisYear = new Date().getUTCFullYear(), awards = [], kept = BL.unpack(prev, 'cdot');
  let read = 0;
  for (let y = thisYear - 3; y <= thisYear; y++) {
    let html = null;
    if (from) { const p = J(path.join(from, 'pages2.json'))['cdot ' + y]; html = p && p.html; }
    else { try { html = await get(CDOT + y); } catch (e) { html = null; } await sleep(500); }
    const got = html ? cdotTable(html, y) : [];
    read += got.length;
    // a year whose page is gone (older years move to PDF) keeps what was read before
    (got.length ? got : kept.filter((r) => String(r.id).indexOf('cdot:' + y + ':') === 0)).forEach((r) => awards.push(r));
  }
  if (!awards.length) throw new Error('no award summary could be read');
  return { read, awards };
}

// ---------- Louisiana DOTD
const LADOTD = 'https://wwwapps3.dotd.la.gov/Engineering/Contracts/Home/Selection/';
/** The selection list -> records. Filled in by ladotdRows once the list's layout is known; an unknown layout yields nothing. */
function ladotdRows(html) {
  const out = [], rows = String(html || '').match(/<tr[\s\S]*?<\/tr>/gi) || [];
  let head = null;
  rows.forEach((tr) => {
    const th = (tr.match(/<th[\s\S]*?<\/th>/gi) || []).map((h) => cellText(h).toLowerCase());
    if (th.length >= 3) { head = th; return; }
    const td = (tr.match(/<td[\s\S]*?<\/td>/gi) || []).map(cellText);
    if (!head || td.length < 3) return;
    const col = (re) => { const i = head.findIndex((h) => re.test(h)); return i >= 0 ? td[i] || '' : ''; };
    const firmCell = col(/consultant|firm|selected|awarded/), desc = col(/description|project name|title|contract name/).replace(/\n/g, ' '), no = col(/contract no|contract number|contract #|^contract$|s\.?p\.? ?no|project no/).replace(/\n/g, ' '), date = isoDate(col(/date/));
    const firms = [];
    firmCell.split('\n').forEach((line) => LP.splitFirms(line.replace(/[;,]\s*$/, '')).forEach((p) => { const f = LP.firmName(p); if (f && firms.indexOf(f) < 0) firms.push(f); }));
    if (!firms.length || !desc) return;
    const link = /href="([^"]+)"/i.exec(tr);
    out.push({ c: 'ladotd', client: 'Louisiana DOTD', dept: null, date, firms, kind: 'selected', amount: null, fam: LP.fam(desc), title: desc + (no ? ' (' + no + ')' : ''), url: link ? new URL(link[1].replace(/&amp;/g, '&'), LADOTD).href : LADOTD, id: 'ladotd:' + (no || desc).toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 48) });
  });
  return out;
}
async function ladotd(from) {
  let html = null;
  if (from) { const f = path.join(from, 'ladotd.json'); if (!fs.existsSync(f)) throw new Error('no saved Louisiana list'); html = J(f).selection; }
  else html = await get(LADOTD);
  const awards = ladotdRows(html);
  if (!awards.length) throw new Error('the selection list could not be read (its layout is not the one expected)');
  return { read: awards.length, awards };
}

const SOURCES = {
  dc: { run: dc, meta: { name: 'DC contract awards (Office of Contracting and Procurement)', client: 'District of Columbia', unit: 'contract award', srcs: ['dc-pass'], page: 'https://contracts.ocp.dc.gov/contracts/search' } },
  txavn: { run: txavn, meta: { name: 'TxDOT Aviation selected consultants', client: 'TxDOT Aviation Division', unit: 'consultant selection', agency: 'texas department of transportation|txdot', title: 'aviation|airport|airfield|runway|taxiway', page: AVN } },
  cdot: { run: cdot, meta: { name: 'Colorado DOT Consultant Award Summary', client: 'Colorado DOT', unit: 'consultant selection', srcs: ['cdot-sched'], page: CDOT + new Date().getUTCFullYear() } },
  ladotd: { run: ladotd, meta: { name: 'Louisiana DOTD consultant selections', client: 'Louisiana DOTD', unit: 'consultant selection', srcs: ['la-dotd'], page: 'http://wwwapps.dotd.la.gov/engineering/ccs/cppr/Selections.aspx' } }
};

async function main() {
  const from = process.argv.indexOf('--from') > 0 ? process.argv[process.argv.indexOf('--from') + 1] : null;
  const prev = fs.existsSync(OUT) ? J(OUT) : null, problems = [], got = {};
  let list = [];
  for (const c of Object.keys(SOURCES)) {
    try { got[c] = await SOURCES[c].run(from, prev); } catch (e) { problems.push(SOURCES[c].meta.client + ': ' + e.message); }
    list = list.concat(got[c] ? got[c].awards : BL.unpack(prev, c));
  }
  if (!list.length) throw new Error('No state awards read: ' + problems.join('; '));
  const packed = BL.pack(list), sources = {};
  Object.keys(SOURCES).forEach((c) => {
    const s = Object.assign({}, SOURCES[c].meta, { read: got[c] ? got[c].read : null, stale: !got[c] }, BL.span(packed.awards, c));
    if (c === 'dc') { const d = {}; packed.awards.forEach((a) => { if (a.c === 'dc' && a.d) d[a.d] = 1; }); s.depts = Object.keys(d).sort((a, b) => b.length - a.length); }
    if (s.awards) sources[c] = s;
  });
  const out = { generatedAt: new Date().toISOString(), sources, note: 'Selections and contract awards as each client lists them. Winners only: none of these lists names the other firms that submitted or the subconsultants.', problems, firms: packed.firms, awards: packed.awards };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log('state awards:', Object.keys(SOURCES).map((c) => c + ' ' + (sources[c] ? sources[c].awards : 0) + (got[c] ? '' : ' (not read)')).join(', '), problems.length ? '\n  ' + problems.join('\n  ') : '');
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { dcRow, dcTidy, avnIndex, avnFirms, cdotTable, ladotdRows };
