// City bid sites on IonWave: the public list of current bids, read once a week (the owner's decision of 2026-12-09,
// although each site's robots.txt asks crawlers to stay out). Run: node texas/test-ionwave.js
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const M = require('./model.js'), B = require('../scripts/build-opportunities.js');
const page = fs.readFileSync(path.join(__dirname, 'test-fixtures', 'ionwave', 'garland-current.html'), 'utf8');
const garland = M.IONWAVE_SITES.find((s) => s.id === 'garland');
const LIST = '/SourcingEvents.aspx?SourceType=1';

// ---- the sites, and one source each that asks for the list page and nothing else
const ids = ['plano', 'tarrant', 'elpaso', 'allen', 'lancaster', 'littleelm', 'carrollton', 'garland', 'irving', 'denton', 'elliscounty', 'flowermound', 'grapevine', 'prosper', 'utrwd', 'brazosvalley'];
assert.deepStrictEqual(M.IONWAVE_SITES.map((s) => s.id), ids);
assert.strictEqual(M.IONWAVE_LIST_PATH, LIST);
M.IONWAVE_SITES.forEach((w) => {
  assert.ok(/^https:\/\/[a-z-]+\.ionwave\.net$/.test(w.origin), w.origin);
  assert.ok(w.agency && (w.county || w.shared), w.id + ' names its agency and county (a site shared by several agencies has no single county)');
  const s = B.SOURCES.find((x) => x.id === 'ionwave-' + w.id);
  assert.ok(s && typeof s.run === 'function', 'ionwave-' + w.id + ' is a source');
  assert.strictEqual(s.page, w.origin + LIST);
  assert.ok(/robots\.txt/.test(s.name) && /robots\.txt/.test(s.type), 'the source says the site asks crawlers to stay out');
});
assert.strictEqual(M.IONWAVE_SITES.find((s) => s.id === 'carrollton').origin, 'https://carrolltonbids.ionwave.net');
assert.strictEqual(garland.origin, 'https://garlandtx.ionwave.net');

// ---- Garland's page as it stood on 2026-12-09: nine bids, none of them consultant work (substations, lines, home repair)
let out = M.parseIonWave(page, garland, 'ionwave-garland');
assert.strictEqual(out.listed, 9); assert.strictEqual(out.total, 9); assert.strictEqual(out.pages, 1);
assert.deepStrictEqual(out.heads.slice(1), ['Bid Number', 'Bid Title', 'Bid Type', 'Organization', 'Bid Issue Date', 'Bid Close Date/Time']);
assert.strictEqual(out.length, 0, 'an RFB for "Water Treatment Support Services" is a bid, and a planning tool is software');

