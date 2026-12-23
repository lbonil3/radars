// Tests for Client key contacts: which people and news a job gets, what a contacts file must carry, the markup,
// and the committed file itself. Run: node radar/test-contacts.js
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const C = require('./contacts.js'), I = require('./intel.js'), UI = require('./intel-ui.js');

const data = {
  clients: [
    { id: 'county', name: 'Pine County', match: { srcs: ['bonfire-pine'], agency: 'pine county', not: 'flood district' }, checked: '2026-12-01',
      people: [
        { name: 'Ana Ruiz, P.E.', title: 'County Engineer', since: '2024-03', phone: '(555) 010-0100', email: 'ana.ruiz@pine.example.gov', note: 'Runs consultant selections.', url: 'https://pine.example.gov/engineering', src: 'Pine County Engineering' },
        { name: 'Bo Chen', title: 'Water Utilities Director', types: ['water'], url: 'https://pine.example.gov/water' }
      ],
      news: [{ date: '2026-06-25', kind: 'appointment', text: 'The court appointed a new budget director.', url: 'https://pine.example.gov/news/1', src: 'Pine County' }],
      pages: [{ label: 'Staff directory', url: 'https://pine.example.gov/staff' }] },
    { id: 'flood', name: 'Pine County Flood District', match: { srcs: ['bonfire-pine'], agency: 'pine county', text: 'flood district' }, checked: '2026-12-10',
      people: [{ name: 'Cy Odum', title: 'Executive Director', url: 'https://flood.example.gov/about' }],
      news: [{ date: '2026-11-02', kind: 'departure', text: 'The director of engineering retired.', url: 'https://flood.example.gov/news/2' }],
      rule: { text: 'The district bars contact with its staff from posting to award.', url: 'https://flood.example.gov/rule', src: 'District purchasing rules' } },
    { id: 'dot', name: 'State DOT', match: { agency: '\\bstate dot\\b' }, checked: '2026-07-01',
      people: [
        { name: 'Dee Park, P.E.', title: 'Procurement Director', url: 'https://dot.example.gov/proc' },
        { name: 'Eli Stone', title: 'North District Engineer', when: '\\bnorth district\\b', url: 'https://dot.example.gov/districts' },
        { name: 'Flo Reyes', title: 'South District Engineer', when: '\\bsouth district\\b', url: 'https://dot.example.gov/districts' }
      ],
      news: [{ date: '2026-03', kind: 'org', when: '\\bsouth district\\b', text: 'The South District moved its design office.', url: 'https://dot.example.gov/news/3' }] }
  ],
  items: { 't:bf:pine:7': { checked: '2026-12-12', note: 'Two detention basins on Mill Creek.', url: 'https://flood.example.gov/mill-creek', src: 'Project page', people: [{ name: 'Gil Hart', title: 'Project manager', url: 'https://flood.example.gov/mill-creek' }] } }
};
assert.deepStrictEqual(C.problems(data), [], 'the fixture is a valid file');
const X = C.build(data);
const item = (o) => Object.assign({ id: 'x', ids: ['x'], title: 'Engineering services', agency: 'Pine County', type: 'civil', links: [], rec: { src: 'bonfire-pine', origin: 'texas', raw: {} } }, o);

