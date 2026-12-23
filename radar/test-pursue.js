// Pursue lists: what counts as open now / coming up, duplicates merged, noise left out with a reason, work types,
// money labels (stated vs. 5-10% estimate, never from design-build), calendar file. Run: node radar/test-pursue.js
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const M = require('./model.js'), P = require('./pursue.js'), NRC = require('../national/combined.js');
const ROOT = path.resolve(__dirname, '..'), TODAY = '2026-12-04';

const nat = [
  { id: 'sam:a', src: 'sam', _ln: 'water', status: 'upcoming', noticeType: 'Presolicitation', naics: '541330', title: 'RFQ SF330 Drainage and Levee Design A-E IDIQ', agency: 'DEPT OF DEFENSE', state: 'LA', amt: { v: 2e7, kind: 'ceiling' }, dates: { responseDue: '2026-12-18' } },
  { id: 'sam:rent', src: 'sam', _ln: 'water', status: 'upcoming', noticeType: 'Combined Synopsis/Solicitation', naics: '531120', title: 'Facility Rental, Supplies and Technical Support Services', agency: 'HHS', dates: { responseDue: '2026-12-10' } },
  { id: 'sam:ss', src: 'sam', _ln: 'water', status: 'upcoming', noticeType: 'Sources Sought', naics: '541330', title: 'Stormwater Program Support', agency: 'DEPT OF DEFENSE', dates: { responseDue: '2026-12-20' } },
  { id: 'sam:old', src: 'sam', _ln: 'water', status: 'upcoming', naics: '541330', title: 'Bridge Design Services', agency: 'DOT', dates: { responseDue: '2026-11-20' } },
  { id: 'srf:1', src: 'srf-cw', _ln: 'water', status: 'upcoming', noticeType: 'planning list', title: 'Sewer Plant Phase 1', agency: 'Town', dates: { est: '2027-02-01' } },
  { id: 'cal:1', src: 'caltrans-lar', _ln: 'pse', stage: 'forecast', lens: 'fee', amt: { v: 2e7 }, title: 'A&E On-Call Roadway Design Support Services', agency: 'Caltrans', state: 'CA', dates: { est: '2027-01-15' } },
  { id: 'cal:old', src: 'caltrans-lar', _ln: 'pse', stage: 'forecast', title: 'A&E On-Call Hydraulics', agency: 'Caltrans', state: 'CA', dates: { est: '2026-09-01' } },
  { id: 'wsdot:1', src: 'wsdot-proj', _ln: 'pse', stage: 'forecast', lens: 'pipeline', projectCost: { v: 4e7 }, title: 'SR 99 Culvert Replacement Design', agency: 'WSDOT', state: 'WA', dates: { est: '2027-03-01' } },
  { id: 'db:1', src: 'pse-usaspending', _ln: 'pse', stage: 'forecast', lens: 'db', dbValue: { v: 3e8 }, title: 'Design-Build Interchange', agency: 'TxDOT', state: 'TX', dates: { est: '2027-04-01' } }
];
const tx = [
  { id: 'b:1', src: 'bonfire-dallas', kind: 'solicitation', svc: true, title: 'Request for Qualifications (RFQ) Pre-Qualified Architectural and Engineering Services', agency: 'City of Dallas', county: 'Dallas', date: '2026-12-04', dateLabel: 'Close date', url: 'https://dallas.example.gov/1', rel: 'direct', eng: ['engineering'] },
  { id: 'bn:1', src: 'bidnet-tpg', kind: 'solicitation', svc: true, title: 'Pre-Qualified Architectural and Engineering Services', agency: 'Texas Purchasing Group', date: '2026-12-04', dateLabel: 'Closing date', url: 'https://bidnet.example.com/1', rel: 'none', eng: ['engineering'] },
  { id: 'e:1', src: 'esbd', kind: 'solicitation', svc: true, title: 'TxDOT Aviation Division- Notice to Consultants', agency: 'Texas Department of Transportation', date: '2026-12-09', url: 'https://esbd.example.gov/1', rel: 'none', eng: ['engineering'] },
  { id: 'e:2', src: 'esbd', kind: 'solicitation', svc: true, title: 'TxDOT Aviation Division- Notice to Consultants', agency: 'Texas Department of Transportation', date: '2026-12-29', url: 'https://esbd.example.gov/2', rel: 'none', eng: ['engineering'] },
  { id: 'e:3', src: 'esbd', kind: 'solicitation', svc: false, title: 'Asphalt Paving Supplies', agency: 'Travis County', date: '2026-12-09', rel: 'none' },
  { id: 'pcl:1', src: 'txdot-pcl', kind: 'procurement', svc: true, title: 'Hydraulics / Hydrological · Hydraulics services for the Houston District', work: 'Hydraulics / Hydrological', agency: 'TxDOT', date: '2027-03-01', dateLabel: 'Est. advertisement wave (TxDOT)', cost: 5e6, costLabel: 'Est. max contract value (consultant, TxDOT)', rel: 'none', phase: 'procure' },
  { id: 'pi:1', src: 'txdot-pi', kind: 'project', phase: 'design', title: 'IH 45 Reconstruction', agency: 'TxDOT', date: '2028-06-28', cost: 2e9, rel: 'direct' },
  { id: 'cip:1', src: 'coh-cip', kind: 'project', phase: 'design', title: 'Neighborhood Drainage', agency: 'City of Houston', rel: 'direct' }
];
const all = M.build(nat, tx, TODAY, []);
const b = P.board(all, TODAY);
const ids = (l) => l.map((it) => it.id).sort();

