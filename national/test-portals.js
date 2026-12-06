// Bid portals of large agencies outside Texas: the list, the reader (with canned portal answers, no network) and the app's record.
// Run: node national/test-portals.js
'use strict';
const assert = require('assert');
const fs = require('fs'), path = require('path');
const SP = require('./portals.js');
const B = require('../scripts/build-opportunities.js');
const TX = require('../texas/model.js');
const M = require('../radar/model.js');
const P = require('../radar/pursue.js');

// ---- the list
assert.ok(SP.PORTALS.length >= 20, 'about twenty or more portals');
const ids = SP.PORTALS.map(SP.srcOf);
assert.strictEqual(new Set(ids).size, ids.length, 'each portal once');
SP.PORTALS.forEach((p) => {
  assert.ok(p.kind === 'bonfire' || p.kind === 'opengov', p.key + ' is on a system Radar reads');
  assert.ok(/^[a-z0-9-]+$/.test(p.key), p.key + ' key is a portal address part');
  assert.ok(/^[A-Z]{2}$/.test(p.state) && p.state !== 'TX', p.key + ' names a state outside Texas');
  assert.ok(p.agency && p.agency.length <= 45, p.key + ' has a short owner name');
  assert.ok(SP.pageOf(p).indexOf(p.key) > 0 && /^https:\/\//.test(SP.pageOf(p)), p.key + ' page link');
});
assert.strictEqual(new Set(SP.PORTALS.map((p) => p.agency)).size, SP.PORTALS.length, 'no two portals share an owner name (two Orange Counties are told apart)');
const texasIds = new Set(B.SOURCES.map((s) => s.id));
assert.ok(ids.every((id) => !texasIds.has(id)), 'no portal is also a Texas feed');
assert.deepStrictEqual(B.STATE_SOURCES.map((s) => s.id), ids, 'one feed per portal, same order');
assert.ok(B.STATE_SOURCES.every((s) => s.state && s.agency && s.name && s.page && typeof s.run === 'function'));
// Texas portals of the same systems are not repeated here
const txBonfire = new Set(TX.BONFIRE_PORTALS.map((p) => p.sub));
assert.ok(SP.PORTALS.every((p) => p.kind !== 'bonfire' || !txBonfire.has(p.key)), 'no Texas Bonfire portal in the other-states list');

// ---- the reader, with canned answers in place of the network
const realFetch = global.fetch;
B.HOST_GAP_MS['bonfirehub.com'] = 0;   // the polite gap between two calls to one host is not what is tested here
const reply = (status, body) => ({ ok: status >= 200 && status < 300, status: status, headers: { get: () => null }, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)), json: async () => body });
const bonfireBody = { success: 1, payload: { departments: { 7: { DepartmentName: 'Engineering' } }, projects: {
  a: { ProjectID: '9001', ReferenceID: '26-RFQ-014', ProjectName: 'RFQ - Professional Engineering Services for Stormwater Master Plan Update', DateClose: '2027-01-21 15:00:00', DepartmentID: 7 },
  b: { ProjectID: '9002', ReferenceID: '26-ITB-101', ProjectName: 'ITB - Sewer Lining Construction Contract 12', DateClose: '2027-01-12 15:00:00', DepartmentID: 7 },
  c: { ProjectID: '9003', ReferenceID: '26-RFP-033', ProjectName: 'RFP - Janitorial Services', DateClose: '2027-01-15 15:00:00' } } } };
const ogRows = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'texas', 'test-fixtures', 'wave3', 'opengov-sample.json'), 'utf8'));
const feed = (key) => B.STATE_SOURCES.find((s) => s.id === key);