// ---- which client a job belongs to
let r = X.forItem(item(), { today: '2026-12-20' });
assert.ok(r.known && r.client === 'Pine County');
assert.deepStrictEqual(r.groups.map((g) => g.id), ['county']);
assert.deepStrictEqual(r.groups[0].people.map((p) => p.name), ['Ana Ruiz, P.E.'], 'a person tied to water work is left off a general job');
assert.strictEqual(r.people, 1); assert.strictEqual(r.checked, '2026-12-01'); assert.ok(!r.stale);
assert.deepStrictEqual(X.forItem(item({ type: 'water' }), {}).groups[0].people.map((p) => p.name), ['Ana Ruiz, P.E.', 'Bo Chen'], 'and shown on a water job');
// a part of the client (a district, a department) is found by the title, comes first, and the client as a whole steps aside when it says so
r = X.forItem(item({ id: 't:bf:pine:7', ids: ['t:bf:pine:7', 't:bidnet:9'], title: 'RFQ for the Pine County Flood District: Mill Creek basins', type: 'drain' }), { today: '2026-12-20' });
assert.deepStrictEqual(r.groups.map((g) => g.id), ['flood'], 'the flood district, not the county engineer');
assert.ok(r.groups[0].part && r.rule && /bars contact/.test(r.rule.text));
assert.strictEqual(r.item.note, 'Two detention basins on Mill Creek.', 'what was read about this one job is found by any of its ids');
assert.strictEqual(r.people, 2, 'the district director and the project manager');
assert.strictEqual(r.news[0].date, '2026-11-02');
// the feed id alone is enough, and so is the name alone
assert.ok(X.forItem(item({ agency: 'Pine Co.' }), {}).known, 'matched by its feed');
assert.ok(X.forItem(item({ rec: { src: 'esbd', origin: 'texas', raw: {} } }), {}).known, 'matched by its name');
// a district engineer is shown on that district's jobs only; so is district news
r = X.forItem(item({ agency: 'State DOT', title: 'CEI, North District, Loop 9', rec: { src: 'dot', origin: 'texas', raw: {} } }), {});
assert.deepStrictEqual(r.groups[0].people.map((p) => p.name), ['Dee Park, P.E.', 'Eli Stone']); assert.strictEqual(r.news.length, 0);
r = X.forItem(item({ agency: 'State DOT', title: 'Hydraulics services', rec: { src: 'dot', origin: 'texas', raw: { extra: [['Managing district / division', 'South District'], ['Note', 'north district is named in a note only']] } } }), { today: '2026-12-20' });
assert.deepStrictEqual(r.groups[0].people.map((p) => p.name), ['Dee Park, P.E.', 'Flo Reyes'], 'the managing district on the notice counts, a stray note does not');
assert.strictEqual(r.news.length, 1); assert.ok(r.stale, 'checked more than ' + C.STALE_DAYS + ' days ago');
// nobody looked this client up, or the notice does not name the client
r = X.forItem(item({ agency: 'City of Elm', rec: { src: 'elm', origin: 'texas', raw: {} } }), {});
assert.ok(!r.known && r.client === 'City of Elm' && r.people === 0 && r.groups.length === 0);
r = X.forItem(item({ agency: 'Client not named on BidNet', clientUnknown: true, title: 'Pine County engineering services' }), {});
assert.ok(!r.known && r.client === '', 'an unnamed client is never guessed from the title');

// ---- what a file must carry
const broken = JSON.parse(JSON.stringify(data));
broken.clients[0].people[0].url = 'http://pine.example.gov';            // not https
broken.clients[0].people.push({ name: 'No Source', title: 'Clerk' });
broken.clients[0].news[0].kind = 'rumor';
broken.clients[1].checked = 'last week';
broken.clients[2].people[1].when = '(';
broken.clients.push({ id: 'county', name: 'Twice', match: {}, checked: '2026-12-01', people: [] });
broken.items['t:x'] = { checked: '2026-12-01', note: 'No link.' };
const bad = C.problems(broken).join('\n');
['needs the https link', 'kind must be one of', 'needs the day it was checked', 'when is not a valid pattern', 'id is used twice', 'match needs srcs or agency', 'has no people and no news', 'a note needs the https link'].forEach((t) => assert.ok(bad.includes(t), 'reported: ' + t));
assert.strictEqual(C.problems({}).length, 1);

