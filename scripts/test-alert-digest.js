// Tests for scripts/alert.js (failure alerts), scripts/digest.js (daily digest) and shared/fit.js (fit score). Run: node scripts/test-alert-digest.js
const assert = require('assert');
const A = require('./alert.js'), D = require('./digest.js'), FIT = require('../shared/fit.js');

// ---- alert plan: open once, comment on repeats, close on recovery, ignore other workflows' issues
const ctx = { date: '2026-12-03', runUrl: 'https://x/run/1', user: 'owner' };
let p = A.plan('fail', 'Texas refresh', [], ctx);
assert.strictEqual(p.action, 'create'); assert.strictEqual(p.title, 'Refresh failing: Texas refresh');
assert.ok(p.body.startsWith('@owner ') && p.body.includes('https://x/run/1') && p.labels[0] === A.LABEL, 'new alert mentions the owner and links the run');
p = A.plan('fail', 'Texas refresh', [{ number: 7, title: 'Refresh failing: Texas refresh' }], ctx);
assert.deepStrictEqual([p.action, p.number], ['comment', 7], 'a repeat failure comments instead of opening a second issue');
p = A.plan('ok', 'Texas refresh', [{ number: 7, title: 'Refresh failing: Texas refresh' }, { number: 9, title: 'Refresh failing: National' }], ctx);
assert.deepStrictEqual([p.action, p.number], ['close', 7], 'recovery closes only its own issue');
assert.strictEqual(A.plan('ok', 'Texas refresh', [], ctx).action, 'none', 'a good run with no open alert does nothing');

// ---- digest section: new = not in yesterday's set; closing = due within 7 days; fit sorts
const today = '2026-12-03';
const cur = [{ id: 'a', title: 'OLD DRAINAGE ONE', agency: 'X', date: '2026-12-05' }, { id: 'b', title: 'Storm drain design', agency: 'Y', date: '2026-12-20' }, { id: 'c', title: 'Past', agency: 'Z', date: '2026-12-01' }];
let s = D.section({ name: 'T', app: 'u', today, cur, prev: [{ id: 'a' }, { id: 'c' }], due: (r) => r.date, where: () => '' });
assert.strictEqual(s.newCount, 1); assert.strictEqual(s.closingCount, 1);
assert.ok(s.md.includes('**1 new** since yesterday') && s.md.includes('[Storm drain design](u)') && s.md.includes('[Old Drainage One](u)'), 'lists new and closing, softened titles, falls back to the app link');
s = D.section({ name: 'T', app: 'u', today, cur, prev: null, due: (r) => r.date, where: () => '' });
assert.strictEqual(s.newCount, 0, 'no earlier snapshot: nothing is called new'); assert.ok(s.md.includes('No earlier snapshot'));
s = D.section({ name: 'T', app: 'u', today, cur, prev: [], due: (r) => r.date, where: () => '', stale: '16 days' });
assert.ok(s.stale && s.md.includes('16 days old'), 'stale data is called out');
s = D.section({ name: 'T', app: 'u', today, cur, prev: [], due: (r) => r.date, where: () => '', fit: (r) => (r.id === 'b' ? 90 : 10) });
assert.ok(s.md.indexOf('Storm drain design') < s.md.indexOf('Old Drainage One'), 'new items are sorted by fit');
assert.ok(s.md.includes('fit 90') && !s.md.includes('fit 10'), 'only good fits are labeled');
assert.ok(typeof D.build().md === 'string', 'digest builds from the shipped data');

// ---- fit score
const drain = FIT.score({ text: 'Storm drainage design services', agency: 'City of Houston', agencies: ['City of Houston'], state: 'TX', fee: null }, FIT.DEFAULT_PROFILE);
assert.ok(drain.score >= 70 && drain.level === 'high' && drain.reasons[0] === 'Your work: drainage / H&H', 'Texas drainage design is a high fit');
const far = FIT.score({ text: 'Janitorial services', agency: 'X', state: 'WA', fee: 900000 }, FIT.DEFAULT_PROFILE);
assert.ok(far.score < 20 && far.reasons.includes('Outside your states') && far.reasons.includes('Fee below your range'), 'off-profile work scores low with reasons');
const fav = FIT.score({ text: 'engineering services', agency: 'HCFCD', agencies: ['HCFCD'], state: 'TX', fee: 2e6 }, { states: ['TX'], agencies: ['HCFCD'] });
assert.ok(fav.reasons.includes('Favorite client') && fav.reasons.includes('Fee in your range'));
assert.deepStrictEqual(FIT.norm({ work: ['nope'] }).work, FIT.DEFAULT_PROFILE.work, 'unknown work types fall back to defaults');
const mem = {}; const store = { getItem: (k) => mem[k] || null, setItem: (k, v) => { mem[k] = v; } };
FIT.save(store, { states: ['tx', 'la'] }); assert.deepStrictEqual(FIT.load(store).states, ['TX', 'LA'], 'profile round-trips, states upper-cased');
assert.ok(FIT.score(FIT.nationalFacts({ title: 'Flood study', state: 'TX', _ln: 'pse', lens: 'db', amt: { v: 9e7, kind: 'db' } }), null).reasons.every((x) => !/Fee/.test(x)), 'a design-build value is never scored as a fee');
console.log('alert, digest and fit tests passed');
