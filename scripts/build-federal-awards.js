#!/usr/bin/env node
/* Builds radar/data/federal-awards.json: who a federal office has awarded architect-engineer work to, for the federal offices whose
   notices Radar is showing. Source: USAspending.gov (api.usaspending.gov, open, no key), contract awards with an architect-engineer
   product-service code (C...) and an engineering-type NAICS, five fiscal years. Each record is one contract or one contract vehicle (IDIQ).

   A federal contracting office writes its six-character code at the start of both its solicitation numbers and its contract numbers
   (W91237... is the Army Corps Huntington District), so a notice is matched to its own office's awards by that code, with no guessing.
   Where the award record states it, the number of offers received and the solicitation number are kept.

   Kept: every award of an office that has a notice in national/data today, and every award of a sub-agency that has a notice today when
   the sub-agency is small enough for its list to mean something (BIG and under). Winners only: USAspending does not list the other offerors.
   Run in GitHub Actions (the build container cannot reach the site). A failed read keeps the previous file.
   Offline: `node scripts/build-federal-awards.js --from <dir>` reads <dir>/usa/idv.json, def.json and details.json. */
'use strict';
const fs = require('fs'), path = require('path');
const LP = require('./local-awards-parse.js'), BL = require('./build-local-awards.js'), BP = require('./build-peps.js');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'radar', 'data', 'federal-awards.json');
const API = 'https://api.usaspending.gov/api/v2';
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; radars-opportunity/1.1; daily public-data refresh; +https://lbonil3.github.io/radars/)', 'content-type': 'application/json', accept: 'application/json' };
const BIG = 400;             // a sub-agency with more awards than this is shown by office only (Army, VA, State ...)
const DETAILS_PER_RUN = 500; // award records asked for per run; the rest wait for the next run
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

/** Same key the app uses to compare agency names: "DEPT OF THE ARMY" and "Department of the Army" are one. */
function agencyKey(s) { return String(s || '').toLowerCase().replace(/\bdept\b\.?/g, 'department').replace(/\bu\.?\s?s\.?(?=\s)|\bunited states\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }
const prefixOf = (n) => { const p = String(n || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase(); return p.length === 6 && /\d/.test(p) ? p : null; };
function sinceDate(today) { const y = +today.slice(0, 4), fy = today.slice(5, 7) >= '10' ? y + 1 : y; return (fy - 5) + '-10-01'; }

/** The federal notices Radar holds today: which sub-agencies and which contracting offices. */
function wanted() {
  const subs = {}, offices = {};
  ['pse.json', 'national.json', 'roadway.json'].forEach((f) => {
    let d = null; try { d = J(path.join(ROOT, 'national', 'data', f)); } catch (e) { d = null; }
    ((d && d.records) || []).forEach((r) => {
      if (!(r.src === 'sam' || /^dhs|^gsa/.test(r.src || ''))) return;
      const sub = String(r.subagency || '');
      [sub, sub.split('/')[0]].forEach((n) => { const k = agencyKey(n); if (k) subs[k] = 1; });
      const p = prefixOf(r.solNum); if (p) offices[p] = String(r.office || '').trim() || offices[p] || '';
    });
  });
  return { subs, offices };
}
// firm names that are initials, so a name written in capitals keeps them: "GEI CONSULTANTS INC" is GEI Consultants, not Gei
const ACRONYM = /\b(?:gei|hntb|wsp|stv|aecom|hdr|cdm|gft|kci|trc|swca|erm|hga|dlr|ssoe|ecs|psi|nv5|cha|aei|brph|lja|dowl|kpff|hks|som|crb|imeg|wgi|gai|rs&h|rk&k|emh&t|jmt|vhb|seh|ksa|bge|rjn|mwh|ghd|aptim|usa|jv|llc|llp|pllc|pc|ae)\b/gi;
const ALIAS = { 'coast guard': ['USCG'] };   // the DHS forecast writes the Coast Guard as "USCG/CG-SHORE"

async function post(url, body) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { method: 'POST', headers: UA, body: JSON.stringify(body) }); if (r.ok) return r.json(); if (r.status < 500 && r.status !== 429) throw new Error('HTTP ' + r.status); } catch (e) { if (i === 2) throw e; }
    await sleep(4000);
  }
  throw new Error('no answer from ' + url);
}
async function search(types, since, today) {
  const fields = ['Award ID', 'Recipient Name', 'Award Amount', 'Start Date', 'End Date', 'Awarding Agency', 'Awarding Sub Agency', 'Contract Award Type', 'Description', 'NAICS', 'PSC', 'generated_internal_id'];
  const rows = [];
  for (let page = 1; page <= 150; page++) {
    const j = await post(API + '/search/spending_by_award/', { filters: { award_type_codes: types, time_period: [{ start_date: since, end_date: today }], psc_codes: { require: [['Service', 'C']] } }, fields, limit: 100, page, sort: 'Award ID', order: 'desc' });
    if (!j || !Array.isArray(j.results)) throw new Error('unexpected answer on page ' + page);
    j.results.forEach((x) => rows.push({ id: x['Award ID'], firm: x['Recipient Name'], amt: x['Award Amount'], start: x['Start Date'], top: x['Awarding Agency'], sub: x['Awarding Sub Agency'], type: x['Contract Award Type'], desc: String(x.Description || '').slice(0, 240), naics: x.NAICS && x.NAICS.code, psc: x.PSC && x.PSC.code, gid: x.generated_internal_id }));
    if (!(j.page_metadata && j.page_metadata.hasNext)) break;
    await sleep(250);
  }
  return rows;
}
async function detail(gid) {
  const r = await fetch(API + '/awards/' + encodeURIComponent(gid) + '/', { headers: UA }); if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json(), lt = j.latest_transaction_contract_data || {};
  return { signed: j.date_signed || null, office: (j.awarding_agency && j.awarding_agency.office_agency_name) || null, offers: +lt.number_of_offers_received || null, sol: lt.solicitation_identifier || null };
}

