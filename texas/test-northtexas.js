// North Texas agencies (their own pages on BidNet, a Bonfire portal, IonWave sites that are not read) and stormwater wording.
// Run: node texas/test-northtexas.js
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const M = require('./model.js'), B = require('../scripts/build-opportunities.js');
const fix = (f) => fs.readFileSync(path.join(__dirname, 'test-fixtures', 'wave2', f), 'utf8');
const src = (id) => B.SOURCES.find((s) => s.id === id);

// ---- an agency's own BidNet page: the same layout as the statewide board, with the agency named
['mesquite', 'rowlett', 'nctcog', 'richardson', 'coppell', 'rockwallcounty'].forEach((id) => {
  const a = M.BIDNET_AGENCIES.find((x) => x.id === id), s = src('bidnet-' + id);
  assert.ok(a && s, 'bidnet-' + id + ' is a source');
  assert.strictEqual(s.page, 'https://www.bidnetdirect.com/texas/' + a.slug);
  assert.strictEqual(s.agency, a.agency);
  assert.ok(!/texas purchasing group/i.test(s.agency));
});
// the two county pages read before keep their ids
assert.strictEqual(src('bidnet-travis').page, 'https://www.bidnetdirect.com/texas/traviscounty');
assert.strictEqual(src('bidnet-dallas').page, 'https://www.bidnetdirect.com/texas/dallas-county');
// agency pages come before the statewide board, so a bid listed on both keeps the record that names its buyer
const ids = B.SOURCES.map((s) => s.id);
M.BIDNET_AGENCIES.forEach((a) => assert.ok(ids.indexOf('bidnet-' + a.id) < ids.indexOf('bidnet-tpg'), a.id + ' is read before the statewide board'));
assert.strictEqual(new Set(ids).size, ids.length, 'source ids are unique');

const mesq = M.parseBidNet(fix('bidnet-sample.html'), 'City of Mesquite', 'https://www.bidnetdirect.com/texas/cityofmesquite', 'bidnet-mesquite');
assert.ok(mesq.length >= 1 && mesq.listed >= mesq.length);
mesq.forEach((r) => { assert.strictEqual(r.agency, 'City of Mesquite'); assert.strictEqual(r.county, 'Dallas'); assert.strictEqual(r.src, 'bidnet-mesquite'); assert.ok(M.isConsultant(r)); });
assert.strictEqual(M.parseBidNet(fix('bidnet-sample.html'), 'NCTCOG', 'https://www.bidnetdirect.com/texas/nctcog', 'bidnet-nctcog')[0].county, null, 'a regional agency has no single county');
assert.strictEqual(M.parseBidNet(fix('bidnet-sample.html'), 'Travis County', 'https://www.bidnetdirect.com/texas/traviscounty')[0].county, 'Travis');

// ---- Lewisville's Bonfire portal
const lew = M.BONFIRE_PORTALS.find((p) => p.sub === 'cityoflewisville');
assert.ok(lew && lew.county === 'Denton' && src('bonfire-cityoflewisville'));
const lr = M.bonfireRecord({ ProjectID: '7', ReferenceID: 'RFQ 27-03', ProjectName: 'Stormwater Master Plan Update', DateClose: '2027-01-15 20:00:00' }, lew);
assert.strictEqual(lr.agency, 'City of Lewisville'); assert.ok(M.isConsultant(lr)); assert.strictEqual(M.aeStatus(lr, '2026-12-08'), 'open');

// ---- IonWave city sites: listed so the app can say they are not read; the bid list is never requested
['plano', 'tarrant', 'elpaso', 'allen', 'lancaster', 'littleelm'].forEach((id) => {
  const w = M.IONWAVE_SITES.find((x) => x.id === id), s = src('ionwave-' + id);
  assert.ok(w && s, 'ionwave-' + id + ' is a source');
  assert.ok(/^https:\/\/[a-z]+\.ionwave\.net$/.test(w.origin), w.origin);
  assert.ok(/not read/.test(s.name) && /Not fetched/.test(s.type));
});
const buildJs = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'build-opportunities.js'), 'utf8');
assert.ok(!/SourcingEvents|PublicDetail\.aspx/.test(buildJs), 'IonWave bid pages are not requested');

// ---- stormwater under the names agencies use
const t = (title, extra) => Object.assign({ src: 'bidnet-tpg', agency: 'x', kind: 'solicitation', title: title, solType: M.solType(title).label }, extra || {});
[
  'Stormwater Master Plan', 'Storm Water Utility Fee Study', 'Storm Drain Master Plan Update', 'MS4 Permit Compliance Support',
  'Stormwater Management Program Update', 'Storm Sewer Condition Assessment', 'Drainage Criteria Manual Update', 'Watershed Study',
  'Flood Risk Modeling and Mapping', 'Stormwater Consulting Services', 'RFQ Storm Sewer Rehabilitation Design', 'RFQ Dam Safety Engineering',
  'RFQ - Regional Detention Basin', 'RFP Watershed Protection Plan', 'RFQ MS4 Program Support'
].forEach((x) => assert.ok(M.isConsultant(t(x)), 'consultant work: ' + x));
[
  'Storm Sewer Cleaning and CCTV Assessment',        // cleaning and televising pipes is contractor work
  'Stormwater Infrastructure Improvements',          // a construction project, no service named
  'ITB Storm Drain Improvements Phase 2', 'Storm Drain Inlet Repair', 'RFP Stormwater Pump Station Maintenance',
  'Annual Storm Debris Removal', 'Storm Shelter Construction', 'Storm Sewer Pipe Supplies',
  'RFP Juvenile Detention Center Food Services',     // "detention" alone is not drainage
  'RFP Inmate Detention Medical Services'
].forEach((x) => assert.ok(!M.isConsultant(t(x)), 'not consultant work: ' + x));
// a planned project or a funding row with these words is still not a request
assert.ok(!M.isConsultant({ src: 'coh-cip', kind: 'project', title: 'Stormwater Master Plan Implementation' }));
assert.ok(M.matchKeywords('MS4 Permit Compliance Support').indexOf('stormwater') >= 0);
assert.strictEqual(M.namesAService('Stormwater Management Plan'), 'core');
assert.strictEqual(M.namesAService('Storm Sewer Cleaning and CCTV Assessment'), '');

console.log('north texas source and stormwater wording tests passed');
