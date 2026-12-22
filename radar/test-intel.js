// Tests for the Intel room: TxDOT selection-result parsing, the snapshot, the evidence logic and its markup.
const assert = require('assert'), fs = require('fs'), path = require('path');
const PP = require('../scripts/peps-parse.js'), BP = require('../scripts/build-peps.js');
const I = require('./intel.js'), UI = require('./intel-ui.js');

// ---- parser: PDF layout (pdftotext -layout)
const pdf = [
  '                                        Selection Results',
  '                                                             Selection Date:       10/24/2024',
  '                                                     Solicitation Close Date:      10/15/2024',
  ' RFP Number: 601CT0000006052                                    Legacy #           185RFP5026',
  ' Total Value of all Contracts: $100,000,000.00                    Wave                 2025-1',
  ' Process Type: Non Fed No Int HUB                                               Dallas Service Center',
  ' Number of Contracts: 2', ' Number of Responsive Firms:         5', ' Number of Responses Received:       6',
  'Contract Nbr: 0000000000000000000015364                                   Legacy # 185IDP5026',
  'Prime: ENTECH CIVIL ENGINEERS, INC.                                                                   1',
  'Sub: AIG TECHNICAL SERVICES, LLC                                          HUB         DBE',
  'Sub: HALFF ASSOCIATES, INC.',
  'Contract Nbr:                                                             Legacy # 185IDP5027',
  'Prime: VRX INC.                                   HUB    DBE            2',
  'Sub: WOOLPERT, INC.',
  'Short Listed Firms',
  ' Prime JACOBS ENGINEERING GROUP INC.                                                  3',
  'Responsive Firms',
  'Prime AGHA ENGINEERING LLC                                              HUB DBE   4',
  'Prime BOWMAN CONSULTING GROUP, LTD                                                5',
  '                Selection Results for RFP Number 601CT0000006052 | Page 1 of 2'
].join('\n');
const a = PP.parse(pdf);
assert.strictEqual(a.id, '601CT0000006052');
assert.strictEqual(a.selected, '2024-10-24'); assert.strictEqual(a.closed, '2024-10-15');
assert.strictEqual(a.total, 100000000); assert.strictEqual(a.responsive, 5); assert.strictEqual(a.received, 6); assert.strictEqual(a.contracts, 2);
assert.deepStrictEqual(a.teams.map((t) => [t.rank, t.prime.n, t.prime.hub, t.prime.dbe]), [[1, 'ENTECH CIVIL ENGINEERS, INC.', false, false], [2, 'VRX INC.', true, true]]);
assert.deepStrictEqual(a.teams[0].subs, [{ n: 'AIG TECHNICAL SERVICES, LLC', hub: true, dbe: true }, { n: 'HALFF ASSOCIATES, INC.', hub: false, dbe: false }]);
assert.deepStrictEqual(a.others.map((o) => [o.n, o.rank, o.short, o.hub]), [['JACOBS ENGINEERING GROUP INC.', 3, true, false], ['AGHA ENGINEERING LLC', 4, false, true], ['BOWMAN CONSULTING GROUP, LTD', 5, false, false]]);

// ---- parser: Word layout (docx text: one paragraph per line, table cells tab-separated)
const docx = ['Selection Results for RFP Number', '601CT0000006433', 'Selection Date: 04/24/2026', 'Solicitation Close Date: 04/08/2026', 'Total Value of all Contracts:  TO BE NEGOTIATED',
  'Number of Contracts: 1', 'Number of Responsive Firms: 3', 'Selected Firm Information', 'Contract Number: 0000000000000000000016445', 'Legacy Number: 886IDP5010',
  'Prime Firm Name: GEORGE BUTLER ASSOCIATES, INC.', 'Subproviders:', 'Consor North America, Inc.', '• ULTEIG ENGINEERS, INC.',
  'Short Listed Firms', 'Rank', '\tName', '\t2', '\tCOLLINS ENGINEERS, INCORPORATED', 'Responsive Firms', 'Rank Name', '    3       Marine Solutions, Inc.'].join('\n');
const b = PP.parse(docx);
assert.strictEqual(b.id, '601CT0000006433'); assert.strictEqual(b.total, null); assert.strictEqual(b.totalText, 'TO BE NEGOTIATED');
assert.deepStrictEqual(b.teams[0].subs.map((s) => s.n), ['Consor North America, Inc.', 'ULTEIG ENGINEERS, INC.']);
assert.deepStrictEqual(b.others.map((o) => [o.n, o.rank, o.short]), [['COLLINS ENGINEERS, INCORPORATED', 2, true], ['Marine Solutions, Inc.', 3, false]]);
assert.ok(PP.parse('Solicitation Cancellation Notification\nRFQ Number 601CT0000005219\nThis Solicitation has been cancelled.').cancelled);