// ---- inside the Intel room
const peps = { firms: ['A One, Inc.'], recs: [] };
const room = I.build(peps, [], data);
const flood = item({ id: 't:bf:pine:7', ids: ['t:bf:pine:7'], title: 'RFQ for the Pine County Flood District: Mill Creek basins', type: 'drain' });
let x = room.forItem(flood, { today: '2026-12-20' });
assert.ok(x.client && x.client.known);
let h = UI.html(x, { agency: 'Pine County', noticeUrl: 'https://bids.example.gov/7', open: true });
assert.ok(h.indexOf('Client key contacts') < h.indexOf('class="irace"'), 'the client comes before the race');
['Who to know at <b>Pine County Flood District</b>', '2 people and 1 news item', 'last checked on <b>Dec 10, 2026</b>', 'About this job', 'Two detention basins on Mill Creek.', 'Gil Hart', 'Cy Odum', 'Executive Director',
  'On the notice', 'Open the notice', 'News and appointments', 'Nov 2, 2026', 'Departure', 'This solicitation is open.', 'The district bars contact', 'District purchasing rules', 'href="https://flood.example.gov/about"']
  .forEach((t) => assert.ok(h.includes(t), 'markup has: ' + t));
assert.ok(!UI.html(x, { agency: 'Pine County' }).includes('This solicitation is open.'), 'no caution on work that is not open yet');
assert.ok(/2 key contacts/.test(UI.summary(x)), 'the folded line counts the contacts');
// phone, email and the day a person started
h = UI.html(room.forItem(item(), { today: '2026-12-20' }), { agency: 'Pine County' });
assert.ok(h.includes('href="tel:5550100100"') && h.includes('href="mailto:ana.ruiz@pine.example.gov"') && h.includes('since Mar 2024') && h.includes('Check it yourself') && h.includes('Staff directory'));
// a client on file whose people work on other kinds of jobs: says so instead of counting "0 people"
const waterOnly = JSON.parse(JSON.stringify(data)); waterOnly.clients[0].people.shift();
h = UI.html(I.build(peps, [], waterOnly).forItem(item(), { today: '2026-12-20' }), { agency: 'Pine County' });
assert.ok(h.includes('No person is on file at <b>Pine County</b> for this kind of job, only 1 news item') && !/0 people/.test(h));
// a client nobody looked up: says so and offers two searches; an unnamed client: says that; no file: says that
h = UI.html(room.forItem(item({ agency: 'City of Elm', rec: { src: 'elm', origin: 'texas', raw: {} } }), {}), { agency: 'City of Elm' });
assert.ok(/Nobody has looked up City of Elm yet/.test(h) && /google\.com\/search\?q=%22City%20of%20Elm%22/.test(h) && !/News and appointments/.test(h));
h = UI.html(room.forItem(item({ agency: 'Client not named on BidNet', clientUnknown: true }), {}), { agency: '', clientUnknown: true });
assert.ok(/BidNet does not name the client, so there is nobody to look up/.test(h));
x = I.build(peps, []).forItem(item(), {});
assert.strictEqual(x.client, null); assert.ok(/list of client contacts did not load/.test(UI.html(x, { agency: 'Pine County' })));
// names and notes are escaped
const evil = JSON.parse(JSON.stringify(data)); evil.clients[0].people[0].name = '<script>x</script>'; evil.clients[0].name = '<img src=x>';
assert.ok(!/<script|<img/i.test(UI.html(I.build(peps, [], evil).forItem(item(), {}), { agency: 'Pine County' })), 'researched text is escaped');

