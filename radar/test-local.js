// Tests for local award history: Harris County Legistar items, Houston council agenda items, and the Intel room's use of them.
const assert = require('assert'), fs = require('fs'), path = require('path');
const LP = require('../scripts/local-awards-parse.js'), LB = require('../scripts/build-local-awards.js');
const I = require('./intel.js'), UI = require('./intel-ui.js');

// ---- Harris County
const m = (title, type, extra) => Object.assign({ MatterId: 1, MatterGuid: 'G', MatterTitle: title, MatterTypeName: type || 'Contract - Award', MatterStatusName: 'Passed', MatterRequester: 'County Engineer', MatterPassedDate: '2024-01-17T00:00:00' }, extra);
let r = LP.harrisMatter(m('Request for approval to execute an Agreement with Othon, Inc. for construction engineering and inspection services for the SH 225 project in the amount of $12,950,000 (Precinct 2). MWDBE Contracted Goal: 28%.'));
assert.deepStrictEqual([r.firms, r.kind, r.amount, r.fam, r.date, r.client], [['Othon, Inc'], 'award', 12950000, 'cei', '2024-01-17', 'Harris County']);
assert.ok(/LegislationDetail\.aspx\?ID=1&GUID=G/.test(r.url));
r = LP.harrisMatter(m('Request for approval to negotiate with Cobb, Fendley & Associates, Inc. for Professional Engineering Services for drainage improvements, Precinct 3.', 'Negotiation'));
assert.deepStrictEqual([r.firms, r.kind, r.fam], [['Cobb, Fendley & Associates, Inc'], 'selected', 'hh']);
r = LP.harrisMatter(m('Request for approval to execute an amendment with R.G. Miller Engineers, Inc. in the amount of $16,509.25 for Professional Engineering Services to provide improvements to Hufsmith-Kohrville Road, Precinct 4.', 'Contract - Amendment'));
assert.deepStrictEqual([r.firms, r.kind, r.fam], [['R.G. Miller Engineers, Inc'], 'amendment', 'design']);
assert.strictEqual(LP.harrisMatter(m('Request for approval to execute an Agreement with Acme Janitorial, LLC for janitorial services.')), null, 'not engineering');
assert.strictEqual(LP.harrisMatter(m('Transmittal of a project scheduled for advertisement for professional engineering services.', 'Transmittal')), null, 'advertisements are not awards');
assert.strictEqual(LP.harrisMatter(m('Request for approval to execute an Agreement with Othon, Inc. for engineering services.', 'Contract - Award', { MatterStatusName: 'Agenda Ready' })), null, 'not yet passed');
assert.deepStrictEqual(LP.splitFirms('Alpha Group, Inc., B Eng, LLC and C, L.P.').map(LP.cleanFirm), ['Alpha Group, Inc', 'B Eng, LLC', 'C, L.P']);
assert.deepStrictEqual(LP.splitFirms('Lockwood, Andrews & Newnam'), ['Lockwood, Andrews & Newnam'], 'no legal suffix: kept whole');

// ---- Houston
const agenda = '<div>31.</div><div>ORDINANCE appropriating $3,040,406.63 out of Dedicated Drainage and Street Renewal Capital Fund; approving and authorizing First Amendment to Professional Engineering Services Contract with <b>JACOBS ENGINEERING GROUP INC</b> for Market Square Area Paving and Drainage Projects; providing funding for CIP Cost Recovery - DISTRICT B</div><div>Ordinance Report</div>' +
  '<div>32. ORDINANCE appropriating $8,734,000.00 out of Parks Consolidated Construction Fund; approving and authorizing contract with TIMES CONSTRUCTION, INC to provide Construction Manager At Risk Services for a Park; providing funding for Construction, Inspection, Materials Testing</div><div>Ordinance Report</div>' +
  '<div>33. ORDINANCE approving and authorizing contract between City of Houston and NEEL - SCHAFFER, INC to provide Professional Engineering Services for Design of Water Storage Tanks</div><div>View Item Details</div>' +
  '<div>1. HPW – 20FAC2583 PES / Neel-Schaffer, Inc.</div><div>2. HPW – 20INF2552 Accept Work / Grava, LLC</div><div>3. HPW – 20INF2527 Amendment / Consor Engineers, LLC</div><div>4. HPW – 20INF2549 Additional Appropriation / Neel-Schaffer, Inc.</div>';