// two names on one line are split only into names seen whole elsewhere
const m1 = { teams: [{ prime: { n: 'A ONE, INC.' }, subs: [{ n: 'GRM ENGINEERING, INC.' }, { n: 'HDR ENGINEERING, INC.' }] }], others: [] };
const m2 = { teams: [{ prime: { n: 'B TWO, LLC' }, subs: [{ n: 'GRM ENGINEERING, INC. HDR ENGINEERING, INC.' }, { n: 'GRM ENGINEERING, INC.' }, { n: 'HDR ENGINEERING, INC.' }, { n: 'HICKS & COMPANY ENVIRONMENTAL/ARCHEOLOGICAL CONSULTANTS' }] }], others: [] };
PP.splitMerged([m1, m2]);
assert.deepStrictEqual(m2.teams[0].subs.map((s) => s.n), ['GRM ENGINEERING, INC.', 'HDR ENGINEERING, INC.', 'GRM ENGINEERING, INC.', 'HDR ENGINEERING, INC.', 'HICKS & COMPANY ENVIRONMENTAL/ARCHEOLOGICAL CONSULTANTS']);

// ---- firm identity and display names
assert.strictEqual(BP.firmKey('CP&Y, INC. DBA STV INFRASTRUCTURE'), BP.firmKey('CP&Y, Inc.'));
assert.notStrictEqual(BP.firmKey('Consor North America, Inc.'), BP.firmKey('CONSOR ENGINEERS, LLC'), 'different legal entities stay apart');
assert.ok(BP.edit1('EDGE ENGINEEERING', 'EDGE ENGINEERING') && !BP.edit1('HALFF ASSOCIATES', 'HUITT ZOLLARS'));
assert.strictEqual(BP.nice('MCGRAY AND MCGRAY LAND SURVEYORS, INC.'), 'McGray and McGray Land Surveyors, Inc.');
assert.strictEqual(BP.nice('HDR ENGINEERING, INC.'), 'HDR Engineering, Inc.');
assert.strictEqual(BP.nice('Kimley-Horn and Associates, Inc.'), 'Kimley-Horn and Associates, Inc.', 'mixed case is kept as printed');

// ---- page table rows
const html = '<table><tr><th>Project ID</th><th>Closing Date</th><th>Fiscal Year</th><th>Wave</th><th>Work Type</th><th>Service Center</th></tr>' +
  '<tr><td><a href="/content/dam/docs/division/ppd/selected-consultants/fy2027/601CT0000006540.pdf">601CT0000006540</a></td><td>10/01/2026</td><td>2027</td><td>1</td><td>GEC</td><td>Houston Service Center</td></tr></table>';
const rows = BP.pageRows(html);
assert.deepStrictEqual(rows[0], { id: '601CT0000006540', closed: '2026-10-01', fy: '2027', wave: '1', type: 'GEC', sc: 'Houston Service Center', url: 'https://www.txdot.gov/content/dam/docs/division/ppd/selected-consultants/fy2027/601CT0000006540.pdf', cancelled: false });