// open now: only open consultant solicitations due today or later
assert.deepStrictEqual(ids(b.now), ['n:sam:a', 'n:sam:ss', 't:b:1', 't:e:1', 't:e:2'].sort(), 'open now');
// the same bid on two sites is one item, with both links, the agency's own page first
const dal = b.now.find((it) => it.id === 't:b:1');
assert.strictEqual(dal.copies, 2); assert.deepStrictEqual(dal.links.map((l) => l.url), ['https://dallas.example.gov/1', 'https://bidnet.example.com/1']);
// same title, different dates: separate jobs
assert.ok(b.now.find((it) => it.id === 't:e:1') && b.now.find((it) => it.id === 't:e:2'), 'one notice per airport stays separate');
// sorted soonest first
assert.deepStrictEqual(b.now.map((it) => it.days), b.now.map((it) => it.days).slice().sort((x, y) => x - y));
// sources sought is flagged, not dropped
assert.ok(b.now.find((it) => it.id === 'n:sam:ss').early);
// coming up: future forecasts only; no loan lists, no construction lettings, no past-month forecasts
assert.deepStrictEqual(ids(b.soon), ['n:cal:1', 'n:db:1', 'n:wsdot:1', 't:pcl:1'].sort(), 'coming up');
assert.strictEqual(b.hidden.loan, 1); assert.strictEqual(b.hidden.letting, 1); assert.strictEqual(b.hidden.oldForecast, 1);
assert.strictEqual(b.hidden.closed, 1); assert.strictEqual(b.hidden.dupes, 1); assert.ok(b.hidden.notConsult >= 2); assert.strictEqual(b.hidden.planning, 1);
assert.ok(P.hiddenText(b.hidden).some((t) => /EPA loan-list/.test(t)));
// work types
const typ = (id) => b.now.concat(b.soon).find((it) => it.id === id).type;
assert.strictEqual(typ('n:sam:a'), 'drain'); assert.strictEqual(typ('n:cal:1'), 'road'); assert.strictEqual(typ('t:pcl:1'), 'drain'); assert.strictEqual(typ('t:b:1'), 'civil');
assert.strictEqual(P.typeOf({ title: 'Construction Engineering Inspection (CEI) · CEI services for IH 69', raw: {} }).id, 'cei', 'CEI is not road design');
// money: stated, TxDOT consultant contract value, 5-10% estimate, nothing from design-build
const money = (id) => b.now.concat(b.soon).find((it) => it.id === id).money;
assert.strictEqual(money('n:sam:a').kind, 'stated');
assert.strictEqual(money('t:pcl:1').kind, 'stated'); assert.ok(/up to \$5\.0M/.test(money('t:pcl:1').short));
assert.strictEqual(money('n:wsdot:1').kind, 'estimate'); assert.ok(/\$2\.0M to \$4\.0M/.test(money('n:wsdot:1').long) && /Estimate/.test(money('n:wsdot:1').long));
assert.strictEqual(money('n:db:1').kind, 'db'); assert.strictEqual(money('n:db:1').short, ''); assert.ok(b.soon.find((it) => it.id === 'n:db:1').designBuild);
// buckets and months
assert.deepStrictEqual(P.buckets(b.now).map((x) => x.id), ['week', 'two', 'later']);
assert.strictEqual(P.months(b.soon)[0].label, 'January 2027');
// calendar file
const cal = P.ics(dal, '2026-12-04T15:00:00.000Z');
assert.ok(/DTSTART;VALUE=DATE:20261204/.test(cal) && /TRIGGER:-P3D/.test(cal) && /URL:https:\/\/dallas/.test(cal));