(async () => {
  const asked = [];
  global.fetch = async (url, o) => {
    asked.push(String(url));
    if (/mwrd\.bonfirehub\.com\/PublicPortal\/getOpenPublicOpportunitiesSectionData$/.test(url)) return reply(200, bonfireBody);
    if (/glwater\.bonfirehub\.com/.test(url)) return reply(403, 'Forbidden');
    if (/api\.procurement\.opengov\.com\/api\/v1\/government\/phoenix\/project\/public$/.test(url)) return /"open"/.test(o.body) ? reply(200, ogRows) : reply(200, { count: 0, rows: [] });
    if (/government\/norfolk\//.test(url)) return reply(403, 'Forbidden');
    return reply(404, 'not found');
  };
  try {
    // Bonfire: every open row is read, only the consultant row is kept, and it carries the owner's state and city
    const bf = await feed('bonfire-mwrd').run();
    assert.strictEqual(bf.fetched, 3);
    assert.strictEqual(bf.recs.length, 1, 'construction and janitorial rows are not kept');
    const r = bf.recs[0];
    assert.strictEqual(r.id, 'bf:mwrd:9001'); assert.strictEqual(r.src, 'bonfire-mwrd'); assert.strictEqual(r.agency, 'MWRD of Greater Chicago');
    assert.strictEqual(r.state, 'IL'); assert.strictEqual(r.place, 'Chicago'); assert.strictEqual(r.county, null);
    assert.strictEqual(r.date, '2027-01-21'); assert.strictEqual(r.url, 'https://mwrd.bonfirehub.com/opportunities/9001');
    assert.ok(/3\); 1 is A\/E consultant work/.test(bf.note), bf.note);
    // a portal that refuses is reported as blocked, not as an error, and nothing is invented for it
    const blocked = await feed('bonfire-glwater').run();
    assert.strictEqual(blocked.status, 'blocked by site'); assert.ok(/Great Lakes Water Authority on Bonfire/.test(blocked.note));
    // OpenGov: same public list as the Texas portals, rows tagged with the owner's state
    const og = await feed('opengov-phoenix').run();
    assert.ok(og.recs.length >= 1, 'OpenGov consultant rows');
    assert.ok(og.recs.every((x) => x.state === 'AZ' && x.place === 'Phoenix' && x.agency === 'City of Phoenix' && x.src === 'opengov-phoenix' && /^opengov:phoenix:/.test(x.id) && TX.isConsultant(x)));
    assert.strictEqual((await feed('opengov-norfolk').run()).status, 'blocked by site');
    // a portal that is gone is an error for that portal only (the caller records it and moves on)
    await assert.rejects(() => feed('opengov-seattle').run(), /HTTP 404/);
    assert.ok(asked.every((u) => /bonfirehub\.com|opengov\.com/.test(u)), 'only the two portal systems are called');

    // ---- the app's record: the Texas shape with the owner's state, under "Other states"
    const today = '2026-12-06';
    const u = M.fromPortal(r, today);
    assert.strictEqual(u.id, 's:bf:mwrd:9001'); assert.strictEqual(u.origin, 'state'); assert.strictEqual(u.state, 'IL'); assert.strictEqual(u.place, 'Chicago');
    assert.strictEqual(u.stage, 'open'); assert.strictEqual(u.due, '2027-01-21'); assert.strictEqual(u.consult, true); assert.strictEqual(u.srcLabel, 'MWRD of Greater Chicago bid portal');
    assert.strictEqual(u.facts.state, 'IL');
    const txRow = TX.bonfireRecord({ ProjectID: '77', ReferenceID: 'RFQ 27-01', ProjectName: 'RFQ - Engineering Services for Drainage Improvements', DateClose: '2027-01-20 14:00:00' }, TX.BONFIRE_PORTALS[0]);
    const all = M.build([], [txRow], today, [], bf.recs.concat(og.recs));
    assert.strictEqual(all.filter((x) => x.origin === 'state').length, 1 + og.recs.length);
    const board = P.board(all, today);
    const it = board.now.find((x) => x.id === 's:bf:mwrd:9001');
    assert.ok(it, 'the portal row is on Open now');
    assert.strictEqual(it.agency, 'MWRD of Greater Chicago'); assert.strictEqual(it.place, 'Chicago, IL'); assert.strictEqual(it.type, 'drain');
    assert.strictEqual(P.inTexas(it), false);
    const parts = P.regions(board.now);
    assert.deepStrictEqual(parts.map((x) => x.id), ['tx', 'rest'], 'Texas first, other states after');
    assert.ok(parts[1].items.some((x) => x.id === it.id) && parts[0].items.every((x) => P.inTexas(x)));
    // the same title on the same day in two states, or on the portals of two agencies in one state, is two jobs
    const same = (id, agency, state) => Object.assign({}, r, { id: id, src: 'bonfire-x', agency: agency, state: state, title: 'RFQ - On-Call Professional Engineering Services', date: '2027-02-01' });
    const twins = P.board(M.build([], [], today, [], [same('bf:a:1', 'City of Tampa', 'FL'), same('bf:b:1', 'Hillsborough County', 'FL'), same('bf:c:1', 'City of Phoenix', 'AZ')]), today).now;
    assert.strictEqual(twins.length, 3, 'three agencies, three cards');
    // ...while a Texas bid repeated on a second Texas feed is still one card
    const txTwin = Object.assign({}, txRow, { id: 'bf:other:9', src: 'bidnet-tpg', agency: 'Texas Purchasing Group' });
    assert.strictEqual(P.board(M.build([], [txRow, txTwin], today, []), today).now.length, 1);
    // a past-due portal row is not on the board
    const old = Object.assign({}, r, { id: 'bf:mwrd:1', date: '2026-11-01' });
    assert.ok(!P.board(M.build([], [], today, [], [old]), today).now.length);
    // the build tolerates junk rows in the file
    assert.strictEqual(M.build([], [], today, [], [null, {}, { id: 'x' }]).length, 0);

    // ---- the files the app loads exist and have the expected shape (empty until the first refresh)
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'portals.json'), 'utf8'));
    assert.ok(Array.isArray(data.records) && Array.isArray(data.sources), 'portals.json shape');
    data.records.forEach((x) => assert.ok(x.id && x.title && x.agency && /^[A-Z]{2}$/.test(x.state || '') && x.state !== 'TX' && ids.indexOf(x.src) >= 0, 'portal row ' + x.id));
    const st = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'portals-status.json'), 'utf8'));
    assert.ok(st.group === 'states' && Array.isArray(st.sources) && st.counts, 'portals-status.json shape');
    console.log('portal tests passed (' + SP.PORTALS.length + ' portals, ' + data.records.length + ' rows on file)');
  } finally { global.fetch = realFetch; }
})().catch((e) => { console.error(e); process.exit(1); });
