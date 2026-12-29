// Radar (one overall radar) tests: record shape, stages, money labels, dedupe, filters, sorting, watchlist migration,
// backups from either old app, and the map shading. Run: node radar/test.js
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const M = require('./model.js'), WATCH = require('./watch.js'), NRC = require('../national/combined.js');
const ROOT = path.resolve(__dirname, '..'), TODAY = '2026-12-02';
const j = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

// ---- fixtures: one record per kind
const nat = [
  { id: 'sam:1', src: 'sam', _ln: 'water', status: 'upcoming', title: 'A-E SERVICES FOR STORMWATER DESIGN', agency: 'DEPT OF DEFENSE', subagency: 'DEPT OF THE ARMY', state: 'VA', amt: { v: 9e6, kind: 'ceiling' }, dates: { responseDue: '2026-12-10' }, rules: [{ k: 'eng', t: 'NAICS 541330' }], sectors: ['water'] },
  { id: 'pse:db', src: 'pse-usaspending', _ln: 'pse', lens: 'db', dbValue: { v: 4e8 }, stage: 'open', title: 'Design-Build Bridge Replacement', agency: 'Caltrans', state: 'CA', dates: { due: '2026-11-01' } },
  { id: 'pse:pc', src: 'wsdot-proj', _ln: 'pse', lens: 'pipeline', projectCost: { v: 5e7 }, stage: 'forecast', title: 'SR 99 Drainage Design', agency: 'WSDOT', state: 'WA', dates: { est: '2027-03' } },
  { id: 'aw:1', src: 'usaspending', _ln: 'water', status: 'awarded', title: 'Levee Design Services', agency: 'DEPT OF DEFENSE', awardee: 'ACME ENGINEERING LLC', amt: { v: 2e6, kind: 'award' }, dates: { award: '2026-06-01' } },
  { id: 'dup:1', src: 'sam', _ln: 'water', status: 'upcoming', title: 'RFQ Professional Engineering Design Services Drainage Study', agency: 'City of Houston', state: 'TX', dates: { responseDue: '2026-12-20' } }
];
const tx = [
  { id: 'esbd:1', src: 'esbd', kind: 'solicitation', svc: true, title: 'RFQ for Professional Engineering Services for Drainage', agency: 'TxDOT', county: 'Harris', date: '2026-12-08', dateLabel: 'Response due', rel: 'direct', eng: ['engineering'] },
  { id: 'esbd:2', src: 'esbd', kind: 'solicitation', svc: false, title: 'Asphalt Paving Supplies', agency: 'Travis County', date: '2026-12-09', rel: 'none' },
  { id: 'pr:1', src: 'txdot-pi', kind: 'project', phase: 'design', title: 'FM 1960 Drainage Improvements', agency: 'TxDOT', county: 'Harris', cost: 3.2e7, costLabel: 'Estimated construction cost', rel: 'direct' },
  { id: 'hou:1', src: 'houston', kind: 'solicitation', svc: true, title: 'RFQ Professional Engineering Design Services Drainage Study', agency: 'City of Houston', date: '2026-12-20', rel: 'direct' }
];
const all = M.build(nat, tx, TODAY, [{ id: 'esbd', name: 'Texas SmartBuy ESBD posted solicitations (state portal)' }]);
const by = Object.fromEntries(all.map((r) => [r.id, r]));

// ids and origins
assert.ok(by['n:sam:1'] && by['t:esbd:1'], 'combined ids carry their prefix');
assert.strictEqual(by['n:sam:1'].origin, 'national'); assert.strictEqual(by['t:esbd:1'].origin, 'texas');
assert.strictEqual(by['t:esbd:1'].srcLabel, 'Texas SmartBuy ESBD posted solicitations', 'plain Texas source name');
assert.strictEqual(by['n:sam:1'].srcLabel, 'SAM.gov');
// a National record that repeats a Texas notice is dropped; Texas keeps it
assert.ok(!by['n:dup:1'] && by['t:hou:1'], 'Texas wins a duplicate notice');
// stages
assert.strictEqual(by['n:sam:1'].stage, 'open');
assert.strictEqual(by['n:pse:db'].stage, 'closed', 'an open record past its due date is closed');
assert.strictEqual(by['n:pse:pc'].stage, 'forecast');
assert.strictEqual(by['n:aw:1'].stage, 'awarded');
assert.strictEqual(by['t:pr:1'].stage, 'pipeline');
assert.strictEqual(by['t:esbd:1'].due, '2026-12-08');
// money: only a stated fee is a fee; design-build values and project costs never are
assert.deepStrictEqual(by['n:sam:1'].fee, { v: 9e6, label: 'Stated fee / contract value' });
assert.strictEqual(by['n:pse:db'].fee, null); assert.ok(/not a design fee/.test(by['n:pse:db'].value.label));
assert.strictEqual(by['n:pse:pc'].fee, null); assert.ok(/not a fee/.test(by['n:pse:pc'].value.label));
assert.strictEqual(by['t:pr:1'].fee, null); assert.ok(/not a fee/.test(by['t:pr:1'].value.label));
assert.strictEqual(by['t:pr:1'].place, 'Harris County');

