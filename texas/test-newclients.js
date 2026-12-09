// The clients added on 2026-12-09 from the list of clients still missing: two county Bonfire portals, three BidNet pages,
// eight IonWave sites (one shared by several agencies), the bid page of a city website (CivicPlus), and Bexar County's
// projected contracts list, a PDF read as text. Run: node texas/test-newclients.js
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const M = require('./model.js'), B = require('../scripts/build-opportunities.js'), PDF = require('../scripts/pdf-text.js');
const fx = (...p) => path.join(__dirname, 'test-fixtures', ...p);
const src = (id) => B.SOURCES.find((s) => s.id === id);

(async () => {
  // ---- portals the build already knows how to read
  [['parkercountytx', 'Parker County', 'Parker'], ['johnsoncountytx', 'Johnson County', 'Johnson']].forEach(([sub, agency, county]) => {
    const p = M.BONFIRE_PORTALS.find((x) => x.sub === sub);
    assert.ok(p && p.agency === agency && p.county === county && src('bonfire-' + sub), sub + ' is a Bonfire source');
    const r = M.bonfireRecord({ ProjectID: '9', ReferenceID: 'RFQ 2027-04', ProjectName: 'Engineering Services for Low Water Crossing Replacements', DateClose: '2027-01-20 14:00:00' }, p);
    assert.strictEqual(r.agency, agency); assert.ok(M.isConsultant(r)); assert.strictEqual(r.url, 'https://' + sub + '.bonfirehub.com/opportunities/9');
  });
  [['kaufmancounty', 'kaufmancounty', 'Kaufman County', 'Kaufman'], ['montgomerycounty', 'montgomery-county', 'Montgomery County', 'Montgomery'], ['brazosriver', 'brazosriverauthority', 'Brazos River Authority', null]].forEach(([id, slug, agency, county]) => {
    const a = M.BIDNET_AGENCIES.find((x) => x.id === id), s = src('bidnet-' + id);
    assert.ok(a && s && a.agency === agency && a.county === county, 'bidnet-' + id + ' is a source');
    assert.strictEqual(s.page, 'https://www.bidnetdirect.com/texas/' + slug);
  });
  const ids = B.SOURCES.map((s) => s.id);
  assert.strictEqual(new Set(ids).size, ids.length, 'source ids are unique');
  assert.ok(ids.indexOf('bidnet-brazosriver') < ids.indexOf('bidnet-tpg'), 'an agency page is read before the statewide board');

  // ---- IonWave: seven more sites of one agency each, and one site that several agencies share
  [['irving', 'cityofirving', 'City of Irving'], ['denton', 'dentontx', 'City of Denton'], ['elliscounty', 'elliscounty', 'Ellis County'], ['flowermound', 'flower-mound', 'Town of Flower Mound'], ['grapevine', 'gpvine', 'City of Grapevine'], ['prosper', 'prospertx', 'Town of Prosper'], ['utrwd', 'utrwd', 'Upper Trinity Regional Water District']].forEach(([id, host, agency]) => {
    const w = M.IONWAVE_SITES.find((x) => x.id === id);
    assert.ok(w && w.agency === agency && w.county && !w.shared, id);
    assert.strictEqual(w.origin, 'https://' + host + '.ionwave.net');
    assert.strictEqual(src('ionwave-' + id).page, w.origin + M.IONWAVE_LIST_PATH);
  });
  const bv = M.IONWAVE_SITES.find((x) => x.id === 'brazosvalley');
  assert.ok(bv && bv.shared && bv.origin === 'https://brazosbid.ionwave.net');
  assert.ok(/San Jacinto River Authority/.test(src('ionwave-brazosvalley').name) && /robots\.txt/.test(src('ionwave-brazosvalley').name));
  const grid = (rows) => '<html><head><title>Current Bid Opportunities</title></head><body><table id="ctl00_mainContent_rgBidList_ctl00"><thead><tr><th>&nbsp;</th><th>Bid Number</th><th>Bid Title</th><th>Bid Type</th><th>Organization</th><th>Bid Issue Date</th><th>Bid Close Date/Time</th></tr></thead><tbody>' +
    rows.map((r, i) => '<tr class="rgRow" id="ctl00_mainContent_rgBidList_ctl00__' + i + '"><td></td>' + r.map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table><script>var x={"clientKeyValues":{' + rows.map((r, i) => '"' + i + '":{"BidID":"' + (700 + i) + '"}').join(',') + '}};</script></body></html>';
  const shared = M.parseIonWave(grid([
    ['RFQ 27-0012', 'Engineering Services for Lake Conroe Dam Spillway Assessment', 'RFQ', 'San Jacinto River Authority', '12/01/2026', '01/12/2027 02:00:00 PM (CT)'],
    ['RFQ 27-041', 'Professional Engineering Services, Drainage Master Plan', 'RFQ', 'City of College Station', '12/02/2026', '01/15/2027 02:00:00 PM (CT)'],
    ['RFP 27-9', 'On-Call Surveying Services', 'RFP', 'Some Other District', '12/02/2026', '01/20/2027 02:00:00 PM (CT)'],
    ['ITB 27-050', 'Water Line Replacement', 'ITB', 'City of Bryan', '12/02/2026', '01/09/2027 02:00:00 PM (CT)']
  ]), bv, 'ionwave-brazosvalley');
  assert.strictEqual(shared.listed, 4); assert.strictEqual(shared.length, 3, 'the invitation to bid is left out');
  assert.deepStrictEqual(shared.map((r) => r.agency), ['San Jacinto River Authority', 'City of College Station', 'Some Other District'], 'each row is its own agency\'s');
  assert.deepStrictEqual(shared.map((r) => r.county), ['Montgomery', 'Brazos', null]);
  assert.strictEqual(shared[0].id, 'ionwave:brazosvalley:700'); assert.strictEqual(shared[0].url, 'https://brazosbid.ionwave.net/PublicDetail.aspx?bidID=700&SourceType=1');
  // a site of one agency keeps that agency whatever the Organization column says
  const irving = M.parseIonWave(grid([['RFQ 2027-015', 'Stormwater Master Plan Update', 'RFQ', 'Capital Improvement Program', '12/01/2026', '01/12/2027 02:00:00 PM (CT)']]), M.IONWAVE_SITES.find((x) => x.id === 'irving'));
  assert.strictEqual(irving[0].agency, 'City of Irving'); assert.strictEqual(irving[0].county, 'Dallas'); assert.strictEqual(irving[0].dept, 'Capital Improvement Program');

  // ---- the bid page of a city website (CivicPlus)
  const mans = M.CIVIC_SITES.find((x) => x.id === 'mansfield'), celina = M.CIVIC_SITES.find((x) => x.id === 'celina');
  assert.ok(mans && celina && mans.county === 'Tarrant' && celina.county === 'Collin');
  assert.strictEqual(src('civic-mansfield').page, 'https://www.mansfieldtexas.gov/Bids.aspx');
  assert.strictEqual(src('civic-celina').page, 'https://www.celina-tx.gov/Bids.aspx');
  const page = fs.readFileSync(fx('civic', 'bid-postings-shape.html.txt'), 'utf8');
  let cv = M.parseCivicBids(page, mans, 'civic-mansfield');
  assert.strictEqual(cv.listed, 4); assert.strictEqual(cv.open, 3, 'the awarded request is not open'); assert.strictEqual(cv.length, 1, 'cottages and an inlet repair are construction');
  assert.strictEqual(cv[0].id, 'civic:mansfield:211'); assert.strictEqual(cv[0].agency, 'City of Mansfield'); assert.strictEqual(cv[0].county, 'Tarrant');
  assert.strictEqual(cv[0].title, 'RFQ - Professional Engineering Services for the Walnut Creek Drainage Study');
  assert.strictEqual(cv[0].solNum, '2027-20-01-04'); assert.strictEqual(cv[0].date, '2027-01-14'); assert.strictEqual(cv[0].solType, 'Request for qualifications');
  assert.strictEqual(cv[0].url, 'https://www.mansfieldtexas.gov/Bids.aspx?bidID=211');
  assert.strictEqual(M.aeStatus(cv[0], '2026-12-08'), 'open'); assert.strictEqual(M.aeStatus(cv[0], '2027-01-15'), 'past');
  assert.ok(cv[0].kw.indexOf('drainage') >= 0);
  // the same bids with no row markers, the number after the title, labels and values side by side
  const flat = '<html><body><h1>Bid Postings</h1><p>Show Me Open Bids Sorted By Category</p><table>' +
    '<tr><td><a href="/Bids.aspx?bidID=31"><img src="x.png" alt=""></a><a href="/Bids.aspx?bidID=31">Request for Qualifications: Floodplain Study of Doe Branch</a><br>Bid Number: RFQ 2027-03</td><td>Status: Open<br>Closes: 02/03/2027 3:00 PM</td></tr>' +
    '<tr><td><a href="/Bids.aspx?bidID=32">Mowing of Rights of Way</a><br>Bid Number: 2027-04</td><td>Status: Open<br>Closes: 01/05/2027 3:00 PM</td></tr>' +
    '<tr><td><a href="/Bids.aspx?bidID=33">RFQ Engineering Design of the Downtown Water Line</a><br>Bid Number: RFQ 2027-05</td><td>Status: Open<br>Closes: Open Until Contracted</td></tr></table></body></html>';
  cv = M.parseCivicBids(flat, celina);
  assert.strictEqual(cv.listed, 3); assert.strictEqual(cv.length, 2);
  assert.strictEqual(cv[0].title, 'Request for Qualifications: Floodplain Study of Doe Branch'); assert.strictEqual(cv[0].solNum, 'RFQ 2027-03'); assert.strictEqual(cv[0].date, '2027-02-03');
  assert.strictEqual(cv[0].agency, 'City of Celina'); assert.strictEqual(cv[0].src, 'civic-celina'); assert.strictEqual(cv[0].url, 'https://www.celina-tx.gov/Bids.aspx?bidID=31');
  assert.strictEqual(cv[1].solNum, 'RFQ 2027-05'); assert.strictEqual(cv[1].date, null, 'no closing date is not borrowed from the next row');
  // a page with no bids is an empty list; a page that is something else is not a list at all
  const none = M.parseCivicBids('<html><body><h1>Bid Postings</h1><label>Show Me</label><label>Sorted By</label><p>There are no open bid postings at this time.</p><a href="/Bids.aspx">Bid Postings</a></body></html>', celina);
  assert.ok(none && none.length === 0 && none.listed === 0);
  assert.strictEqual(M.parseCivicBids('<html><body><h1>Sign In</h1><form><input name="user"></form></body></html>', celina), null);
  assert.strictEqual(M.parseCivicBids('<html><head><title>Just a moment...</title></head><body><script src="https://challenges.cloudflare.com/x.js"></script></body></html>', celina), null);
  // the source: one request, the bid page and nothing else
  let asked = [];
  const reader = (answer) => async (url, opts) => { asked.push(url); return answer; };
  let res = await B.civicBoard(mans, reader({ status: 200, text: page }));
  assert.deepStrictEqual(asked, ['https://www.mansfieldtexas.gov/Bids.aspx']);
  assert.strictEqual(res.fetched, 4); assert.strictEqual(res.recs.length, 1); assert.ok(/4 listed, 3 open, 1 is A\/E consultant work/.test(res.note));
  res = await B.civicBoard(celina, reader({ status: 403, text: '<html><head><title>Just a moment...</title></head></html>' }));
  assert.strictEqual(res.status, 'blocked by site'); assert.ok(/HTTP 403/.test(res.note) && /does not try to get around it/.test(res.note));
  res = await B.civicBoard(celina, reader({ status: 200, text: '<html><head><title>Just a moment...</title></head><body><script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script></body></html>' }));
  assert.strictEqual(res.status, 'blocked by site'); assert.ok(/verification page/.test(res.note));
  await assert.rejects(() => B.civicBoard(mans, reader({ status: 500, text: 'oops' })), /HTTP 500/);
  await assert.rejects(() => B.civicBoard(mans, reader({ status: 200, text: '<html><head><title>Home</title></head><body>Welcome</body></html>' })), /was not the list of bid postings\. Page title "Home"/);

  // ---- a PDF read as text
  const shape = fs.readFileSync(fx('bexar', 'projected-contracts-shape.pdf'));
  const txt = PDF.pdfText(shape);
  assert.strictEqual(txt.pages.length, 1);
  // the first six lines are the county's own, as the first real read printed them in the run log (2026-12-09)
  assert.deepStrictEqual(txt.lines.slice(0, 6), ['BEXAR COUNTY', 'Transportation/Flood Control/Alamo RMA', 'Projected Contracts List', 'November 2026', 'Professional Engineering Services', 'Project\tAdvertise Date']);
  assert.ok(txt.lines.indexOf('4\tCrownwood Subdivision Phase II\t95%\t$8.5M\t1Q 2027') > 0, 'a table row keeps its cells apart');
  assert.ok(txt.lines.indexOf('Construction Engineering & Inspection Services for Grosenbacher Road North (Bexar County)\t4Q 2027') > 0, 'words are not glued or split');
  // a file made by hand: a standard font with no widths and no character map, the page and font kept in an object stream,
  // every text operator, and a second stream packed as ASCII85 over Flate
  const hand = (() => {
    const c1 = 'BT /F1 14 Tf 72 720 Td (Bexar County) Tj 0 -18 TD (Projected Contracts List) Tj T* (November 2026) Tj ET\n' +
      'q 1 0 0 1 0 -20 cm BT /F1 12 Tf 1 0 0 1 72 660 Tm (Professional Engineering Services) Tj ET Q\n';
    const c2 = 'BT /F1 10 Tf 14 TL 1 0 0 1 84 620 Tm [(\\177 Water) 20 (shed Master Plan Up) -15 (date) -700 (\\(Flood) -278 (Control\\))] TJ\n' +
      '(\\177 Culvert Hydraulic Study <ok>) \' 0 0 (\\177 On\\055Call Drainage Engineering) " /F1 10 Tf <4F6E6C696E652062696464696E673A207777772E6578616D706C652E6F7267> \' ET\n' +
      'BI /W 1 /H 1 /BPC 8 /CS /G ID \xff EI\n';
    const inner = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 /Resources << /Font << /F1 5 0 R >> >> >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents [4 0 R 7 0 R] >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
    let off = 0; const head = [1, 2, 3, 5].map((n, i) => { const h = n + ' ' + off; off += inner[i].length + 1; return h; }).join(' ') + ' ';
    const a85 = (buf) => { let out = ''; for (let i = 0; i < buf.length; i += 4) { const n = Math.min(4, buf.length - i); let v = 0; for (let k = 0; k < 4; k++) v = v * 256 + (k < n ? buf[i + k] : 0); let g = ''; for (let k = 0; k < 5; k++) { g = String.fromCharCode(33 + (v % 85)) + g; v = Math.floor(v / 85); } out += g.slice(0, n + 1); } return out + '~>'; };
    const s1 = zlib.deflateSync(Buffer.from(c1, 'latin1')), s2 = Buffer.from(a85(zlib.deflateSync(Buffer.from(c2, 'latin1'))), 'latin1'), s6 = zlib.deflateSync(Buffer.from(head + inner.join('\n'), 'latin1'));
    return Buffer.concat([
      Buffer.from('%PDF-1.5\n%\xe2\xe3\xcf\xd3\n4 0 obj\n<< /Length ' + s1.length + ' /Filter /FlateDecode >>\nstream\n', 'latin1'), s1, Buffer.from('\nendstream\nendobj\n', 'latin1'),
      Buffer.from('7 0 obj\n<< /Length 8 0 R /Filter [ /ASCII85Decode /FlateDecode ] >>\nstream\r\n', 'latin1'), s2, Buffer.from('\r\nendstream\nendobj\n8 0 obj\n' + s2.length + '\nendobj\n', 'latin1'),
      Buffer.from('6 0 obj\n<< /Type /ObjStm /N 4 /First ' + head.length + ' /Length ' + s6.length + ' /Filter /FlateDecode >>\nstream\n', 'latin1'), s6, Buffer.from('\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1')
    ]);
  })();
  const ht = PDF.pdfText(hand);
  assert.deepStrictEqual(ht.lines, ['Bexar County', 'Projected Contracts List', 'November 2026', 'Professional Engineering Services', '• Watershed Master Plan Update (Flood Control)', '• Culvert Hydraulic Study <ok>', '• On-Call Drainage Engineering', 'Online bidding: www.example.org']);
  // what it does not read, said plainly
  assert.throws(() => PDF.pdfText(Buffer.from('<html><body>Just a moment...</body></html>')), /not a PDF file/);
  assert.throws(() => PDF.pdfText(Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n')), /no text this reader can read/);
  assert.throws(() => PDF.pdfText(Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\ntrailer\n<< /Root 1 0 R /Encrypt 9 0 R >>\n')), /encrypted/);
  const cm = PDF.parseToUnicode('2 beginbfchar <0003> <0020> <0024> <0041> endbfchar 2 beginbfrange <0025> <0027> <0042> <0030> <0031> [<0066 0069> <2022>] endbfrange');
  assert.strictEqual(cm.bytes, 2); assert.strictEqual(cm.map[0x24], 'A'); assert.strictEqual(cm.map[0x27], 'D'); assert.strictEqual(cm.map[0x30], 'fi'); assert.strictEqual(cm.map[0x31], '•');

  // ---- Bexar County's list: the contracts under "Professional Engineering Services", and nothing else
  // The Advertise Date column decides what a row is. Read on Dec 8, 2026: "Nov-26" has passed, "Due 12-11-2026" is out,
  // "4Q 2027" is a plan.
  const bx = M.parseBexarPcl(txt.lines, null, '2026-12-08');
  assert.strictEqual(bx.edition, 'November 2026'); assert.strictEqual(bx.section, true); assert.strictEqual(bx.listed, 3); assert.strictEqual(bx.length, 3);
  assert.deepStrictEqual(bx.map((r) => r.title), ['West & East Bexar County Subregional Planning Studies', 'Arterial Expansion Projects', 'Construction Engineering & Inspection Services for Grosenbacher Road North']);
  assert.deepStrictEqual(bx.map((r) => r.agency), ['Alamo Area MPO', 'Alamo RMA', 'Bexar County']);
  bx.forEach((r) => {
    assert.strictEqual(r.src, 'bexar-pcl'); assert.strictEqual(r.county, 'Bexar');
    assert.ok(M.isConsultant(r), 'the county lists it as engineering services: ' + r.title);
    assert.strictEqual(r.url, M.BEXAR_PCL_URL); assert.ok(/November 2026/.test(r.stage));
    assert.ok(!/flood|drain|road|water/i.test(r.desc), 'our own words name no kind of work');
  });
  const [late, isOut, plan] = bx;
  assert.strictEqual(late.kind, 'procurement'); assert.strictEqual(late.date, null); assert.strictEqual(late.dateLabel, 'The advertise date on the county\'s list, November 2026, has passed');
  assert.ok(/may already be out/.test(late.desc)); assert.strictEqual(M.aeStatus(late, '2026-12-08'), 'forecast');
  assert.strictEqual(isOut.kind, 'solicitation'); assert.strictEqual(isOut.status, 'Open'); assert.strictEqual(isOut.date, '2026-12-11'); assert.strictEqual(isOut.dateLabel, 'Due date (as Bexar County\'s list states it)');
  assert.ok(!/projected|forecast/i.test(isOut.stage + ' ' + isOut.status), 'a request that is out is not worded as a plan');
  assert.strictEqual(M.aeStatus(isOut, '2026-12-08'), 'open', 'a due date on the list is an open request');
  assert.strictEqual(M.aeStatus(isOut, '2026-12-11'), 'open', 'open through its due day'); assert.strictEqual(M.aeStatus(isOut, '2026-12-12'), 'past', 'and closed after it');
  assert.strictEqual(plan.kind, 'procurement'); assert.strictEqual(plan.date, '2027-12-01', 'a quarter is kept by its last month'); assert.strictEqual(plan.dateText, '4th Quarter 2027');
  assert.strictEqual(plan.dateLabel, 'Est. advertise quarter (Bexar County, tentative)'); assert.strictEqual(M.aeStatus(plan, '2026-12-08'), 'forecast', 'a projected contract is never an open request');
  assert.deepStrictEqual(bx.map((r) => r.extra[2][1]), ['Nov-26', 'Due 12-11-2026', '4Q 2027'], 'the cell as the county wrote it stays on the record');
  // the same list read in November: the month has not passed, so the first row is a plan for that month
  const nov = M.parseBexarPcl(txt.lines, null, '2026-11-10');
  assert.strictEqual(nov[0].date, '2026-11-01'); assert.strictEqual(nov[0].dateText, null); assert.strictEqual(nov[0].dateLabel, 'Est. advertise month (Bexar County, tentative)');
  // the date cell on its own
  assert.deepStrictEqual(M.bexarWhen('Nov-26'), { date: '2026-11-01', text: 'November 2026' });
  assert.deepStrictEqual(M.bexarWhen('Due 12-11-2026'), { due: '2026-12-11', text: 'Due 12-11-2026' });
  assert.deepStrictEqual(M.bexarWhen('Due: 1/5/27'), { due: '2027-01-05', text: 'Due: 1/5/27' });
  assert.deepStrictEqual(M.bexarWhen('4Q 2027'), { date: '2027-12-01', text: '4th Quarter 2027', quarter: true });
  assert.deepStrictEqual(M.bexarWhen('Q1 2028'), { date: '2028-03-01', text: '1st Quarter 2028', quarter: true });
  assert.deepStrictEqual(M.bexarWhen('March 2027'), { date: '2027-03-01', text: 'March 2027' });
  assert.strictEqual(M.bexarWhen('Nov 26'), null, 'a month and a bare number could be a day: not read as a year');
  assert.strictEqual(M.bexarWhen('Due 13-40-2026'), null); assert.strictEqual(M.bexarWhen('TBD'), null); assert.strictEqual(M.bexarWhen(''), null);
  assert.ok(!bx.some((r) => /Crownwood|Talley|Cagnon/.test(r.title)), 'construction projects are left out');
  // the same list as plain lines: bullets, a title on two lines, a stated quarter, a construction row mixed in, the same job twice
  const by = M.parseBexarPcl(['BEXAR COUNTY PUBLIC WORKS', 'Projected Contracts List', 'December 2026', 'Professional Services:', 'Project\tAdvertise Date',
    '• Cibolo Creek Watershed Master Plan (Flood', 'Control)', '1. Drainage Criteria Manual Update\t2Q 2027\t$1,200,000', 'Talley Road Phase III\tIntermediate/ROW\t$17.1M\t1Q 2028',
    '- Cibolo Creek Watershed Master Plan (Flood Control)', 'For more information call (210) 555-0100', 'Low Water Crossing Study (not a row: it is after the contacts)'], null, '2026-12-08');
  assert.strictEqual(by.edition, 'December 2026'); assert.strictEqual(by.listed, 3); assert.strictEqual(by.length, 2, 'the repeated job is one record');
  assert.strictEqual(by[0].title, 'Cibolo Creek Watershed Master Plan'); assert.ok(/for Flood Control/.test(by[0].desc)); assert.strictEqual(by[0].agency, 'Bexar County');
  assert.strictEqual(by[1].title, 'Drainage Criteria Manual Update'); assert.strictEqual(by[1].date, '2027-06-01'); assert.strictEqual(by[1].dateText, '2nd Quarter 2027'); assert.strictEqual(by[1].cost, 1200000);
  assert.strictEqual(by[1].dateLabel, 'Est. advertise quarter (Bexar County, tentative)');
  assert.strictEqual(by[0].date, null); assert.strictEqual(by[0].dateLabel, 'Advertise date not stated', 'a row with no date cell is a plan with no date');
  // a month with no engineering part is an empty list; another document is not the list
  const empty = M.parseBexarPcl(['Bexar County', 'Projected Contracts List', 'January 2027', 'Precinct\tProject', '4\tCrownwood Subdivision Phase II\t95%\t$8.5M\t1Q 2027']);
  assert.ok(empty && empty.length === 0 && empty.section === false);
  assert.strictEqual(M.parseBexarPcl(['Bexar County', 'Commissioners Court Agenda', 'December 2026']), null);
  assert.strictEqual(M.quarterIso('3Q 2028'), '2028-07-01'); assert.strictEqual(M.quarterIso('Q4 2027'), '2027-10-01'); assert.strictEqual(M.quarterIso('TBD'), null);
  // the source: one request for the file
  asked = [];
  const file = (answer) => async (url) => { asked.push(url); if (answer instanceof Error) throw answer; return answer; };
  res = await B.bexarPcl(file(shape), '2026-12-08');
  assert.deepStrictEqual(asked, [M.BEXAR_PCL_URL]);
  assert.strictEqual(res.fetched, 3); assert.strictEqual(res.recs.length, 3);
  assert.ok(/November 2026: 3 contracts are listed under Professional Engineering Services: 1 with a due date \(open now\), 1 with an advertise month or quarter \(coming up\), 1 whose advertise date has passed/.test(res.note), res.note);
  res = await B.bexarPcl(file(Object.assign(new Error('HTTP 403'), { status: 403 })));
  assert.strictEqual(res.status, 'blocked by site');
  res = await B.bexarPcl(file(Buffer.from('<html><head><title>Just a moment...</title></head><body><script src="https://challenges.cloudflare.com/x.js"></script></body></html>')));
  assert.strictEqual(res.status, 'blocked by site');
  await assert.rejects(() => B.bexarPcl(file(Buffer.from('<html><body>Page not found</body></html>'))), /did not come back as a PDF/);
  await assert.rejects(() => B.bexarPcl(file(hand.subarray(0, 40))), /no pages found|no text/);
  res = await B.bexarPcl(file(hand));
  assert.strictEqual(res.recs.length, 3, 'the hand-made file is a list too'); assert.strictEqual(res.recs[0].title, 'Watershed Master Plan Update');
  assert.ok(src('bexar-pcl') && src('bexar-pcl').page === M.BEXAR_PCL_URL && /PDF/.test(src('bexar-pcl').name));

  process.stdout.write('new client source tests passed\n');
})().catch((e) => { console.error(e); process.exit(1); });
