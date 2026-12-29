#!/usr/bin/env node
/* Builds radar/data/program-projects.json: the projects inside a capital program, where the client publishes them as data.
     houston-cip   City of Houston capital projects that are active now, from the public map service of Houston Public Works
                   (geogimsms.houstontx.gov, layer "CIP Active All"): one row per street segment, pipe or site, with the project
                   number, a stage letter, the planned construction dates and the day the row was last changed.
   The programs themselves (amounts, votes, dates) are researched by hand: radar/data/programs.json. A program names its feed there.
   A feed that does not answer keeps the projects it had, and says since when.
   Offline: `node scripts/build-programs.js --from <dir>` reads <dir>/houston-cip.json (the layer's answer) instead of the web. */
'use strict';
const fs = require('fs'), path = require('path');

const OUT = path.join(__dirname, '..', 'radar', 'data', 'program-projects.json');
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; radars-opportunity/1.1; weekly public-data refresh; +https://lbonil3.github.io/radars/)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s === null || s === undefined ? '' : s).replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/\s+/g, ' ').trim();

/** One request, tried up to three times (a busy map server is usually free a few seconds later). */
async function ask(url) {
  let last = null;
  for (let i = 0; i < 3; i++) {
    if (i) await sleep(2500 * i);
    try {
      const r = await fetch(url, { headers: UA });
      if (r.ok) { const j = await r.json(); if (j && j.error) throw new Error('the map service answered: ' + norm(j.error.message || JSON.stringify(j.error)).slice(0, 120)); return j; }
      last = new Error('HTTP ' + r.status + ' ' + url.slice(0, 100));
      if (r.status < 500) break;
    } catch (e) { last = e; }
  }
  throw last;
}
/** Every row of one ArcGIS layer, without its geometry: asked for in pages, in the layer's own order. */
async function arcgisRows(layer, fields, where) {
  const rows = [], size = 1000;
  for (let off = 0; off < 60000; off += size) {
    const j = await ask(layer + '/query?where=' + encodeURIComponent(where || '1=1') + '&outFields=' + encodeURIComponent(fields) + '&returnGeometry=false&orderByFields=' + encodeURIComponent('ObjectID') +
      '&resultOffset=' + off + '&resultRecordCount=' + size + '&f=json');
    if (!j || !Array.isArray(j.features)) throw new Error('unexpected answer from ' + layer.slice(0, 90));
    j.features.forEach((f) => rows.push(f.attributes || {}));
    if (j.features.length < size && !j.exceededTransferLimit) break;
    await sleep(400);
  }
  return rows;
}

// ---------- City of Houston: active capital projects
const HOUSTON = {
  id: 'houston-cip',
  name: 'City of Houston: capital projects in design',
  from: 'the public map service of Houston Public Works',
  layer: 'https://geogimsms.houstontx.gov/arcgis/rest/services/CIP/CIPDashboard/MapServer/0',
  fields: 'CIP_NO,PROJ_NO,PRO_TYPE,PRO_DESC,STAGE,CONST_STAR,CONST_END,MOD_DATE,COUN_DIST,tableName'
};
// The layer files each row under one of these. A project that has a drainage part is a drainage project, whatever else it holds.
const HOU_KIND = { 'Stormwater': 'drain', 'Benefit Drainage Area': 'drain', 'Water': 'water', 'Wastewater': 'water', 'Street and Traffic': 'road', 'Asphalt': 'road', 'Concrete Panel': 'road', 'Sidewalk': 'road' };
const HOU_RANK = ['Benefit Drainage Area', 'Stormwater', 'Interagency', 'Water', 'Wastewater', 'Street and Traffic', 'Asphalt', 'Concrete Panel', 'Sidewalk'];
function kindByWords(t) {
  if (/drain|storm|detention|bayou|flood|gully|outfall|ditch|channel/i.test(t)) return 'drain';
  if (/water ?line|water main|waste ?water|sanitary|sewer|lift station|force main|well\b|pump/i.test(t)) return 'water';
  return 'road';
}
const day = (ms) => (typeof ms === 'number' && isFinite(ms) && ms > 0 ? new Date(ms).toISOString().slice(0, 10) : null);
/** The layer's rows -> { projects, rows, design, building }.
    A project is every row that shares a project number (CIP_NO): the streets of one neighborhood job, its storm sewer and its water
    line are one line here, named after its drainage row when it has one. Only projects with a row in stage E are kept. The city
    marks a row E or C; rows marked E have construction dates ahead of them and rows marked C behind them, so E is read as
    engineering (design) and C as construction. A project keeps the earliest construction start among its design rows. */