// filters
const ctx = { today: TODAY, watch: {}, fitOf: () => 50 };
let f = M.freshFilters();
let ids = M.filter(all, f, ctx).map((r) => r.id).sort();
assert.deepStrictEqual(ids, ['n:pse:pc', 'n:sam:1', 't:esbd:1', 't:hou:1'], 'default: open + forecast consultant work');
f = Object.assign(M.freshFilters(), { stages: ['pipeline'] });
assert.deepStrictEqual(M.filter(all, f, ctx).map((r) => r.id), ['t:pr:1'], 'pipeline projects pass the consultant toggle (no consultant hired yet)');
f = Object.assign(M.freshFilters(), { consult: false });
assert.ok(M.filter(all, f, ctx).some((r) => r.id === 't:esbd:2'), 'turning off Consultant work only shows other bids');
f = Object.assign(M.freshFilters(), { origin: 'texas' });
assert.ok(M.filter(all, f, ctx).every((r) => r.origin === 'texas'));
f = Object.assign(M.freshFilters(), { states: ['VA'] });
assert.deepStrictEqual(M.filter(all, f, ctx).map((r) => r.id), ['n:sam:1']);
f = Object.assign(M.freshFilters(), { due: 7 });
assert.deepStrictEqual(M.filter(all, f, ctx).map((r) => r.id), ['t:esbd:1'], 'closing within 7 days');
f = Object.assign(M.freshFilters(), { q: 'harris drainage' });
assert.deepStrictEqual(M.filter(all, f, ctx).map((r) => r.id), ['t:esbd:1'], 'search matches every word');
f = Object.assign(M.freshFilters(), { watchOnly: true });
assert.deepStrictEqual(M.filter(all, f, { today: TODAY, watch: { 'n:aw:1': true } }).map((r) => r.id), ['n:aw:1'], 'watchlist view ignores other filters');
// sorting
const soon = M.sort(M.filter(all, M.freshFilters(), ctx), 'soon', ctx).map((r) => r.id);
assert.deepStrictEqual(soon.slice(0, 3), ['t:esbd:1', 'n:sam:1', 't:hou:1'], 'due soonest first');
assert.strictEqual(M.sort(all, 'fee', ctx)[0].id, 'n:sam:1', 'fee sort only counts stated fees');
assert.strictEqual(M.fmtMoney(9e6), '$9.0M'); assert.strictEqual(M.fmtMoney(4e8), '$400M'); assert.strictEqual(M.fmtDate('2027-03'), 'Mar 2027');
assert.strictEqual(M.migrateId('texas', 'x'), 't:x'); assert.strictEqual(M.migrateId('national', 'x'), 'n:x');

// ---- watchlist: migration from both old apps, once
function mem(init) { const d = Object.assign({}, init); return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, removeItem: (k) => { delete d[k]; }, d }; }
const ls = mem({
  'national.watch': JSON.stringify({ 'sam:1': true, 'aw:1': true }),
  'national.capture': JSON.stringify({ 'sam:1': { decision: 'Go', notes: 'Call the PM', updated: '2026-11-01T00:00:00Z' } }),
  'texas.watch': JSON.stringify({ 'esbd:1': { t: 'Old title', a: 'TxDOT', u: 'https://example.gov/x', at: '2026-10-01', cap: { decision: 'No-go', reason: 'Too far' } } })
});
const w = WATCH.open(ls, '2026-12-02T12:00:00Z');
assert.strictEqual(w.moved, 3, 'three stars brought over');
assert.ok(w.has('n:sam:1') && w.has('n:aw:1') && w.has('t:esbd:1'));
assert.strictEqual(w.cap('n:sam:1').decision, 'Go'); assert.strictEqual(w.cap('n:sam:1').notes, 'Call the PM');
assert.strictEqual(w.cap('t:esbd:1').decision, 'No-go'); assert.strictEqual(w.cap('t:esbd:1').snap.title, 'Old title');
assert.ok(JSON.parse(ls.d['national.watch'])['sam:1'], 'old watchlists are left in place for the classic apps');
// second open does not copy again, so a star removed in Radar stays removed
w.toggle('n:aw:1');
assert.strictEqual(WATCH.open(ls, 'x').moved, 0); assert.ok(!WATCH.open(ls, 'x').has('n:aw:1'));
// star with a record keeps a snapshot that labels a project cost as not a fee
w.toggle('t:pr:1', by['t:pr:1']);
const sn = w.cap('t:pr:1').snap; assert.strictEqual(sn.fee, null); assert.strictEqual(sn.notFee, 3.2e7); assert.ok(/not a fee/.test(sn.notFeeKind));
// notes save and star the record
w.setCap('n:pse:pc', { decision: 'Go', next: 'Find a sub' }, by['n:pse:pc']);
assert.ok(w.has('n:pse:pc') && w.cap('n:pse:pc').next === 'Find a sub' && w.cap('n:pse:pc').updated);
// backup round trip, and backups from the classic apps get their prefix
const bk = JSON.stringify(w.backup());
const w2 = WATCH.open(mem({}), 'y'); const r1 = w2.restore(bk, 'merge');
assert.ok(r1.ok && w2.has('n:pse:pc') && w2.cap('n:sam:1').decision === 'Go', 'radar backup restores');
const oldTx = JSON.stringify({ app: 'radars-texas', version: 2, watch: { 'abc': true }, capture: {} });
const r2 = w2.restore(oldTx, 'merge'); assert.ok(r2.ok && r2.from === 'Texas Opportunity' && w2.has('t:abc'), 'Texas backup is read with t: ids');
const oldNat = JSON.stringify({ app: 'radars-national', version: 2, watch: { 'sam:9': true }, capture: {} });
assert.ok(w2.restore(oldNat, 'merge').ok && w2.has('n:sam:9'), 'National backup is read with n: ids');
assert.ok(!w2.restore('{"app":"other","version":2}').ok, 'a foreign file is refused');
// sync merge keeps the radar app id, so a merged gist file restores here
const SY = require('../shared/sync.js');
const merged = SY.merge3(JSON.parse(bk), { app: 'radars-radar', version: 2, watch: { 'n:new': true }, capture: {} }, []);
const w3 = WATCH.open(mem({}), 'z'); assert.ok(w3.restore(JSON.stringify(merged), 'replace').ok && w3.has('n:new') && w3.has('n:pse:pc'));

