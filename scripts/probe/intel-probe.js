#!/usr/bin/env node
/* TEMPORARY probe (not part of the app): asks candidate award-history sources what they return, so the Intel room parsers can be
   written against real answers. Run from a push-triggered workflow; writes probe-out/*.json. Removed before the pull request. */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const OUT = path.join(__dirname, '..', '..', 'probe-out');
fs.mkdirSync(OUT, { recursive: true });
const UA = 'Mozilla/5.0 (compatible; radars-opportunity/1.1; daily public-data refresh; +https://lbonil3.github.io/radars/)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const only = (process.env.PROBE_ONLY || '').split(',').filter(Boolean);
const want = (k) => !only.length || only.indexOf(k) >= 0;
function save(name, obj) { fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(obj, null, 1)); console.log('saved', name); }
async function req(url, opts) {
  opts = opts || {};
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), opts.timeout || 45000);
  try {
    const res = await fetch(url, { method: opts.method || 'GET', headers: Object.assign({ 'user-agent': UA, accept: opts.accept || '*/*', 'accept-language': 'en-US,en;q=0.8' }, opts.headers || {}), body: opts.body, signal: ctl.signal, redirect: 'follow' });
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, type: res.headers.get('content-type') || '', url: res.url, buf, text: opts.binary ? '' : buf.toString('utf8') };
  } catch (e) { return { status: 0, error: String(e && e.message || e).slice(0, 200), text: '', buf: Buffer.alloc(0) }; }
  finally { clearTimeout(t); }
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
function shape(v, depth) {   // a short picture of a JSON value: keys and sample values
  depth = depth || 0;
  if (Array.isArray(v)) return v.length ? ['array of ' + v.length, shape(v[0], depth + 1)] : [];
  if (v && typeof v === 'object') { if (depth > 3) return '{…}'; const o = {}; Object.keys(v).slice(0, 60).forEach((k) => { o[k] = shape(v[k], depth + 1); }); return o; }
  return typeof v === 'string' ? clip(v, 160) : v;
}

// ---------- 1. Legistar: which clients answer, and how their engineering items are worded
const LEGISTAR = ['cityofdallas', 'mckinney', 'dart', 'arlingtontx', 'fortworthgov', 'sanantonio', 'corpuschristi', 'elpasotexas', 'roundrock', 'friscotexas', 'frisco', 'lubbock', 'ci-lubbock-tx', 'amarillo', 'midland', 'midlandtexas',
  'brownsville', 'brownsvilletx', 'collincountytx', 'collincounty', 'sugarland', 'sugarlandtx', 'pearland', 'pearlandtx', 'galvestoncounty', 'galvestoncountytx', 'brazoriacounty', 'hidalgocounty', 'fortbendcountytx', 'fortbend',
  'dentoncounty', 'wilco', 'williamsoncounty', 'dallascounty', 'tarrantcounty', 'bexar', 'traviscountytx', 'plano', 'irving', 'garlandtx', 'garland', 'grandprairie', 'leaguecity', 'sanmarcos', 'san-marcos', 'georgetown', 'pflugerville',
  'killeen', 'waco', 'laredo', 'mcallen', 'capmetrotx', 'capmetro', 'ridemetro', 'dfwairport', 'ntmwd', 'lcra', 'cityofdenton', 'denton', 'missouricity', 'baytown', 'pasadenatx', 'conroe', 'montgomerycountytx', 'newbraunfels',
  'cedarparktexas', 'cedarpark', 'mansfield', 'richardson', 'carrollton', 'lewisville', 'mesquite', 'odessa', 'abilene', 'beaumont', 'tyler', 'collegestation', 'bryan', 'galveston', 'portofhouston', 'austintexas', 'houston',
  'mwrd', 'glwater', 'louisville', 'louisvillemsd', 'mmsd', 'milwaukee', 'charlottenc', 'charlotte', 'columbus', 'cincinnatioh', 'cincinnati', 'kansascity', 'kcmo', 'hillsboroughcounty', 'hillsborough', 'broward', 'fairfaxcounty', 'fairfax',
  'wake', 'clark', 'clarkcountynv', 'phoenix', 'tucson', 'tucsonaz', 'seattle', 'tampa', 'tampagov', 'stpete', 'pittsburgh', 'norfolk', 'richmondva', 'pinellas', 'occompt', 'orangecountyfl', 'sacramentocounty', 'saccounty', 'ocgov',
  'orangecounty', 'neorsd', 'thea', 'kingcounty', 'detroit', 'cuyahoga', 'cityofchicago', 'chicago'];
