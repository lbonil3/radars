// Tests for award records beyond Harris County and Houston: any Legistar council or board, federal offices (USAspending),
// DC contracts, TxDOT Aviation, Colorado DOT, and how the Intel room matches an opportunity to its own client's records.
const assert = require('assert'), fs = require('fs'), path = require('path');
const LP = require('../scripts/local-awards-parse.js'), LB = require('../scripts/build-local-awards.js'), FB = require('../scripts/build-federal-awards.js'), SB = require('../scripts/build-state-awards.js');
const I = require('./intel.js'), UI = require('./intel-ui.js');

// ---- any council or board: the item's own title names the firm
const cfg = { c: 'dal', client: 'City of Dallas', site: 'cityofdallas.legistar.com', today: '2026-12-06' };
const m = (title, extra) => Object.assign({ MatterId: 7, MatterGuid: 'G-7', MatterTitle: title, MatterTypeName: 'CONSENT AGENDA', MatterStatusName: 'Approved', MatterAgendaDate: '2026-10-28T00:00:00' }, extra);
let r = LP.legistarMatter(m('Authorize a professional services contract with Raba Kistner, Inc. to provide construction materials testing and engineering services for the Trinity levee - Raba Kistner, Inc., most advantageous proposer of nine - Not to exceed $541,172.64 - Financing: Street Fund'), cfg);
assert.deepStrictEqual([r.firms, r.kind, r.amount, r.offers, r.date, r.id], [['Raba Kistner, Inc.'], 'award', 541172.64, 9, '2026-10-28', 'dal:7']);
assert.ok(/cityofdallas\.legistar\.com\/LegislationDetail\.aspx\?ID=7&GUID=G-7/.test(r.url));
// several approvals in one item: the builder's contract is not a consultant award, the engineer's amendment is
r = LP.legistarMatter(m('(CD 2) Authorize Execution of a Contract with S.Y.B. Construction Co., Inc. in the Amount of $19,608,045.85 for 16-36 Inch Cast Iron Water Main Replacement, Part 1, Authorize Execution of Amendment No.1, in the Amount of $320,000.00, to an Engineering Agreement with Freese and Nichols, Inc. for the Water Main Replacement'), cfg);
assert.deepStrictEqual([r.firms, r.kind, r.amount], [['Freese and Nichols, Inc.'], 'amendment', 320000]);
assert.strictEqual(LP.legistarMatter(m('To authorize the Director of Finance and Management, on behalf of the Office of Construction Management, to enter into a construction contract with General Maintenance and Engineering Co. for the Roof Restoration project; to authorize an expenditure up to $2,901,500.00'), cfg), null, 'a construction contract, and an office named for construction management, are not engineering work');
r = LP.legistarMatter(m('Authorize (1) a professional services contract with Halff Associates, Inc. to provide engineering design services for the Two-way Conversion Project; and (2) the release of the remaining funds following the termination of the professional services contract with Kimley-Horn & Associates, Inc., previously authorized'), cfg);
assert.deepStrictEqual(r.firms, ['Halff Associates, Inc.'], 'a terminated contract is not an award');
r = LP.legistarMatter(m('Approve a professional services agreement with H.W. Lochner, Inc.; Walter P Moore and Associates, Inc.; and HDR Engineering, Inc. for engineering services for the 2026 rotation list'), cfg);
assert.deepStrictEqual(r.firms, ['H.W. Lochner, Inc.', 'Walter P Moore and Associates, Inc.', 'HDR Engineering, Inc'], 'initials do not cut a name short');
assert.strictEqual(LP.legistarMatter(m('Authorize an agreement with the Capital Improvement Program for engineering review'), cfg), null, 'a program is not a firm');
assert.strictEqual(LP.legistarMatter(m('Authorize a contract with Austin Engineering Co., Inc. for street reconstruction of Elm Street'), cfg), null, 'engineering only in the firm name is not an engineering service');
// approval: a status, a passed date, or a consent item whose meeting has happened
const item = 'Authorize a professional services contract with Garver, LLC to provide design services for Taxiway Echo';
assert.ok(LP.legistarMatter(m(item, { MatterStatusName: 'Consent Item', MatterAgendaDate: '2026-11-17T00:00:00' }), cfg), 'a past consent item counts');
assert.strictEqual(LP.legistarMatter(m(item, { MatterStatusName: 'Consent Item', MatterAgendaDate: '2026-12-15T00:00:00' }), cfg), null, 'a consent item on a future agenda does not');
assert.strictEqual(LP.legistarMatter(m(item, { MatterStatusName: 'Agenda Ready', MatterTypeName: 'BRIEFING ITEMS' }), cfg), null, 'a briefing is not an approval');
assert.strictEqual(LP.legistarMatter(m(item, { MatterStatusName: 'Withdrawn', MatterPassedDate: '2026-01-01' }), cfg), null);
// Orange County, Florida: a named selection, and a short list the board picks from
r = LP.legistarMatter(m('Selection of Avcon, Inc. to provide Design Services for the International Drive Pedestrian Bridge, Request for Proposals Y26-806-CR. ([Public Works Department Engineering Division] Procurement Division)', { MatterStatusName: 'Passed' }), cfg);
assert.deepStrictEqual([r.firms, r.kind], [['Avcon, Inc.'], 'selected']);
r = LP.legistarMatter(m('Selection of one firm and two ranked alternates to provide Engineering Services for Lake Underhill Road Widening, Request for Proposals Y26-804-GO, from the following firms listed alphabetically: · AVCON, Inc. · Dewberry Engineers Inc. · NV5, Inc. · WBQ Design & Engineering, Inc. ([Public Works Department Engineering Division] Procurement Division)', { MatterStatusName: 'Passed' }), cfg);
assert.deepStrictEqual([r.kind, r.firms, r.also], ['short', [], ['AVCON, Inc.', 'Dewberry Engineers Inc.', 'NV5, Inc.', 'WBQ Design & Engineering, Inc.']]);
const tidy = LP.tidyLegistar([r, Object.assign({}, r, { date: '2026-01-01' }), null]);
assert.strictEqual(tidy.length, 1, 'the same item seen at committee and at the board is one record');