/** rows: search rows (idv flagged). Keeps engineering-type awards of the wanted offices and sub-agencies. */
function choose(rows, want, since) {
  const ok = rows.filter((r) => r.id && r.firm && r.gid && (r.start || '') >= since && /^54(13|16|17|19)/.test(String(r.naics || '')) && !/MULTIPLE RECIPIENTS|REDACTED/i.test(r.firm));
  const bySub = {};
  ok.forEach((r) => { const k = agencyKey(r.sub); if (!k) return; (bySub[k] = bySub[k] || { name: r.sub, top: r.top, rows: [] }).rows.push(r); });
  const out = [];
  Object.keys(bySub).forEach((k) => {
    const g = bySub[k], small = g.rows.length <= BIG, has = want.subs[k];
    g.rows.forEach((r) => { const p = prefixOf(r.id); if ((has && small) || (p && p in want.offices)) out.push(Object.assign({ key: k, subName: g.name, office: p, big: !small }, r)); });
  });
  return out;
}

async function main() {
  const from = process.argv.indexOf('--from') > 0 ? process.argv[process.argv.indexOf('--from') + 1] : null;
  const today = new Date().toISOString().slice(0, 10), since = sinceDate(today);
  const prev = fs.existsSync(OUT) ? J(OUT) : null, want = wanted();
  let rows = null, known = {}, problem = null;
  // what earlier runs already learned from each award's own record
  ((prev && prev.awards) || []).forEach((a) => { if (a.q) known[a.id] = { signed: a.t, offers: a.o || null, sol: a.s || null, office: (prev.officeNames || {})[a.d] || null }; });
  try {
    if (from) {
      rows = J(path.join(from, 'usa', 'idv.json')).map((r) => Object.assign({ idv: 1 }, r)).concat(J(path.join(from, 'usa', 'def.json')));
      J(path.join(from, 'usa', 'details.json')).forEach((d) => { if (d && d.id && !d.err) known[d.id] = { signed: d.signed, offers: +d.offers || null, sol: d.sol || null, office: d.office || null }; });
    } else {
      const idv = await search(['IDV_A', 'IDV_B', 'IDV_B_A', 'IDV_B_B', 'IDV_B_C', 'IDV_C', 'IDV_D', 'IDV_E'], since, today);
      const def = await search(['D'], since, today);
      rows = idv.map((r) => Object.assign({ idv: 1 }, r)).concat(def);
    }
  } catch (e) { problem = 'USAspending: ' + e.message; }
  if (!rows) {
    if (!prev) throw new Error('No federal awards read: ' + problem);
    prev.problems = [problem]; prev.stale = true; fs.writeFileSync(OUT, JSON.stringify(prev)); console.log('federal awards: kept the previous file;', problem); return;
  }
  const picked = choose(rows, want, since);
  // each award's own record: offers received, solicitation number, signing date, office name. Offices on the board first.
  let asked = 0;
  if (!from) {
    const order = picked.slice().sort((a, b) => ((b.office in want.offices) - (a.office in want.offices)) || ((a.start || '') < (b.start || '') ? 1 : -1));
    for (const r of order) {
      if (known[r.id] || asked >= DETAILS_PER_RUN) continue;
      try { known[r.id] = await detail(r.gid); } catch (e) { /* asked again on the next run */ }
      asked++; await sleep(150);
    }
  }
  const officeNames = {}, list = [], srcOf = {};
  picked.forEach((r) => {
    const d = known[r.id] || null, c = 'fed:' + r.key.replace(/ /g, '-');
    if (d && d.office && r.office && !officeNames[r.office]) officeNames[r.office] = d.office;
    (srcOf[c] = srcOf[c] || { key: r.key, name: r.subName, top: r.top, big: r.big });
    const when = (d && d.signed) || r.start;
    list.push({ c, client: r.subName, dept: r.office, date: when && when <= today ? when : null, firms: [r.firm], kind: 'award', amount: r.idv ? null : (r.amt > 0 ? Math.round(r.amt) : null),
      fam: LP.fam(r.desc), offers: d ? d.offers : null, sol: d ? d.sol : null, title: (r.idv ? 'Contract vehicle: ' : '') + String(r.desc || '').replace(/\s+/g, ' ').trim(), url: 'https://www.usaspending.gov/award/' + r.gid, id: r.id, asked: !!d });
  });
  Object.keys(want.offices).forEach((p) => { if (!officeNames[p] && want.offices[p]) officeNames[p] = want.offices[p]; });
  const packed = BL.pack(list);
  // USAspending writes names in capitals: where the TxDOT or council records already hold the same firm, use that spelling
  const spelled = {};
  ['peps.json', 'local-awards.json'].forEach((f) => { let d = null; try { d = J(path.join(ROOT, 'radar', 'data', f)); } catch (e) { d = null; } ((d && d.firms) || []).forEach((x) => { const n = typeof x === 'string' ? x : x && (x.n || x.name); const k = n && BP.firmKey(String(n).replace(/\./g, '')); if (k && !spelled[k]) spelled[k] = n; }); });
  packed.firms = packed.firms.map((n) => spelled[BP.firmKey(String(n).replace(/\./g, ''))] || n.replace(ACRONYM, (w) => w.toUpperCase()));
  const sources = {};
  Object.keys(srcOf).forEach((c) => {
    const s = srcOf[c], offices = {};
    packed.awards.forEach((a) => { if (a.c === c && a.d) offices[a.d] = officeNames[a.d] || a.d; });
    const client = /^departmental offices$|^office of /i.test(s.name) && s.top ? s.top + ', ' + s.name : s.name;
    sources[c] = Object.assign({ name: 'USAspending.gov contract awards', client, unit: 'architect-engineer award', fed: [s.name].concat(ALIAS[s.key] || []), offices, officeOnly: s.big || undefined, page: 'https://www.usaspending.gov/search' }, BL.span(packed.awards, c));
  });
  const out = {
    generatedAt: new Date().toISOString(), since, sources,
    note: 'Architect-engineer contracts and contract vehicles (product-service code C, engineering-type NAICS) as reported to USAspending.gov. Winners only. Offers received and solicitation numbers are as stated on each award record.',
    problems: [], officeNames, firms: packed.firms, awards: packed.awards
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log('federal awards:', rows.length, 'read,', packed.awards.length, 'kept for', Object.keys(sources).length, 'sub-agencies;', asked, 'award records asked,', packed.awards.filter((a) => a.q).length, 'known');
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { choose, wanted, agencyKey, prefixOf, sinceDate };