// ---- the same markup with made-up bids in it (titles and types changed in the test, nothing else)
const cell = (v) => new RegExp('(role="gridcell">)' + v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(</td>)');
function edit(html, i, was, now) {                    // change row i: its title and its type
  const re = new RegExp('<tr class="rg(?:Alt)?Row"[^>]*__' + i + '"[\\s\\S]*?</tr>');
  return html.replace(re, (row) => row.replace(cell(was.title), '$1' + now.title + '$2').replace(cell(was.type), '$1' + now.type + '$2'));
}
let made = edit(page, 2, { title: 'GP&amp;L System Planning Tool', type: 'RFP' }, { title: 'Professional Engineering Services for the Storm Drain Master Plan', type: 'RFQ' });
made = edit(made, 1, { title: 'Water Treatment Support Services', type: 'RFB' }, { title: 'Engineering Design Services for Water Treatment Plant Improvements', type: 'RFQ' });
made = edit(made, 5, { title: 'Condenser Retube Project', type: 'RFB' }, { title: 'Drainage Engineering Design Services', type: 'RFB' });
made = edit(made, 0, { title: 'Newman Substation Rebuild Control Enclosure', type: 'CSP' }, { title: 'Engineering and Construction of the Newman Substation', type: 'CSP' });
made = edit(made, 3, { title: 'Home Rehabilitation - 6006 Townshire Road', type: 'RFB' }, { title: 'RFQ 27-01 Geotechnical Engineering and Materials Testing Services', type: '&nbsp;' });
out = M.parseIonWave(made, garland, 'ionwave-garland');
assert.strictEqual(out.listed, 9);
assert.deepStrictEqual(out.map((r) => r.solNum), ['REQ00003565', 'REQ00003578', 'REQ00003634'], 'the site\'s own type column wins: an RFB or CSP with engineering in its title stays out');
const plan = out[1];
assert.strictEqual(plan.id, 'ionwave:garland:4164', 'the bid id comes from the page\'s script, by row');
assert.strictEqual(plan.url, 'https://garlandtx.ionwave.net/PublicDetail.aspx?bidID=4164&SourceType=1');
assert.strictEqual(plan.title, 'Professional Engineering Services for the Storm Drain Master Plan');
assert.strictEqual(plan.agency, 'City of Garland'); assert.strictEqual(plan.county, 'Dallas'); assert.strictEqual(plan.src, 'ionwave-garland');
assert.strictEqual(plan.date, '2026-12-15'); assert.strictEqual(plan.dept, 'Purchasing'); assert.strictEqual(plan.solType, 'Request for qualifications');
assert.ok(M.isConsultant(plan)); assert.strictEqual(M.aeStatus(plan, '2026-12-09'), 'open'); assert.strictEqual(M.aeStatus(plan, '2026-12-16'), 'past');
assert.ok(plan.kw.length, 'storm drain is a drainage keyword');
const wtp = out[0];
assert.strictEqual(wtp.id, 'ionwave:garland:4184'); assert.strictEqual(wtp.solNum, 'REQ00003565', '"Addendum 1" is not part of the number');
assert.deepStrictEqual(wtp.extra.filter((e) => e[0] === 'Addenda'), [['Addenda', '1']]);
assert.deepStrictEqual(wtp.extra.filter((e) => e[0] === 'Issued'), [['Issued', '2026-11-16']]);
assert.strictEqual(out[2].solType, 'Request for qualifications', 'a blank type column falls back to the title');
out.forEach((r) => assert.ok(!JSON.stringify(r).includes('@'), r.id + ' has no email'));

// ---- columns are found by their headings: another order, no Organization column, no ids in the script
const other = '<html><title>Allen</title><table><thead><tr><th>Bid Close Date/Time</th><th>Bid Title</th><th>Bid Number</th><th>Bid Type</th></tr></thead>' +
  '<tfoot><tr class="rgPager"><td colspan="4"><strong>45</strong> items in <strong>3</strong> pages</td></tr></tfoot><tbody>' +
  '<tr class="rgRow" id="g__0"><td>1/14/2027 02:00:00 PM (CT)</td><td>Request for Qualifications - On-Call Civil Engineering Services</td><td>2027-1-5</td><td>RFQ</td></tr>' +
  '<tr class="rgAltRow" id="g__1"><td>1/21/2027 02:00:00 PM (CT)</td><td>Mowing Services</td><td>2027-1-6</td><td>Bid</td></tr></tbody></table></html>';
const allen = M.IONWAVE_SITES.find((s) => s.id === 'allen');
out = M.parseIonWave(other, allen, 'ionwave-allen');
assert.strictEqual(out.listed, 2); assert.strictEqual(out.total, 45); assert.strictEqual(out.pages, 3); assert.strictEqual(out.length, 1);
assert.strictEqual(out[0].id, 'ionwave:allen:2027-1-5', 'with no bid id the number names the record');
assert.strictEqual(out[0].url, 'https://allentx.ionwave.net' + LIST, 'and the link opens the list');
assert.strictEqual(out[0].date, '2027-01-14'); assert.strictEqual(out[0].dept, null); assert.strictEqual(out[0].county, 'Collin');

// ---- a list with nothing on it is a good read; a page that is not the list is not
const empty = page.replace(/<tbody>[\s\S]*<\/tbody>/, '<tbody><tr class="rgNoRecords"><td colspan="7" style="text-align:left;"><div>No records to display.</div></td></tr></tbody>').replace(/"clientKeyValues":\{[^;]*?\}\},/, '"clientKeyValues":{},');
out = M.parseIonWave(empty, garland, 'ionwave-garland');
assert.ok(out && out.listed === 0 && out.length === 0);
const login = '<html><head><title>Garland, TX Contracts - Login</title></head><body><form>User Name <input> Password <input type="password"></form></body></html>';
assert.strictEqual(M.parseIonWave(login, garland, 'ionwave-garland'), null);
assert.ok(/Page title "Garland, TX Contracts - Login", \d+ characters, no column headings\./.test(M.ionwaveSeen(login)));