// ---- a title that names no firm: the item's own text
const tm = (title, extra) => m(title, Object.assign({ MatterStatusName: 'Adopted' }, extra));
r = LP.legistarText(tm('Change Order Request, Contract W11031D13, Engineering Services - 30th Street Corridor Phase 2 West Basin Final Design'), '..Title\nChange Order Request\n..Body\nRESOLVED, by the Milwaukee Metropolitan Sewerage Commission, that the Executive Director is authorized to execute a change order to Contract W11031D13, Engineering Services - 30th Street Corridor Phase 2 West Basin Final Design, with HNTB Corporation in an amount not to exceed $1,184,400, and that the Executive Director\'s original delegated authority is restored.\n', cfg);
assert.deepStrictEqual([r.firms, r.kind, r.amount], [['HNTB Corporation'], 'amendment', 1184400]);
r = LP.legistarText(tm('Professional Engineering Services for Various Storm Water Services Projects'), '..Title\nProfessional Engineering Services\n\n..Action\nAction:\nA. Approve unit price contracts for professional engineering services for a term of three years with the following:\n* Ardurra Group North Carolina,\n* ESP Associates, Inc.,\n* LandDesign, Inc., and\n\nB. Authorize the City Manager to renew the contracts.\n\n..Body\nStaff Resource(s):\nMike Davis\n\nExplanation\n* On June 4, 2026, the city issued a Request for Qualifications (RFQ); 11 responses were received.\n', cfg);
assert.deepStrictEqual([r.firms, r.offers, r.kind], [['Ardurra Group North Carolina', 'ESP Associates, Inc.', 'LandDesign, Inc.'], 11, 'award']);
r = LP.legistarText(tm('Rental Car Center Vertical Transportation Modernization - Engineering Services - AV15000080 (Ordinance S-53275) - District 8'), '..Title\nRental Car Center\n\n..Description\nRequest to authorize the City Manager, or his designee, to enter into an agreement with GFT Infrastructure, Inc. to provide engineering services that include design. The fee for services will not exceed $1,812,750.\n\n..Report\nSummary\nText.\n\nProcurement Information\nFive firms submitted proposals and are listed below.\n\nSelected Firm\nRank 1: GFT Infrastructure, Inc.\n\nAdditional Proposers\nRank 2: Walker Consultants, Inc.\nRank 3: Henderson Engineers, Inc.\n\nContract Term\nFive years.\n', cfg);
assert.deepStrictEqual([r.firms, r.also, r.offers, r.amount], [['GFT Infrastructure, Inc.'], ['Walker Consultants, Inc.', 'Henderson Engineers, Inc.'], 5, 1812750]);
r = LP.legistarText(tm('Upper White Rock Creek Lift Station; Project No. 501-0659-25; Tabulation of Bids, Award of Contract, Engineering Services Agreement, and Authorize Inspection Services.'), 'System\n\n..title\nUpper White Rock\n..end\n\n..recommendation\nAuthorize award of a construction contract in the amount of $4,850,000 to Schofield Civil Construction, LLC, authorize funding in the amount of $263,810 for an engineering services agreement with Mead & Hunt, Inc., and authorize funding for internal inspection services.\n..end\n\nPURPOSE\n', cfg);
assert.deepStrictEqual([r.firms, r.amount], [['Mead & Hunt, Inc.'], 263810], 'the builder is left out and the amount is the engineer\'s');
assert.strictEqual(LP.legistarText(tm('Water Facilities Job Order Contract Engineering Support'), '..Description\nagreement with X, Inc. to provide engineering', cfg), null, 'job order contracts are not read');
assert.strictEqual(LP.textWorthReading('Rezoning Petition: 2021-169 by City of Charlotte Engineering'), false);

