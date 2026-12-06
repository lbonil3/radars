// Tests for the rebuild's shared display helpers (format.js) and the Today briefing (briefing.js). Run: node shared/test-briefing.js
const assert = require('assert'), fs = require('fs'), path = require('path');
const F = require('./format.js'), B = require('./briefing.js');

// ---- tidyTitle: ALL-CAPS titles become readable; acronyms, states and mixed-case titles are kept
assert.strictEqual(F.tidyTitle('A-E SERVICES FOR DESIGN OF STORM DRAINAGE IMPROVEMENTS AT FORT HOOD, TX'), 'A-E Services for Design of Storm Drainage Improvements at Fort Hood, TX');
assert.strictEqual(F.tidyTitle('INDEFINITE DELIVERY CONTRACT (IDC) FOR HYDRAULIC DESIGN'), 'Indefinite Delivery Contract (IDC) for Hydraulic Design');
assert.strictEqual(F.tidyTitle('USCG/CG-SHORE'), 'USCG/CG-Shore');
assert.strictEqual(F.tidyTitle('MATOC FOR A/E SERVICES - USACE GALVESTON DISTRICT'), 'MATOC for A/E Services - USACE Galveston District');
assert.strictEqual(F.tidyTitle('FY26-RECON ENV Support Rpl Water System (Kodiak)'), 'FY26-RECON ENV Support Rpl Water System (Kodiak)', 'mixed case is left alone');
assert.strictEqual(F.tidyTitle('TxDOT PS&E'), 'TxDOT PS&E', 'short strings are left alone');
assert.strictEqual(F.tidyTitle(null), '');

// ---- countdown: tone by urgency, past dates marked late
assert.deepStrictEqual(F.countdown('2026-12-03', '2026-12-03'), { days: 0, text: 'Today', tone: 'now' });
assert.strictEqual(F.countdown('2026-12-04', '2026-12-03').text, 'Tomorrow');
assert.strictEqual(F.countdown('2026-12-10', '2026-12-03').tone, 'now');
assert.strictEqual(F.countdown('2026-12-20', '2026-12-03').tone, 'soon');
assert.strictEqual(F.countdown('2027-01-20', '2026-12-03').text, '7 weeks left');
assert.strictEqual(F.countdown('2026-12-01', '2026-12-03').tone, 'late');
assert.strictEqual(F.countdown('not a date', '2026-12-03'), null);

// ---- why lines are built from what the record already carries, never invented
const nat = { rules: [{ k: 'eng', t: 'Engineering services: NAICS 541330 (structured field)' }, { k: 'scope', t: 'Scope: H&H wording "FLOOD"; sector flood (in the title; keyword match, inferred)' }], sectors: ['flood'] };
assert.strictEqual(F.whyNational(nat), 'Mentions “flood” (H&H work) · NAICS 541330 (engineering services)');
assert.strictEqual(F.whyNational({ rules: [], sectors: ['water', 'roadway'] }), 'water, roadway sectors');
assert.strictEqual(F.whyNational({}), '');
assert.strictEqual(F.whyTexas({ eng: ['engineering', 'design'], kw: ['drainage'] }), 'Mentions “engineering”, “design” · drainage terms “drainage”');
assert.strictEqual(F.whyTexas({ rel: 'likely' }), 'type of work is usually drainage (inferred)');

// ---- freshness: the refresh is weekly, so data is stale once it is more than ten days old
const now = Date.parse('2026-12-03T12:00:00Z');
assert.strictEqual(F.freshness('2026-12-03T06:00:00Z', now).stale, false);
assert.strictEqual(F.freshness('2026-11-24T12:00:00Z', now).stale, false, 'nine days: a weekly refresh that started a day late is still normal');
assert.strictEqual(F.freshness('2026-11-22T12:00:00Z', now).stale, true, 'eleven days: a weekly refresh was missed');
assert.strictEqual(F.STALE_HOURS, 240);
assert.strictEqual(F.freshness('2026-11-16T20:36:05Z', now).stale, true);
assert.strictEqual(F.freshness('2026-11-16T20:36:05Z', now).text, '17 days ago');
assert.strictEqual(F.freshness('garbage', now).stale, true);
assert.strictEqual(B.staleHtml('2026-12-03T06:00:00Z', now), '', 'no alert when fresh');
assert.ok(/This data is 17 days old/.test(B.staleHtml('2026-11-16T20:36:05Z', now)), 'alert says how old');

