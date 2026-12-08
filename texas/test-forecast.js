// Forecasts from state agencies: the TPWD Design & Construction Solicitation Forecast, and the pre-solicitation notices of
// Texas SmartBuy (ESBD). Loaded by texas/test.js. No network: the TPWD table is the real page as served on 2026-12-08;
// the ESBD answers are modeled on the posted list's export, because the pre-solicitation board could not be read from here.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const M = require('./model.js');
const B = require('../scripts/build-opportunities.js');

const TODAY = '2026-12-08';
const fix = (name) => fs.readFileSync(path.join(__dirname, 'test-fixtures', 'forecast', name), 'utf8');

// ---- small readers
assert.strictEqual(M.monthIso('March 2027'), '2027-03-01');
assert.strictEqual(M.monthIso('Sept. 2026'), '2026-09-01');
assert.strictEqual(M.monthIso('TBD'), null, 'no month, no date');
assert.strictEqual(M.monthIso('Spring 2027'), null, 'a season is not a month');
assert.strictEqual(M.topDollar('$20,000,000'), 20000000);
assert.strictEqual(M.topDollar('$1,000,000 - $5,000,000'), 5000000, 'the upper end of a range');
assert.strictEqual(M.topDollar('$2.5 million'), 2500000);
assert.strictEqual(M.topDollar('TBD'), null);