// ---- pack keeps the firms that competed, the offers count and a short link
const packed = LB.pack([
  { c: 'phx', client: 'City of Phoenix', date: '2026-10-21', firms: ['GFT Infrastructure, Inc.'], also: ['Walker Consultants, Inc.', 'NV5, Inc.'], kind: 'award', amount: 1812750, fam: 'arch', offers: 5, title: 'Rental Car Center', url: 'https://phoenix.legistar.com/LegislationDetail.aspx?ID=1&GUID=A', id: 'phx:1', guid: 'A' },
  { c: 'phx', client: 'City of Phoenix', date: '2026-09-01', firms: ['NV5, Inc.'], also: ['GFT Infrastructure, Inc.'], kind: 'award', amount: null, fam: 'water', title: 'Booster pump station', url: 'u', id: 'phx:2', guid: 'B' },
  { c: 'phx', client: 'City of Phoenix', date: '2026-08-01', firms: [], also: ['NV5, Inc.', 'Wilson Engineers, LLC'], kind: 'short', amount: null, fam: 'water', title: 'Short list', url: 'u', id: 'phx:3', guid: 'C' }
]);
assert.deepStrictEqual(packed.awards.map((a) => [a.f.length, (a.b || []).length, a.o || 0, a.g, a.u]), [[1, 2, 5, 'A', undefined], [1, 1, 0, 'B', undefined], [0, 2, 0, 'C', undefined]]);
const phx = { generatedAt: 'x', firms: packed.firms, awards: packed.awards, sources: { phx: { name: 'City of Phoenix City Council', client: 'City of Phoenix', court: 'City Council', srcs: ['opengov-phoenix'], site: 'phoenix.legistar.com' } } };

// ---- federal: a notice is matched to its own contracting office by the six-character code
assert.strictEqual(FB.agencyKey('DEPT OF THE ARMY'), FB.agencyKey('Department of the Army'));
assert.strictEqual(FB.agencyKey('US COAST GUARD'), FB.agencyKey('U.S. Coast Guard'));
assert.strictEqual(FB.prefixOf('W9123727RA002'), 'W91237');
assert.strictEqual(FB.prefixOf('REQUIREMENTS-25-1060'), null, 'a placeholder number is not an office code');
assert.strictEqual(FB.sinceDate('2026-12-06'), '2022-10-01');
const rows = [];
for (let i = 0; i < 450; i++) rows.push({ id: 'W9999' + (i % 9) + '26D' + i, firm: 'F' + i, gid: 'g' + i, start: '2025-01-01', sub: 'Department of the Army', top: 'Department of Defense', naics: '541330' });
rows.push({ id: 'W9123726DA007', firm: 'Stantec Consulting Services Inc.', gid: 'g-h', start: '2025-12-31', sub: 'Department of the Army', top: 'Department of Defense', naics: '541330' });
rows.push({ id: 'W9123720D0001', firm: 'Old Award Inc', gid: 'g-o', start: '2019-01-01', sub: 'Department of the Army', top: 'Department of Defense', naics: '541330' });
rows.push({ id: 'W9123726C0002', firm: 'Builder LLC', gid: 'g-b', start: '2026-01-01', sub: 'Department of the Army', top: 'Department of Defense', naics: '236220' });
rows.push({ id: '1305M226D0001', firm: 'Tetra Tech, Inc.', gid: 'g-n', start: '2026-01-01', sub: 'National Oceanic and Atmospheric Administration', top: 'Department of Commerce', naics: '541330' });
const want = { subs: {}, offices: { W91237: 'W072 ENDIST HUNTINGTON' } };
want.subs[FB.agencyKey('DEPT OF THE ARMY')] = 1; want.subs[FB.agencyKey('NATIONAL OCEANIC AND ATMOSPHERIC ADMINISTRATION')] = 1;
const picked = FB.choose(rows, want, '2022-10-01');
assert.deepStrictEqual(picked.map((x) => x.firm).sort(), ['Stantec Consulting Services Inc.', 'Tetra Tech, Inc.'], 'a large department by office only; a small one whole; old awards and builders left out');
assert.ok(picked.find((x) => x.office === 'W91237').big);

