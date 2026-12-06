#!/usr/bin/env node
/* TEMPORARY probe, round 2 (not part of the app): saves real answers from the award-history sources that answered in round 1, so the
   Intel room parsers can be written and tested against them. Writes probe-out/*. Removed before the pull request. */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const OUT = path.join(__dirname, '..', '..', 'probe-out');
fs.mkdirSync(OUT, { recursive: true });
const UA = 'Mozilla/5.0 (compatible; radars-opportunity/1.1; daily public-data refresh; +https://lbonil3.github.io/radars/)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const only = (process.env.PROBE_ONLY || '').split(',').filter(Boolean);
const want = (k) => !only.length || only.indexOf(k) >= 0;
function save(name, obj, pretty) { const f = path.join(OUT, name + '.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, pretty === false ? JSON.stringify(obj) : JSON.stringify(obj, null, 1)); console.log('saved', name); }
async function req(url, opts) {
  opts = opts || {};
  for (let i = 0; i < (opts.tries || 2); i++) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), opts.timeout || 60000);
    try {
      const res = await fetch(url, { method: opts.method || 'GET', headers: Object.assign({ 'user-agent': UA, accept: opts.accept || '*/*', 'accept-language': 'en-US,en;q=0.8' }, opts.headers || {}), body: opts.body, signal: ctl.signal, redirect: 'follow' });
      const buf = Buffer.from(await res.arrayBuffer());
      if (res.status >= 500 && i + 1 < (opts.tries || 2)) { await sleep(3000); continue; }
      return { status: res.status, type: res.headers.get('content-type') || '', url: res.url, buf, text: buf.toString('utf8') };
    } catch (e) { if (i + 1 >= (opts.tries || 2)) return { status: 0, error: String(e && e.message || e).slice(0, 200), text: '', buf: Buffer.alloc(0) }; await sleep(3000); }
    finally { clearTimeout(t); }
  }
}
function strip(h) {
  return String(h || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d|td|th)>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}
function links(h, base) {
  const out = [], re = /<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi; let m;
  while ((m = re.exec(h || ''))) { let u = m[1]; try { u = new URL(u, base).href; } catch (e) { /* keep */ } out.push([strip(m[2]).slice(0, 90), u]); }
  return out;
}
function pdfText(buf, name) {
  const f = path.join('/tmp', name.replace(/[^a-z0-9.]+/gi, '_'));
  fs.writeFileSync(f, buf);
  try { return cp.execFileSync('pdftotext', ['-layout', f, '-'], { maxBuffer: 64 * 1024 * 1024 }).toString('utf8'); } catch (e) { return 'pdftotext failed: ' + String(e.message).slice(0, 200); }
}
const clip = (s, n) => String(s === null || s === undefined ? '' : s).slice(0, n);