// ---- who is buying, and telling same-title notices apart
{
  const sol = (o) => Object.assign({ kind: 'solicitation', svc: true, rel: 'none', eng: ['engineering'] }, o);
  const tx2 = [
    // BidNet's Texas Purchasing Group list does not name the buyer
    sol({ id: 'bn:only', src: 'bidnet-tpg', title: 'Transportation Engineering On-Call Services', agency: 'Texas Purchasing Group', solType: 'Type not stated', work: 'Type not stated', date: '2026-12-08', url: 'https://bidnet.example.com/only' }),
    // the same bid on the state bulletin (number in front of the title) and on BidNet (no number): one item, with the real client
    sol({ id: 'es:cdbg', src: 'esbd', title: 'C2360-27-002- 2027 Texas Community Development Block Grant Fund Program-RFQ for Engineering/Architecture/Surveying Services', agency: 'Walker County', solNum: 'C2360-27-002', date: '2026-12-09', url: 'https://esbd.example.gov/cdbg' }),
    sol({ id: 'bn:cdbg', src: 'bidnet-tpg', title: '2027 Texas Community Development Block Grant Fund Program-RFQ for Engineering/Architecture/Surveying Services', agency: 'Texas Purchasing Group', date: '2026-12-09', url: 'https://bidnet.example.com/cdbg' }),
    sol({ id: 'es:ttu', src: 'esbd', title: 'RFQ 2027-1200 Design Professional Services', agency: 'Texas Tech University', solNum: '2027-1200', date: '2027-01-08', url: 'https://esbd.example.gov/ttu' }),
    sol({ id: 'bn:ttu', src: 'bidnet-tpg', title: 'Design Professional Services', agency: 'Texas Purchasing Group', date: '2027-01-08', url: 'https://bidnet.example.com/ttu' }),
    // two airports, one title, the same due date: the solicitation number keeps them apart
    sol({ id: 'es:gw', src: 'esbd', title: 'TxDOT Aviation Division- Notice to Consultants', agency: 'Texas Department of Transportation', solNum: 'RFQ2616GWEST00018', solType: 'Request for qualifications', date: '2027-01-14', url: 'https://esbd.example.gov/gw' }),
    sol({ id: 'es:el', src: 'esbd', title: 'TxDOT Aviation Division- Notice to Consultants', agency: 'Texas Department of Transportation', solNum: 'RFQ2623ESTLD00097', solType: 'Request for qualifications', date: '2027-01-14', url: 'https://esbd.example.gov/el' }),
    // a construction manager at risk is a contractor, whatever the feed's flag says
    sol({ id: 'bf:cmar', src: 'bonfire-mckinneytexas', title: 'Aquatics Center - Construction Manager at Risk', agency: 'City of McKinney', solNum: '27-26RFQ', date: '2026-12-20', url: 'https://mck.example.gov/1' })
  ];
  const nat2 = [{ id: 'sam:ship', src: 'sam', _ln: 'water', status: 'upcoming', naics: '541330', psc: 'C216', title: 'IDIQ for Inland and Coastal Vessels Engineering Services, Naval Architecture, and Marine Engineering', agency: 'DEPT OF DEFENSE', dates: { responseDue: '2026-12-18' } }];
  const b2 = P.board(M.build(nat2, tx2, TODAY, []), TODAY), get = (id) => b2.now.find((it) => it.ids.indexOf(id) >= 0);
  assert.strictEqual(b2.now.length, 5, 'CMAR and ship engineering are left out; two pairs are merged');
  assert.strictEqual(get('t:bn:only').agency, P.NO_CLIENT); assert.strictEqual(get('t:bn:only').clientUnknown, true);
  assert.strictEqual(get('t:bn:only').rec.agency, '', 'the portal name is not passed on as the client (letter, checklist, saved row)');
  assert.strictEqual(get('t:bn:only').detail, '', '"Type not stated" is not a description');
  const cdbg = get('t:bn:cdbg');
  assert.strictEqual(cdbg.id, 't:es:cdbg'); assert.strictEqual(cdbg.copies, 2); assert.strictEqual(cdbg.agency, 'Walker County'); assert.strictEqual(cdbg.clientUnknown, false); assert.strictEqual(cdbg.num, 'C2360-27-002');
  assert.strictEqual(get('t:bn:ttu').agency, 'Texas Tech University'); assert.strictEqual(get('t:bn:ttu').copies, 2);
  assert.notStrictEqual(get('t:es:gw'), get('t:es:el'), 'two solicitation numbers on one feed are two jobs');
  assert.ok(get('t:es:gw').twin && get('t:es:el').twin && !cdbg.twin, 'same-title notices are flagged so the list can show the number');
  assert.strictEqual(get('t:es:el').num, 'RFQ2623ESTLD00097');
  assert.ok(!get('t:bf:cmar') && !get('n:sam:ship'));
  assert.strictEqual(P.titleKey('C2360-27-002- 2027 Texas Community Development Block Grant'), P.titleKey('2027 Texas Community Development Block Grant'));
  assert.notStrictEqual(P.titleKey('2027 Traffic Study'), '', 'a short title keeps its year');
  // architecture with no engineering in the title is building work, and a jail is not a detention basin
  assert.strictEqual(P.typeOf({ title: 'Architectural Services for Potential Future County Jail Expansion', raw: {} }).id, 'bldg');
  assert.strictEqual(P.typeOf({ title: 'Juvenile Detention Center Needs Assessment', raw: {} }).id, 'civil');
  assert.strictEqual(P.typeOf({ title: 'Regional Detention Basin Design', raw: {} }).id, 'drain');
  assert.strictEqual(P.typeOf({ title: 'Professional Architectural and/or Engineering Services for Halls Aldine Westfield South Stormwater Detention Basin', raw: {} }).id, 'drain');
}

// ---- new since your last visit
{
  const H = 36e5, t0 = Date.UTC(2026, 11, 4, 14);
  // first visit ever: nothing is called new, and today's ids are remembered
  let v = P.visit(null, ['a', 'b'], t0);
  assert.strictEqual(v.since, null); assert.ok(v.known.a && v.known.b);
  assert.ok(!P.isNewItem({ ids: ['a'] }, v.known));
  // a reload a few minutes later, with a new listing: still the same visit, still compared with nothing earlier
  v = P.visit(v.state, ['a', 'b', 'c'], t0 + 0.2 * H);
  assert.ok(P.isNewItem({ ids: ['c'] }, v.known), 'a listing that appears during the first visit is new');
  // next morning: compared with what the lists held at the last look
  const day2 = P.visit({ at: t0, since: null, base: ['a', 'b'], cur: ['a', 'b'] }, ['a', 'b', 'c', 'd'], t0 + 20 * H);
  assert.strictEqual(day2.since, t0);
  assert.ok(P.isNewItem({ ids: ['c'] }, day2.known) && P.isNewItem({ ids: ['d'] }, day2.known) && !P.isNewItem({ ids: ['a'] }, day2.known));
  assert.ok(!P.isNewItem({ ids: ['zz', 'b'] }, day2.known), 'a bid that gained a second portal copy is not new');
  // reloading during that visit keeps the same badges
  const again = P.visit(day2.state, ['a', 'b', 'c', 'd', 'e'], t0 + 21 * H);
  assert.strictEqual(again.since, t0); assert.ok(P.isNewItem({ ids: ['c'] }, again.known) && P.isNewItem({ ids: ['e'] }, again.known));
  // after a break of more than VISIT_GAP_H hours, what was seen is no longer new
  const day3 = P.visit(again.state, ['a', 'c', 'd', 'e', 'f'], t0 + 21 * H + (P.VISIT_GAP_H + 1) * H);
  assert.ok(!P.isNewItem({ ids: ['c'] }, day3.known) && !P.isNewItem({ ids: ['e'] }, day3.known) && P.isNewItem({ ids: ['f'] }, day3.known));
  assert.strictEqual(day3.since, t0 + 21 * H);
  assert.ok(!P.isNewItem({ ids: ['a'] }, null), 'no saved visit: nothing is new');
  assert.deepStrictEqual(P.visit({ junk: 1 }, ['a'], t0).state.cur, ['a'], 'unreadable saved state starts over');
}