// ---- DC, TxDOT Aviation, Colorado
const dcRow = (o) => Object.assign({ AGENCY_NAME: 'District Department of Transportation', AWARDDATE: Date.UTC(2026, 1, 11), CONTRACTAMOUNT: 17500000, CONTRACTNUMBER: 'CW1', TITLE: 'CM Tunnels NTIS Inspection Services', SUPPLIER: 'Modjeski and Masters Inc', COMMODITYDESCRIPTION: 'Construction Management Services', CURRENTOPTIONPERIOD: 'Base Period', CONTRACT_DETAILS_LINK: 'https://contracts.ocp.dc.gov/contracts/details?id=1' }, o);
r = SB.dcRow(dcRow());
assert.deepStrictEqual([r.firms, r.kind, r.date, r.dept, r.amount, r.id], [['Modjeski and Masters Inc'], 'award', '2026-02-11', 'District Department of Transportation', 17500000, 'dc:CW1']);
assert.strictEqual(SB.dcRow(dcRow({ CURRENTOPTIONPERIOD: 'Option 2' })).kind, 'renewal');
assert.strictEqual(SB.dcRow(dcRow({ TITLE: 'Rehabilitation of I-395 Bridge', SUPPLIER: 'Fort Myer Construction Corporation', COMMODITYDESCRIPTION: 'Bridge Engineering' })), null, 'a builder is not a consultant');
assert.strictEqual(SB.dcRow(dcRow({ TITLE: 'Sustainable DC Plan Graphic Designer', COMMODITYDESCRIPTION: 'Graphic Design - Architectural' })), null);
assert.strictEqual(SB.dcTidy([SB.dcRow(dcRow()), SB.dcRow(dcRow())]).length, 1, 'a repeated row is one record');
const avn = SB.avnIndex('<table><tr><th>Title</th></tr><tr> <td><a href="rfq26albrkrg00092sc.pdf"><img src="/x.gif" /> </a>Stephens County Airport </td><td>RFQ26ALBRKRG00092</td><td>05/18/2026 </td> </tr></table>');
assert.deepStrictEqual(avn, [{ url: 'https://www.dot.state.tx.us/avn/avninfo/award/consult/rfq26albrkrg00092sc.pdf', airport: 'Stephens County Airport', project: 'RFQ26ALBRKRG00092', date: '2026-05-18' }]);
assert.deepStrictEqual(SB.avnFirms('   SELECTED CONSULTANT\n  Stephens County Airport\n TxDOT Solicitation No.: RFQ-26ALBRKRG-00092\n\n\n   FIRM\nWoolpert, Inc.\n\f'), ['Woolpert, Inc.']);
assert.deepStrictEqual(SB.avnFirms('SELECTED CONSULTANT\nCalhoun County Airport\nTxDOT Solicitation No.: RFQ-26\nFIRM\nCenturion Planning &\nDesign\n'), ['Centurion Planning & Design'], 'a name broken over two lines');
assert.deepStrictEqual(SB.avnFirms('SELECTED CONSULTANT\nMoore County Airport\nTxDOT Solicitation No.: RFQ-26ALDUMAS-00006\nFIRM: Woolpert, Inc'), ['Woolpert, Inc']);
assert.deepStrictEqual(SB.avnFirms('SELECTED CONSULTANT\nHearne Municipal Airport\nSelected Consultant Firm Name:\nWoolpert, Inc.'), ['Woolpert, Inc.']);
assert.deepStrictEqual(SB.avnFirms('nothing here'), []);
const cd = SB.cdotTable('<table><thead><tr><th>Region(s)</th><th>Due Date</th><th>Project Description</th><th>Project #</th><th>Awarded Consultant (s)</th></tr></thead><tbody>' +
  '<tr><td>2</td><td>2/12/2026</td><td><span>Region 2 PS US 50 Passing Lanes Design Services</span></td><td>25781</td><td>Jacobs Engineering Group Inc.</td></tr>' +
  '<tr><td>1, 2 &amp; 4</td><td>4/2/2026</td><td>Front Range Non-Project Specific Traffic Engineering Services</td><td>N/A</td><td><p>$4 Million</p><p>AtkinsRealis USA, Inc.<br>Consor North America, Inc.</p><p>$2.5 Million</p><p>HDR Engineering, Inc.</p></td></tr>' +
  '<tr><td>4</td><td>11/12/2026</td><td>R4 PS CO 52 Intersection CM, CI &amp; MT (25147)</td><td>25147</td><td>TBD</td></tr></tbody></table>', 2026);