const h = LP.tidyHouston(LP.houstonAgenda(agenda, { date: '2026-10-14', url: 'https://houstontx.primegov.com/Portal/Meeting?compiledMeetingDocumentFileId=9', docId: 9 }));
const names = h.map((x) => x.firms.join('+') + ':' + x.kind);
assert.ok(names.includes('JACOBS ENGINEERING GROUP INC:amendment'));
assert.ok(names.includes('NEEL-SCHAFFER, INC:award'), 'spaced hyphen joined: ' + names);
assert.ok(names.includes('Neel-Schaffer, Inc:award') && names.includes('Neel-Schaffer, Inc:amendment'));
assert.ok(!names.some((n) => /TIMES|Grava/.test(n)), 'construction contracts and accepted work are not engineering awards');
assert.ok(!names.some((n) => /Consor/.test(n)), 'an amendment by short title is kept only for a firm that also holds an engineering contract');
assert.strictEqual(h.find((x) => /JACOBS/.test(x.firms[0])).fam, 'hh');

// ---- Intel room with local records
const local = LB.pack([
  { client: 'Harris County', dept: 'Flood Control', date: '2025-03-01', firms: ['Othon, Inc.'], kind: 'award', amount: 100000, fam: 'hh', title: 'Agreement with Othon, Inc. for drainage engineering', url: 'https://hc/1', id: 'hc:1' },
  { client: 'Harris County', dept: 'Flood Control', date: '2025-04-01', firms: ['OTHON, INC'], kind: 'amendment', amount: 5000, fam: 'hh', title: 'Amendment with Othon for channel', url: 'https://hc/2', id: 'hc:2' },
  { client: 'Harris County', dept: 'Flood Control', date: '2025-05-01', firms: ['Halff Associates, Inc.'], kind: 'award', amount: null, fam: 'hh', title: 'Agreement with Halff for detention', url: 'https://hc/3', id: 'hc:3' },
  { client: 'Harris County', dept: 'County Engineer', date: '2024-05-01', firms: ['BGE, Inc.'], kind: 'award', amount: 1, fam: 'design', title: 'Agreement with BGE for road', url: 'https://hc/4', id: 'hc:4' },
  { client: 'City of Houston', dept: null, date: '2026-01-01', firms: ['HDR ENGINEERING, INC'], kind: 'award', amount: 2, fam: 'water', title: 'Contract with HDR for water', url: 'https://hou/1', id: 'hou:1' }
]);
assert.strictEqual(local.firms.length, 4, 'Othon, Inc. and OTHON, INC are one firm');
const X = I.build({ firms: ['Othon, Inc.'], recs: [{ id: 'P', type: 'H&H', sc: 'Houston Service Center', teams: [{ r: 1, p: [0, 0], s: [] }], others: [] }] }, { firms: local.firms, awards: local.awards, sources: { hc: { name: 'Harris County Commissioners Court' } } });
const it = { title: 'Drainage study', agency: 'Harris County Flood Control District', type: 'drain', links: [], rec: { src: 'bonfire-harriscountytx', origin: 'texas', raw: {} } };
const out = X.forItem(it, {});
assert.deepStrictEqual(out.local.scope, ['Flood Control', 'drainage & flood']);
assert.deepStrictEqual(out.local.winners.map((w) => [w.firm, w.awards, w.amend, w.txdot]), [['Othon, Inc.', 1, 1, 1], ['Halff Associates, Inc.', 1, 0, 0]]);
const page = UI.html(out, { agency: it.agency });
assert.ok(/Who wins at Harris County/.test(page) && /Teaming evidence from TxDOT/.test(page) && /name the winner only/.test(page));
assert.ok(/https:\/\/hc\/3/.test(page), 'each approval links to its record');
const few = X.forItem(Object.assign({}, it, { agency: 'Harris County', type: 'road' }), {});
assert.ok(few.local.wide && few.local.n === 4, 'too few for the kind of work: all engineering approvals, and it says so');
assert.strictEqual(X.forItem(Object.assign({}, it, { agency: 'City of Dallas', rec: { src: 'bonfire-dallascityhall', origin: 'texas', raw: {} } }), {}).local, undefined, 'no local records for other clients');
assert.strictEqual(I.clientOf({ agency: 'City of Houston', rec: { src: 'beacon' } }).c, 'hou');