// ---- forecasts that state a quarter, or no date at all (other states' forecast lists)
{
  const natQ = [
    { id: 'la:1', src: 'la-dotd', _ln: 'pse', stage: 'forecast', title: 'IDIQ for Public Works Engineering', agency: 'Louisiana DOTD', state: 'LA', dates: { posted: '2026-06-26', estText: '4th Quarter 2026', estLabel: 'Projected advertisement quarter (DOTD)' } },
    { id: 'la:2', src: 'la-dotd', _ln: 'pse', stage: 'forecast', title: 'IDIQ for Flood Insurance Mapping Engineering', agency: 'Louisiana DOTD', state: 'LA', dates: { posted: '2026-01-08', estText: '1st Quarter 2027', estLabel: 'Projected advertisement quarter (DOTD)' } },
    { id: 'la:old', src: 'la-dotd', _ln: 'pse', stage: 'forecast', title: 'IDIQ for Bridge Design Engineering', agency: 'Louisiana DOTD', state: 'LA', dates: { posted: '2026-01-08', estText: '3rd Quarter 2026', estLabel: 'Projected advertisement quarter (DOTD)' } },
    { id: 'co:1', src: 'cdot-sched', _ln: 'pse', stage: 'forecast', title: 'R1 Bridge Replacement Design Support', agency: 'Colorado DOT', state: 'CO', dates: {} },
    { id: 'co:2', src: 'cdot-sched', _ln: 'pse', stage: 'forecast', title: 'R4 US 34 Roadway Design Services', agency: 'Colorado DOT', state: 'CO', dates: { posted: '2026-03-02' } }
  ];
  const txQ = [{ id: 'pcl:h', src: 'txdot-pcl', kind: 'procurement', phase: 'procure', rel: 'none', title: 'Discipline of Procurement · Description of Procurement (Location, project limits, type of work, unique services, etc.)', work: 'Discipline of Procurement', agency: 'TxDOT', stage: 'Projected A/E contract (Estimated Date of Advertisement)' }];
  const allQ = M.build(natQ, txQ, TODAY, []), bq = P.board(allQ, TODAY), get = (id) => bq.soon.find((it) => it.id === id);
  const q4 = get('n:la:1');
  assert.ok(q4, 'a forecast for the current quarter is listed, whatever day its row was posted');
  assert.strictEqual(q4.dateText, '4th Quarter 2026', 'the source\'s own words are kept'); assert.strictEqual(q4.date, '2026-12-01', 'sorted by the last month of the quarter'); assert.ok(!q4.undated);
  assert.strictEqual(get('n:la:2').date, '2027-03-01');
  assert.ok(!get('n:la:old'), 'a quarter that has fully passed is left out'); assert.strictEqual(bq.hidden.oldForecast, 1);
  assert.ok(get('n:co:1').undated && get('n:co:1').date === null && get('n:co:1').days === null, 'on a forecast list with no date: listed, with no date');
  assert.ok(get('n:co:2').undated, 'a posting date is not an expected date');
  assert.ok(!bq.soon.some((it) => /^Discipline of Procurement/.test(it.title)), 'a spreadsheet header row is not a forecast');
  assert.deepStrictEqual(bq.soon.map((it) => it.undated), [false, false, true, true], 'undated forecasts come last');
  assert.deepStrictEqual(P.months(bq.soon).map((g) => g.label), ['December 2026', 'March 2027', 'On a forecast list, no date given']);
  const back = P.revive(JSON.parse(JSON.stringify(P.snapshot(bq))), '2027-02-01');
  assert.deepStrictEqual(back.soon.map((it) => it.id).sort(), ['n:co:1', 'n:co:2', 'n:la:2'], 'the saved copy keeps undated forecasts and drops the passed quarter');
}
// ---- work types: a crossing is road work; a multi-discipline A/E contract is general engineering
{
  const t = (title, desc) => P.typeOf({ title: title, raw: { desc: desc || '' } }).id;
  assert.strictEqual(t('FY27-DDOT-IPMA-Southwest Freeway over Washington Channel (Bridge 1113 = Case Bridge)'), 'road');
  assert.strictEqual(t('Bridge & Structures, Dam Design and Investigation Studies AE'), 'drain', 'dam design stays water work');
  assert.strictEqual(t('Channel Drainage Improvements at the Street Bridge over Brays Bayou'), 'drain', 'drainage words still win');
  assert.strictEqual(t('RFQ SF330 - NOAA Eastern Region Architect and Engineering IDIQ', 'Design of facilities and buildings at several campuses'), 'civil');
  assert.strictEqual(t('Professional Engineering Services', 'Drainage study for the east side'), 'drain', 'a plain title is still typed by its description');
}

// ---- Texas first: the split keeps each part's order and leaves empty parts out
{
  const items = [{ id: '1', origin: 'national', rec: { state: 'DC' } }, { id: '2', origin: 'texas', rec: {} }, { id: '3', origin: 'national', rec: { state: 'TX' } }, { id: '4', origin: 'national', rec: { state: 'LA' } }];
  const g = P.regions(items);
  assert.deepStrictEqual(g.map((x) => [x.id, x.items.map((it) => it.id).join('')]), [['tx', '23'], ['rest', '14']], 'Texas first, order kept; a federal job in Texas counts as Texas');
  assert.deepStrictEqual(P.regions([items[0]]).map((x) => x.id), ['rest'], 'no empty Texas part');
  assert.deepStrictEqual(P.regions([]), []);
}