assert.deepStrictEqual(cd.map((x) => [x.date, x.firms]), [['2026-02-12', ['Jacobs Engineering Group Inc.']], ['2026-04-02', ['AtkinsRealis USA, Inc.', 'Consor North America, Inc.', 'HDR Engineering, Inc.']]], 'dollar tiers and "TBD" are not firms');
assert.ok(/\(25781\)$/.test(cd[0].title));

// one board item that awards the builder's contract and the engineer's services: only the engineer is kept, with its own amount
const mix = (id, title, body) => LP.legistarText({ MatterId: id, MatterGuid: 'G' + id, MatterTitle: title, MatterAgendaDate: '2026-07-23T00:00:00', MatterStatusName: 'Agenda Ready', MatterTypeName: 'Administrative Memorandum' }, '..Title\n' + title + '\n..Body\n' + body + '\n\nPURPOSE\nThe rest.', { c: 'ntmwd', client: 'North Texas Municipal Water District', site: 'ntmwd.legistar.com', accept: /administrative memorandum/i, today: '2026-12-06' });
let mx = mix(1880, 'Leonard Treated Water Pipeline; Project No. 101-0635-24; Tabulation of Bids, Award of Contract, and Engineering Services Agreement',
  'Authorize award of a construction contract to Belt Construction of Texas, LLC, in the amount of $37,056,276, authorize an engineering services agreement with HDR Engineering, Inc., in the amount of $1,261,627 for construction phase engineering services, and authorize internal inspection services in the amount of $855,600 for the Leonard Treated Water Pipeline project.');
assert.deepStrictEqual([mx.firms, mx.amount, mx.kind], [['HDR Engineering, Inc.'], 1261627, 'award'], 'the builder and its amount are left out');
mx = mix(1836, 'Mass Excavation; Project No. 401-0675-25; Tabulation of Bids, Award of Contract, and Engineering Services Agreement',
  'Authorize award of a construction contract to Mario Sinacola and Sons Excavating, Inc. (Sinacola) in the amount of $6,892,412 and an engineering services agreement (ESA) in the amount of $299,500 to Biggs and Mathews Environmental, Inc. (BME) for engineering services during the construction phase.');
assert.deepStrictEqual([mx.firms, mx.amount], [['Biggs and Mathews Environmental, Inc.'], 299500]);
mx = mix(1817, 'High Service Pump Station; Project No. 101-0600-21; Award of Contract, and Additional Engineering Services',
  'Authorize award of a construction contract in the amount of $136,220,000 with Garney Companies, Inc. and Additional Engineering Services to Carollo Engineers, Inc., in the amount of $3,524,030 for the Leonard Water Treatment Plant High Service Pump Station.');
assert.deepStrictEqual([mx.firms, mx.amount, mx.kind], [['Carollo Engineers, Inc.'], 3524030, 'amendment'], '"additional engineering services" is an amendment');
mx = mix(1534, 'Peak Flow and Expansion; Project No. 301-0530-19; Amendment No. 7 and Engineering Services During Construction',
  'Authorize funding to Archer Western Construction, LLC in the amount of $49,650,787 for Amendment No. 7 to the Construction Manager At-Risk (CMAR) Agreement and authorize funding to Carollo Engineers, Inc. in the amount of $1,308,300 for Engineering Services During Construction of the work related to Guaranteed Maximum Price (GMP) No. 6.');
assert.deepStrictEqual([mx.firms, mx.amount], [['Carollo Engineers, Inc.'], 1308300], 'a builder named before its contract type is still the builder');
assert.strictEqual(mix(1489, 'Conversion to Biologically Active Filtration; Tabulation of Bids and Award of Contract, and Inspection Services',
  'Authorize award of a construction contract for construction of the first phase in the amount of $22,375,000 to RAVA Construction, LLC and authorize internal inspection services in the amount of $52,000.'), null, 'only a builder: no record');
// a resolution in paragraphs: the builder's award, then the engineer's change order
const res = LP.legistarText({ MatterId: 5006, MatterGuid: 'G', MatterTitle: 'Award of Contract M98001C01, Dredged Material Management Facility; Change Order Request, Contract M98001D01, Engineering Services', MatterPassedDate: '2024-01-22T00:00:00', MatterStatusName: 'Adopted' },
  '..Body\nRESOLVED, by the Commission, that Contract M98001C01, Dredged Material Management Facility, is awarded to Michels Construction, Inc., in the amount of $115,445,239, and that the Executive Director is directed to execute a contract on behalf of the District.\n\nFURTHER RESOLVED, by the Commission, that the Executive Director is authorized to execute a change order to Contract M98001D01, Engineering Services, Dredged Material Management Facility, with Ramboll Engineering Americas Solutions, Inc., in an amount not to exceed $252,973, and that the original delegated authority is restored.\n',
  { c: 'mmsd', client: 'Milwaukee Metropolitan Sewerage District', site: 'mmsd.legistar.com', today: '2026-12-06' });
