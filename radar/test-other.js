// Tests for a client's second public source (scripts/other-records.js): read while its usual records site (Legistar) refuses the
// reader or has gone quiet. Austin's council pages, Dallas's open voting record, how the two sources are joined, and what the
// Intel room says about it.
const assert = require('assert');
const OR = require('../scripts/other-records.js'), LB = require('../scripts/build-local-awards.js');
const I = require('./intel.js'), UI = require('./intel-ui.js');

// ---- City of Austin: the year's index, a meeting page (as the city writes it), and the "Actions taken" page of that meeting
const index = '<table><tr><td><a href="/council/2026/20261221-spec">Special Called</a></td></tr><tr><td><a href="https://www.austintexas.gov/council/2026/20261210-mobc">Mobility Committee</a></td></tr>' +
  '<tr><td><a href="/council/2026/20261203-reg">Regular</a> <a href="/council/2026/20261203-reg">Agenda</a></td></tr><tr><td><a href="/council/2026/20261201-wrk">Work Session</a></td></tr><tr><td><a href="/council/2026/20261119-reg">Regular</a></td></tr></table>';
const meetings = OR.austinMeetings(index);
assert.deepStrictEqual(meetings.map((m) => m.date + ' ' + m.kind), ['2026-11-19 reg', '2026-12-03 reg', '2026-12-21 spec'], 'voting meetings only, each once, oldest first');
assert.strictEqual(meetings[1].url, 'https://www.austintexas.gov/council/2026/20261203-reg');

const item = (n, text) => '<hr class="edims"> <a class="edims" name="0' + n + '"></a> <h3 class="edims">Item ' + n + ' - December 3, 2026</h3> <p class="edims">' + text + '</p><p class="edims">&nbsp;</p> <h4 class="edims"><b>Work Papers and Other Backup Documentation</b></h4> ' +
  '<p class="edims"><a class="edims" href="https://services.austintexas.gov/edims/document.cfm?id=4861' + n + '">20261203-0' + n + ', Agenda Backup: Recommendation for Action</a>,&nbsp;&nbsp;PDF,&nbsp;&nbsp;159 KB, posted 11/25/2026</p> <p class="edims">&nbsp;<a href="#top">Return to top</a></p> <p class="edims">&nbsp;</p>';
const T12 = 'Authorize a contract for construction services for the Austin-Bergstrom International Airport Consolidated Maintenance Facility Emergency Power Rebid Project for Austin Aviation with Facility Solutions Group, Inc., in an amount not to exceed $390,054. Funding: $390,054 is available in the Capital Budget of Austin Aviation. District(s) Affected: District 2.';
const T13 = 'Authorize an amendment to the 12 contracts for engineering services for the 2020 Large Scale General Civil Engineering Services Rotation List for various departments with Jacobs Engineering Group, Inc.; Parsons Transportation Group, Inc.; CAS Consulting &amp; Services, Inc.; and RPS Infrastructure Inc. to increase the amount by $10,000,000, for a revised total contract amount not to exceed $41,600,000, divided among the firms. Funding: $10,000,000 is available in the Capital Budget of various City departments using this rotation list.';
const T14 = 'Authorize an amendment to the contract for professional design services, for the Barton Springs Road Bridge Over Barton Creek Project, for Austin Transportation and Public Works with URS Corporation, in the amount of $4,000,000, for a revised total contract amount not to exceed $15,863,005.';
const T15 = 'Authorize negotiation and execution of a professional services agreement with Halff Associates, Inc. for engineering services for the Onion Creek Flood Risk Reduction Project in an amount not to exceed $2,500,000.';
const T16 = 'Authorize negotiation and execution of a professional services agreement with K Friese + Associates, LLC for engineering services for the Williamson Creek Interceptor in an amount not to exceed $1,200,000.';
const page = '<h1>December 3, 2026 Austin City Council Regular Meeting</h1><h4>Actions Taken By Council</h4><p><a href="https://services.austintexas.gov/council_meetings/action_notes.cfm?mid=1534">Actions Taken</a></p>' +
  '<h3 class="edims">Agenda Items - December 3, 2026</h3><p>Scroll down to view each item</p>' + item(12, T12) + item(13, T13) + item(14, T14) + item(15, T15) + item(16, T16);
const parsed = OR.austinItems(page);
assert.deepStrictEqual(parsed.items.map((i) => i.n), [12, 13, 14, 15, 16]);
assert.ok(/^Authorize an amendment to the 12 contracts .* using this rotation list\.$/.test(parsed.items[1].text) && /CAS Consulting & Services, Inc\./.test(parsed.items[1].text), 'the item\'s whole wording, and none of its document list');
assert.strictEqual(parsed.actions, 'https://services.austintexas.gov/council_meetings/action_notes.cfm?mid=1534');
const plainT = (t) => t.replace(/&amp;/g, '&');
const actions = '<h1>Action taken by the City Council during the meeting of: Thursday, December 03, 2026</h1><p>All the information on this page is tentative and subject to change without notice.</p>' +
  '<p>Financial Services – Contracts</p><p>12. ' + T12 + '<br>Approved on Consent</p><p>13. ' + T13 + '<br>Approved on Consent</p><p>14. ' + T14 + '<br>Postponed to January 28, 2027</p><p>15. ' + T15 + '<br>Approved as Amended</p>';