// ---- the saved copy of the lists: small, and read back honestly on a later day
{
  const snap = JSON.parse(JSON.stringify(P.snapshot(b, { gen: { texas: 'x' } })));
  assert.strictEqual(snap.gen.texas, 'x');
  assert.strictEqual(snap.now.length, b.now.length); assert.strictEqual(snap.soon.length, b.soon.length);
  const one = snap.now.find((it) => it.id === 't:b:1');
  assert.ok(one.rec.slim && !one.rec.raw && one.rec.title && one.rec.srcLabel, 'the full record is not kept, only what a saved pursuit needs');
  assert.deepStrictEqual(one.links.map((l) => l.url), dal.links.map((l) => l.url)); assert.strictEqual(one.copies, 2);
  assert.ok(JSON.stringify(snap).length < 2500 * (snap.now.length + snap.soon.length), 'a few KB per item at most');
  // same day: the same lists, in the same order
  const same = P.revive(snap, TODAY);
  assert.ok(same.saved && same.hidden === null);
  assert.deepStrictEqual(same.now.map((it) => it.id), b.now.map((it) => it.id)); assert.deepStrictEqual(same.soon.map((it) => it.id), b.soon.map((it) => it.id));
  assert.deepStrictEqual(same.now.map((it) => it.days), b.now.map((it) => it.days));
  // a later day: day counts move, and what is past due is gone
  const later = P.revive(JSON.parse(JSON.stringify(snap)), '2026-12-10');
  assert.ok(later.now.length < b.now.length && later.now.every((it) => it.due >= '2026-12-10'), 'past-due items are dropped');
  const e2 = later.now.find((it) => it.id === 't:e:2'); assert.strictEqual(e2.days, 19, 'days are counted from the day it is read');
  // months later: forecasts for past months are gone too
  const far = P.revive(JSON.parse(JSON.stringify(snap)), '2027-02-10');
  assert.ok(far.soon.every((it) => it.announced || it.date.slice(0, 7) >= '2027-02') && far.soon.length < b.soon.length, 'old forecast months are dropped');
  // nothing usable: no board
  assert.strictEqual(P.revive(null, TODAY), null); assert.strictEqual(P.revive({ v: 99, now: [], soon: [] }, TODAY), null); assert.strictEqual(P.revive({ v: 1, now: 'x' }, TODAY), null);
  assert.deepStrictEqual(P.revive({ v: 1, now: [{ junk: 1 }, null], soon: [] }, TODAY).now, [], 'broken entries are skipped');
}

// ---- shipped data: the lists are short and real
// ---- a state agency's own forecast (TPWD) and the state's advance notices (ESBD pre-solicitations) are Coming up in Texas
{
  const TXM = require('../texas/model.js');
  const fc = TXM.parseTpwdForecast(fs.readFileSync(path.join(ROOT, 'texas/test-fixtures/forecast/tpwd-forecast.html'), 'utf8'));
  const notices = TXM.parseEsbdPreLines([
    { title: 'Statewide Professional Architectural and Engineering Services (RFQ, IDIQ)', solicitationId: 'Pre-2027Statewide-ProfessionalDesignServices', agencyNumber: '802', agencyName: 'Parks and Wildlife Department - 802', nigpCodes: '90607-Architect Services; 92500-Engineering Services, Professional' },
    { title: 'Request for Qualifications: Statewide Architectural and Engineering Professional Services', solicitationId: 'Pre-303-27-01', agencyNumber: '303', agencyName: 'Texas Facilities Commission - 303' },
    { title: 'Engineering Services for Dam Rehabilitation', solicitationId: 'Pre-802-27-77', agencyNumber: '802', agencyName: 'Parks and Wildlife Department - 802' }
  ], []);
  const DAY = '2026-12-08';
  const names = [{ id: 'tpwd-forecast', name: 'TPWD Design & Construction Solicitation Forecast (HTML table; A/E consultant rows only)' }, { id: 'esbd-pre', name: 'Texas SmartBuy ESBD pre-solicitation notices (advance notices from state agencies; professional A/E only)' }];
  const fb = P.board(M.build([], fc.concat(notices), DAY, names), DAY);
  assert.strictEqual(fb.now.length, 0, 'a forecast is never listed as open');
  const tp = fb.soon.find((it) => it.id === 't:tpwd-fc:2026-StatewideAEServices');
  assert.ok(tp, 'the TPWD statewide A/E contract is on Coming up');
  assert.strictEqual(tp.agency, 'Texas Parks and Wildlife Department'); assert.strictEqual(tp.origin, 'texas');
  assert.strictEqual(tp.date, '2027-03-01'); assert.strictEqual(tp.due, null, 'the expected month is not a deadline'); assert.strictEqual(tp.undated, false);
  assert.strictEqual(tp.type, 'civil'); assert.strictEqual(tp.core, true, 'a multi-discipline A/E contract is general engineering');
  assert.strictEqual(tp.money.kind, 'stated'); assert.strictEqual(tp.money.short, '$20.0M', 'the award TPWD states, with no "up to" and no fee estimate');
  assert.ok(/as TPWD states it/.test(tp.money.long));
  // the same job announced on the state board is the same card: the forecast keeps its month and its figure, and both pages are linked
  assert.strictEqual(tp.copies, 2);
  assert.deepStrictEqual(tp.links.map((l) => l.label), ['TPWD Design & Construction Solicitation Forecast', 'Texas SmartBuy ESBD pre-solicitation notices']);
  assert.strictEqual(fb.hidden.dupes, 1);
  // another agency's notice with the same words is another job; so is a different job from the same agency
  const tfc = fb.soon.find((it) => it.id === 't:esbd-pre:Pre-303-27-01'), dam = fb.soon.find((it) => it.id === 't:esbd-pre:Pre-802-27-77');
  assert.ok(tfc && tfc.copies === 1 && tfc.agency === 'Texas Facilities Commission');
  assert.ok(dam && dam.copies === 1);
  assert.ok(tfc.undated && dam.undated && tfc.date === null, 'a notice has no solicitation date: listed under "no date given"');
  assert.strictEqual(dam.type, 'drain');
  assert.strictEqual(fb.soon.length, 3);
  // a forecast month that has passed leaves the list, like every other forecast
  const later = P.board(M.build([], fc, '2027-04-02', names), '2027-04-02');
  assert.strictEqual(later.soon.length, 0); assert.strictEqual(later.hidden.oldForecast, 1);
  // TxDOT's wording is unchanged
  assert.ok(/as TxDOT states it/.test(money('t:pcl:1').long));
  // The notice as the state board really words it (first read, 2026-12-09): "design" for "architectural and engineering", and
  // "Parks & Wildlife Department" for the agency. It is the same job, so it is the same card.
  const realNotice = TXM.parseEsbdPreLines([
    { title: 'Notice of Intent to Procure Statewide IDIQ Professional Design Services', solicitationId: 'Pre-2027Statewide-ProfessionalDesignServices_R1', agencyNumber: '802', agencyName: 'Parks & Wildlife Department - 802', nigpCodes: '90607-Architect Services; 92500-Engineering Services, Professional' },
    { title: 'Notice of Intent to Procure Professional Design Services for Dam Repairs', solicitationId: 'Pre-802-27-78', agencyNumber: '802', agencyName: 'Parks & Wildlife Department - 802', nigpCodes: '92500-Engineering Services, Professional' }
  ], []);
  assert.strictEqual(realNotice.length, 2);
  const rb = P.board(M.build([], fc.concat(realNotice), DAY, names), DAY);
  const one = rb.soon.find((it) => it.id === 't:tpwd-fc:2026-StatewideAEServices');
  assert.ok(one && one.copies === 2, 'the forecast and the notice of intent are one card');
  assert.strictEqual(one.money.short, '$20.0M'); assert.strictEqual(one.date, '2027-03-01');
  assert.strictEqual(rb.soon.length, 2, 'a notice for another job of the same agency stays its own card');
  assert.ok(rb.soon.some((it) => it.id === 't:esbd-pre:Pre-802-27-78' && it.copies === 1));
}