assert.deepStrictEqual([res.firms, res.amount, res.kind], [['Ramboll Engineering Americas Solutions, Inc.'], 252973, 'amendment']);
// a firm whose name says it builds is not a consultant, also in records kept from an earlier read
assert.deepStrictEqual(LP.tidyLegistar([{ c: 'x', firms: ['Super Excavators, Inc.', 'Stantec Consulting Services, Inc.'], title: 'a', date: '2026-01-01' }, { c: 'x', firms: ['IHC Construction Companies, LLC'], title: 'b', date: '2026-01-02' }, { c: 'x', firms: ['Symbiont Science, Engineering and Construction, Inc.'], title: 'c', date: '2026-01-03' }]).map((r) => r.firms),
  [['Symbiont Science, Engineering and Construction, Inc.'], ['Stantec Consulting Services, Inc.']]);
assert.deepStrictEqual(LB.pack([{ c: 'x', firms: ['Wgi, Inc.', 'GEI CONSULTANTS INC'], kind: 'award', date: '2026-01-01', title: 't', url: 'https://x' }]).firms, ['WGI, Inc.', 'GEI Consultants Inc'], 'initials stay in capitals');

// Louisiana DOTD: a list page (one row per posting), then one page per selection and per short list ("Rank / Consultant Name")
const laList = '<table class="table web-table"><tr><th>Date</th><th>Contract Number</th><th>Document</th><th>Project Name</th><th>Parish(es)/Route</th></tr>' +
  '<tr>\n<td>\n 10/23/2026\n</td>\n<td>\n 4400036010\n</td>\n<td>\n\n<a href="https://wwwapps3.dotd.la.gov/Engineering/Contracts/Home/SelectionDocument/281" target="_parent">Selection</a>\n</td>\n<td>\n IDIQ CE&amp;I SERVICES DISTRICT 05\n</td>\n<td>\n District 05,Statewide\n</td>\n</tr>' +
  '<tr><td>10/30/2026</td><td>4400036112</td><td><a href="https://wwwapps3.dotd.la.gov/Engineering/Contracts/Home/SelectionDocument/278" target="_parent">Selection</a></td><td>LA 56: BOUDREAUX CANAL MB REPLACEMENT</td><td>Terrebonne</td></tr></table>';
const laRows = SB.ladotdList(laList);
assert.deepStrictEqual(laRows.map((r) => [r.date, r.no, r.doc, r.title, r.where]), [['2026-10-23', '4400036010', '281', 'IDIQ CE&I SERVICES DISTRICT 05', 'District 05,Statewide'], ['2026-10-30', '4400036112', '278', 'LA 56: BOUDREAUX CANAL MB REPLACEMENT', 'Terrebonne']]);
assert.strictEqual(laRows[0].url, 'https://wwwapps3.dotd.la.gov/Engineering/Contracts/Home/SelectionDocument/281');
const laDoc = (rows) => '<h4>SELECTION</h4><table><tr><th>Rank</th><th>Consultant Name</th></tr>' + rows.map((r) => '<tr><td> ' + r[0] + ' </td><td>\n ' + r[1] + '\n</td></tr>').join('') + '</table><h4>Documents:</h4><div>Loading...</div>';
assert.deepStrictEqual(SB.ladotdFirms(laDoc([[1, 'Infrastructure Consulting &amp; Engineering, LLC'], [3, 'Volkert, Inc.']])), ['Infrastructure Consulting & Engineering, LLC', 'Volkert, Inc.'], 'the firms selected, with the ranks they held');
assert.deepStrictEqual(SB.ladotdFirms('<div>Rank</div><div>Consultant Name</div><div>1</div><div>ECM Consultants, LLC</div><div>2</div><div>Greenman-Pedersen, Inc.</div><div>Documents:</div><div>Loading...</div>'), ['ECM Consultants, LLC', 'Greenman-Pedersen, Inc.'], 'the same list without a table');
assert.deepStrictEqual(SB.ladotdFirms('<p>No table here</p>'), []);
const laRec = SB.ladotdRecord(laRows[1], ['ECM Consultants, LLC'], ['ECM Consultants, LLC', 'Greenman-Pedersen, Inc.', 'Modjeski and Masters, Inc.']);
assert.deepStrictEqual([laRec.firms, laRec.also, laRec.kind, laRec.sol, laRec.title, laRec.id], [['ECM Consultants, LLC'], ['Greenman-Pedersen, Inc.', 'Modjeski and Masters, Inc.'], 'selected', '4400036112', 'LA 56: BOUDREAUX CANAL MB REPLACEMENT (Terrebonne)', 'ladotd:278'], 'short-listed firms that were not selected are kept as having competed');
assert.strictEqual(SB.ladotdRecord(laRows[0], ['Volkert, Inc.'], []).fam, 'cei');
assert.strictEqual(SB.ladotdRecord(laRows[0], [], ['Volkert, Inc.']), null, 'no selected firm on the page: no record');

