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

// ---- shipped data: the lists are short and real
const comb = NRC.merge(JSON.parse(fs.readFileSync(path.join(ROOT, 'national/data/pse.json'))), JSON.parse(fs.readFileSync(path.join(ROOT, 'national/data/national.json'))), JSON.parse(fs.readFileSync(path.join(ROOT, 'national/data/roadway.json'))));
const txd = JSON.parse(fs.readFileSync(path.join(ROOT, 'texas/data/opportunities.json')));
const real = P.board(M.build(comb.records, txd.records, TODAY, txd.sources), TODAY);
real.now.forEach((it) => { assert.ok(it.due >= TODAY, 'open now is not past due ' + it.id); assert.ok(it.links.length, 'has a link ' + it.id); });
real.soon.forEach((it) => assert.ok(!/^srf-|txdot-pi/.test(it.rec.src), 'no loan lists or lettings ' + it.id));
assert.ok(real.now.length < 200 && real.soon.length < 400, 'lists stay short');
console.log('pursue tests passed (' + real.now.length + ' open now, ' + real.soon.length + ' coming up in the shipped data)');