// ---- North Texas agencies on BidNet, and stormwater under its other names
{
  const sol = (o) => Object.assign({ kind: 'solicitation', svc: true, rel: 'none', eng: [] }, o);
  const names = [{ id: 'bidnet-mesquite', name: 'City of Mesquite open solicitations (BidNet Direct public titles)' }, { id: 'bidnet-tpg', name: 'Texas Purchasing Group open solicitations (BidNet Direct public board)' }];
  const nt = [
    // the statewide board lists the bid without its buyer; the city's own BidNet page names it. One card, the city named, its page first.
    sol({ id: 'bidnet:444300000001', src: 'bidnet-tpg', title: 'RFQ Stormwater Master Plan Update', agency: 'Texas Purchasing Group', solType: 'Request for qualifications', date: '2027-01-12', url: 'https://www.bidnetdirect.com/public/supplier/solicitations/statewide/444300000001/abstract' }),
    sol({ id: 'bidnet:0000431111', src: 'bidnet-mesquite', title: 'RFQ Stormwater Master Plan Update', agency: 'City of Mesquite', county: 'Dallas', solType: 'Request for qualifications', date: '2027-01-12', url: 'https://www.bidnetdirect.com/texas/cityofmesquite/solicitations/RFQ-Stormwater-Master-Plan-Update/0000431111' }),
    sol({ id: 'bidnet:0000431112', src: 'bidnet-mesquite', title: 'RFQ Storm Sewer Condition Assessment', agency: 'City of Mesquite', solType: 'Request for qualifications', date: '2027-01-20', url: 'https://www.bidnetdirect.com/texas/cityofmesquite/solicitations/x/0000431112' }),
    sol({ id: 'bidnet:0000431113', src: 'bidnet-mesquite', title: 'RFQ MS4 Permit Compliance Support', agency: 'City of Mesquite', solType: 'Request for qualifications', date: '2027-01-21', url: 'https://www.bidnetdirect.com/texas/cityofmesquite/solicitations/x/0000431113' })
  ];
  const nb = P.board(M.build([], nt, '2026-12-08', names), '2026-12-08');
  assert.strictEqual(nb.now.length, 3);
  const plan = nb.now.find((it) => /Master Plan/.test(it.title));
  assert.strictEqual(plan.copies, 2); assert.strictEqual(plan.agency, 'City of Mesquite'); assert.strictEqual(plan.clientUnknown, false);
  assert.strictEqual(plan.id, 't:bidnet:0000431111', 'the page that names the city leads');
  assert.ok(/cityofmesquite/.test(plan.links[0].url) && plan.links.length === 2);
  // "storm sewer" and the stormwater permit (MS4) are drainage work, not water and wastewater or general engineering
  assert.deepStrictEqual(nb.now.map((it) => it.type), ['drain', 'drain', 'drain']);
  assert.strictEqual(P.typeOf({ title: 'Sanitary Sewer Evaluation Survey' }).id, 'water', 'a sanitary sewer is still water and wastewater');
  assert.strictEqual(P.typeOf({ title: 'SWPPP Inspections for Capital Projects' }).id, 'cei', 'inspection work stays inspection');
}