async function legistar() {
  const out = {};
  for (const c of LEGISTAR) {
    const base = 'https://webapi.legistar.com/v1/' + c;
    const q = "$filter=substringof('ngineering',MatterTitle) and MatterIntroDate ge datetime'2024-06-01'&$orderby=MatterIntroDate desc&$top=40";
    const r = await req(base + '/matters?' + encodeURI(q).replace(/'/g, '%27'), { accept: 'application/json', timeout: 40000 });
    let rows = null; try { rows = JSON.parse(r.text); } catch (e) { rows = null; }
    if (r.status !== 200 || !Array.isArray(rows)) { out[c] = { status: r.status, err: clip(r.error || r.text, 160) }; await sleep(250); continue; }
    out[c] = {
      status: 200, n: rows.length,
      types: rows.reduce((o, m) => { const k = m.MatterTypeName + ' | ' + m.MatterStatusName; o[k] = (o[k] || 0) + 1; return o; }, {}),
      rows: rows.map((m) => ({ id: m.MatterId, guid: m.MatterGuid, file: m.MatterFile, type: m.MatterTypeName, status: m.MatterStatusName, body: m.MatterBodyName, intro: clip(m.MatterIntroDate, 10), passed: clip(m.MatterPassedDate, 10), agenda: clip(m.MatterAgendaDate, 10), req: m.MatterRequester, name: clip(m.MatterName, 200), title: clip(m.MatterTitle, 520) }))
    };
    console.log('legistar', c, rows.length);
    await sleep(300);
  }
  save('legistar', out);
}

// ---------- 2. Bonfire: past opportunities, public contracts, and what an awarded opportunity page shows
async function bonfire() {
  const out = {}, gap = () => sleep(8500);
  for (const sub of ['mmsd', 'dallascityhall', 'charlottenc', 'mckinneytexas']) {
    const o = out[sub] = {}, host = 'https://' + sub + '.bonfirehub.com';
    for (const ep of ['getPastPublicOpportunitiesSectionData', 'getPublicContractsSectionData']) {
      const r = await req(host + '/PublicPortal/' + ep, { accept: 'application/json' }); await gap();
      let j = null; try { j = JSON.parse(r.text); } catch (e) { j = null; }
      if (!j) { o[ep] = { status: r.status, err: clip(r.error || r.text, 300) }; continue; }
      const p = j.payload || {}, key = Object.keys(p).find((k) => p[k] && typeof p[k] === 'object' && !/department/i.test(k)) || '';
      const list = Array.isArray(p[key]) ? p[key] : Object.keys(p[key] || {}).map((k) => p[key][k]);
      const tally = {}; list.forEach((x) => { const k = String(x.Status || x.status || x.ProjectStatus || '?'); tally[k] = (tally[k] || 0) + 1; });
      const ae = list.filter((x) => /engineer|design|architect|survey|inspection|geotech/i.test(JSON.stringify(x)));
      o[ep] = { status: r.status, payloadKeys: Object.keys(p), listKey: key, n: list.length, statuses: tally, aeRows: ae.length, sample: list.slice(0, 2), aeSample: ae.slice(0, 6) };
      o[ep]._ae = ae;
    }
    // one awarded (or any past) engineering opportunity: its page and the calls the page makes
    const past = (o.getPastPublicOpportunitiesSectionData || {})._ae || [];
    const pick = past.find((x) => /award/i.test(JSON.stringify(x.Status || x.status || x.ProjectStatus || ''))) || past[0];
    if (pick) {
      const id = pick.ProjectID || pick.projectId || pick.ID || pick.id;
      o.pickedOpportunity = { id, row: pick };
      const page = await req(host + '/opportunities/' + id); await gap();
      const scripts = []; page.text.replace(/<script[^>]+src=["']([^"']+)["']/gi, (m, s) => { scripts.push(s); return m; });
      const routes = {}; page.text.replace(/["'`](\/?(?:PublicPortal|opportunitiessingle|opportunities|publicContracts|opportunity)[A-Za-z0-9_\/{}$.\-]*)/g, (m, s) => { routes[s] = 1; return m; });
      const awardCtx = []; page.text.replace(/award/gi, (m, i) => { if (awardCtx.length < 25) awardCtx.push(clip(page.text.slice(Math.max(0, i - 160), i + 260).replace(/\s+/g, ' '), 420)); return m; });
      o.opportunityPage = { status: page.status, bytes: page.text.length, scripts, routes: Object.keys(routes), awardCtx, text: clip(strip(page.text), 5000) };
      for (const ep of ['/opportunitiessingle/getpublicnotices/' + id, '/PublicPortal/getOpportunityPublicData?projectId=' + id, '/opportunitiessingle/getPublicAwardInformation/' + id, '/opportunitiessingle/getpublicawards/' + id, '/PublicPortal/getPublicOpportunity/' + id]) {
        const r = await req(host + ep, { accept: 'application/json' }); await gap();
        o['try ' + ep] = { status: r.status, body: clip(r.text, 1800) };
      }
      // the page's own scripts name the calls it makes
      const found = {};
      for (const s of scripts.slice(0, 8)) {
        let u = s; try { u = new URL(s, host).href; } catch (e) { continue; }
        if (!/bonfire/i.test(u)) continue;
        const js = await req(u, { timeout: 60000 }); await gap();
        js.text.replace(/["'`](\/?(?:PublicPortal|opportunitiessingle|opportunities|publicContracts)\/[A-Za-z0-9_\/{}$.\-]*)/g, (m, x) => { found[x] = (found[x] || 0) + 1; return m; });
        js.text.replace(/["'`]([A-Za-z0-9_\/]*[Aa]ward[A-Za-z0-9_\/]*)["'`]/g, (m, x) => { if (x.length < 70) found['~' + x] = (found['~' + x] || 0) + 1; return m; });
      }
      o.scriptRoutes = Object.keys(found).slice(0, 400);
    }
    const cons = (o.getPublicContractsSectionData || {})._ae || [];
    if (cons[0]) {
      const cid = cons[0].ContractID || cons[0].contractId || cons[0].ID || cons[0].id;
      const page = await req(host + '/publicContracts/' + cid); await gap();
      o.contractPage = { id: cid, status: page.status, bytes: page.text.length, text: clip(strip(page.text), 3000) };
    }
    Object.keys(o).forEach((k) => { if (o[k] && o[k]._ae) delete o[k]._ae; });
    console.log('bonfire', sub);
  }
  save('bonfire', out);
}

// ---------- 3. OpenGov: closed and awarded projects, and what one project's public record holds
async function opengov() {
  const out = {};
  for (const code of ['seattle', 'ocgov', 'orangecountyfl', 'phoenix', 'pinellasfl', 'collincountytx']) {
    const o = out[code] = {}, api = 'https://api.procurement.opengov.com/api/v1/government/' + code;
    let pick = null;
    for (const status of ['closed', 'awardPending', 'awarded', 'final', 'evaluation']) {
      const r = await req(api + '/project/public', { method: 'POST', accept: 'application/json', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ filters: [{ type: 'status', value: status }], limit: 100, page: 1 }) });
      let j = null; try { j = JSON.parse(r.text); } catch (e) { j = null; }
      if (!j) { o[status] = { status: r.status, err: clip(r.error || r.text, 300) }; await sleep(600); continue; }
      const rows = Array.isArray(j) ? j : (j.rows || j.projects || j.data || j.results || []);
      const ae = rows.filter((x) => /engineer|design|architect|survey|inspection|geotech/i.test(String(x.title || '')));
      o[status] = { status: r.status, topKeys: Array.isArray(j) ? 'array' : Object.keys(j), count: j.count, n: rows.length, ae: ae.length, shape: shape(rows[0]), aeTitles: ae.slice(0, 12).map((x) => [x.id, x.status, clip(x.title, 110), x.proposalDeadline || x.releaseProjectDate || '']) };
      if (!pick && ae.length && (status === 'closed' || status === 'awarded' || status === 'final')) pick = ae[0];
      await sleep(600);
    }
    if (pick) {
      o.picked = { id: pick.id, title: pick.title, status: pick.status };
      for (const ep of [api + '/project/' + pick.id + '/public', api + '/project/' + pick.id, 'https://api.procurement.opengov.com/api/v1/project/' + pick.id + '/public', api + '/project/' + pick.id + '/public/award', api + '/project/' + pick.id + '/proposal/public', api + '/project/' + pick.id + '/public/proposals', api + '/project/' + pick.id + '/evaluation/public', api + '/project/' + pick.id + '/vendor/public']) {
        const r = await req(ep, { accept: 'application/json' }); let j = null; try { j = JSON.parse(r.text); } catch (e) { j = null; }
        o['try ' + ep.replace('https://api.procurement.opengov.com/api/v1', '')] = { status: r.status, shape: j ? shape(j) : clip(r.text, 400) };
        await sleep(500);
      }
      const page = await req('https://procurement.opengov.com/portal/' + code + '/projects/' + pick.id);
      const scripts = []; page.text.replace(/<script[^>]+src=["']([^"']+)["']/gi, (m, s) => { scripts.push(s); return m; });
      const ctx = []; page.text.replace(/award|selected vendor|evaluation tabulation/gi, (m, i) => { if (ctx.length < 30) ctx.push(clip(page.text.slice(Math.max(0, i - 200), i + 400).replace(/\s+/g, ' '), 600)); return m; });
      o.page = { status: page.status, bytes: page.text.length, scripts, ctx, text: clip(strip(page.text), 2500) };
      if (code === 'seattle' || !out._routes) {
        const found = {};
        for (const s of scripts.slice(0, 12)) {
          let u = s; try { u = new URL(s, 'https://procurement.opengov.com').href; } catch (e) { continue; }
          const js = await req(u, { timeout: 90000 });
          js.text.replace(/["'`]([^"'`\s]{0,60}\/project\/[^"'`\s]{0,90})["'`]/g, (m, x) => { found[x] = (found[x] || 0) + 1; return m; });
          js.text.replace(/["'`]([^"'`\s]{0,80}(?:[Aa]ward|[Ee]valuation|proposal)[^"'`\s]{0,60}\/public[^"'`\s]{0,40})["'`]/g, (m, x) => { found[x] = (found[x] || 0) + 1; return m; });
          await sleep(400);
        }
        out._routes = Object.keys(found).slice(0, 500);
      }
    }
    console.log('opengov', code);
  }
  save('opengov', out);
}

// ---------- 4. USAspending: architect-engineer awards by one agency, with the fields the search and the award record return
async function usaspending() {
  const out = {};
  const fields = ['Award ID', 'Recipient Name', 'Award Amount', 'Start Date', 'End Date', 'Last Date to Order', 'Awarding Agency', 'Awarding Sub Agency', 'Awarding Office', 'Contract Award Type', 'Description', 'NAICS', 'PSC', 'generated_internal_id', 'Place of Performance State Code'];
  for (const [name, filters] of [
    ['noaa-idv', { award_type_codes: ['IDV_A', 'IDV_B', 'IDV_B_A', 'IDV_B_B', 'IDV_B_C', 'IDV_C', 'IDV_D', 'IDV_E'], agencies: [{ type: 'awarding', tier: 'subtier', name: 'National Oceanic and Atmospheric Administration' }], time_period: [{ start_date: '2021-10-01', end_date: '2026-12-05' }], psc_codes: { require: [['Service', 'C']] } }],
    ['noaa-contracts', { award_type_codes: ['A', 'B', 'C', 'D'], agencies: [{ type: 'awarding', tier: 'subtier', name: 'National Oceanic and Atmospheric Administration' }], time_period: [{ start_date: '2021-10-01', end_date: '2026-12-05' }], psc_codes: { require: [['Service', 'C']] } }],
    ['army-idv', { award_type_codes: ['IDV_A', 'IDV_B', 'IDV_B_A', 'IDV_B_B', 'IDV_B_C', 'IDV_C', 'IDV_D', 'IDV_E'], agencies: [{ type: 'awarding', tier: 'subtier', name: 'Department of the Army' }], time_period: [{ start_date: '2021-10-01', end_date: '2026-12-05' }], psc_codes: { require: [['Service', 'C']] } }],
    ['fs-idv-pscflat', { award_type_codes: ['IDV_A', 'IDV_B', 'IDV_B_A', 'IDV_B_B', 'IDV_B_C', 'IDV_C', 'IDV_D', 'IDV_E'], agencies: [{ type: 'awarding', tier: 'subtier', name: 'Forest Service' }], time_period: [{ start_date: '2021-10-01', end_date: '2026-12-05' }], psc_codes: ['C211', 'C219', 'C1LB', 'C1KA', 'C212', 'C213', 'C214', 'C215', 'C216', 'C217', 'C218'] }]
  ]) {
    const r = await req('https://api.usaspending.gov/api/v2/search/spending_by_award/', { method: 'POST', accept: 'application/json', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ filters, fields, limit: 100, page: 1, sort: 'Start Date', order: 'desc' }), timeout: 90000 });
    let j = null; try { j = JSON.parse(r.text); } catch (e) { j = null; }
    out[name] = j ? { status: r.status, meta: j.page_metadata, n: (j.results || []).length, rows: (j.results || []).slice(0, 40), messages: j.messages } : { status: r.status, err: clip(r.error || r.text, 600) };
    const c = await req('https://api.usaspending.gov/api/v2/search/spending_by_award_count/', { method: 'POST', accept: 'application/json', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ filters }), timeout: 90000 });
    out[name].count = clip(c.text, 300);
    if (j && j.results && j.results[0]) {
      const d = await req('https://api.usaspending.gov/api/v2/awards/' + encodeURIComponent(j.results[0].generated_internal_id) + '/', { accept: 'application/json' });
      let dj = null; try { dj = JSON.parse(d.text); } catch (e) { dj = null; }
      out[name].detail = dj ? shape(dj) : clip(d.text, 400);
    }
    await sleep(500);
  }
  // all-agency volume check: how many A-E vehicles and stand-alone contracts in five years
  for (const [name, types] of [['all-idv', ['IDV_A', 'IDV_B', 'IDV_B_A', 'IDV_B_B', 'IDV_B_C', 'IDV_C', 'IDV_D', 'IDV_E']], ['all-contracts', ['A', 'B', 'C', 'D']]]) {
    const c = await req('https://api.usaspending.gov/api/v2/search/spending_by_award_count/', { method: 'POST', accept: 'application/json', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ filters: { award_type_codes: types, time_period: [{ start_date: '2021-10-01', end_date: '2026-12-05' }], psc_codes: { require: [['Service', 'C']] } } }), timeout: 120000 });
    out[name + '-count'] = clip(c.text, 300);
  }
  save('usaspending', out);
}

// ---------- 5. DC: contract awards from PASS (same map service as the forecast the radar already reads)
async function dc() {
  const out = {}, svc = 'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Government_Operations/MapServer';
  const r = await req(svc + '?f=json', { accept: 'application/json' }); let j = null; try { j = JSON.parse(r.text); } catch (e) { j = null; }
  out.layers = j ? (j.layers || []).concat(j.tables || []).map((l) => [l.id, l.name]) : { status: r.status, err: clip(r.error || r.text, 300) };
  const cand = (Array.isArray(out.layers) ? out.layers : []).filter((l) => /contract|purchase order|award/i.test(l[1]));
  for (const l of cand.slice(0, 8)) {
    const m = await req(svc + '/' + l[0] + '?f=json', { accept: 'application/json' }); let mj = null; try { mj = JSON.parse(m.text); } catch (e) { mj = null; }
    const o = out['layer ' + l[0] + ' ' + l[1]] = { fields: mj ? (mj.fields || []).map((f) => f.name + ':' + String(f.type).replace('esriFieldType', '')) : clip(m.text, 200) };
    const cnt = await req(svc + '/' + l[0] + '/query?where=1%3D1&returnCountOnly=true&f=json', { accept: 'application/json' }); o.count = clip(cnt.text, 120);
    const s = await req(svc + '/' + l[0] + '/query?where=1%3D1&outFields=*&returnGeometry=false&resultRecordCount=3&f=json', { accept: 'application/json' }); let sj = null; try { sj = JSON.parse(s.text); } catch (e) { sj = null; }
    o.sample = sj ? (sj.features || []).map((f) => f.attributes) : clip(s.text, 300);
    await sleep(300);
  }
  save('dc', out);
}

// ---------- 6. State DOT selection pages and documents
async function pages() {
  const out = {};
  async function page(name, url, opts) {
    const r = await req(url, opts);
    const o = out[name] = { url, status: r.status, final: r.url, type: r.type, bytes: r.buf.length, err: r.error };
    if (/pdf/i.test(r.type) || /\.pdf($|\?)/i.test(url)) o.text = clip(pdfText(r.buf, name + '.pdf'), (opts && opts.keep) || 9000);
    else { o.text = clip(strip(r.text), (opts && opts.keep) || 7000); o.links = links(r.text, url).filter((l) => !(opts && opts.linkRe) || opts.linkRe.test(l[0] + ' ' + l[1])).slice(0, (opts && opts.maxLinks) || 80); o.forms = (r.text.match(/<(?:select|input)[^>]+>/gi) || []).slice(0, 40).map((x) => clip(x, 200)); }
    await sleep(700);
    return { r, o };
  }
  // Louisiana DOTD: shortlists, apparent selections, selections (its own small web app)
  for (const p of ['apparentselections.aspx', 'Selections.aspx', 'shortlists.aspx', 'Shortlist.aspx', 'default.aspx', '']) {
    await page('la ' + (p || 'root'), 'http://wwwapps.dotd.la.gov/engineering/ccs/cppr/' + p, { keep: 12000, maxLinks: 120 });
    await page('la-https ' + (p || 'root'), 'https://wwwapps.dotd.la.gov/engineering/ccs/cppr/' + p, { keep: 3000, maxLinks: 20 });
  }
  for (const p of ['shortlists', 'selections', 'apparent-selections', 'contracts']) await page('la-site ' + p, 'https://dotd.la.gov/about/office-of-project-delivery/engineering/contract-services/consultant-contracts/' + p + '/', { keep: 2500, linkRe: /wwwapps|selection|shortlist|contract/i });
  // TxDOT Aviation: selected consultants
  const av = await page('txdot-avn index', 'https://www.dot.state.tx.us/avn/avninfo/award/consult/index.htm', { keep: 12000, maxLinks: 200 });
  const avPdf = (av.o.links || []).filter((l) => /\.pdf/i.test(l[1])).slice(0, 3);
  for (let i = 0; i < avPdf.length; i++) await page('txdot-avn pdf ' + i, avPdf[i][1], { binary: true, keep: 5000 });
  await page('txdot-avn notices', 'https://www.dot.state.tx.us/avn/avninfo/notice/consult/index.htm', { keep: 5000, maxLinks: 60 });
  // Colorado DOT: yearly award summaries
  const co = await page('cdot award summary', 'https://www.codot.gov/business/consultants/consultant-award-summary', { keep: 3000, maxLinks: 60, linkRe: /award|summary|\.pdf/i });
  const coPdf = (co.o.links || []).filter((l) => /\.pdf|award-summary\//i.test(l[1])).slice(0, 12);
  out['cdot pdf links'] = coPdf;
  for (const l of coPdf.filter((x) => /202[5-7]/.test(x[0] + x[1])).slice(0, 2)) await page('cdot pdf ' + l[0], /\.pdf$/i.test(l[1]) ? l[1] : l[1] + '/@@download/file', { binary: true, keep: 9000 });
  await page('cdot consultants', 'https://www.codot.gov/business/consultants', { keep: 2500, maxLinks: 80 });
  // WSDOT: selection results per advertisement
  const ws = await page('wsdot contract services', 'https://wsdot.wa.gov/business-wsdot/contracts/contract-services', { keep: 6000, maxLinks: 200 });
  const wsSel = (ws.o.links || []).filter((l) => /selection|award|result/i.test(l[0] + ' ' + l[1])).slice(0, 30);
  out['wsdot selection links'] = wsSel;
  for (const l of wsSel.filter((x) => /\.pdf/i.test(x[1])).slice(0, 2)) await page('wsdot pdf ' + l[0], l[1], { binary: true, keep: 5000 });
  for (const u of ['https://wsdot.wa.gov/business-wsdot/contracts/contract-services/consultant-services-contract-opportunities', 'https://wsdot.wa.gov/business-wsdot/contracts/contract-services/contract-services-awards', 'https://wsdot.wa.gov/business-wsdot/contracting-opportunities']) await page('wsdot ' + u.split('/').pop(), u, { keep: 4000, maxLinks: 120, linkRe: /selection|award|result|advertis/i });
  // WSSC Water: contract awards
  await page('wssc awards', 'https://www.wsscwater.com/work-with-us/contracting/contract-awards', { keep: 4000, maxLinks: 60 });
  save('pages', out);
}

(async () => {
  const jobs = { legistar, bonfire, opengov, usaspending, dc, pages };
  for (const k of Object.keys(jobs)) {
    if (!want(k)) continue;
    try { await jobs[k](); } catch (e) { save(k + '-error', { error: String(e && e.stack || e).slice(0, 2000) }); }
  }
})();