const acts = OR.austinActions(actions, parsed.items);
assert.deepStrictEqual(acts, { 12: 'Approved on Consent', 13: 'Approved on Consent', 14: 'Postponed to January 28, 2027', 15: 'Approved as Amended' }, 'each action is found by its item\'s own wording');
assert.deepStrictEqual([OR.decided('Approved on Consent'), OR.decided('APPROVED'), OR.decided('Postponed to January 28, 2027'), OR.decided('DENIED CORRECTED'), OR.decided('NO ACTION NEEDED'), OR.decided('Conducted'), OR.decided('')], [true, true, false, false, false, null, null]);

// the route end to end, with the pages above standing in for the site
const asked = [];
const io = { text: async (u) => { asked.push(u); if (/_master_index$/.test(u)) return index; if (/20261203-reg$/.test(u)) return page; if (/action_notes/.test(u)) return actions; if (/20261221-spec$/.test(u)) return page.replace(/December 3, 2026/g, 'December 21, 2026').replace(/<h4>Actions Taken By Council[\s\S]*?<\/p>/, ''); throw new Error('HTTP 404 ' + u); }, json: async () => { throw new Error('not asked'); } };
const AUS = { c: 'aus', client: 'City of Austin', alt: 'austin' };
(async () => {
  const got = await OR.read(AUS, '2026-11-26', '2026-12-23', io);
  assert.deepStrictEqual(got.meetings.map((m) => [m.key, m.items, m.outcome]), [['20261203reg', 5, true], ['20261221spec', 5, false]], 'the meetings since that day; the earlier one is not asked for');
  assert.ok(!asked.some((u) => /20261119|20261201|mobc/.test(u)), 'no page outside the window, no committee, no work session');
  const by = {}; got.awards.forEach((r) => { by[r.id] = r; });
  // Dec 3: the outcome is posted. Approved engineering items are records; the builder's contract and the postponed item are not.
  assert.deepStrictEqual(Object.keys(by).filter((k) => /20261203/.test(k)).sort(), ['aus:o:20261203reg-13', 'aus:o:20261203reg-15', 'aus:o:20261203reg-16']);
  assert.strictEqual(by['aus:o:20261203reg-16'].open, true, 'an item the actions page does not list is kept as read from the agenda, not called approved');
  const r13 = by['aus:o:20261203reg-13'];
  assert.deepStrictEqual([r13.firms.length, r13.kind, r13.amount, r13.date, r13.open, r13.via, r13.guid], [4, 'amendment', 10000000, '2026-12-03', undefined, 'austin', undefined]);
  assert.strictEqual(r13.url, 'https://www.austintexas.gov/council/2026/20261203-reg#013', 'the link opens the item on the city\'s page');
  assert.deepStrictEqual([by['aus:o:20261203reg-15'].firms, by['aus:o:20261203reg-15'].kind], [['Halff Associates, Inc.'], 'award']);
  // Dec 21: no "Actions taken" page yet. The engineering items are kept as read from the agenda, and say so.
  const open = got.awards.filter((r) => /20261221/.test(r.id));
  assert.deepStrictEqual(open.map((r) => [r.id.split('-').pop(), r.open]), [['13', true], ['14', true], ['15', true], ['16', true]]);
  assert.strictEqual((await OR.read(AUS, '2026-11-26', '2026-12-21', io)).awards.filter((r) => /20261221/.test(r.id)).length, 0, 'a meeting counts once it has been held: not on its own day');

  // ---- City of Dallas: the voting record (grouped: one row per item)
  const url = OR.dallasUrl('2026-11-03');
  assert.ok(/^https:\/\/www\.dallasopendata\.com\/resource\/ts5d-gdq6\.json\?\$select=/.test(url) && /%24|\$group=/.test(url) && /2026-11-03T00%3A00%3A00/.test(url) && /ngineering/.test(url));
  const row = (o) => Object.assign({ date: '2026-12-09T00:00:00.000', agenda_item_number: '10', item_type: 'AGENDA', final_action_taken: 'APPROVED', agenda_id: '120926_AG_10', agenda_item_description: 'Authorize a professional services contract with GEI Consultants, Inc. to provide engineering services for the  Dallas Floodway  levee  repairs - Not to exceed $1,250,000.00 - Financing: Storm Drainage Management Capital Construction Fund' }, o);
  const rows = [row(), row(), row({ agenda_id: '120926_AG_27', agenda_item_number: '27', final_action_taken: 'DENIED CORRECTED', agenda_item_description: 'Authorize a two-year architectural and engineering services contract with Tetra Tech, Inc. to perform a Facility Condition Assessment - Not to exceed $2,000,000.00' }),
    row({ agenda_id: '120926_AG_14', agenda_item_number: '14', agenda_item_description: 'Authorize  a  design-build  construction  contract  with  Chamberlin  Dallas, LLC for design and preconstruction services for the roof replacement' }),
    row({ agenda_id: '011327_AG_3', date: '2027-01-13T00:00:00.000' })];
  const dio = { text: async () => { throw new Error('not asked'); }, json: async (u) => { assert.strictEqual(u, url); return rows; } };
  const dal = await OR.read({ c: 'dal', client: 'City of Dallas', alt: 'dallas' }, '2026-11-03', '2026-12-23', dio);
  assert.deepStrictEqual(dal.awards.map((r) => [r.id, r.firms, r.kind, r.amount, r.date, r.open, r.url]), [['dal:o:120926_AG_10', ['GEI Consultants, Inc.'], 'award', 1250000, '2026-12-09', undefined, 'https://www.dallasopendata.com/d/ts5d-gdq6']], 'approved engineering items only, one record per item');
  assert.deepStrictEqual(dal.meetings.map((m) => m.date), ['2026-12-09'], 'a meeting dated after today is not read');
  await assert.rejects(OR.read({ c: 'x', client: 'X', alt: 'nowhere' }, '2026-01-01', '2026-12-23', dio), /no other source/);

  // ---- joining the two sources
  const now = Date.parse('2026-12-23T12:00:00Z');
  assert.strictEqual(LB.otherSince('2026-12-03', null, now), '2026-11-26', 'first read: from a week before the usual source\'s newest record');
  assert.strictEqual(LB.otherSince('2026-12-03', '2027-02-11', Date.parse('2027-02-20T12:00:00Z')), '2027-01-14', 'later reads: the last four weeks again, earlier meetings keep what was read');
  assert.strictEqual(LB.otherSince('2026-12-03', '2026-12-05', now), '2026-11-26', 'never earlier than the first read');
  assert.strictEqual(LB.otherSince(null, null, now), '2025-11-18', 'no record at all yet: about a year back');
  const rec = (o) => Object.assign({ c: 'aus', client: 'City of Austin', date: '2026-12-03', firms: ['URS Corporation'], kind: 'amendment', amount: 4000000, fam: 'design', title: 'Authorize an amendment to the contract for professional design services, for the Barton Springs Road Bridge', id: 'aus:29436', guid: 'G' }, o);
  const main = [rec(), rec({ id: 'aus:29000', date: '2026-11-19', firms: ['Stantec Consulting Services, Inc.'], amount: 1658313 })];
  const alt = (o) => rec(Object.assign({ guid: undefined, via: true, url: 'u' }, o));
  const second = [alt({ id: 'aus:o:20261203reg-14' }), alt({ id: 'aus:o:20261203reg-15', firms: ['Halff Associates, Inc.'], amount: 2500000, kind: 'award' }), alt({ id: 'aus:o:20261221spec-16', date: '2026-12-21', firms: ['K Friese + Associates, LLC'], amount: 1200000, open: true })];
  assert.deepStrictEqual(LB.withOther(main, second, false).map((r) => r.id), ['aus:29436', 'aus:29000', 'aus:o:20261203reg-15', 'aus:o:20261221spec-16'], 'usual source closed: the second source adds what it does not hold, and the same award is kept once');
  assert.deepStrictEqual(LB.withOther(main, second, true).map((r) => r.id), ['aus:29436', 'aus:29000', 'aus:o:20261221spec-16'], 'usual source back and up to date: it is the fuller one, the second source keeps only what is newer');
  assert.ok(OR.sameAward(rec({ firms: ['Freese and Nichols, Inc.', 'BGE, Inc.'], amount: 10000000 }), rec({ firms: ['Freese & Nichols, Inc', 'BGE, Inc.', 'RPS Infrastructure Inc.'], amount: 10000000, date: '2026-12-04' })), 'one rotation list, its firms written a little differently, is one award');
  assert.ok(OR.sameAward(main[0], second[0]) && !OR.sameAward(main[0], rec({ amount: 5 })) && !OR.sameAward(main[0], rec({ date: '2026-10-01' })) && OR.sameAward(rec({ amount: null }), rec({ amount: null, date: '2026-12-05' })));
  assert.deepStrictEqual([LB.current(true, main, now), LB.current(false, main, now), LB.current(true, [rec({ date: '2026-06-09' })], now), LB.current(true, [], now)], [true, false, false, false], 'up to date: read by this run and holding a record from the last ' + LB.QUIET_DAYS + ' days');
  // the marks survive the file: v (second source) and p (read from the agenda)
  const packed = LB.pack(LB.withOther(main, second, false)), back = LB.unpack({ firms: packed.firms, awards: packed.awards, sources: { aus: { client: 'City of Austin' } } }, 'aus');
  assert.deepStrictEqual(packed.awards.map((a) => [a.v || 0, a.p || 0, a.g || a.u]), [[0, 0, 'G'], [0, 0, 'G'], [1, 0, 'u'], [1, 1, 'u']]);
  assert.deepStrictEqual(back.map((r) => [!!r.via, !!r.open]), [[false, false], [false, false], [true, false], [true, true]]);
  assert.ok(LB.CLIENTS.filter((cl) => cl.alt).every((cl) => OR.ROUTES[cl.alt] && OR.ROUTES[cl.alt].name && /^https:\/\//.test(OR.ROUTES[cl.alt].page)), 'every second source a client names exists');

  // ---- the Intel room says where the newer records come from
  const it = { title: 'Drainage design', agency: 'City of Austin', type: 'drain', links: [], rec: { src: 'austin-active', origin: 'texas', raw: {} } };
  const room = (src) => UI.html(I.build({ firms: [], recs: [] }, { firms: packed.firms, awards: packed.awards, sources: { aus: Object.assign({ name: 'City of Austin City Council', client: 'City of Austin', court: 'City Council', srcs: ['austin-active'], site: 'austintexas.legistar.com', page: 'https://austintexas.legistar.com/Legislation.aspx' }, src) } }).forItem(it, {}), { agency: it.agency });
  const o = { route: 'austin', name: OR.ROUTES.austin.name, page: OR.ROUTES.austin.page, outcome: true, stale: false, readAt: '2026-12-23T08:00:00Z', through: '2026-12-21', awards: 2, from: '2026-12-03', to: '2026-12-21' };
  const closed = room({ stale: true, blocked: true, readAt: '2026-12-06T07:29:30.341Z', other: o });
  assert.ok(/<p class="note ifrozen iother"><b>Newer records come from a second source\.<\/b> The site that usually holds these records has refused automated reading since Dec 6, 2026\. The 2 records since Dec 3, 2026 are read from <a href="https:\/\/www\.austintexas\.gov\/department\/city-council\/council-meetings"[^>]*>the council&#39;s meeting pages on austintexas\.gov<\/a>\.<\/p>/.test(closed), 'closed, second source read: says which source and since when');
  assert.ok(!/Not updated since/.test(closed), 'and no longer says the records are not updated');
  assert.ok(/Source: City of Austin City Council, last read Dec 6, 2026, and the council&#39;s meeting pages on austintexas\.gov, read weekly/.test(closed), 'the source line names both');
  assert.ok(/On the agenda \(amendment\)<\/a> <b>K Friese \+ Associates<\/b>/.test(closed) && /"On the agenda" marks an item read from the posted agenda/.test(closed), 'a record read before its outcome was posted says so');
  assert.ok(/href="https:\/\/austintexas\.legistar\.com\/LegislationDetail\.aspx\?ID=29436&amp;GUID=G"/.test(closed) && /href="u"/.test(closed), 'each record still links to its own page');
  const none = room({ stale: true, blocked: true, readAt: '2026-12-06T07:29:30.341Z', other: Object.assign({}, o, { awards: 0, from: null, to: null, lag: 'The city adds a meeting there a few weeks after it is held.' }) });
  assert.ok(/<b>A second source was checked: nothing newer there yet\.<\/b> The site that usually holds these records has refused automated reading since Dec 6, 2026\. BonRadar also reads <a [^>]*>[^<]+<\/a>, last on Dec 23, 2026\. The city adds a meeting there a few weeks after it is held\.<\/p>/.test(none), 'second source read and empty: says it was checked');
  const both = room({ stale: true, blocked: true, readAt: '2026-12-06T07:29:30.341Z', other: Object.assign({}, o, { stale: true, awards: 0 }) });
  assert.ok(/<b>Not updated since Dec 6, 2026\.<\/b>/.test(both) && /other public source \(the council&#39;s meeting pages on austintexas\.gov\) did not answer either/.test(both), 'neither source read: the warning stays, and says so');
  const quiet = room({ stale: false, readAt: '2026-12-23T08:00:00Z', other: o });
  assert.ok(/The site that usually holds these records has nothing newer\./.test(quiet) && /Source: City of Austin City Council, read weekly, and the council/.test(quiet), 'usual source read but quiet: the newer records are still attributed');
  assert.ok(!/ifrozen/.test(room({ stale: false, readAt: '2026-12-23T08:00:00Z' })), 'no second source in play: no note');
  console.log('second-source tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