// ---- the committed file
const real = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'contacts.json'), 'utf8'));
assert.deepStrictEqual(C.problems(real), [], 'radar/data/contacts.json is fit to ship');
assert.ok(real.clients.length >= 15, 'clients: ' + real.clients.length);
real.clients.forEach((c) => (c.news || []).forEach((n) => assert.ok(n.date <= c.checked, c.id + ': news dated after the day it was checked')));
const R = C.build(real);
const names = (it) => { const g = R.forItem(it, {}).groups; return [].concat.apply([], g.map((q) => q.people.map((p) => p.title))); };
const tx = names(item({ agency: 'TxDOT', title: 'CEI, Bryan District, IH 45 Segment 2B', type: 'cei', rec: { src: 'bonfire-txdot', origin: 'texas', raw: { dept: 'PEPS' } } }));
assert.ok(tx.some((t) => /PEPS/.test(t)) && tx.includes('Bryan District Engineer') && !tx.includes('Houston District Engineer'), 'TxDOT: the procurement division and that district\'s engineer');
assert.deepStrictEqual(R.forItem(item({ agency: 'Texas Department of Transportation', title: 'TxDOT Aviation Division- Notice to Consultants', rec: { src: 'esbd', origin: 'texas', raw: {} } }), {}).groups.map((g) => g.id), ['txdot-aviation'], 'TxDOT Aviation is its own shop');
assert.deepStrictEqual(R.forItem(item({ agency: 'Harris County', title: 'RFSQ - Engineering Services for the Harris County Flood Control District', rec: { src: 'bonfire-harriscountytx', origin: 'texas', raw: {} } }), {}).groups.map((g) => g.id), ['hcfcd']);
assert.deepStrictEqual(R.forItem(item({ agency: 'Harris County', title: 'RFSQ - Traffic Engineering Services for Harris County Office of the County Engineer', rec: { src: 'bonfire-harriscountytx', origin: 'texas', raw: {} } }), {}).groups.map((g) => g.id), ['harris-county']);
assert.ok(!R.forItem(item({ agency: 'Galveston County', title: 'Texas Parks & Wildlife Department Target Range Program Engineering Services', rec: { src: 'bonfire-galvestoncountytx', origin: 'texas', raw: {} } }), {}).groups.some((g) => g.id === 'tpwd'), 'a client named in a title only is not the client');
// outside Texas: a Caltrans district job gets that district's director (12 is not 1), two counties of one name stay apart,
// a county's airport contacts show on airport jobs only, and a federal job is matched by its office, not its department
const ca = names(item({ agency: 'Caltrans', title: 'A&E On-Call Land Surveys', type: 'road', rec: { src: 'caltrans-lar', origin: 'national', raw: { office: 'District 12' } } }));
assert.ok(ca.includes('District 12 Director') && !ca.includes('District 1 Director') && ca.includes('Director'), 'Caltrans: ' + ca.join(', '));
assert.ok(!R.forItem(item({ agency: 'Orange County, Florida', title: 'CEI services', rec: { src: 'opengov-orangecountyfl', origin: 'state', raw: {} } }), {}).groups.some((g) => g.id === 'oc-ca'), 'Orange County, Florida is not Orange County, California');
assert.deepStrictEqual(R.forItem(item({ agency: 'Broward County', title: 'Environmental Planning and Consulting Services at FLL and HWO', rec: { src: 'bonfire-broward', origin: 'state', raw: {} } }), {}).groups.map((g) => g.id), ['broward-aviation']);
assert.ok(!R.forItem(item({ agency: 'Broward County', title: 'Roadway design services', rec: { src: 'bonfire-broward', origin: 'state', raw: {} } }), {}).known, 'the airport director is not shown on a county road job');
const fed = (office) => R.forItem(item({ agency: 'Dept of Defense', title: 'A-E services', rec: { src: 'sam', origin: 'national', raw: { subagency: 'DEPT OF THE ARMY', office: office } } }), {});
assert.deepStrictEqual(fed('W072 ENDIST HUNTINGTON').groups.map((g) => g.id), ['usace-huntington']);
assert.ok(!fed('W6QK ACC-RI').known, 'another Army office gets no borrowed contacts');

// ---- the app loads the file with the Intel room's other records, and keeps it for offline use
const page = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8'), app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
assert.ok(page.indexOf('src="contacts.js"') > 0 && page.indexOf('src="contacts.js"') < page.indexOf('src="intel.js"'), 'contacts.js loads before intel.js');
assert.ok(/var DEEP = \[[^\]]*'data\/contacts\.json'\]/.test(app) && /'data\/contacts\.json': 'client contacts'/.test(app), 'the app downloads the contacts file and can say when it is missing');
const files = require('../shared/cache.js').files('radar');
assert.ok(files.includes('./contacts.js') && files.includes('./data/contacts.json'), 'saved for offline use');
console.log('contacts tests passed');