// ---- TPWD forecast: six rows on the page, two not yet awarded or closed, one of them consultant work
const fc = M.parseTpwdForecast(fix('tpwd-forecast.html'));
assert.strictEqual(fc.listed, 6, 'every row of the table is seen');
assert.strictEqual(fc.upcoming, 2, 'Awarded and Closed rows are no longer a forecast');
assert.strictEqual(fc.length, 1, 'the job order contract is construction and stays out');
const ae = fc[0];
assert.strictEqual(ae.id, 'tpwd-fc:2026-StatewideAEServices');
assert.strictEqual(ae.title, 'Statewide Architectural and Engineering Professional Services');
assert.strictEqual(ae.agency, 'Texas Parks and Wildlife Department');
assert.strictEqual(ae.date, '2027-03-01');
assert.ok(/est/i.test(ae.dateLabel), 'the screens show a month, not March 1, when the label says estimate');
assert.strictEqual(ae.cost, 20000000);
assert.ok(/consultant/i.test(ae.costLabel), 'the $20M is the consultant contract itself, so no 5 to 10% fee is worked out from it');
assert.strictEqual(ae.solType, 'Request for qualifications');
assert.strictEqual(ae.status, 'Upcoming');
assert.strictEqual(ae.url, M.TPWD_FORECAST_PAGE);
assert.ok(ae.extra.some((e) => e[0] === 'Estimated performance period' && e[1] === '2-5 Years'));
assert.ok(M.isConsultant(ae));
assert.strictEqual(M.aeStatus(ae, TODAY), 'forecast');
assert.strictEqual(M.aeStatus(ae, '2027-06-01'), 'forecast', 'a forecast stays a forecast: the board, not this rule, drops past months');
// what the refresh test asks of every record
assert.ok(ae.id && ae.src && ae.agency && ae.title && ae.phase && ae.kind && /^https:\/\//.test(ae.url));
assert.ok(M.PHASES.some((p) => p.id === ae.phase));
assert.ok(M.FORECAST_SRC[ae.src] && ae.rel === 'none' && ae.why === '', 'a forecast list may keep a row with no drainage word');

// a site-specific design row keeps its site in the title; a construction row with the same wording does not come in
const row = (cells) => '<tr>' + cells.map((c) => '<td>' + c + '</td>').join('') + '</tr>';
const head = '<tr>' + ['Project Number', 'Site Name', 'Project Description', 'Estimated Range for Award', 'Delivery Method', 'Tentative Solicitation Schedule', 'Estimated Performance Period', 'Status'].map((h) => '<th>' + h + '</th>').join('') + '</tr>';
const more = M.parseTpwdForecast('<table>' + head +
  row(['1300001', 'Galveston Island SP', 'Shoreline Drainage and Erosion Study', '$400,000 - $750,000', 'RFQ', 'TBD', '365 days', 'Upcoming']) +
  row(['1300002', 'Galveston Island SP', 'Drainage Improvements', '$2,000,000', 'CSP', 'May 2027', '200 days', 'Upcoming']) +
  row(['1300003', 'Statewide', 'Statewide Engineering Services', '$5,000,000', 'RFQ', 'June 2027', '2 Years', 'Cancelled']) +
  row(['1300004', 'Austin HQ', 'Headquarters Building Repairs and Modernization', '$9,000,000', 'RFQ', 'July 2027', '2 Years', 'Upcoming']) +
  '</table>');
assert.strictEqual(more.listed, 4); assert.strictEqual(more.upcoming, 3);
assert.deepStrictEqual(more.map((r) => r.id), ['tpwd-fc:1300001'], 'design study in; sealed-proposal construction, a cancelled row and a contractor RFQ out');
assert.strictEqual(more[0].title, 'Shoreline Drainage and Erosion Study, Galveston Island SP');
assert.strictEqual(more[0].date, null, 'TBD is no date');
assert.strictEqual(more[0].cost, 750000); assert.ok(/upper end/i.test(more[0].costLabel));
assert.strictEqual(more[0].rel, 'direct'); assert.ok(more[0].why, 'a drainage word in the title is stated as the reason');
// a page without the table reads as nothing, so the refresh reports the feed instead of writing an empty list
assert.strictEqual(M.parseTpwdForecast('<html><body><p>Moved.</p><table><tr><th>Date</th><th>Event</th></tr><tr><td>1</td><td>2</td></tr></table></body></html>').listed, 0);

// ---- ESBD pre-solicitation notices
const AGENCIES = [{ agencyname: 'Texas Parks and Wildlife Department - 802', agencyId: '1' }, { agencyname: 'Texas Commission on Environmental Quality - 582', agencyId: '2' }];
// (a) the export, with the posted list's column names
const CSV = 'Name,Solicitation ID,Due Date,Due Time,Agency/Texas SmartBuy Member Number,Status,Posting Date,Created,Last Modified,NIGP Codes\n' +
  '"Statewide Professional Architectural and Engineering Services (RFQ, IDIQ)",Pre-2027Statewide-ProfessionalDesignServices,12/31/2026,2:00 PM,802,Posted,11/20/2026,11/19/2026 4:54 pm,11/20/2026 9:14 am,"90607-Architect Services, Professional;\n92500-Engineering Services, Professional;"\n' +
  '"Statewide General Construction Job Order Contracting Services (RFP, IDIQ)",Pre-2027Statewide-JobOrderContracting,12/31/2026,2:00 PM,802,Posted,11/20/2026,11/19/2026 4:50 pm,11/20/2026 9:10 am,"90900-Building Construction Services, New;"\n' +
  'Pre-Solicitation Notice: Engineering Services for Dam Safety Inspections,Pre-582-27-001,1/15/2027,3:00 PM,582,Posted,12/01/2026,12/01/2026 1:00 pm,12/01/2026 1:00 pm,"96200-Miscellaneous Services;"\n' +
  'Janitorial Services for Region 4,Pre-529-27-9,1/20/2027,3:00 PM,529,Posted,12/02/2026,12/02/2026 1:00 pm,12/02/2026 1:00 pm,"91039-Janitorial/Custodial Services;"\n';
const pre = M.parseEsbdPreCsv(CSV, AGENCIES);
assert.strictEqual(pre.listed, 4); assert.strictEqual(pre.pre, 4, 'every notice number starts with Pre-');
assert.deepStrictEqual(pre.map((r) => r.solNum), ['Pre-2027Statewide-ProfessionalDesignServices', 'Pre-582-27-001'], 'A/E notices kept; the job order contract and the janitorial notice are not');
const n0 = pre[0];
assert.strictEqual(n0.id, 'esbd-pre:Pre-2027Statewide-ProfessionalDesignServices');
assert.strictEqual(n0.agency, 'Texas Parks and Wildlife Department');
assert.strictEqual(n0.url, 'https://www.txsmartbuy.gov/esbd-presolicitations/Pre-2027Statewide-ProfessionalDesignServices');
assert.ok(!n0.date, 'a notice has no solicitation date');
assert.ok(n0.extra.some((e) => e[0] === 'Date on the notice (as listed)' && e[1] === '12/31/2026'), 'the notice\'s own date is kept as a fact, not shown as a deadline');
assert.strictEqual(n0.nigpAe, true);
assert.strictEqual(M.aeStatus(n0, TODAY), 'forecast');
assert.ok(n0.why, 'the reason it is listed is stated');
assert.strictEqual(pre[1].title, 'Engineering Services for Dam Safety Inspections', '"Pre-Solicitation Notice:" is dropped from the title');
assert.strictEqual(pre[1].agency, 'Texas Commission on Environmental Quality');
assert.ok(M.isConsultant(pre[1]), 'a notice whose title names the service counts, with or without an A/E purchase code');
// the posted list's export is not the pre-solicitation board: no number starts with Pre-
const posted = M.parseEsbdPreCsv(fs.readFileSync(path.join(__dirname, 'test-fixtures', 'wave1', 'esbd-sample.csv'), 'utf8'), []);
assert.strictEqual(posted.listed, 2); assert.strictEqual(posted.pre, 0);
assert.ok(M.isPreId('Pre-701-26-027') && !M.isPreId('PREQUAL-22') && !M.isPreId('HHS0017399v3'));

// (b) the list the board's page loads: fields are found by name, whatever their exact spelling
const LINES = [
  { internalid: '9001', title: 'Statewide Professional Architectural and Engineering Services (RFQ, IDIQ)', solicitationId: 'Pre-2027Statewide-ProfessionalDesignServices', agencyNumber: '802', statusName: 'Posted', postingDate: '11/20/2026', responseDate: '12/31/2026', nigpCodes: [{ code: '90607', name: 'Architect Services, Professional' }, { code: '92500', name: 'Engineering Services, Professional' }] },
  { internalid: '9002', title: 'Statewide General Construction Job Order Contracting Services (RFP, IDIQ)', solicitationId: 'Pre-2027Statewide-JobOrderContracting', agencyNumber: '802', statusName: 'Posted' }
];
const fromList = M.parseEsbdPreLines(LINES, AGENCIES);
assert.strictEqual(fromList.listed, 2); assert.strictEqual(fromList.pre, 2); assert.strictEqual(fromList.length, 1);
assert.strictEqual(fromList[0].agency, 'Texas Parks and Wildlife Department');
assert.ok(/90607-Architect Services/.test(fromList[0].desc) && fromList[0].nigpAe);
assert.ok(fromList.keys.indexOf('solicitationId') >= 0, 'the field names seen are kept for the source note');
const odd = M.parseEsbdPreLines([{ Solicitation_ID: 'Pre-1', Name: 'Request for Qualifications for Bridge Design Services', agency_name: 'Texas A&M Forest Service - 576', status: '1' }], []);
assert.strictEqual(odd.length, 1); assert.strictEqual(odd[0].agency, 'Texas A&M Forest Service'); assert.strictEqual(odd[0].status, 'Posted', 'status code 1 is Posted');
assert.deepStrictEqual(M.esbdLines({ lines: LINES, agencies: AGENCIES }), LINES);
assert.strictEqual(M.esbdLines({ agencies: AGENCIES }), null, 'the agency list alone is not a list of notices');
assert.strictEqual(M.parseEsbdPreLines([{ foo: 1 }], []).listed, 0);

// ---- the reader: the export first, then the page's own list; it says what it got when neither can be read
(async () => {
  const noWait = async () => {};
  const calls = [];
  const post = (answers) => async (body) => { calls.push(body); const a = answers(body); if (a instanceof Error) throw a; return a; };

  // the export answers with the board
  calls.length = 0;
  let r = await B.esbdPreRead(post(() => ({ csv: CSV, agencies: AGENCIES })), noWait);
  assert.strictEqual(calls.length, 1, 'one request is enough');
  assert.deepStrictEqual(calls[0], { isCSV: true, status: '1', urlRoot: 'esbd-presolicitations' });
  assert.strictEqual(r.fetched, 4); assert.strictEqual(r.recs.length, 2); assert.ok(/Export to CSV/.test(r.note));

  // the export ignores the board and answers with the posted list: it is not used, and the page's list is read instead
  calls.length = 0;
  const postedCsv = fs.readFileSync(path.join(__dirname, 'test-fixtures', 'wave1', 'esbd-sample.csv'), 'utf8');
  r = await B.esbdPreRead(post((b) => (b.isCSV ? { csv: postedCsv, agencies: [] } : { lines: b.page === 1 ? LINES : [], agencies: AGENCIES })), noWait);
  assert.strictEqual(calls.length, 2, 'the list ends on a short page');
  assert.deepStrictEqual(calls[1], { lines: [], page: 1, urlRoot: 'esbd-presolicitations', status: '1' });
  assert.strictEqual(r.fetched, 2); assert.strictEqual(r.recs.length, 1); assert.ok(/fields: internalid, title, solicitationId/.test(r.note));
  assert.ok(!r.recs.some((x) => /^esbd:/.test(x.id)), 'no posted solicitation is passed off as an advance notice');

  // several pages, and a service that repeats a page instead of ending
  calls.length = 0;
  const page = (n, from) => Array.from({ length: n }, (_, i) => ({ title: 'Engineering Services for Project ' + (from + i), solicitationId: 'Pre-' + (from + i), agencyNumber: '802' }));
  r = await B.esbdPreRead(post((b) => (b.isCSV ? new Error('HTTP 500') : { lines: b.page === 1 ? page(24, 0) : page(24, 24) })), noWait);
  assert.strictEqual(r.fetched, 48, 'two pages read, the repeated third one is not counted'); assert.strictEqual(r.recs.length, 48); assert.strictEqual(calls.length, 4);

  // an empty board is a good read with nothing on it
  r = await B.esbdPreRead(post((b) => (b.isCSV ? { csv: '' } : { lines: [], agencies: [] })), noWait);
  assert.strictEqual(r.fetched, 0); assert.strictEqual(r.recs.length, 0);

  // neither way readable: the error names what came back, so the first run on GitHub shows how to fix the reader
  const quiet = console.log; console.log = () => {};
  try {
    await assert.rejects(B.esbdPreRead(post((b) => (b.isCSV ? { message: 'nope' } : { rows: 'x', total: 3 })), noWait), /not readable.*CSV export: no csv \(fields: message\).*list: no rows \(fields: rows, total\)/);
    await assert.rejects(B.esbdPreRead(post((b) => (b.isCSV ? new Error('HTTP 403 for x') : { lines: [{ a: 1, b: 2 }] })), noWait), /CSV export: HTTP 403.*rows without a title and a number \(fields: a, b\)/);
    // the list answers with posted solicitations (the board was ignored there too): refused
    await assert.rejects(B.esbdPreRead(post((b) => (b.isCSV ? { csv: postedCsv } : { lines: [{ title: 'Engineering Services', solicitationId: 'STC-27-001' }] })), noWait), /list: 1 rows, 0 numbered "Pre-"/);
  } finally { console.log = quiet; }

  // the two feeds are on the refresh list, with what the app needs to name them
  const ids = B.SOURCES.map((s) => s.id);
  ['tpwd-forecast', 'esbd-pre'].forEach((id) => { const s = B.SOURCES.find((x) => x.id === id); assert.ok(s && s.name && s.page && s.type && typeof s.run === 'function', id); });
  assert.ok(ids.indexOf('esbd-pre') === ids.indexOf('esbd') + 1, 'the two Texas SmartBuy reads sit together');
  console.log('forecast feed tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