// ---- the Intel room finds an opportunity's own client in whichever file holds it
const fed = LB.pack([
  { c: 'fed:department-of-the-army', client: 'Department of the Army', dept: 'W91237', date: '2025-12-22', firms: ['STANTEC CONSULTING SERVICES INC.'], kind: 'award', fam: 'engr', offers: 3, sol: 'W9123726RA004', title: 'Contract vehicle: dam safety', url: 'https://www.usaspending.gov/award/A', id: 'W9123726DA007' },
  { c: 'fed:department-of-the-army', client: 'Department of the Army', dept: 'W91237', date: '2025-12-22', firms: ['GEI CONSULTANTS INC'], kind: 'award', fam: 'engr', offers: 3, sol: 'W9123726RA004', title: 'Contract vehicle: dam safety', url: 'https://www.usaspending.gov/award/B', id: 'W9123726DA008' },
  { c: 'fed:department-of-the-army', client: 'Department of the Army', dept: 'W912P8', date: '2026-02-19', firms: ['Eustis Engineering, L.L.C.'], kind: 'award', fam: 'mat', title: 'Geotechnical', url: 'https://www.usaspending.gov/award/C', id: 'W912P826D0001' }
]);
const fedFile = { firms: fed.firms, awards: fed.awards, sources: { 'fed:department-of-the-army': { name: 'USAspending.gov contract awards', client: 'Department of the Army', unit: 'architect-engineer award', fed: ['Department of the Army'], offices: { W91237: 'W072 ENDIST HUNTINGTON', W912P8: 'W07V ENDIST NEW ORLEANS' }, officeOnly: true } } };
const st = LB.pack([
  { c: 'txavn', client: 'TxDOT Aviation Division', date: '2026-05-18', firms: ['Woolpert, Inc.'], kind: 'selected', fam: 'design', title: 'Stephens County Airport (RFQ26)', url: 'https://www.dot.state.tx.us/a.pdf', id: 'txavn:1' },
  { c: 'dc', client: 'District of Columbia', dept: 'District Department of Transportation', date: '2026-02-11', firms: ['Gannett Fleming Inc'], kind: 'award', fam: 'engr', title: 'CM Engineering Support Tunnel Services', url: 'https://contracts.ocp.dc.gov/1', id: 'dc:1' },
  { c: 'dc', client: 'District of Columbia', dept: 'District Department of Transportation', date: '2026-02-12', firms: ['Volkert Engineering, PC'], kind: 'award', fam: 'design', title: 'Traffic Engineering Design', url: 'https://contracts.ocp.dc.gov/2', id: 'dc:2' },
  { c: 'dc', client: 'District of Columbia', dept: 'District Department of Transportation', date: '2026-02-13', firms: ['Mead and Hunt, Inc.'], kind: 'task', fam: 'design', title: 'Signal Optimization', url: 'https://contracts.ocp.dc.gov/3', id: 'dc:3' },
  { c: 'dc', client: 'District of Columbia', dept: 'Department of Energy and Environment', date: '2025-10-28', firms: ['Biohabitats, Inc.'], kind: 'award', fam: 'hh', title: 'Stream restoration design', url: 'https://contracts.ocp.dc.gov/4', id: 'dc:4' }
]);
const stFile = { firms: st.firms, awards: st.awards, sources: {
  txavn: { name: 'TxDOT Aviation selected consultants', client: 'TxDOT Aviation Division', unit: 'consultant selection', agency: 'texas department of transportation|txdot', title: 'aviation|airport' },
  dc: { name: 'DC contract awards', client: 'District of Columbia', unit: 'contract award', srcs: ['dc-pass'], depts: ['District Department of Transportation', 'Department of Energy and Environment'] } } };