// ---- visit(): first visit records a baseline; the next visit reports new ids; a reload soon after keeps them
function mem() { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; }
const st = mem(), t0 = Date.parse('2026-12-01T12:00:00Z');
let v = B.visit(st, 'k', ['a', 'b'], t0);
assert.ok(v.first && v.newIds.length === 0, 'first visit: nothing is new');
v = B.visit(st, 'k', ['a', 'b', 'c'], t0 + 24 * 3600000);
assert.deepStrictEqual(v.newIds, ['c'], 'next day: c is new');
v = B.visit(st, 'k', ['a', 'b', 'c'], t0 + 25 * 3600000);
assert.deepStrictEqual(v.newIds, ['c'], 'a reload within the hold window keeps c as new');
v = B.visit(st, 'k', ['a', 'b', 'c'], t0 + 40 * 3600000);
assert.deepStrictEqual(v.newIds, [], 'after the hold window the baseline moves on');
assert.deepStrictEqual(B.visit(null, 'k', ['a'], t0).newIds, [], 'no storage: no crash');

// ---- pick(): soonest first, past dates skipped, watchlist sorted by date
const recs = [
  { id: 'x', due: '2026-12-20' }, { id: 'y', due: '2026-12-04' }, { id: 'z', due: '2026-11-30' }, { id: 'w', due: null }, { id: 'v', due: '2026-12-08' }
];
const o = { today: '2026-12-03', records: recs, dueOf: (r) => r.due, idOf: (r) => r.id, titleOf: (r) => 'T ' + r.id, metaOf: () => 'm', watch: { x: 1, w: 1 }, newIds: ['v'] };
const p = B.pick(o);
assert.deepStrictEqual(p.next.map((x) => x.r.id), ['y', 'v', 'x'], 'closing next: soonest first, past and undated skipped');
assert.strictEqual(p.weekCount, 2, 'two close within 7 days');
assert.deepStrictEqual(p.mine.map((x) => x.r.id), ['x', 'w'], 'watchlist: dated first');
assert.deepStrictEqual(p.fresh.map((x) => x.r.id), ['v']);
assert.strictEqual(B.headline(p, o), '2 opportunities close in the next 7 days. 1 new since your last visit.');
const h = B.html(o);
assert.ok(h.includes('data-open="y"') && h.includes('Closing next') && h.includes('New since last visit'), 'briefing items open the record');
assert.ok(!B.html(Object.assign({}, o, { newIds: undefined })).includes('New since last visit'), 'New column only when the app gives new ids');
assert.ok(B.html(Object.assign({}, o, { titleOf: () => '<script>' })).includes('&lt;script&gt;'), 'titles are escaped');

// ---- Radar loads the helpers and shows the stale-data alert (its lists replaced the briefing on 2026-12-04)
const root = path.resolve(__dirname, '..');
for (const rel of ['radar/index.html']) {
  const html = fs.readFileSync(path.join(root, rel), 'utf8');
  ['../shared/format.js', '../shared/design.css', 'id="staleAlert"'].forEach((k) => assert.ok(html.includes(k), rel + ' has ' + k));
  assert.ok(html.indexOf('shared/design.css') < html.indexOf('"style.css"'), rel + ': design.css loads before the radar layout');
}
const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert.ok(home.includes('shared/design.css') && home.includes('source-status.json') && home.includes('How it works'), 'home page: design system, live status, explainer');
console.log('briefing and format tests passed');