// ---- evidence logic on a small packed snapshot
const firms = ['RS&H, Inc.', 'IDCUS Inc.', 'Othon, Inc.', 'Binkley & Barfield, Inc.', 'Halff Associates, Inc.', 'RODS Surveying, Inc.'];
const rec = (id, type, sc, teams, others) => ({ id, type, sc, fy: '2025', selected: '2025-01-0' + id.slice(-1), url: 'https://x/' + id, responsive: teams.length + others.length, teams, others });
const data = { firms, recs: [
  rec('P1', 'CEI', 'Houston Service Center', [{ r: 1, p: [0, 0], s: [[3, 0], [2, 3]] }], [[1, 0, 2, 1], [4, 0, 3, 0]]),
  rec('P2', 'CEI', 'Houston Service Center', [{ r: 1, p: [1, 0], s: [[3, 0], [5, 3]] }], [[0, 0, 2, 0]]),
  rec('P3', 'CEI', 'Houston Service Center', [{ r: 1, p: [0, 0], s: [[3, 0]] }], [[1, 0, 2, 0], [4, 0, 3, 0]]),
  rec('P4', 'H&H', 'Dallas Service Center', [{ r: 1, p: [4, 0], s: [[5, 3]] }], [])
] };
const X = I.build(data);
const item = (o) => Object.assign({ id: 'x', title: 'CEI services for the Houston District', agency: 'TxDOT', type: 'cei', links: [], rec: { src: 'txdot-pcl', origin: 'texas', raw: { work: 'Construction Engineering Inspection (CEI)', extra: [['Procuring PEPS service center', 'Houston'], ['Pre-solicitation meeting', 'not listed']] } } }, o);
const r = X.forItem(item(), { firmName: 'Halff Associates' });
assert.strictEqual(r.kind, 'txdot'); assert.strictEqual(r.n, 3); assert.strictEqual(r.scope.label, 'CEI at the Houston Service Center'); assert.ok(!r.scope.proxy);
assert.deepStrictEqual(r.bidders.slice(0, 2).map((x) => [x.firm, x.won, x.tries]), [['RS&H, Inc.', 2, 3], ['IDCUS Inc.', 1, 3]]);
assert.deepStrictEqual(r.subs[0], { i: 3, firm: 'Binkley & Barfield, Inc.', teams: 3, primes: ['RS&H, Inc.', 'IDCUS Inc.'], hub: false, dbe: false, role: null, alsoPrime: 0 });
assert.deepStrictEqual(r.you, { firm: 'Halff Associates, Inc.', tries: 2, won: 0, asSub: 0, inData: true });
assert.strictEqual(r.typical, 3);
assert.deepStrictEqual(r.contacts, [], '"not listed" is not a contact');
// a code with too few results at one service center widens to statewide and says so
const hh = X.forItem(item({ title: 'Hydraulics services for the Houston District', type: 'drain', rec: { src: 'txdot-pcl', raw: { work: 'Hydraulics / Hydrological', extra: [['Procuring PEPS service center', 'Houston']] } } }));
assert.strictEqual(hh.scope.code, 'H&H'); assert.strictEqual(hh.n, 1); assert.strictEqual(hh.scope.label, 'H&H statewide');
// another Texas client: TxDOT evidence is labeled as a proxy; out of state: nothing is filled in
const hou = X.forItem(item({ agency: 'City of Houston', title: 'Drainage improvements', type: 'cei', rec: { src: 'beacon', origin: 'texas', raw: {} } }));
assert.ok(hou.scope.proxy && hou.kind === 'txdot');
assert.ok(/No award records for City of Houston/.test(UI.html(hou, { agency: 'City of Houston' })));
const ny = X.forItem(item({ agency: 'NYC DEP', title: 'Sewer design', type: 'water', place: 'New York', rec: { src: 'nyc', origin: 'national', state: 'NY', raw: {} } }));
assert.strictEqual(ny.kind, 'none'); assert.ok(/Nothing is filled in/.test(UI.html(ny, { agency: 'NYC DEP' })));
// TxDOT Aviation is not a PEPS process
const av = X.forItem(item({ title: 'TxDOT Aviation Division- Notice to Consultants', rec: { src: 'esbd', origin: 'texas', raw: {} } }));
assert.strictEqual(av.kind, 'none'); assert.ok(/Aviation/.test(av.note));
// contacts come only from the notice
const sam = X.forItem(item({ agency: 'Dept of Defense', type: 'civil', place: 'Fort Worth, TX', rec: { src: 'sam', origin: 'national', state: 'TX', raw: { contacts: [{ role: 'Primary contact', name: 'Pat Lee', email: 'pat.lee@example.gov', phone: '555-0100' }] } } }));
assert.deepStrictEqual(sam.contacts, [{ role: 'Primary contact', name: 'Pat Lee', title: undefined, email: 'pat.lee@example.gov', phone: '555-0100' }]);
const h = UI.html(sam, {});
assert.ok(/mailto:pat\.lee@example\.gov/.test(h) && !/The notice names who to contact/.test(h));

// ---- markup: every firm named in the room is a firm from the data
const page = UI.html(r, { agency: 'TxDOT', noticeUrl: 'https://n' });
assert.ok(/Intel room/.test(page) && /Start here/.test(page) && /Likely competitors/.test(page) && /Teaming partners/.test(page) && /Client key contacts/.test(page));
assert.ok(/Your firm here:<\/b> tried 2, won 0/.test(page));
const shown = (page.match(/<b>([^<]+)<\/b>/g) || []).map((x) => x.replace(/<\/?b>/g, ''));
const known = firms.map(UI.short);
shown.filter((t) => /^[A-Z][\w&.,' -]+$/.test(t) && !/^(won|Your|Start|If|TxDOT|CEI|Based|Find contact)/.test(t) && !/\d/.test(t)).forEach((t) => assert.ok(known.includes(t), 'unknown firm in markup: ' + t));
assert.ok(!/<script/i.test(UI.html(X.forItem(item({ agency: '<script>x</script>', rec: { src: 'beacon', origin: 'texas', raw: {} } })), { agency: '<script>x</script>' })), 'names are escaped');

// ---- the committed snapshot
const snap = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'peps.json'), 'utf8'));
assert.ok(snap.recs.length >= 200 && snap.firms.length >= 400, 'snapshot has the TxDOT results');
snap.recs.forEach((x) => { (x.teams || []).forEach((t) => { assert.ok(snap.firms[t.p[0]]); t.s.forEach((s) => assert.ok(snap.firms[s[0]])); }); (x.others || []).forEach((o) => assert.ok(snap.firms[o[0]])); });
assert.ok(snap.counts.reconciled / (snap.counts.procurements - snap.counts.cancelled) > 0.95, 'firm counts match the documents for nearly every result');
console.log('intel tests passed');
