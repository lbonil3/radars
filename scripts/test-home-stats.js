#!/usr/bin/env node
// The numbers on the home page. Run: node scripts/test-home-stats.js
//   1. scripts/build-home-stats.js counts the repository's data the way the app does, and every record is accounted for
//   2. home/stats.js counts that file for the day the page is opened
//   3. home/stats.json, the copy the page reads, has the shape the page needs
//   4. the page loads the pieces and is laid out for the scroll scenes
// The committed home/stats.json is NOT compared with the data: a data refresh commits new data first and the numbers follow
// in their own commit (home-stats.yml), so the two are out of step for a few minutes every week.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const B = require('./build-home-stats.js'), S = require('../home/stats.js');

// ---- 1. the build
const TODAY = '2026-12-07';
const built = B.build(B.load(), TODAY);
const left = built.leftOut.reduce((a, x) => a + x.n, 0);
assert.ok(built.read > 1000, 'records read: ' + built.read);
assert.strictEqual(built.read, built.now.length + built.soon.length + left, 'every record is on a list or counted as left out');
assert.ok(built.now.length > 0 && built.soon.length > 0, 'both lists have something');
const typeIds = built.types.map((t) => t.id);
for (const x of built.now) assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(x[0]) && x[0] >= TODAY && typeIds.includes(x[1]) && (x[2] === 0 || x[2] === 1), 'open entry ' + JSON.stringify(x));
for (const x of built.soon) assert.ok((x[0] === null || /^\d{4}-\d{2}-\d{2}$/.test(x[0])) && typeIds.includes(x[1]) && (x[2] === 0 || x[2] === 1), 'forecast entry ' + JSON.stringify(x));
for (const k of ['texas', 'states', 'federal']) assert.ok(built.sources[k].read > 0 && Array.isArray(built.sources[k].blocked) && Array.isArray(built.sources[k].quiet), 'sources: ' + k);
assert.ok(built.sources.states.states > 0, 'how many other states');
assert.ok(built.intel.councils > 0 && built.intel.txdot > 0, 'Intel room record counts');
assert.strictEqual(B.monthEnd('2027-02-01'), '2027-02-28'); assert.strictEqual(B.monthEnd('2028-02-11'), '2028-02-29'); assert.strictEqual(B.addDays('2026-12-20', 45), '2027-02-03');
assert.strictEqual(B.shortName({ agency: 'City of Plano', name: 'x' }), 'City of Plano');
assert.strictEqual(B.shortName({ agency: 'Federal (all agencies)', name: 'SAM.gov Contract Opportunities, public data extract (no key)' }), 'SAM.gov Contract Opportunities, public data extract');
assert.deepStrictEqual(B.sourceSummary({ generatedAt: 'T', sources: [{ health: 'fresh', agency: 'A' }, { health: 'blocked by site', agency: 'B' }, { health: 'failing', agency: 'C' }, { health: 'disabled', agency: 'D' }] }), { read: 2, blocked: ['B'], quiet: ['C'], at: 'T' });
assert.ok(B.sameNumbers(built, Object.assign({}, built, { generatedAt: 'later' })) && !B.sameNumbers(built, Object.assign({}, built, { read: built.read + 1 })), 'a new time alone is not a change');