// ---- a source the last refresh could not read: the Intel room says so next to its records, and says since when
{
  const roomFor = (src) => UI.html(I.build({ firms: [], recs: [] }, { firms: local.firms, awards: local.awards, sources: { hc: Object.assign({ name: 'Harris County Commissioners Court', page: 'https://harriscountytx.legistar.com/Legislation.aspx' }, src) } }).forItem(it, {}), { agency: it.agency });
  const read = roomFor({ stale: false, readAt: '2026-12-14T16:21:41Z' });
  assert.ok(/Source: Harris County Commissioners Court, read weekly/.test(read) && !/Not updated|ifrozen/.test(read), 'a source that was read carries no warning');
  const refusedPage = roomFor({ stale: true, blocked: true, readAt: '2026-12-06T07:29:30.341Z' });
  assert.ok(/<p class="note ifrozen"><b>Not updated since Dec 6, 2026\.<\/b> The site that holds these records is refusing automated reading for now, so newer records are missing here\./.test(refusedPage), 'refused: says so, and since when');
  assert.ok(/href="https:\/\/harriscountytx\.legistar\.com\/Legislation\.aspx"[^>]*>See the newest at the source<\/a>/.test(refusedPage), 'and links to the source for the newest records');
  assert.ok(/Source: Harris County Commissioners Court, last read Dec 6, 2026/.test(refusedPage) && !/read weekly/.test(refusedPage), 'the source line no longer claims a weekly read');
  assert.ok(refusedPage.indexOf('ifrozen') < refusedPage.indexOf('istats'), 'the warning sits above the numbers it qualifies');
  const down = roomFor({ stale: true });
  assert.ok(/<b>Not updated at the last refresh\.<\/b> The site that holds these records did not answer at the last refresh/.test(down) && /not read at the last refresh/.test(down), 'down, last good read unknown: no date is invented');
  // the reader: how far back the next good read reaches, so a long closure loses nothing
  const now = Date.parse('2027-02-01T12:00:00Z');
  assert.strictEqual(LB.MODIFIED_DAYS, 45);
  assert.strictEqual(LB.sinceFor({ stale: false, readAt: '2027-01-25T12:00:00Z' }, now), '2026-12-18', 'read last week: the usual 45 days');
  assert.strictEqual(LB.sinceFor(undefined, now), '2026-12-18', 'no earlier entry: the usual 45 days');
  assert.strictEqual(LB.sinceFor({ stale: true, readAt: '2027-01-18T12:00:00Z' }, now), '2026-12-18', 'missed one run: the usual window still covers it');
  assert.strictEqual(LB.sinceFor({ stale: true, readAt: '2026-12-06T07:29:30.341Z' }, now), '2026-12-04', 'closed for eight weeks: back to two days before the last good read');
  assert.strictEqual(LB.sinceFor({ stale: true }, now), null, 'missed runs and no record of the last good read: read everything again');
  assert.strictEqual(LB.lastRead(true, { readAt: 'old' }, 'prev', 'now'), 'now');
  assert.strictEqual(LB.lastRead(false, { stale: true, readAt: '2026-12-06T07:29:30.341Z' }, '2026-12-14T16:21:41Z', 'now'), '2026-12-06T07:29:30.341Z', 'a missed run keeps the day of the last good read');
  assert.strictEqual(LB.lastRead(false, { stale: false }, '2026-12-14T16:21:41Z', 'now'), '2026-12-14T16:21:41Z', 'first miss: the previous file was the last good read');
  assert.strictEqual(LB.lastRead(false, { stale: true }, '2026-12-14T16:21:41Z', 'now'), null, 'unknown stays unknown');
  assert.ok(LB.refused('HTTP 403 https://webapi.legistar.com/v1/x/matters') && LB.refused('HTTP 401 x') && !LB.refused('HTTP 500 x') && !LB.refused('fetch failed') && !LB.refused(undefined));
}

// ---- committed snapshot: every record belongs to a listed source, names known firms, and has a link
const snap = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'local-awards.json'), 'utf8'));
assert.ok(snap.sources.hc.awards >= 300 && snap.sources.hou.awards >= 50, 'Harris County and Houston have records');
Object.keys(snap.sources).forEach((c) => {
  const s = snap.sources[c];
  assert.ok(Date.parse(s.readAt) <= Date.parse(snap.generatedAt), c + ' says when it was last read');
  if (!s.stale) assert.ok(s.readAt === snap.generatedAt && !s.blocked, c + ' was read by the run that wrote the file');
});
snap.awards.forEach((a) => {
  const src = snap.sources[a.c];
  assert.ok(src && a.f.every((i) => snap.firms[i]) && (a.b || []).every((i) => snap.firms[i]), 'known client and firms: ' + a.c);
  assert.ok(a.f.length || (a.b && a.b.length), 'a record names at least one firm');
  assert.ok(/^https:\/\//.test(a.u || '') || (a.g && src.site && a.id), 'a link to the record: ' + a.c);
});
require('./test-awards.js');
require('./test-other.js');
console.log('local award tests passed');