// ---- the shipped data builds cleanly
const comb = NRC.merge(j('national/data/pse.json'), j('national/data/national.json'), j('national/data/roadway.json'));
const txd = j('texas/data/opportunities.json');
const real = M.build(comb.records, txd.records, TODAY, txd.sources);
assert.ok(real.length > 1000, 'records: ' + real.length);
const seen = {}; real.forEach((r) => { assert.ok(!seen[r.id], 'unique id ' + r.id); seen[r.id] = 1; assert.ok(r.title && r.stage && M.STAGES.some((s) => s.id === r.stage), 'shape ' + r.id); if (r.fee) assert.ok(r.fee.v > 0); });
assert.ok(real.some((r) => r.origin === 'national') && real.some((r) => r.origin === 'texas'));

// ---- the page wires every module and the home page points to it
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
['model.js', 'pursue.js', 'watch.js', 'app.js', '../shared/design.css', '../shared/sync-ui.js', '../shared/compete.js', 'programs.js', 'programs-ui.js', 'data-tab="now"', 'data-tab="soon"', 'data-tab="early"', 'id="vEarly"', 'data-tab="mine"', 'id="staleAlert"', 'id="syncBar"', 'id="leftout"']
  .forEach((k) => assert.ok(html.includes(k), 'radar/index.html has ' + k));
const home = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert.ok(home.includes('href="radar/"') && !home.includes('href="national/"') && !home.includes('href="texas/"'), 'home: one Radar, no old apps');
// ---- the Home button: a real link to the home page. In the installed app the home page forwards to Radar unless asked for by
// name (?home), the home page stays inside the installed app's window, and its saved copy is there with no connection.
const appJs = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
assert.ok(/<a class="iconbtn line" id="btnHome" href="\.\.\/" aria-label="Home page"/.test(html), 'radar/index.html: the Home button is a link to the home page');
assert.ok(/\[\?&\]home\\b/.test(home) && appJs.includes("homeBtn.setAttribute('href', '../?home')"), 'installed app: the home page forwards to Radar unless the Home button asks for it');
assert.ok(appJs.includes("navigator.serviceWorker.register('../sw.js', { updateViaCache: 'none' })"), 'the app asks the home page\'s worker to save the home page');
const man = j('radar/manifest.webmanifest');
assert.ok(man.scope === '../' && man.start_url === './index.html', 'an app installed from Radar keeps the home page inside its own window, and still starts in Radar');
// the old addresses forward to Radar and their service workers remove themselves
for (const a of ['national', 'texas']) {
  assert.ok(/location\.replace\('\.\.\/radar\/'/.test(fs.readFileSync(path.join(ROOT, a, 'index.html'), 'utf8')), a + ' forwards to Radar');
  assert.ok(/registration\.unregister\(\)/.test(fs.readFileSync(path.join(ROOT, a, 'sw.js'), 'utf8')), a + ' sw unregisters');
}
require('./test-tools.js');
require('./test-pursue.js');
require('./test-intel.js');
require('./test-local.js');
require('./test-contacts.js');
console.log('radar tests passed');