// ---------- 1. Legistar: every engineering-type item since 2022 for the clients the radar reads
const LEGISTAR = ['cityofdallas', 'fortworthgov', 'mckinney', 'roundrock', 'galvestoncountytx', 'austintexas', 'mwrd', 'columbus', 'cincinnatioh', 'kansascity', 'broward', 'clark', 'pittsburgh', 'pinellas', 'occompt', 'mmsd', 'charlottenc', 'phoenix', 'glwater', 'ntmwd'];
const WORDS = ['ngineering', 'nspection', 'urvey', 'rchitect', 'esign', 'eotechnical', 'aterials testing'];
async function legistar() {
  const status = {};
  for (const c of LEGISTAR) {
    const byId = {}; let err = null;
    for (const w of WORDS) {
      for (let skip = 0; skip < 12000; skip += 1000) {
        const q = "$filter=substringof('" + w + "',MatterTitle) and MatterIntroDate ge datetime'2022-01-01'&$top=1000&$skip=" + skip;
        const r = await req('https://webapi.legistar.com/v1/' + c + '/matters?' + encodeURI(q).replace(/'/g, '%27'), { accept: 'application/json', timeout: 120000 });
        let page = null; try { page = JSON.parse(r.text); } catch (e) { page = null; }
        if (!Array.isArray(page)) { err = (err || '') + ' ' + w + ':' + r.status; break; }
        page.forEach((m) => { byId[m.MatterId] = { MatterId: m.MatterId, MatterGuid: m.MatterGuid, MatterFile: m.MatterFile, MatterTypeName: m.MatterTypeName, MatterStatusName: m.MatterStatusName, MatterBodyName: m.MatterBodyName, MatterIntroDate: clip(m.MatterIntroDate, 10), MatterPassedDate: clip(m.MatterPassedDate, 10), MatterAgendaDate: clip(m.MatterAgendaDate, 10), MatterRequester: m.MatterRequester, MatterName: clip(m.MatterName, 240), MatterTitle: clip(m.MatterTitle, 900) }; });
        await sleep(350);
        if (page.length < 1000) break;
      }
    }
    const all = Object.keys(byId).map((k) => byId[k]);
    status[c] = { n: all.length, err };
    save('legistar/' + c, all, false);
    console.log('legistar', c, all.length, err || '');
  }
  // the clients whose item titles do not name the firm: what does the item's own text say?
  const texts = {};
  for (const c of ['mmsd', 'charlottenc', 'phoenix', 'glwater', 'ntmwd']) {
    let rows = []; try { rows = JSON.parse(fs.readFileSync(path.join(OUT, 'legistar', c + '.json'), 'utf8')); } catch (e) { rows = []; }
    rows = rows.filter((m) => /ngineering/.test(m.MatterTitle) && m.MatterPassedDate).sort((a, b) => (a.MatterPassedDate < b.MatterPassedDate ? 1 : -1)).slice(0, 6);
    texts[c] = [];
    for (const m of rows) {
      const base = 'https://webapi.legistar.com/v1/' + c + '/matters/' + m.MatterId;
      const v = await req(base + '/versions', { accept: 'application/json' }); let vj = null; try { vj = JSON.parse(v.text); } catch (e) { vj = null; }
      const o = { id: m.MatterId, title: m.MatterTitle, versions: vj || clip(v.text, 200) };
      const key = Array.isArray(vj) && vj.length ? vj[vj.length - 1].Key : null;
      if (key) { const t = await req(base + '/texts/' + key, { accept: 'application/json' }); let tj = null; try { tj = JSON.parse(t.text); } catch (e) { tj = null; } o.textKeys = tj ? Object.keys(tj) : clip(t.text, 200); o.plain = tj ? clip(tj.MatterTextPlain, 3500) : null; }
      const a = await req(base + '/attachments', { accept: 'application/json' }); let aj = null; try { aj = JSON.parse(a.text); } catch (e) { aj = null; }
      o.attachments = Array.isArray(aj) ? aj.slice(0, 8).map((x) => [x.MatterAttachmentName, x.MatterAttachmentHyperlink]) : clip(a.text, 200);
      texts[c].push(o); await sleep(300);
    }
  }
  save('legistar-texts', texts);
  save('legistar-status', status);
}

// ---------- 2. USAspending: every architect-engineer vehicle (IDV) and stand-alone contract in five fiscal years, plus award records
async function usaspending() {
  const fields = ['Award ID', 'Recipient Name', 'Award Amount', 'Start Date', 'End Date', 'Last Date to Order', 'Awarding Agency', 'Awarding Sub Agency', 'Contract Award Type', 'Description', 'NAICS', 'PSC', 'generated_internal_id'];
  const status = {};
  for (const [name, types] of [['idv', ['IDV_A', 'IDV_B', 'IDV_B_A', 'IDV_B_B', 'IDV_B_C', 'IDV_C', 'IDV_D', 'IDV_E']], ['def', ['D']]]) {
    const rows = []; let err = null;
    for (let page = 1; page <= 100; page++) {
      const r = await req('https://api.usaspending.gov/api/v2/search/spending_by_award/', { method: 'POST', accept: 'application/json', headers: { 'content-type': 'application/json' }, timeout: 120000, tries: 3,
        body: JSON.stringify({ filters: { award_type_codes: types, time_period: [{ start_date: '2021-10-01', end_date: new Date().toISOString().slice(0, 10) }], psc_codes: { require: [['Service', 'C']] } }, fields, limit: 100, page, sort: 'Award ID', order: 'desc' }) });
      let j = null; try { j = JSON.parse(r.text); } catch (e) { j = null; }
      if (!j || !Array.isArray(j.results)) { err = 'page ' + page + ': ' + r.status + ' ' + clip(r.error || r.text, 200); break; }
      j.results.forEach((x) => rows.push({ id: x['Award ID'], firm: x['Recipient Name'], amt: x['Award Amount'], start: x['Start Date'], end: x['End Date'] || x['Last Date to Order'], top: x['Awarding Agency'], sub: x['Awarding Sub Agency'], type: x['Contract Award Type'], desc: clip(x.Description, 240), naics: x.NAICS && x.NAICS.code, psc: x.PSC && x.PSC.code, gid: x.generated_internal_id }));
      if (!(j.page_metadata && j.page_metadata.hasNext)) break;
      await sleep(250);
    }
    status[name] = { n: rows.length, err };
    save('usa/' + name, rows, false);
    console.log('usaspending', name, rows.length, err || '');
  }
  // award records for a spread of offices: what the record says about offers received, the solicitation and the office
  let idv = []; try { idv = JSON.parse(fs.readFileSync(path.join(OUT, 'usa', 'idv.json'), 'utf8')); } catch (e) { idv = []; }
  const seen = {}, picks = [];
  idv.forEach((x) => { const k = String(x.id).slice(0, 6); seen[k] = (seen[k] || 0) + 1; if (seen[k] <= 2 && picks.length < 120) picks.push(x); });
  const details = [];
  for (const x of picks) {
    const d = await req('https://api.usaspending.gov/api/v2/awards/' + encodeURIComponent(x.gid) + '/', { accept: 'application/json' }); let j = null; try { j = JSON.parse(d.text); } catch (e) { j = null; }
    if (!j) { details.push({ id: x.id, err: d.status }); continue; }
    const lt = j.latest_transaction_contract_data || {};
    details.push({ id: x.id, signed: j.date_signed, office: j.awarding_agency && j.awarding_agency.office_agency_name, sub: j.awarding_agency && j.awarding_agency.subtier_agency && j.awarding_agency.subtier_agency.name, offers: lt.number_of_offers_received, sol: lt.solicitation_identifier, proc: lt.solicitation_procedures_description, multi: lt.multiple_or_single_award_description, setAside: lt.type_set_aside_description, ceiling: j.base_and_all_options, obligated: j.total_obligation, pop: j.period_of_performance, parent: j.parent_award && j.parent_award.piid });
    await sleep(200);
  }
  save('usa/details', details);
  save('usa-status', status);
}

// ---------- 3. DC: contract awards from PASS for engineering-type commodities and titles
async function dc() {
  const svc = 'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Government_Operations/MapServer/37/query';
  const where = "AWARDDATE >= DATE '2021-10-01' AND (COMMODITYCODE LIKE '925%' OR COMMODITYCODE LIKE '906%' OR COMMODITYCODE LIKE '907%' OR UPPER(TITLE) LIKE '%ENGINEER%' OR UPPER(TITLE) LIKE '%DESIGN%' OR UPPER(TITLE) LIKE '%ARCHITECT%' OR UPPER(TITLE) LIKE '%SURVEY%' OR UPPER(TITLE) LIKE '%INSPECTION%' OR UPPER(TITLE) LIKE '%STORMWATER%' OR UPPER(TITLE) LIKE '%RESTORATION%' OR UPPER(TITLE) LIKE '%WATERSHED%')";
  const rows = []; let err = null;
  for (let off = 0; off < 20000; off += 1000) {
    const u = svc + '?where=' + encodeURIComponent(where) + '&outFields=' + encodeURIComponent('AGENCY_ACRONYM,AGENCY_NAME,AWARDDATE,CONTRACTAMOUNT,CONTRACTNUMBER,TITLE,SUPPLIER,COMMODITYCODE,COMMODITYDESCRIPTION,PROCUREMENTMETHODDESCRIPTION,CONTRACTTYPEDESCRIPTION,MARKETTYPE,FISCALYEAR,CURRENTOPTIONPERIOD,CONTRACT_DETAILS_LINK,STARTDATE,ENDDATE,OBJECTID') + '&returnGeometry=false&orderByFields=OBJECTID&resultOffset=' + off + '&resultRecordCount=1000&f=json';
    const r = await req(u, { accept: 'application/json', timeout: 120000 }); let j = null; try { j = JSON.parse(r.text); } catch (e) { j = null; }
    if (!j || !Array.isArray(j.features)) { err = r.status + ' ' + clip(r.error || r.text, 300); break; }
    j.features.forEach((f) => rows.push(f.attributes));
    if (j.features.length < 1000) break;
    await sleep(300);
  }
  const by = {}; rows.forEach((x) => { by[x.AGENCY_ACRONYM] = (by[x.AGENCY_ACRONYM] || 0) + 1; });
  save('dc-contracts', rows, false);
  save('dc-status', { n: rows.length, err, byAgency: by });
}

// ---------- 4. TxDOT Aviation selected consultants, Colorado award summaries, Louisiana lists
async function pages() {
  const out = {};
  const av = await req('https://www.dot.state.tx.us/avn/avninfo/award/consult/index.htm');
  out.avnHtml = av.text;
  const pdfs = links(av.text, 'https://www.dot.state.tx.us/avn/avninfo/award/consult/index.htm').filter((l) => /\.pdf/i.test(l[1]));
  out.avn = [];
  for (const l of pdfs) { const r = await req(l[1]); out.avn.push({ url: l[1], status: r.status, text: clip(pdfText(r.buf, 'avn.pdf'), 3000) }); await sleep(400); }
  for (const y of ['2026', '2025', '2024', '2023']) {
    const u = 'https://www.codot.gov/business/consultants/consultant-award-summary-' + y;
    const r = await req(u); const ls = links(r.text, u).filter((l) => /award|summary|\.pdf|\.xls/i.test(l[0] + ' ' + l[1]));
    const o = out['cdot ' + y] = { url: u, status: r.status, final: r.url, type: r.type, bytes: r.buf.length, text: clip(strip(r.text), 12000), links: ls.slice(0, 40), html: /<table/i.test(r.text) ? clip(r.text.slice(r.text.search(/<table/i)), 30000) : null };
    if (/pdf/i.test(r.type)) o.pdf = clip(pdfText(r.buf, 'cdot.pdf'), 30000);
    for (const l of ls.filter((x) => /\.pdf|@@download|award-summary-\d{4}\//i.test(x[1])).slice(0, 3)) { const p = await req(l[1]); o['doc ' + l[1]] = { status: p.status, type: p.type, bytes: p.buf.length, text: /pdf/i.test(p.type) ? clip(pdfText(p.buf, 'cdot2.pdf'), 30000) : clip(strip(p.text), 6000) }; await sleep(400); }
    await sleep(500);
  }
  // Louisiana: the list is filled in by the page's own script; keep the page source so the data call can be found
  for (const p of ['Shortlist.aspx', 'Selections.aspx', 'apparentselections.aspx']) {
    const r = await req('http://wwwapps.dotd.la.gov/engineering/ccs/cppr/' + p);
    const body = r.text, i = body.search(/Short Lists|Selections/);
    const scripts = (body.match(/<script[\s\S]*?<\/script>/gi) || []).map((s) => clip(s, 3000)).filter((s) => /ajax|fetch|\.asmx|\.ashx|json|getJSON|DataTable|iframe|xmlhttp|load\(/i.test(s));
    const frames = (body.match(/<(?:iframe|frame|object|embed)[^>]*>/gi) || []);
    const srcs = (body.match(/<script[^>]+src=["'][^"']+["']/gi) || []);
    out['la ' + p] = { status: r.status, bytes: body.length, near: clip(body.slice(Math.max(0, i - 1500), i + 6000), 8000), tail: body.slice(-6000), scripts, frames, srcs };
    await sleep(500);
  }
  save('pages2', out);
}

// ---------- 5. Bonfire: which portals publish a contracts list with supplier names
async function bonfire() {
  const subs = ['mckinneytexas', 'dallascityhall', 'fortworthtexas', 'dart', 'arlingtontx', 'galvestoncountytx', 'brazoriacounty', 'utexas', 'harriscountytx', 'fortbendcountytx', 'ridemetro', 'dfwairport', 'dentoncounty', 'wilco', 'ntmwd', 'lcra', 'sara-tx', 'friscotexas', 'roundrocktexas', 'lubbock', 'amarillo', 'midlandtexas', 'brownsvilletx',
    'mwrd', 'glwater', 'louisvillemsd', 'mmsd', 'charlottenc', 'columbus', 'cincinnati-oh', 'kcmo', 'hillsboroughcounty', 'broward', 'fairfaxcounty', 'wake', 'clarkcountynv', 'deldot'];
  const out = {};
  for (const sub of subs) {
    const r = await req('https://' + sub + '.bonfirehub.com/PublicPortal/getPublicContractsSectionData', { accept: 'application/json', tries: 1 });
    let j = null; try { j = JSON.parse(r.text); } catch (e) { j = null; }
    const p = j && j.payload;
    if (!p || !p.publicContracts) { out[sub] = { status: r.status, contracts: 0, note: j ? 'no list' : 'not JSON' }; await sleep(8500); continue; }
    const list = Array.isArray(p.publicContracts) ? p.publicContracts : Object.keys(p.publicContracts).map((k) => p.publicContracts[k]);
    const vend = p.vendors || {};
    const vname = (id) => { const v = Array.isArray(vend) ? vend.find((x) => String(x.VendorID) === String(id)) : vend[id]; return v ? (v.Name || v.VendorName || v.CompanyName || JSON.stringify(v).slice(0, 120)) : null; };
    const ae = list.filter((x) => /engineer|design|architect|survey|inspection|geotech|materials testing/i.test(x.Name || ''));
    out[sub] = { status: r.status, contracts: list.length, ae: ae.length, vendorShape: JSON.stringify(Array.isArray(vend) ? vend[0] : vend[Object.keys(vend)[0]]).slice(0, 300), departments: p.departments ? Object.keys(p.departments).length : null,
      rows: ae.map((x) => ({ id: x.ContractID, name: x.Name, vendor: vname(x.VendorID), start: clip(x.StartDate, 10), end: clip(x.EndDate, 10), status: x.ContractStatusID, dept: x.DepartmentID })) };
    console.log('bonfire', sub, list.length, ae.length);
    await sleep(8500);
  }
  save('bonfire-contracts', out);
}

(async () => {
  const jobs = { pages, dc, usaspending, legistar, bonfire };
  for (const k of Object.keys(jobs)) {
    if (!want(k)) continue;
    try { await jobs[k](); } catch (e) { save(k + '-error', { error: String(e && e.stack || e).slice(0, 2000) }); }
  }
})();