// ---- 2. the count for a given day
const fx = {
  read: 20, today: '2026-12-07',
  leftOut: [{ k: 'letting', n: 8 }, { k: 'closed', n: 2 }, { k: 'dupes', n: 1 }, { k: 'oldForecast', n: 1 }, { k: 'somethingNew', n: 1 }],
  now: [['2026-12-08', 'road', 1], ['2026-12-10', 'drain', 1], ['2026-12-30', 'civil', 1], ['2026-12-09', 'bldg', 0]],
  soon: [['2026-12-31', 'water', 1], ['2027-03-31', 'road', 1], [null, 'cei', 0]],
  types: [], sources: { texas: { read: 5, blocked: ['A'], quiet: [], at: '2026-12-06T12:00:00Z' }, states: { read: 3, states: 2, blocked: [], quiet: ['B'], at: '2026-12-05T12:00:00Z' }, federal: { read: 2, blocked: [], quiet: [], at: null } },
  intel: { councils: 10, federal: 5, state: 3, txdot: 2 }
};
assert.ok(S.valid(fx) && !S.valid({}) && !S.valid(null) && !S.valid(Object.assign({}, fx, { read: 0 })));
let D = S.derive(fx, '2026-12-07');
assert.deepStrictEqual([D.read, D.board, D.openNow, D.comingUp, D.other, D.week], [20, 7, 3, 2, 2, 2], 'the day of the reading');
assert.strictEqual(D.board + D.groups.reduce((a, g) => a + g.n, 0), 20, 'every record is still accounted for');
assert.deepStrictEqual(D.groups.map((g) => g.n), [8, 2, 3], 'largest first, the small leftovers together and last (an unknown reason joins them)');
assert.deepStrictEqual(D.kept.map((k) => k.t + k.list), ['civil0', 'road0', 'drain0', 'road1', 'water1', 'bldg2', 'cei2'], 'core work by type, open now first, then coming up, then the rest');
assert.deepStrictEqual([D.srcTexas, D.srcStates, D.srcStateCount, D.srcFederal, D.srcTotal, D.intelTotal], [5, 3, 2, 2, 10, 20]);
assert.deepStrictEqual([D.blocked, D.quiet], [['A'], ['B']]);
assert.strictEqual(D.readDate, 'Dec 6, 2026', 'the newest reading, as a date in US Central time');
D = S.derive(fx, '2026-12-11'); // three days later: two core notices and the building one are past due
assert.deepStrictEqual([D.board, D.openNow, D.comingUp, D.other, D.week], [4, 1, 2, 1, 0]);
assert.deepStrictEqual(D.groups.map((g) => g.n), [8, 5, 3], 'what closed since the reading joins "deadlines already passed"');
assert.strictEqual(D.board + D.groups.reduce((a, g) => a + g.n, 0), 20);
D = S.derive(fx, '2027-01-02'); // next month: the December forecast is an old forecast now
assert.deepStrictEqual([D.openNow, D.comingUp, D.other], [0, 1, 1]);
assert.strictEqual(D.groups[D.groups.length - 1].n, 4);
assert.strictEqual(S.todayCentral(Date.UTC(2026, 11, 8, 3, 0)), '2026-12-07', 'the day changes at midnight US Central, not UTC');
for (const g of S.LEFT) assert.ok(g.label && g.why && g.plain && !/<|>/.test(g.plain), 'each reason has its three wordings');

// ---- 3. the copy the page reads
const saved = JSON.parse(fs.readFileSync(path.join(ROOT, 'home/stats.json'), 'utf8'));
assert.ok(S.valid(saved), 'home/stats.json is a file the page can draw from');
const SD = S.derive(saved, saved.today);
assert.strictEqual(SD.board + SD.groups.reduce((a, g) => a + g.n, 0), saved.read, 'home/stats.json adds up');
assert.ok(SD.srcTotal > 0 && SD.intelTotal > 0 && SD.readDate, 'home/stats.json has sources, Intel records and a reading date');

// ---- 4. the page
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), js = fs.readFileSync(path.join(ROOT, 'home/home.js'), 'utf8'), css = fs.readFileSync(path.join(ROOT, 'home/home.css'), 'utf8');
for (const f of ['home/home.css', 'home/stats.js', 'home/home.js']) assert.ok(html.includes('"' + f + '"'), 'index.html loads ' + f);
assert.ok(html.indexOf('"home/stats.js"') < html.indexOf('"home/home.js"'), 'the counting loads before the page script');
assert.ok(/<html lang="en" data-theme="night"/.test(html) && !/data-theme-set/.test(html), 'the home page always wears the night look; the theme buttons are in the app');
assert.ok(js.includes("fetch('home/stats.json'") && js.includes('Stats.derive('), 'the page counts home/stats.json for today');
for (const k of ['openNow', 'week', 'comingUp', 'other', 'read', 'board', 'readDate', 'srcTexas', 'srcStates', 'srcStateCount', 'srcFederal', 'srcTotal', 'intelTotal', 'intelCouncils', 'intelFederal', 'intelState', 'intelTxdot']) {
  assert.ok(html.includes('data-n="' + k + '"'), 'the page shows ' + k);
  assert.ok(Object.prototype.hasOwnProperty.call(SD, k), 'derive() gives ' + k);
}
// every screen the tour names is a picture in home/shots/, and each highlight is four numbers
const shots = new Set([...html.matchAll(/data-shot="([\w-]+)"/g)].map((m) => m[1]));
assert.ok(shots.size >= 6, 'the tour has its screens');
for (const s of shots) assert.ok(fs.existsSync(path.join(ROOT, 'home/shots', s + '.webp')), 'home/shots/' + s + '.webp');
for (const m of html.matchAll(/data-hl="([^"]*)"/g)) assert.ok(/^\d+(\.\d+)?(,\d+(\.\d+)?){3}$/.test(m[1]), 'highlight ' + m[1]);
// without scripts, or with reduced motion, nothing is hidden: the scroll scenes are styled only under html.js / html.flt
assert.ok(/html\.js:not\(\.rm\) \[data-reveal\]:not\(\.in\)\{opacity:0/.test(css) && /html\.flt \.filter\{height:/.test(css), 'motion is opt-in');
assert.ok(js.includes("root.classList.add('flt')") && /if \(!RM && D\.kept\.length/.test(js), 'the filter scene waits for the numbers and respects reduced motion');
console.log('home stats tests passed: ' + built.read + ' records, ' + built.now.length + ' open, ' + built.soon.length + ' coming up on ' + TODAY);