const X = I.build({ firms: [], recs: [] }, [phx, fedFile, stFile, null]);
// a council that lists the firms that competed
let o = X.forItem({ title: 'Water main design', agency: 'City of Phoenix', type: 'water', links: [], rec: { src: 'opengov-phoenix', origin: 'state', raw: {} } }, {});
assert.deepStrictEqual([o.local.client, o.local.n, o.local.newAwards, o.local.fieldN, o.local.shortLists], ['City of Phoenix', 3, 2, 3, 1]);
assert.deepStrictEqual(o.local.field.slice(0, 2).map((f) => [f.firm, f.times, f.won]), [['NV5, Inc.', 3, 1], ['GFT Infrastructure, Inc.', 2, 1]]);
assert.deepStrictEqual(o.local.offers, { typical: 5, n: 1 });
assert.ok(/phoenix\.legistar\.com\/LegislationDetail\.aspx\?ID=1&GUID=A/.test(o.local.recent[0].url), 'the link is rebuilt from the item id and GUID');
let page = UI.html(o, { agency: 'City of Phoenix' });
assert.ok(/Who wins at City of Phoenix/.test(page) && /Who competes at City of Phoenix/.test(page) && /competed 3 times, won 1/.test(page) && /short-listed: /.test(page) && /do not list subconsultants/.test(page));
assert.ok(/approved items and consent-agenda items/.test(page));
assert.ok(/about 5 submit/.test(UI.summary(o)));
// a federal notice: its own office, by the code at the start of the solicitation number
const sam = (sol, sub) => ({ title: 'A-E IDC', agency: 'Dept of Defense', type: 'civil', links: [], rec: { src: 'sam', origin: 'national', raw: { agency: 'DEPT OF DEFENSE', subagency: sub || 'DEPT OF THE ARMY', solNum: sol } } });
o = X.forItem(sam('W9123727RA002'), {});
assert.deepStrictEqual([o.local.client, o.local.scope, o.local.n, o.local.unit], ['Department of the Army', ['W072 ENDIST HUNTINGTON'], 2, 'architect-engineer award']);
assert.deepStrictEqual(o.local.offers, { typical: 3, n: 1 }, 'two awards from one solicitation count its offers once');
assert.strictEqual(X.forItem(sam('W519TC27QA031'), {}).local, undefined, 'a large department is never shown for an office with no awards of its own');
assert.strictEqual(X.forItem(sam('N6247327R0001', 'DEPT OF THE NAVY'), {}).local, undefined, 'no records for that sub-agency');
page = UI.html(o, { agency: 'Dept of Defense' });
assert.ok(/From <b>2 architect-engineer awards<\/b> for <b>W072 ENDIST HUNTINGTON<\/b>/.test(page) && /firms typically submitted/.test(page) && !/consent-agenda/.test(page));
// TxDOT Aviation selects its own consultants: matched by agency and title, ahead of the TxDOT district evidence
o = X.forItem({ title: 'TxDOT Aviation Division- Notice to Consultants', agency: 'Texas Department of Transportation', type: 'civil', links: [], rec: { src: 'esbd', origin: 'texas', raw: {} } }, {});
assert.deepStrictEqual([o.local.client, o.local.n, o.local.unit], ['TxDOT Aviation Division', 1, 'consultant selection']);
assert.strictEqual(X.forItem({ title: 'US 290 schematic', agency: 'Texas Department of Transportation', type: 'road', links: [], rec: { src: 'esbd', origin: 'texas', raw: {} } }, {}).local, undefined, 'other TxDOT work is not aviation');
// DC: by feed, narrowed to the agency named on the forecast when it has at least three records
o = X.forItem({ title: 'FY27-DDOT-IPMA-Bridge', agency: 'District of Columbia: District Department of Transportation', type: 'road', links: [], rec: { src: 'dc-pass', origin: 'national', raw: {} } }, {});
assert.deepStrictEqual([o.local.client, o.local.scope, o.local.n], ['District of Columbia', ['District Department of Transportation'], 3]);
o = X.forItem({ title: 'FY27-DOEE-WPD-LID Design', agency: 'District of Columbia: Department of Energy and Environment', type: 'drain', links: [], rec: { src: 'dc-pass', origin: 'national', raw: {} } }, {});
assert.deepStrictEqual([o.local.scope, o.local.n], [[], 4], 'fewer than three for the agency: all of the District\'s records');

// ---- committed snapshots of the two new files
for (const f of ['federal-awards.json', 'state-awards.json']) {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', f), 'utf8'));
  assert.ok(d.generatedAt && d.sources && Array.isArray(d.firms) && Array.isArray(d.awards), f + ' shape');
  d.awards.forEach((a) => { assert.ok(d.sources[a.c] && a.f.length && a.f.every((i) => d.firms[i]) && /^https?:\/\//.test(a.u), f + ' record ' + a.id); });
  Object.keys(d.sources).forEach((c) => { const s = d.sources[c]; assert.ok(s.client && s.unit && (s.srcs || s.agency || s.fed), f + ' source ' + c + ' says whose items it answers'); });
}
console.log('award record tests passed');
