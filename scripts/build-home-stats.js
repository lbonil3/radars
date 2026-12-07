#!/usr/bin/env node
// The numbers the home page shows (home/stats.json): how many public records the last reading held, what was left off the lists
// and why, what is open now and coming up, how many sources are read, and how many award records the Intel room answers from.
// It builds the board exactly as the app and the weekly email do (radar/model.js + radar/pursue.js), so the home page, the app
// and the email never disagree. Nothing here reads the network: it only counts the data files already in the repository.
//   node scripts/build-home-stats.js            write home/stats.json
//   node scripts/build-home-stats.js --print    print it, write nothing
// Each open notice is written as [due date, type, core work?] and each forecast as [last day it stays on the list, type, core work?],
// so the page can count them for the day it is opened: a notice due on Wednesday is no longer "open" on Thursday.
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const NRC = require('../national/combined.js');
const M = require('../radar/model.js'), P = require('../radar/pursue.js');
const OUT = path.join(ROOT, 'home', 'stats.json');
const NO_DUE_WINDOW = 45; // days an announced notice with no response date stays on Coming up (same number as radar/pursue.js)

function read(rel) { try { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')); } catch (e) { return null; } }
function todayCentral(now) { return new Date(now || Date.now()).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); }
function addDays(iso, n) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)).toISOString().slice(0, 10); }
function monthEnd(iso) { const m = /^(\d{4})-(\d{2})/.exec(iso); return new Date(Date.UTC(+m[1], +m[2], 0)).toISOString().slice(0, 10); }
/** A short name for a source: its agency, or its feed name up to the first bracket or colon. */
function shortName(s) { return String((s.agency && !/^federal/i.test(s.agency) ? s.agency : s.name) || s.id || '').split(/\s*[(:]/)[0].trim(); }

/** The sources of one status file: how many are read, which ones block robots, which ones did not answer in the last reading. */
function sourceSummary(status) {
  const list = (status && status.sources) || [];
  const used = list.filter((s) => s.health !== 'disabled' && s.health !== 'blocked by site');
  const uniq = (a) => a.filter((x, i) => x && a.indexOf(x) === i);
  return {
    read: used.length,
    blocked: uniq(list.filter((s) => s.health === 'blocked by site').map(shortName)),
    quiet: uniq(used.filter((s) => s.health !== 'fresh').map(shortName)),
    at: (status && status.generatedAt) || null
  };
}

/** Pure, for tests. d: the parsed data files; today: YYYY-MM-DD (US Central). */
function build(d, today) {
  const nat = d.nat || [null, null, null];
  const comb = NRC.merge(nat[0], nat[1], nat[2]);
  const all = M.build(comb.records, (d.tx && d.tx.records) || [], today, (d.tx && d.tx.sources) || [], (d.portals && d.portals.records) || []);
  const b = P.board(all, today);
  const now = b.now.map((it) => [it.due, it.type, it.core ? 1 : 0]);
  const soon = b.soon.map((it) => {
    let last = null; // null: on a forecast list with no date, it stays until the agency drops it
    if (it.announced) { const posted = (it.rec.raw && it.rec.raw.dates && it.rec.raw.dates.posted) || it.rec.date; last = posted ? addDays(posted, NO_DUE_WINDOW) : null; }
    else if (!it.undated && it.date) last = monthEnd(it.date);
    return [last, it.type, it.core ? 1 : 0];
  });
  const leftOut = Object.keys(b.hidden).map((k) => ({ k: k, n: b.hidden[k] })).filter((x) => x.n > 0).sort((a, c) => c.n - a.n);
  const states = sourceSummary(d.portalsStatus);
  states.states = ((d.portalsStatus && d.portalsStatus.sources) || []).map((s) => s.state).filter((x, i, a) => x && a.indexOf(x) === i).length;
  const len = (j, k) => (j && Array.isArray(j[k]) ? j[k].length : 0);
  return {
    generatedAt: d.generatedAt || new Date().toISOString(),
    today: today,
    read: all.length,
    leftOut: leftOut,
    now: now,
    soon: soon,
    types: P.TYPES.map((t) => ({ id: t.id, label: t.label, core: t.core ? 1 : 0 })),
    sources: { texas: sourceSummary(d.txStatus), states: states, federal: sourceSummary(d.natStatus) },
    intel: { councils: len(d.local, 'awards'), federal: len(d.federal, 'awards'), state: len(d.state, 'awards'), txdot: len(d.peps, 'recs') }
  };
}

function load() {
  return {
    tx: read('texas/data/opportunities.json'),
    nat: [read('national/data/pse.json'), read('national/data/national.json'), read('national/data/roadway.json')],
    portals: read('national/data/portals.json'),
    txStatus: read('texas/data/source-status.json'), natStatus: read('national/data/source-status.json'), portalsStatus: read('national/data/portals-status.json'),
    local: read('radar/data/local-awards.json'), federal: read('radar/data/federal-awards.json'), state: read('radar/data/state-awards.json'), peps: read('radar/data/peps.json')
  };
}

/** The same numbers again? Then the file is left alone, so a run with nothing new makes no commit. */
function sameNumbers(a, b) {
  const strip = (o) => JSON.stringify(Object.assign({}, o, { generatedAt: null }));
  return !!a && !!b && strip(a) === strip(b);
}

if (require.main === module) {
  const d = load();
  if (!d.tx && !d.nat[0]) { console.error('No data files to count.'); process.exit(1); }
  const stats = build(d, todayCentral());
  const text = JSON.stringify(stats) + '\n';
  if (process.argv.includes('--print')) { console.log(text); return; }
  if (sameNumbers(read('home/stats.json'), stats)) { console.log('home/stats.json: no change.'); return; }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, text);
  console.log('home/stats.json: ' + stats.read + ' records read, ' + stats.now.length + ' open now, ' + stats.soon.length + ' coming up.');
}
module.exports = { build, load, sourceSummary, shortName, sameNumbers, todayCentral, monthEnd, addDays };
