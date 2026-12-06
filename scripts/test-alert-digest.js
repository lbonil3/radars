// Tests for scripts/alert.js (failure alerts), scripts/digest.js (daily email) and shared/fit.js (fit score). Run: node scripts/test-alert-digest.js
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

// ---- daily email: built from the app's own board (radar/pursue.js), so the two never disagree
{
  const today = '2026-12-03';
  const item = (o) => Object.assign({ id: o.ids ? o.ids[0] : 'x', ids: ['x'], title: 'T', agency: 'City', place: 'Collin County, TX', core: true, typeLabel: 'Drainage & flood', due: null, date: null, days: null,
    money: { kind: 'none', short: '' }, links: [{ label: 'City portal', url: 'https://city.example.gov/1' }], early: false, designBuild: false, twin: false, num: '' }, o);
  const a = item({ ids: ['t:a'], title: 'Old Drainage One', due: '2026-12-05', date: '2026-12-05', days: 2 });
  const b = item({ ids: ['t:b', 't:b2'], title: 'Storm [Drain] Design', agency: 'City of McKinney', due: '2026-12-20', date: '2026-12-20', days: 17, money: { kind: 'stated', short: 'up to $5.0M' } });
  const c = item({ ids: ['t:c'], title: 'Materials Testing', core: false, typeLabel: 'Geotech & materials', due: '2026-12-04', date: '2026-12-04', days: 1 });
  const f = item({ ids: ['t:f'], title: 'Hydraulics forecast', date: '2027-03-01', links: [] });
  const twin = item({ ids: ['t:w'], title: 'Notice to Consultants', twin: true, num: 'RFQ2603OLNEY00019', due: '2026-12-29', date: '2026-12-29', days: 26 });
  const cur = { now: [c, a, b, twin], soon: [f] };
  // new = on today's lists and on neither of yesterday's; a bid that only moved portals (one shared id) is not new
  let s = D.compose({ today, cur, prev: { now: [a, item({ ids: ['t:b2'] })], soon: [] }, app: 'https://app/' });
  assert.ok(s.md.startsWith('## Thursday, December 3'), 'dated heading');
  assert.ok(s.md.includes('**2 new** since yesterday · **2 due this week** · 4 open now · 1 coming up'), s.md.split('\n')[2]);
  const newPart = s.md.split('### Due this week')[0];
  assert.ok(/### New\n/.test(newPart) && newPart.includes('Materials Testing') && newPart.includes('Notice to Consultants') && !newPart.includes('Storm Drain Design') && !newPart.includes('Old Drainage One'));
  assert.ok(s.md.includes('- [Old Drainage One](https://city.example.gov/1) · City · Collin County, TX · Drainage & flood · **due Sat, Dec 5**'), 'a line names client, place, work and the due date');
  assert.ok(s.md.includes('**due Fri, Dec 4** (tomorrow)'));
  assert.ok(s.md.includes('· No. RFQ2603OLNEY00019 ·'), 'same-title notices carry their number');
  assert.ok(/Other A\/E work[^\n]*\n- \[Materials Testing\]/.test(s.md), 'work outside core civil is listed apart, as in the app');
  assert.ok(s.md.includes('### New on Coming up') && s.md.includes('- [Hydraulics forecast](https://app/) · City · Collin County, TX · Drainage & flood · expected March 2027'), 'a forecast falls back to the app link and shows its month');
  assert.ok(!/fit \d|Texas local|Nationwide/.test(s.md), 'no fit scores and no old radar names');
  assert.strictEqual(s.newCount, 3); assert.strictEqual(s.weekCount, 2);
  // stated money and brackets in titles
  s = D.compose({ today, cur, prev: { now: [], soon: [] }, app: 'u' });
  assert.ok(s.md.includes('[Storm Drain Design](https://city.example.gov/1) · City of McKinney') && s.md.includes('· up to $5.0M'));
  // no earlier snapshot: nothing is called new
  s = D.compose({ today, cur, prev: null, app: 'u' });
  assert.strictEqual(s.newCount, 0); assert.ok(s.md.includes('No earlier snapshot') && !s.md.includes('### New\n'));
  // stale data is called out at the top
  s = D.compose({ today, cur, prev: null, app: 'u', stale: ['Texas listings are 16 days old.'] });
  assert.ok(s.stale && s.md.indexOf('16 days old') < s.md.indexOf('due this week'));
  // one email per Central day
  assert.ok(D.isDigestOn({ body: '## Thursday, December 3\n\n…', created_at: '2026-12-03T10:30:00Z' }, today));
  assert.ok(!D.isDigestOn({ body: '## Wednesday, December 2\n\n…', created_at: '2026-12-03T04:30:00Z' }, today), '10:30 PM Central the evening before is yesterday');
  assert.ok(!D.isDigestOn({ body: 'thanks!', created_at: '2026-12-03T10:30:00Z' }, today), 'a reply on the issue is not a digest');
  // the shipped data builds, on the same board as the app
  const built = D.build();
  assert.ok(typeof built.md === 'string' && /open now · \d+ coming up/.test(built.md), 'digest builds from the shipped data');
  assert.ok(!/Texas Purchasing Group ·/.test(built.md), 'the BidNet portal is not shown as a client');
}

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
