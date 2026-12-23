// Tests for a client's second public source (scripts/other-records.js): read while its usual records site (Legistar) refuses the
// reader or has gone quiet. Austin's council pages, Dallas's open voting record, Harris County's court agendas with the County
// Clerk's results, Fort Worth's council agendas, how the two sources are joined, and what the Intel room says about it.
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

  // ---- Harris County: the video archive's rows, an agenda document and the Clerk's results (text as pdftotext -layout gives it)
  const hcRow = (id, name, day) => '<tr>\n<td>\n<a target="_blank" href="/videos/' + id + '">' + name + '</a>\n</td>\n<td nowrap>\n  ' + day + '\n</td>\n<td>\n01h 48m\n</td>\n<td>\n<a target="_blank" href="/videos/' + id + '">Video</a>&nbsp;\n<a target="_blank" href="/videos/' + id + '/agenda">Agenda</a>&nbsp;\n</td>\n</tr>';
  const hcArchive = '<table id="video-table"><thead><tr><th>Video</th><th>Date</th></tr></thead><tbody>' + hcRow(413000, 'Commissioners Court', 'Dec 17, 2026') + hcRow(411405, 'Commissioners Court', 'Dec 03, 2026') +
    hcRow(411000, 'Flood Control Task Force', 'Dec 01, 2026') + hcRow(410376, 'Special Commissioners Court', 'Nov 19, 2026') + '<tr><td><a href="/videos/400000">Commissioners Court</a></td><td nowrap> Sep 22, 2026 </td><td></td></tr></tbody></table>';
  const hcMeetings = OR.harrisMeetings(hcArchive);
  assert.deepStrictEqual(hcMeetings.map((m) => [m.key, m.date, m.url]), [['410376', '2026-11-19', 'https://harriscountytx.new.swagit.com/videos/410376/agenda'], ['411405', '2026-12-03', 'https://harriscountytx.new.swagit.com/videos/411405/agenda'],
    ['413000', '2026-12-17', 'https://harriscountytx.new.swagit.com/videos/413000/agenda']], 'the court\'s meetings that have an agenda, oldest first; other bodies are left out');
  const hcAgenda = (day, body) => 'Harris County, Texas                                    1001 Preston St., 1st Floor\n\n                                  Commissioners Court\n                                        Agenda\n' +
    'Thursday, ' + day + '                    9:00 AM                    1001 Preston, 1st Floor\n\n' + day + ' - NOTICE OF A PUBLIC MEETING                                              26-7859\n\n                                                          Page 1 of 15\n' +
    '\fCommissioners Court                            Agenda                               ' + day + '\n\n' + body;
  const hcBody = 'Management and Budget\n\n' +
    '      1.   Request for approval to decrease commercial paper funding for Probate Court      26-7881\n           4 for the close out of the Office Buildout project in the amount of $5,000 for\n           a total net CP funding of $30,000.\n\n' +
    'County Engineer\n\n' +
    '      2.   Request for approval to execute an agreement with Zarinkelk Engineering          26-7779\n           Services, Inc. in the amount of $146,492.00 for Professional Engineering\n           Services in connection with Roadway Maintenance - Residential Asphalt\n           Package Crosby - 2027, UPIN 26103YI64C01, Precinct 3, MWBE\n           Contracted Goal: 20%.\n\n' +
    '      3.   Request for approval of an amendment to an agreement with HR Green, Inc.,        26-7780\n           in the amount of $6,829.94 for Professional Engineering Services in\n' +
    '\n                                                          Page 2 of 15\n\fCommissioners Court                            Agenda                               December 3, 2026\n\n           connection with a drainage study, UPIN 21104MF1VV01, Precinct\n           4.\n\n' +
    '      4.   Request for approval of a change in contract with Spawglass Construction         26-7784\n           Corp. in connection with Connectivity Project, adding 5 calendar days.\n\n' +
    'Flood Control District\n\n' +
    '      5.   Request for approval of an agreement with Halff Associates, Inc., in the         26-7901\n           amount of $500,000, to provide on call engineering services for maintenance\n           purposes in support of the Flood Control District, Countywide.\n\n' +
    '      6.   Request for approval of an agreement with DCCM Infrastructure, Inc., in the      26-7902\n           amount of $500,000, to provide on-call engineering services for maintenance\n           purposes in support of the Flood Control District, Countywide.\n\n' +
    '      7.   Request for approval of a Damage Prevention Reimbursement Agreement with         26-8152\n           Kinder Morgan Texas Pipeline LLC, in the amount of $3,625, to perform 3rd\n           party inspection services as the Flood Control District constructs a basin.\n\n' +
    'Travel & Training\n\n' +
    '      8.   Request for approval of various Out of Texas travel and training requests.       26-7950\n           1. Sheriff - 2 attendees - Engineering conference - Denver, CO\n           2. Constable, Precinct 4 - 1 attendee - Design summit - Reno, NV\n\n' +
    'Purchasing\n\n' +
    '      9.   Request for approval of a renewal option with Michael Baker International,       26-8145\n           Inc, at a cost of $5,000,000 for design services for various road and bridge\n           improvement projects for Harris County (240295).\n\n' +
    '      10. Request for approval of the order permitting the assignment of a contract with      26-8236\n           Alliance Transportation Group, LLC (assignor) to DCCM Infrastructure Inc.\n           (assignee) for professional architectural and/or engineering services to\n           provide traffic engineering services (230447).\n';
  const hcDoc = OR.harrisItems(hcAgenda('December 3, 2026', hcBody));
  assert.strictEqual(hcDoc.date, '2026-12-03');
  assert.deepStrictEqual(hcDoc.items.map((i) => [i.n, i.file, i.dept]), [[1, '26-7881', 'Management and Budget'], [2, '26-7779', 'County Engineer'], [3, '26-7780', 'County Engineer'], [4, '26-7784', 'County Engineer'], [5, '26-7901', 'Flood Control District'],
    [6, '26-7902', 'Flood Control District'], [7, '26-8152', 'Flood Control District'], [8, '26-7950', 'Travel & Training'], [9, '26-8145', 'Purchasing'], [10, '26-8236', 'Purchasing']], 'each item with its file number and the department it stands under; a list inside an item is not an item');
  assert.strictEqual(hcDoc.items[2].text, 'Request for approval of an amendment to an agreement with HR Green, Inc., in the amount of $6,829.94 for Professional Engineering Services in connection with a drainage study, UPIN 21104MF1VV01, Precinct 4.', 'an item that runs over a page break is read whole, without the page\'s heading');
  const hcResults = 'Results of the Commissioners Court Meeting of 12-03-26\n All agenda items approved as presented with the following exceptions:\n      Harris County Commissioners Court\n   Exceptions to December 3, 2026 Agenda\n' +
    'Page    Item           Department                  Exception\n2       3              County Engineer             Change to “Request for approval of an amendment to an\n                                                   agreement with HR Green, Inc., in the amount of $6,000.”\n' +
    '3       6              Flood Control District      No Action\n8       59             Grants                      No Action\n18-19   132-134        Transmittals                Accepted\n';
  assert.deepStrictEqual(OR.harrisResults(hcResults), { 3: 'Change to "Request for approval of an amendment to an', 6: 'No Action', 59: 'No Action', 132: 'Accepted', 133: 'Accepted', 134: 'Accepted' });
  assert.strictEqual(OR.harrisResults('<html>404 - File or directory not found.</html>'), null, 'some other page is not a results document');
  assert.deepStrictEqual(['No Action', 'Deferred', 'Withdrawn', 'Accepted', 'Change to "Request ..."', 'To approve all items except for Item 1.'].map(OR.harrisStands), [false, false, false, true, true, true]);
  assert.strictEqual(OR.harrisResultsUrl('2026-12-03'), 'https://www.cclerk.hctx.net/commctagenda/2026/12-03-2026/Exceptions/12-03-26%20exceptions.pdf');
  const hcAsked = [];
  const hio = { text: async (u) => { hcAsked.push(u); return hcArchive; }, json: async () => { throw new Error('not asked'); },
    pdf: async (u) => { hcAsked.push(u);
      if (/411405\/agenda$/.test(u)) return hcAgenda('December 3, 2026', hcBody);
      if (/413000\/agenda$/.test(u)) return hcAgenda('December 17, 2026', hcBody.replace('Halff Associates, Inc.', 'Geoscience Engineering & Testing, Inc.'));
      if (/12-03-26%20exceptions\.pdf$/.test(u)) return hcResults;
      throw new Error('HTTP 404 ' + u); } };
  const hcRead = await OR.read(LB.HC, '2026-11-26', '2026-12-23', hio);
  assert.deepStrictEqual(hcAsked, ['https://harriscountytx.new.swagit.com/views/54', 'https://harriscountytx.new.swagit.com/videos/411405/agenda', 'https://www.cclerk.hctx.net/commctagenda/2026/12-03-2026/Exceptions/12-03-26%20exceptions.pdf',
    'https://harriscountytx.new.swagit.com/videos/413000/agenda', 'https://www.cclerk.hctx.net/commctagenda/2026/12-17-2026/Exceptions/12-17-26%20exceptions.pdf'], 'the archive once, then each meeting\'s agenda and results; a meeting before the first day is not asked');
  assert.deepStrictEqual(hcRead.meetings.map((m) => [m.date, m.items, m.outcome]), [['2026-12-03', 10, true], ['2026-12-17', 10, false]]);
  assert.deepStrictEqual(hcRead.awards.map((r) => [r.date, r.c, r.dept, r.firms, r.kind, r.amount, r.open, r.url.split('/').slice(-2).join('/')]), [
    ['2026-12-03', 'hc', 'County Engineer', ['Zarinkelk Engineering Services, Inc'], 'award', 146492, undefined, '411405/agenda'],
    ['2026-12-03', 'hc', 'County Engineer', ['HR Green, Inc'], 'amendment', 6829.94, undefined, '411405/agenda'],
    ['2026-12-03', 'hc', 'Flood Control', ['Halff Associates, Inc'], 'award', 500000, undefined, '411405/agenda'],
    ['2026-12-03', 'hc', 'Purchasing', ['Michael Baker International, Inc'], 'renewal', 5000000, undefined, '411405/agenda'],
    ['2026-12-17', 'hc', 'County Engineer', ['Zarinkelk Engineering Services, Inc'], 'award', 146492, true, '413000/agenda'],
    ['2026-12-17', 'hc', 'County Engineer', ['HR Green, Inc'], 'amendment', 6829.94, true, '413000/agenda'],
    ['2026-12-17', 'hc', 'Flood Control', ['Geoscience Engineering & Testing, Inc'], 'award', 500000, true, '413000/agenda'],
    ['2026-12-17', 'hc', 'Flood Control', ['DCCM Infrastructure, Inc'], 'award', 500000, true, '413000/agenda'],
    ['2026-12-17', 'hc', 'Purchasing', ['Michael Baker International, Inc'], 'renewal', 5000000, true, '413000/agenda']],
  'results posted: every engineering agreement is approved except the one the Clerk lists as "No Action" (a changed wording still stands); results not posted yet: the items as put on the agenda. A builder\'s change order, a pipeline owner\'s reimbursement agreement and a contract handed to another firm are not consultant awards');
  await assert.rejects(OR.read(LB.HC, '2026-11-26', '2026-12-23', Object.assign({}, hio, { pdf: async (u) => { if (/exceptions/.test(u)) throw new Error('HTTP 503 ' + u); return hio.pdf(u); } })), /HTTP 503/, 'the Clerk\'s site down is a failed read (the earlier records are kept), not "no results yet"');

  // ---- City of Fort Worth: a year's page of agenda links, and an agenda document
  const fwBase = '/files/assets/public/v/2/city-secretary/documents/calendar/2026-agendas/city-council/';
  const fwPage = '<a href="/files/assets/public/v/1/city-secretary/documents/council-rules-amp-speaker-instructions/guide-for-registering-to-speak-june-2026.pdf">Guide</a>' +
    '<a href="' + fwBase + 'evening-zoning/12-08-2026-council-meeting.pdf"><span>Agenda</span></a><a href="' + fwBase + 'evening-zoning/agenda-w-links/city_council_meeting-november-10-2026-with-links.pdf">Agenda with links</a>' +
    '<a href="' + fwBase + 'evening-zoning/11-10-2026-council-meeting.pdf">Agenda</a><a href="' + fwBase + 'evening-zoning/06-09-26-city-council-agenda.pdf">Agenda</a><a href="' + fwBase + 'evening-zoning/9-15-2026-city-council-meeting.pdf">Agenda</a>' +
    '<a href="' + fwBase + 'evening-zoning/agenda-w-links/9-15-2026-council-meeting-agenda-with-links.pdf">Agenda with links</a><a href="' + fwBase + 'evening-zoning/01-12-2027-council-meeting.pdf">Agenda</a>';
  assert.deepStrictEqual(OR.fortWorthAgendas(fwPage).map((a) => [a.date, a.url.split('/').pop()]), [['2026-06-09', '06-09-26-city-council-agenda.pdf'], ['2026-09-15', '9-15-2026-city-council-meeting.pdf'], ['2026-11-10', '11-10-2026-council-meeting.pdf'],
    ['2026-12-08', '12-08-2026-council-meeting.pdf'], ['2027-01-12', '01-12-2027-council-meeting.pdf']], 'one agenda per meeting day, dated by its file name; the copy "with links" and other documents are left out');
  const fwAgenda = (day) => '      City Council Meeting\n                 AGENDA\nTO BE HELD AT 6:00 pm, Tuesday ' + day + '\n             City Council Chamber\n1       CALL TO ORDER\n\n7       CONSENT AGENDA\n\n7.1     GENERAL - CONSENT ITEMS\n\n' +
    '7.1.1   (M&C 26-0901) Hearing Officer Reappointment\n\n        (ALL) Adopt Resolution Reappointing Mark Weibel as Hearing Officer in and for the Fort\n        Worth Parking Violations Bureau\n\n\n' +
    '7.1.3   (M&C 26-1169) Stream Water Group Engineering Agreement for WSM-C Water and\n        Sewer Replacement Contract 2024\n\n        (CD 9) Authorize Execution of an Engineering Agreement with Stream Water Group, Inc.,\n        in the Amount of $753,560.00 for the WSM-C Water and Sewer Replacement Contract\n' +
    '                                             2 of 15\n        2024 Project and Adopt Appropriation Ordinance to Effect a Portion of Water’s\n        Contribution to Fiscal Years 2027-2031 Capital Improvement Program\n\n\n' +
    '7.1.12 (M&C 26-1188) BGE Engineering Agreement Amendment No. 2 for Sanitary Sewer Main\n       Extension on Misty\'s Run\n\n      (CD 10) Authorize Execution of Amendment No. 2 in the Amount of $146,968.00 to an\n      Engineering Agreement with BGE, Inc., for the Sanitary Sewer Main Extension on Misty’s\n      Run\n\n' +
    '7.1.31 (M&C 26-0601) Water and Sanitary Sewer Replacement Contract 2020 WSM-J Construction\n       Contract and Engineering Amendment\n\n      (CD 8) Authorize Execution of a Contract with Jackson Construction, Ltd., in the Amount of\n      $12,592,547.50 and Authorize Execution of Amendment No. 3 in the Amount of $100,000.00\n      to an Engineering Agreement with Neel-Schaffer, Inc., for Water and Sanitary Sewer\n      Replacement Contract 2020, WSM-J Project\n\n' +
    '7.1.32 (M&C 26-0602) Environmental Engineering and Consulting Services\n\n      (ALL) Authorize Execution of Non-Exclusive Agreements with Environmental Engineering and\n      Consulting Firms in a Combined Amount Up to $500,000.00 for Environmental Engineering\n      and Consulting Services on an As-Needed Basis\n\n' +
    '7.1.40 (M&C 26-0880) Mini Pitch Agreement\n\n      (CD 11) Authorize Execution of an Agreement with North Texas FIFA World Cup Organizing\n      Committee for the Design and Construction of a Mini Pitch in Sycamore Park\n\n' +
    '7.2     PURCHASE OF EQUIPMENT, MATERIALS, AND SERVICES - CONSENT ITEMS\n\n7.4.3 (M&C 26-1175) Eurovia Atlantic Coast LLC dba Sunmount Paving Company Construction\n      Contract\n\n      (CD 2) Authorize Execution of a Contract with Eurovia Atlantic Coast LLC dba Sunmount\n      Paving Company in the Amount of $2,100,000.00 for Street Rehabilitation, with Design\n      by City Staff\n\n' +
    '12     ZONING HEARING\n12.1   (ZC-26-017) ZC-26-017 (CD 6) (Address: 5332 Sycamore School Road)\n       Engineering Firm Applicant, From: "A-5" To: "E"\n';
  const fwDoc = OR.fortWorthItems(fwAgenda('November 10, 2026'));
  assert.strictEqual(fwDoc.date, '2026-11-10');
  assert.deepStrictEqual(fwDoc.items.map((i) => [i.n, i.mc]), [['7.1.1', '26-0901'], ['7.1.3', '26-1169'], ['7.1.12', '26-1188'], ['7.1.31', '26-0601'], ['7.1.32', '26-0602'], ['7.1.40', '26-0880'], ['7.4.3', '26-1175']]);
  assert.strictEqual(fwDoc.items[1].name, 'Stream Water Group Engineering Agreement for WSM-C Water and Sewer Replacement Contract 2024');
  assert.strictEqual(fwDoc.items[1].text, "(CD 9) Authorize Execution of an Engineering Agreement with Stream Water Group, Inc., in the Amount of $753,560.00 for the WSM-C Water and Sewer Replacement Contract 2024 Project and Adopt Appropriation Ordinance to Effect a Portion of Water's Contribution to Fiscal Years 2027-2031 Capital Improvement Program", 'the wording, whole across a page break, as the city\'s Legistar items were written');
  const fwAsked = [];
  const fio = { json: async () => { throw new Error('not asked'); },
    text: async (u) => { fwAsked.push(u); if (/2026-City-Council-Evening-Meetings$/.test(u)) return fwPage; if (/2026-City-Council-Day-meetings$/.test(u)) return '<p>No agendas</p>'; throw new Error('HTTP 404 ' + u); },
    pdf: async (u) => { fwAsked.push(u); return /12-08-2026/.test(u) ? fwAgenda('December 8, 2026') : /11-10-2026/.test(u) ? fwAgenda('November 10, 2026') : fwAgenda('January 1, 2026'); } };
  const fwCl = LB.CLIENTS.filter((cl) => cl.c === 'fw')[0];
  const fwRead = await OR.read(fwCl, '2026-09-20', '2026-12-23', fio);
  assert.deepStrictEqual(fwAsked.map((u) => u.split('/').pop()), ['2026-City-Council-Evening-Meetings', '11-10-2026-council-meeting.pdf', '12-08-2026-council-meeting.pdf', '2026-City-Council-Day-meetings'], 'only the agendas of meetings held since the first day');
  assert.deepStrictEqual(fwRead.meetings.map((m) => [m.date, m.outcome]), [['2026-11-10', false], ['2026-12-08', false]]);
  assert.deepStrictEqual(fwRead.awards.filter((r) => r.date === '2026-11-10').map((r) => [r.id, r.firms, r.kind, r.amount, r.open, r.url.split('/').pop()]), [
    ['fw:o:20261110-26-1169', ['Stream Water Group, Inc.'], 'award', 753560, true, '11-10-2026-council-meeting.pdf'],
    ['fw:o:20261110-26-1188', ['BGE, Inc.'], 'amendment', 146968, true, '11-10-2026-council-meeting.pdf'],
    ['fw:o:20261110-26-0601', ['Neel-Schaffer, Inc.'], 'amendment', 100000, true, '11-10-2026-council-meeting.pdf']],
  'engineering agreements only, each "on the agenda" (an agenda gives no outcome); the engineer of a combined item keeps its own amount, not the builder\'s; "Consulting Firms" and an organizing committee are not firms');
  assert.strictEqual(fwRead.awards.length, 6);
  assert.deepStrictEqual(fwRead.skipped, []);
  // an agenda in another layout is left out and named; when none of them can be read, the read fails
  const odd = await OR.read(fwCl, '2026-09-20', '2026-12-23', Object.assign({}, fio, { pdf: async (u) => (/12-08-2026/.test(u) ? 'CITY COUNCIL AGENDA\nA. Call to order\nB. Consent\n' : fwAgenda('November 10, 2026')) }));
  assert.deepStrictEqual([odd.meetings.map((m) => m.date), odd.skipped.map((k) => k.date + ' ' + k.why)], [['2026-11-10'], ['2026-12-08 no items found']]);
  await assert.rejects(OR.read(fwCl, '2026-09-20', '2026-12-23', Object.assign({}, fio, { pdf: async () => 'CITY COUNCIL AGENDA\nA. Call to order\n' })), /no agenda could be read \(2026-11-10: no items found; 2026-12-08: no items found\)/, 'a new layout is a failed read, not a quiet one');
  // the first week of a year: the new year's pages are not there yet, the old year's still answer
  const fwJan = await OR.read(fwCl, '2026-12-01', '2027-01-05', fio);
  assert.deepStrictEqual(fwJan.meetings.map((m) => m.date), ['2026-12-08']);
  await assert.rejects(OR.read(fwCl, '2026-12-01', '2026-12-23', Object.assign({}, fio, { text: async (u) => { throw new Error('HTTP 404 ' + u); } })), /HTTP 404/, 'no page of meetings at all is a failed read');
  await assert.rejects(OR.read(fwCl, '2026-12-01', '2026-12-23', Object.assign({}, fio, { text: async (u) => { throw new Error('HTTP 403 ' + u); } })), /HTTP 403/, 'a refusal is a failed read, and nothing is tried around it');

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
  const room = (src, awards) => UI.html(I.build({ firms: [], recs: [] }, { firms: packed.firms, awards: awards || packed.awards, sources: { aus: Object.assign({ name: 'City of Austin City Council', client: 'City of Austin', court: 'City Council', srcs: ['austin-active'], site: 'austintexas.legistar.com', page: 'https://austintexas.legistar.com/Legislation.aspx' }, src) } }).forItem(it, {}), { agency: it.agency });
  const o = { route: 'austin', name: OR.ROUTES.austin.name, page: OR.ROUTES.austin.page, outcome: true, stale: false, readAt: '2026-12-23T08:00:00Z', through: '2026-12-21', awards: 2, from: '2026-12-03', to: '2026-12-21' };
  const closed = room({ stale: true, blocked: true, readAt: '2026-12-06T07:29:30.341Z', other: o });
  assert.ok(/<p class="note ifrozen iother"><b>Newer records come from a second source\.<\/b> The site that usually holds these records has refused automated reading since Dec 6, 2026\. The 2 records since Dec 3, 2026 are read from <a href="https:\/\/www\.austintexas\.gov\/department\/city-council\/council-meetings"[^>]*>the council&#39;s meeting pages on austintexas\.gov<\/a>\.<\/p>/.test(closed), 'closed, second source read: says which source and since when');
  assert.ok(!/Not updated since/.test(closed), 'and no longer says the records are not updated');
  assert.ok(/Source: City of Austin City Council, last read Dec 6, 2026, and the council&#39;s meeting pages on austintexas\.gov, read weekly/.test(closed), 'the source line names both');
  assert.ok(/On the agenda \(amendment\)<\/a> <b>K Friese \+ Associates<\/b>/.test(closed) && /"On the agenda" marks an item read from the posted agenda/.test(closed), 'a record read before its outcome was posted says so');
  // an item not decided yet is named for what was put before the council ("award"), not as if it had been decided ("awarded")
  const openAward = room({ stale: true, blocked: true, readAt: '2026-12-06T07:29:30.341Z', other: o }, packed.awards.map((a) => (a.p ? Object.assign({}, a, { k: 'award' }) : a)));
  assert.ok(/On the agenda \(award\)<\/a> <b>K Friese \+ Associates<\/b>/.test(openAward) && !/On the agenda \(awarded\)/.test(openAward));
  assert.ok(/href="https:\/\/austintexas\.legistar\.com\/LegislationDetail\.aspx\?ID=29436&amp;GUID=G"/.test(closed) && /href="u"/.test(closed), 'each record still links to its own page');
  const none = room({ stale: true, blocked: true, readAt: '2026-12-06T07:29:30.341Z', other: Object.assign({}, o, { awards: 0, from: null, to: null, lag: 'The city adds a meeting there a few weeks after it is held.' }) });
  assert.ok(/<b>A second source was checked: nothing newer there yet\.<\/b> The site that usually holds these records has refused automated reading since Dec 6, 2026\. BonRadar also reads <a [^>]*>[^<]+<\/a>, last on Dec 23, 2026\. The city adds a meeting there a few weeks after it is held\.<\/p>/.test(none), 'second source read and empty: says it was checked');
  const both = room({ stale: true, blocked: true, readAt: '2026-12-06T07:29:30.341Z', other: Object.assign({}, o, { stale: true, awards: 0 }) });
  assert.ok(/<b>Not updated since Dec 6, 2026\.<\/b>/.test(both) && /other public source \(the council&#39;s meeting pages on austintexas\.gov\) did not answer either/.test(both), 'neither source read: the warning stays, and says so');
  const quiet = room({ stale: false, readAt: '2026-12-23T08:00:00Z', other: o });
  assert.ok(/The site that usually holds these records has nothing newer\./.test(quiet) && /Source: City of Austin City Council, read weekly, and the council/.test(quiet), 'usual source read but quiet: the newer records are still attributed');
  assert.ok(!/ifrozen/.test(room({ stale: false, readAt: '2026-12-23T08:00:00Z' })), 'no second source in play: no note');
  const moved = room({ stale: true, blocked: true, readAt: '2026-12-06T07:29:30.341Z', other: Object.assign({}, o, { why: OR.ROUTES.fortworth.why, lag: OR.ROUTES.fortworth.lag, outcome: false }) });
  assert.ok(/<b>Newer records come from a second source\.<\/b> The city stopped posting its council items to that site in June 2026\. The 2 records since Dec 3, 2026 are read from /.test(moved) && !/refused automated reading/.test(moved) && /these records say &quot;on the agenda&quot;\./.test(moved), 'a client that left the records site: the note gives that reason, and says its records are agenda items');
  console.log('second-source tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
