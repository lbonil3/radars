// Tests for scripts/alert.js (failure alerts), scripts/digest.js (weekly email), scripts/refresh-due.js (weekly refresh gate)
// and shared/fit.js (fit score). Run: node scripts/test-alert-digest.js
const assert = require('assert');
const A = require('./alert.js'), D = require('./digest.js'), DUE = require('./refresh-due.js'), FIT = require('../shared/fit.js');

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

// ---- weekly refresh gate: a scheduled start refreshes only when this week's refresh has not run yet
{
  const now = Date.parse('2026-12-14T15:20:00Z'), ago = (h) => new Date(now - h * 36e5).toISOString();
  assert.strictEqual(DUE.due(ago(7 * 24), 'schedule', now).run, true, 'a week-old snapshot is refreshed');
  assert.strictEqual(DUE.due(ago(8), 'schedule', now).run, false, 'the backup slot does nothing when the Sunday slot ran eight hours ago');
  assert.strictEqual(DUE.due(ago(30), 'schedule', now).run, false, 'nor when the two slots started more than a day apart');
  assert.strictEqual(DUE.due(ago(49), 'schedule', now).run, true, 'past two days the scheduled refresh runs');
  assert.strictEqual(DUE.due(ago(8), 'workflow_dispatch', now).run, true, 'started by hand, it always refreshes');
  assert.strictEqual(DUE.due(undefined, 'schedule', now).run, true, 'an unreadable time never blocks a refresh');
  assert.strictEqual(DUE.due(ago(-5), 'schedule', now).run, true, 'nor does a time in the future');
  assert.ok(/already done/.test(DUE.due(ago(8), 'schedule', now).why) && /0\.3 days/.test(DUE.due(ago(8), 'schedule', now).why), 'the run log says why');
  // the command line prints run=... on stdout only (the workflow appends stdout to $GITHUB_OUTPUT), for each file a workflow passes
  const { spawnSync } = require('child_process'), path = require('path'), root = path.join(__dirname, '..');
  for (const f of ['texas/data/opportunities.json', 'national/data/pse.json', 'radar/data/state-awards.json']) {
    assert.ok(Date.parse(require(path.join(root, f)).generatedAt), f + ' carries the time of its last refresh');
    const r = spawnSync(process.execPath, [path.join(__dirname, 'refresh-due.js'), f, 'workflow_dispatch'], { cwd: root, encoding: 'utf8' });
    assert.strictEqual(r.stdout, 'run=true\n', f); assert.ok(/^Refreshing: /.test(r.stderr));
  }
  const miss = spawnSync(process.execPath, [path.join(__dirname, 'refresh-due.js'), 'no/such/file.json', 'schedule'], { cwd: root, encoding: 'utf8' });
  assert.strictEqual(miss.stdout, 'run=true\n', 'a missing file means refresh'); assert.strictEqual(miss.status, 0);
}

// ---- weekly email: built from the app's own board (radar/pursue.js), so the two never disagree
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
  // new = on today's lists and on neither of last week's; a bid that only moved portals (one shared id) is not new
  let s = D.compose({ today, cur, prev: { now: [a, item({ ids: ['t:b2'] })], soon: [] }, app: 'https://app/' });
  assert.ok(s.md.startsWith('## Thursday, December 3'), 'dated heading');
  assert.ok(s.md.includes('**2 new** since last week · **2 due this week** · 4 open now · 1 coming up'), s.md.split('\n')[2]);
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
  // one email a week: nothing is sent when a digest went out in the last four days
  const at = Date.parse('2026-12-14T15:20:00Z');
  assert.ok(D.isRecentDigest({ body: '## Monday, December 14\n\n…', created_at: '2026-12-14T07:50:00Z' }, at, D.QUIET_DAYS), 'the backup slot finds this week\'s email');
  assert.ok(D.isRecentDigest({ body: '## Friday, December 11\n\n…', created_at: '2026-12-11T15:00:00Z' }, at, D.QUIET_DAYS), 'three days ago is still this week\'s');
  assert.ok(!D.isRecentDigest({ body: '## Monday, December 7\n\n…', created_at: '2026-12-07T07:50:00Z' }, at, D.QUIET_DAYS), 'last week\'s email does not stop this week\'s');
  assert.ok(!D.isRecentDigest({ body: '## Tuesday, December 8\n\n…', created_at: '2026-12-09T02:00:00Z' }, at, D.QUIET_DAYS), 'nor does last week\'s safety-net email, sent late on Tuesday');
  assert.ok(!D.isRecentDigest({ body: 'thanks!', created_at: '2026-12-14T10:30:00Z' }, at, D.QUIET_DAYS), 'a reply on the issue is not a digest');
  assert.ok(D.QUIET_DAYS < D.PREV_DAYS && D.PREV_DAYS < 6, '"last week" is read from a snapshot older than any email of this week, and newer than the refresh before it');
  assert.ok(D.FRESH_HOURS >= 24 && D.FRESH_HOURS <= 48, 'the two data sets may finish most of a day apart and still share one email');
  // the issue under its earlier names (the daily email, then "Radars") is found, renamed and reused; its text says how often the email comes
  assert.ok(D.isDigestIssue({ title: 'Radars daily digest' }) && D.isDigestIssue({ title: 'Radars weekly digest' }) && D.isDigestIssue({ title: 'BonRadar weekly digest' }) && !D.isDigestIssue({ title: 'Refresh failing: Weekly digest' }));
  assert.ok(/^@owner once a week/.test(D.issueBody('owner')) && !/once a day|overnight/.test(D.issueBody('owner')));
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