function houstonProjects(rows, today) {
  const by = {}, order = [];
  let design = 0, building = 0;
  (rows || []).forEach((r) => {
    const no = norm(r.CIP_NO) || norm(r.PROJ_NO), stage = norm(r.STAGE).toUpperCase(), desc = norm(r.PRO_DESC);
    if (!no || !desc || /^[A-Z]-X+$/i.test(no)) return;
    if (stage === 'E') design++; else if (stage === 'C') building++; else return;
    if (!by[no]) { by[no] = { no, rows: [] }; order.push(no); }
    by[no].rows.push({ stage, desc, table: norm(r.tableName), cs: day(r.CONST_STAR), ce: day(r.CONST_END), mod: day(r.MOD_DATE), cd: norm(r.COUN_DIST) });
  });
  const projects = [];
  order.forEach((no) => {
    const g = by[no], e = g.rows.filter((x) => x.stage === 'E');
    if (!e.length) return;
    // the row that names the job: its drainage row, else the first of the kind that comes first in HOU_RANK
    const lead = e.slice().sort((a, b) => { const x = HOU_RANK.indexOf(a.table), y = HOU_RANK.indexOf(b.table); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y); })[0];
    const tables = {}; e.forEach((x) => { tables[x.table] = 1; });
    let k = null;
    ['drain', 'water', 'road'].some((want) => { if (Object.keys(tables).some((t) => HOU_KIND[t] === want)) { k = want; return true; } return false; });
    if (!k) k = kindByWords(e.map((x) => x.desc).join(' '));
    const starts = e.map((x) => x.cs).filter(Boolean).sort(), ends = e.map((x) => x.ce).filter(Boolean).sort(), mods = e.map((x) => x.mod).filter(Boolean).sort();
    const cds = {}; e.forEach((x) => x.cd.split(/[,\s/]+/).forEach((c) => { if (/^[A-K]$/.test(c)) cds[c] = 1; }));
    const p = { no, t: lead.desc.replace(/\s*:\s*/g, ': ').slice(0, 160), k, n: e.length };
    if (starts.length) p.cs = starts[0];
    if (ends.length) p.ce = ends[ends.length - 1];
    if (mods.length) p.mod = mods[mods.length - 1];
    if (Object.keys(cds).length) p.cd = Object.keys(cds).sort().join(', ');
    // a start date that has passed while the row still says design: the city's map is behind for this one
    if (p.cs && today && p.cs < today) p.late = true;
    projects.push(p);
  });
  // soonest construction start first; a date that has passed and no date at all go last
  const rank = (p) => (p.late ? 2 : p.cs ? 0 : 1);
  projects.sort((a, b) => rank(a) - rank(b) || (a.cs || '') .localeCompare(b.cs || '') || a.t.localeCompare(b.t));
  return { projects, rows: (rows || []).length, design, building };
}
async function houston(from, today) {
  let rows;
  if (from) { const j = JSON.parse(fs.readFileSync(path.join(from, 'houston-cip.json'), 'utf8')); rows = (j.features || []).map((f) => f.attributes || f); }
  else rows = await arcgisRows(HOUSTON.layer, HOUSTON.fields);
  const got = houstonProjects(rows, today);
  // a layer that suddenly holds almost nothing has changed, not the city's program: keep what was read before
  if (got.projects.length < 40) throw new Error('only ' + got.projects.length + ' projects in design found in ' + got.rows + ' rows: the layer may have changed');
  return got;
}

const FEEDS = [{ cfg: HOUSTON, read: houston }];

async function main() {
  const at = process.argv.indexOf('--from'), from = at >= 0 ? process.argv[at + 1] : null;
  let prev = {}; try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { prev = {}; }
  const nowIso = new Date().toISOString(), today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const out = { generatedAt: nowIso, note: 'Projects inside a capital program, read from the client\'s own published data. Stage and dates are as the client states them.', feeds: {} };
  for (const f of FEEDS) {
    const was = (prev.feeds || {})[f.cfg.id] || null, base = { name: f.cfg.name, from: f.cfg.from, url: f.cfg.layer };
    try {
      const got = await f.read(from, today);
      out.feeds[f.cfg.id] = Object.assign(base, { ok: true, read: nowIso, rows: got.rows, design: got.design, building: got.building, projects: got.projects });
      console.log(f.cfg.id + ': ' + got.projects.length + ' projects in design from ' + got.rows + ' rows (' + got.design + ' rows in design, ' + got.building + ' in construction)');
    } catch (e) {
      console.warn(f.cfg.id + ': not read (' + e.message + ')' + (was ? '; keeping the ' + (was.projects || []).length + ' projects read ' + String(was.read || '').slice(0, 10) : ''));
      out.feeds[f.cfg.id] = Object.assign(base, was || { projects: [] }, { ok: false, error: String(e.message || e).slice(0, 200), failedAt: nowIso });
    }
  }
  fs.writeFileSync(OUT, JSON.stringify(out) + '\n');
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { houstonProjects, kindByWords, HOUSTON, arcgisRows };