{
  // A city's IonWave list names the city. A row read from it shows as that city's open request and opens the bid's own page;
  // the statewide BidNet copy of the same bid, which hides its buyer, folds under it.
  const TXM = require('../texas/model.js');
  const garland = TXM.IONWAVE_SITES.find((x) => x.id === 'garland');
  const pageHtml = '<table><thead><tr><th>&nbsp;</th><th>Bid Number</th><th>Bid Title</th><th>Bid Type</th><th>Organization</th><th>Bid Issue Date</th><th>Bid Close Date/Time</th></tr></thead><tbody>' +
    '<tr class="rgRow" id="ctl00_mainContent_rgBidList_ctl00__0"><td></td><td>REQ00009001</td><td>Professional Engineering Services for the Stormwater Master Plan</td><td>RFQ</td><td>Purchasing</td><td>12/1/2026</td><td>1/12/2027 03:00:00 PM (CT)</td></tr>' +
    '</tbody></table><script>x({"clientKeyValues":{"0":{"BidID":"5001"}},"_controlToFocus":""})</script>';
  const rows = Array.from(TXM.parseIonWave(pageHtml, garland, 'ionwave-garland'));
  assert.strictEqual(rows.length, 1);
  rows.forEach((r) => Object.keys(r).forEach((k) => { if (r[k] === null || (Array.isArray(r[k]) && !r[k].length)) delete r[k]; }));   // as the refresh stores them
  const statewide = { id: 'bidnet:444300000009', src: 'bidnet-tpg', agency: 'Texas Purchasing Group', kind: 'solicitation', phase: 'procure', title: 'Professional Engineering Services for the Stormwater Master Plan',
    stage: 'Open solicitation (BidNet Direct public list)', status: 'Open', solType: 'Type not stated', svc: true, date: '2027-01-12', dateLabel: 'Closing date (BidNet)', rel: 'direct', kw: ['stormwater'], why: 'x',
    url: 'https://www.bidnetdirect.com/public/supplier/solicitations/statewide/444300000009/abstract' };
  const names = [{ id: 'ionwave-garland', name: 'City of Garland current bids' }, { id: 'bidnet-tpg', name: 'Texas Purchasing Group' }];
  const gb = P.board(M.build([], [statewide].concat(rows), '2026-12-09', names), '2026-12-09');
  assert.strictEqual(gb.now.length, 1, 'one card for the bid');
  const it = gb.now[0];
  assert.strictEqual(it.agency, 'City of Garland'); assert.strictEqual(it.clientUnknown, false); assert.strictEqual(it.copies, 2);
  assert.strictEqual(it.id, 't:ionwave:garland:5001', 'the city\'s own list leads');
  assert.strictEqual(it.links[0].url, 'https://garlandtx.ionwave.net/PublicDetail.aspx?bidID=5001&SourceType=1');
  assert.strictEqual(it.type, 'drain'); assert.strictEqual(it.due, '2027-01-12');
}

{
  // The clients added on 2026-12-09. A request on a city's own bid page is that city's open request. A contract on Bexar
  // County's projected list is coming up with no date. A row on a bid site shared by several agencies belongs to the agency
  // its row names.
  const TXM = require('../texas/model.js'), PDF = require('../scripts/pdf-text.js');
  const strip = (r) => { Object.keys(r).forEach((k) => { if (r[k] === null || (Array.isArray(r[k]) && !r[k].length)) delete r[k]; }); return r; };   // as the refresh stores them
  const civic = Array.from(TXM.parseCivicBids(fs.readFileSync(path.join(ROOT, 'texas/test-fixtures/civic/bid-postings-shape.html.txt'), 'utf8'), TXM.CIVIC_SITES.find((x) => x.id === 'mansfield'), 'civic-mansfield')).map(strip);
  const bexar = Array.from(TXM.parseBexarPcl(PDF.pdfText(fs.readFileSync(path.join(ROOT, 'texas/test-fixtures/bexar/projected-contracts-shape.pdf'))).lines, null, '2026-12-09')).map(strip);
  const shared = Array.from(TXM.parseIonWave('<table><thead><tr><th>Bid Number</th><th>Bid Title</th><th>Bid Type</th><th>Organization</th><th>Bid Close Date/Time</th></tr></thead><tbody>' +
    '<tr class="rgRow" id="g__0"><td>RFQ 27-0012</td><td>Engineering Services for Lake Conroe Dam Spillway Assessment</td><td>RFQ</td><td>San Jacinto River Authority</td><td>1/12/2027 02:00:00 PM (CT)</td></tr></tbody></table>',
    TXM.IONWAVE_SITES.find((x) => x.id === 'brazosvalley'), 'ionwave-brazosvalley')).map(strip);
  assert.strictEqual(civic.length, 1); assert.strictEqual(bexar.length, 3); assert.strictEqual(shared.length, 1);
  const names = [{ id: 'civic-mansfield', name: 'City of Mansfield bid postings (the bid page of the city website)' }, { id: 'bexar-pcl', name: 'Bexar County Public Works Projected Contracts List' }, { id: 'ionwave-brazosvalley', name: 'Brazos Valley e-Marketplace current bids' }];
  const nb = P.board(M.build([], civic.concat(bexar, shared), '2026-12-09', names), '2026-12-09');
  // Bexar County's list says what each contract is: one is out with a due date, one was to be advertised last month, one is
  // a plan for a quarter of next year.
  assert.deepStrictEqual(nb.now.map((x) => x.agency).sort(), ['Alamo RMA', 'City of Mansfield', 'San Jacinto River Authority']);
  const mf = nb.now.find((x) => x.agency === 'City of Mansfield');
  assert.strictEqual(mf.id, 't:civic:mansfield:211'); assert.strictEqual(mf.due, '2027-01-14'); assert.strictEqual(mf.type, 'drain'); assert.strictEqual(mf.clientUnknown, false);
  assert.strictEqual(mf.links[0].url, 'https://www.mansfieldtexas.gov/Bids.aspx?bidID=211');
  const rma = nb.now.find((x) => x.agency === 'Alamo RMA');
  assert.strictEqual(rma.title, 'Arterial Expansion Projects'); assert.strictEqual(rma.due, '2026-12-11'); assert.strictEqual(rma.days, 2); assert.strictEqual(rma.undated, false);
  assert.strictEqual(nb.now[0], rma, 'due in two days: first on Open now');
  assert.strictEqual(nb.soon.length, 2, 'the two that are not out yet');
  nb.soon.forEach((x) => { assert.strictEqual(x.due, null); assert.strictEqual(x.origin, 'texas'); });
  const cei = nb.soon.find((x) => x.agency === 'Bexar County'), mpo = nb.soon.find((x) => x.agency === 'Alamo Area MPO');
  assert.strictEqual(cei.undated, false); assert.strictEqual(cei.date, '2027-12-01'); assert.strictEqual(cei.dateText, '4th Quarter 2027', 'the card shows the quarter, as the county states it');
  assert.ok(/Subregional Planning Studies/.test(mpo.title)); assert.strictEqual(mpo.undated, true, 'its advertise month has passed: kept, with no date');
  assert.strictEqual(mpo.noDateWhy, 'The advertise date on the county\'s list, November 2026, has passed'); assert.strictEqual(cei.noDateWhy, '');
  assert.strictEqual(nb.soon[nb.soon.length - 1], mpo, 'no date: last on Coming up');
  // the list is the county's "transportation, flood control" list; that name must not make every row a drainage job
  assert.deepStrictEqual([rma.type, cei.type, mpo.type], ['civil', 'cei', 'civil'], 'the title decides the type, not the name of the list');
  // a week later the due date has passed: the request leaves Open now
  const later = P.board(M.build([], civic.concat(bexar, shared), '2026-12-16', names), '2026-12-16');
  assert.ok(!later.now.some((x) => x.agency === 'Alamo RMA') && !later.soon.some((x) => x.agency === 'Alamo RMA'));
}