// ---- the reader: one request a site, and a block is reported and left alone
(async () => {
  const calls = [];
  const answer = (res) => (url, opts) => { calls.push(url); return Promise.resolve(res); };
  let r = await B.ionwaveBoard(garland, answer({ status: 200, text: page }));
  assert.deepStrictEqual(calls, ['https://garlandtx.ionwave.net' + LIST], 'one request: the list page');
  assert.strictEqual(r.fetched, 9); assert.deepStrictEqual(r.recs, []);
  assert.ok(/9 listed, 0 are A\/E consultant work\. One request a week, no login\..*robots\.txt disallows crawlers/.test(r.note), r.note);

  r = await B.ionwaveBoard(garland, answer({ status: 200, text: made }));
  assert.strictEqual(r.recs.length, 3); assert.ok(Array.isArray(r.recs) && /3 are A\/E consultant work/.test(r.note));

  r = await B.ionwaveBoard(allen, answer({ status: 200, text: other }));
  assert.ok(/Only the first of 3 pages was read \(2 of 45 bids, the ones closing soonest\)/.test(r.note), r.note);

  calls.length = 0;
  r = await B.ionwaveBoard(garland, answer({ status: 403, text: 'Forbidden' }));
  assert.strictEqual(r.status, 'blocked by site'); assert.ok(/HTTP 403, 9 characters/.test(r.note) && /does not try to get around it/.test(r.note));
  r = await B.ionwaveBoard(garland, answer({ status: 200, text: '<html><title>Just a moment...</title><script src="https://challenges.cloudflare.com/x"></script></html>' }));
  assert.strictEqual(r.status, 'blocked by site'); assert.ok(/verification page, HTTP 200, \d+ characters/.test(r.note), r.note);
  r = await B.ionwaveBoard(garland, answer({ status: 202, text: '<html><script src="https://x.token.awswaf.com/x/challenge.js"></script></html>' }));
  assert.strictEqual(r.status, 'blocked by site'); assert.ok(/verification page, HTTP 202/.test(r.note), 'a verification answer is a block whatever its status');
  assert.strictEqual(calls.length, 3, 'a block is not retried');
  // On 2026-12-09 five sites were reported as "verification page" with nothing to tell a real check from a normal page that only
  // loads a verification script. A page that carries the bid list is read; the note of a block now gives the status and the size.
  r = await B.ionwaveBoard(garland, answer({ status: 200, text: made.replace('<head>', '<head><script src="https://x.token.awswaf.com/x/challenge.js" defer></script>') }));
  assert.strictEqual(r.status, undefined); assert.strictEqual(r.fetched, 9); assert.strictEqual(r.recs.length, 3, 'the list is on the page, so it is read');

  await assert.rejects(B.ionwaveBoard(garland, answer({ status: 500, text: 'oops' })), /HTTP 500 for https:\/\/garlandtx\.ionwave\.net/);
  await assert.rejects(B.ionwaveBoard(garland, answer({ status: 200, text: login })), /City of Garland IonWave page was not the list of current bids\. Page title "Garland, TX Contracts - Login"/);
  process.stdout.write('ionwave tests passed\n');   // not console.log: the forecast tests silence it for a moment while both run
})().catch((e) => { console.error(e); process.exit(1); });