const comb = NRC.merge(JSON.parse(fs.readFileSync(path.join(ROOT, 'national/data/pse.json'))), JSON.parse(fs.readFileSync(path.join(ROOT, 'national/data/national.json'))), JSON.parse(fs.readFileSync(path.join(ROOT, 'national/data/roadway.json'))));
const txd = JSON.parse(fs.readFileSync(path.join(ROOT, 'texas/data/opportunities.json')));
// ---- a federal notice filed under a product class is a purchase of goods, whatever its industry code says (2026-12-22:
// "F-16 Support Equipment", NAICS 541330 Engineering Services, product class 4920, stood on Open now as drainage work)
{
  const sam = (o) => Object.assign({ src: 'sam', _ln: 'water', status: 'upcoming', noticeType: 'Sources Sought', naics: '541330', agency: 'DEPT OF DEFENSE', dates: { responseDue: '2026-12-18' } }, o);
  const bb = P.board(M.build([
    sam({ id: 'sam:f16', psc: '4920', title: 'F-16 Support Equipment', desc: 'avionic, electrical, pneumatic, hydraulic and mechanical support equipment' }),
    sam({ id: 'sam:ae', psc: 'C219', title: 'A-E IDIQ 2027 RFI' }),
    sam({ id: 'sam:r', psc: 'R425', title: 'Colorado River Storage Project Water Resources Support' }),
    sam({ id: 'sam:nopsc', title: 'Stormwater Program Support' }),
    sam({ id: 'sam:odd', psc: '4920', title: 'Architect-Engineer Services for Hangar Repairs' })
  ], [], TODAY, []), TODAY);
  assert.deepStrictEqual(ids(bb.now), ['n:sam:ae', 'n:sam:nopsc', 'n:sam:odd', 'n:sam:r'], 'the product-class notice is left out, service classes stay');
  assert.strictEqual(bb.hidden.notConsult, 1);
}
// ---- work types read from the title: a TxDOT materials division contract is materials work, an energy assessment is building work
{
  const ty = (title) => P.typeOf({ title: title, raw: {} }).id;
  assert.strictEqual(ty('Contractor option for Item 6, Material and Test Division, Statewide'), 'geo');
  assert.strictEqual(ty('Materials Engineering, Materials and Tests Division, Statewide'), 'geo');
  assert.strictEqual(ty('Professional Engineering Services for Texas LoanSTAR Energy Assessment and Application Preparation'), 'bldg');
  assert.strictEqual(ty('Professional Engineering Services'), 'civil');
}
const real = P.board(M.build(comb.records, txd.records, TODAY, txd.sources), TODAY);
real.now.forEach((it) => { assert.ok(it.due >= TODAY, 'open now is not past due ' + it.id); assert.ok(it.links.length, 'has a link ' + it.id); });
real.soon.forEach((it) => assert.ok(!/^srf-|txdot-pi/.test(it.rec.src), 'no loan lists or lettings ' + it.id));
assert.ok(real.now.length < 200 && real.soon.length < 400, 'lists stay short');
console.log('pursue tests passed (' + real.now.length + ' open now, ' + real.soon.length + ' coming up in the shipped data)');
