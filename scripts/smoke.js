#!/usr/bin/env node
// Browser smoke test: loads the home page and the app (BonRadar) in Chromium at phone and desktop widths, in Day and Night,
// and walks every view and the main controls, failing on any page error or console error.
// This tests behavior, not source text, so the big app files can be split up safely later.
// Needs Playwright (npm i --no-save playwright && npx playwright install chromium). Run: node scripts/smoke.js
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('smoke: playwright not installed, skipped'); process.exit(0); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.pdf': 'application/pdf' };
// net.fail / net.hang: a pattern of paths the server answers with an error, or never answers (a dead connection), until told otherwise.
// net.down: the server hangs up on every request (no connection at all). The browser's own offline mode does not reach the requests
// a service worker makes in every Playwright version, and a worker treats an error answer and no answer differently, so the
// no-connection checks use both.
// net.pages: answer the way GitHub Pages does. Every file comes with "Cache-Control: max-age=600" (the browser may reuse its own
// copy for ten minutes without asking) and an ETag (so the server can answer "not changed"). The other checks leave it off.
// net.next: the server publishes the next release: the same files with the release number one higher (see STAMPS).
// net.stale: { re, times }: files still served from the release before, for that many requests (a page and a script of two releases).
const net = { fail: null, hang: null, down: false, held: [], pages: false, next: false, stale: null };
function netOk() { net.fail = null; net.hang = null; net.down = false; net.pages = false; net.next = false; net.stale = null; net.held.splice(0).forEach((r) => r.destroy()); }
// Where a release carries its number. shared/test-cache.js checks that the three agree.
const STAMPS = { '/shared/cache.js': /(var VERSION = )(\d+)(;)/, '/radar/index.html': /(<html lang="en" data-build=")(\d+)(">)/, '/radar/app.js': /(\n  var BUILD = )(\d+)(;)/ };
function published(p, f) {
  const body = fs.readFileSync(f);
  let next = net.next && !!STAMPS[p];
  if (next && net.stale && net.stale.times > 0 && net.stale.re.test(p)) { net.stale.times--; next = false; }
  if (!next) return body;
  const out = body.toString('utf8').replace(STAMPS[p], (m, a, n, z) => a + (Number(n) + 1) + z);
  if (out === body.toString('utf8')) throw new Error('smoke: no release number found in ' + p);
  return Buffer.from(out);
}
function serve() {
  return new Promise((res) => {
    const s = http.createServer((q, r) => {
      let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
      if (net.down) { q.socket.destroy(); return; }
      if (net.hang && net.hang.test(p)) { net.held.push(r); return; }
      if (net.fail && net.fail.test(p)) { r.writeHead(503); r.end(); return; }
      const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
      if (net.pages) {
        const body = published(p, f), etag = '"' + crypto.createHash('md5').update(body).digest('hex') + '"', head = { etag, 'cache-control': 'max-age=600' };
        if (q.headers['if-none-match'] === etag) { r.writeHead(304, head); r.end(); return; }
        r.writeHead(200, Object.assign({ 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }, head)); r.end(body); return;
      }
      r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
    }).listen(0, () => res(s));
  });
}

(async () => {
  const srv = await serve(), base = 'http://localhost:' + srv.address().port;
  const browser = await chromium.launch();
  const fails = [];
  async function page(url, w, theme) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    await ctx.addInitScript((t) => { try { localStorage.setItem('radars.theme', t); } catch (e) { /* */ } }, theme);
    await ctx.route('https://**', (r) => r.abort()); // no network beyond the local server
    const p = await ctx.newPage(), errs = watch(p);
    await p.goto(base + url); await p.waitForTimeout(1500);
    return { p, ctx, errs };
  }
  function watch(p) {
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message + ' @ ' + String(e.stack).split('\n').slice(1,3).join(' ')));
    p.on('console', (m) => { if (m.type() === 'error' && !/net::ERR_FAILED|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    return errs;
  }
  async function check(name, fn) { try { await fn(); console.log('  ok  ' + name); } catch (e) { fails.push(name + ': ' + e.message.split('\n')[0]); console.log('  FAIL ' + name + ': ' + e.message.split('\n')[0]); } }
  const must = (c, m) => { if (!c) throw new Error(m); };

  for (const [w, theme] of [[390, 'day'], [1300, 'night']]) {
    console.log('width ' + w + ', ' + theme);
    await check('home: headline, today\'s numbers, the filter scene, the tour', async () => {
      const { p, ctx, errs } = await page('/', w, theme);
      must(await p.isVisible('.hero h1') && await p.isVisible('.hero a.btn[href="radar/"]'), 'headline and Open BonRadar');
      must(await p.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'night', 'the home page always wears the night look');
      await p.waitForFunction(() => !/Checking/.test(document.getElementById('stUS').textContent), null, { timeout: 5000 });
      // today's numbers are counted from home/stats.json, and only then is the filter scene switched on
      await p.waitForFunction(() => document.documentElement.classList.contains('flt'), null, { timeout: 5000 });
      const n = await p.evaluate(async () => { const D = RadarHomeStats.derive(await (await fetch('home/stats.json')).json(), RadarHomeStats.todayCentral()); return { want: D.openNow.toLocaleString('en-US'), got: document.querySelector('.week [data-n="openNow"]').textContent, left: D.groups.length, rows: document.querySelectorAll('#fltPlainList li').length }; });
      must(n.got === n.want && n.rows === n.left && n.left > 0, 'open now on the home page: ' + n.got + ' vs ' + n.want + ', reasons ' + n.rows + ' vs ' + n.left);
      must(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the home page scrolls sideways');
      // the filter scene draws as the page scrolls: the counter runs from the records read down to what is left
      const to = (sel, k) => p.evaluate(([q, f]) => { const r = document.querySelector(q).getBoundingClientRect(); window.scrollTo({ top: window.scrollY + r.top + (r.height - window.innerHeight) * f, behavior: 'instant' }); }, [sel, k]);
      await to('#filter', 0.75);
      await p.waitForFunction(() => document.getElementById('fltNumLabel').textContent === 'left on the list', null, { timeout: 3000 });
      must(await p.evaluate(() => { const c = document.getElementById('fltDots'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; }), 'the filter scene drew nothing');
      // the tour: on wide screens one phone stays in place and shows the screen being described, with the part outlined
      await to('.step[data-shot="sheet"]', 0);
      if (w >= 960) await p.waitForFunction(() => { const im = document.querySelector('#stageScreen img.on'); return !!im && /sheet\.webp$/.test(im.src) && im.naturalWidth > 0 && !!document.querySelector('#stageScreen .hl.on') && !!document.querySelector('.step[data-shot="sheet"] .calls li.on'); }, null, { timeout: 5000 });
      else { await p.waitForFunction(() => { const im = document.querySelector('.step[data-shot="sheet"] .shot img'); return !!im && im.naturalWidth > 0; }, null, { timeout: 5000 }); must(!(await p.isVisible('.stage')), 'the pinned phone is for wide screens only'); }
      must(!errs.length, errs.join(' | ')); await ctx.close();
    });
    await check('radar: open now, coming up, sheet, save, pass, notes, pursuits, settings', async () => {
      const { p, ctx, errs } = await page('/radar/', w, theme);
      const cards = async (v) => p.locator('#' + v + ' [data-open]').count(); // cards on phones, table rows on wide screens
      must(await cards('nowList') + await cards('soonList') > 0, 'no cards in Open now or Coming up');
      must(await p.isVisible('#nowHead svg.tline'), 'deadline strip');
      for (const o of ['texas', 'national', 'all']) { await p.click('[data-where="' + o + '"]'); await p.waitForTimeout(120); }
      await p.click('.tabs [data-tab="soon"]'); await p.waitForTimeout(150);
      must(await p.isVisible('#soonHead .mbars') && await cards('soonList') > 0, 'coming up list');
      // Texas first: both parts are headed, and "By date" merges them again
      must(await p.locator('#soonHead .order [data-home="tx"].on').count() === 1 && await p.locator('#soonList :is(.rhead, tr.rdiv)').count() === 2, 'coming up is not split Texas first');
      await p.click('#soonHead [data-home="off"]'); await p.waitForTimeout(120);
      must(await p.locator('#soonList :is(.rhead, tr.rdiv)').count() === 0, 'By date still shows the Texas split');
      await p.click('#soonHead [data-home="tx"]'); await p.waitForTimeout(120);
      must(await p.isVisible('#soonHead details.cover'), 'the note on what Other states covers');
      // "What Radar leaves out" says the same as that note: read once a week, and the large agencies outside Texas are read
      const left = await p.locator('#leftoutBody').textContent();   // textContent: the details block is closed
      must(/public records a week\./.test(left) && !/records a day/.test(left), 'what Radar leaves out: the reading is weekly');
      must(/bid portals of \d+ large agencies/.test(left) && /Every other city, county, flood district and state bid site in other states is not read\./.test(left), 'what Radar leaves out: the large agencies in other states are read');
      if (w >= 900) must(await p.locator('#soonList table.otable').count() === 1, 'desktop table');
      if (w >= 900) { await p.click('#soonList [data-sort="money"]'); await p.waitForTimeout(100); }
      const id = await p.locator('#soonList [data-open]').first().getAttribute('data-open');
      await p.locator('#soonList [data-open] :is(h3, .ttl b)').first().click(); await p.waitForTimeout(200);
      must(await p.isVisible('#sheet') && await p.isVisible('#sheetTitle'), 'sheet did not open');
      // the detail screen is short: the checklist and the Intel room are folded under a one-line summary each
      must(await p.locator('#sheetDeep details[data-fold][data-ready]').count() === 2 && await p.locator('#sheetDeep details[open]').count() === 0, 'checklist and Intel room are not folded');
      must(/\d+ for · \d+ against/.test(await p.textContent('#sheetDeep [data-fold="gng"] summary')), 'checklist summary line');
      // the Intel room opens with the client: the people to know there and the contact on the notice
      must(/Client key contacts/.test(await p.textContent('#sheetDeep [data-fold="intel"] .kclient h3')) && /On the notice/.test(await p.textContent('#sheetDeep [data-fold="intel"] .kclient')), 'the Intel room has no client key contacts');
      if (w < 900) must(await p.evaluate(() => document.getElementById('sheetBody').scrollHeight) < 1500, 'detail screen is long again');
      // the browser's Back closes the detail screen and stays in the app
      await p.goBack(); await p.waitForTimeout(250);
      must(!(await p.isVisible('#sheet')) && /\/radar\/$/.test(new URL(p.url()).pathname), 'Back did not close the detail screen: ' + p.url());
      await p.locator('#soonList [data-open] :is(h3, .ttl b)').first().click(); await p.waitForTimeout(200);
      await p.click('#sheet [data-dec="Go"]'); await p.waitForTimeout(150);
      await p.fill('#capNotes', 'smoke note'); await p.click('#sheet [data-savenotes]'); await p.waitForTimeout(150);
      must(await p.evaluate(() => { const c = JSON.parse(localStorage.getItem('radar.capture') || '{}'); return Object.values(c).some((e) => e.decision === 'Go' && e.notes === 'smoke note'); }), 'decision or note not saved');
      await p.click('#sheet details.tools summary'); await p.waitForTimeout(100);
      must(await p.locator('#sheet .gngrows li').count() > 1, 'go / no-go checklist');
      await p.click('#sheet [data-draft]'); await p.waitForTimeout(150);
      must(await p.isVisible('#letterText') && /pleased to submit/.test(await p.inputValue('#letterText')), 'letter draft');
      await p.keyboard.press('Escape'); await p.waitForTimeout(150);
      await p.keyboard.press('Escape'); await p.waitForTimeout(150);
      const before = await cards('soonList');
      await p.locator('#soonList [data-pass]').nth(1).click(); await p.waitForTimeout(150);
      must(await cards('soonList') === before - 1 || before === 1, 'pass hides the card');
      await p.click('.tabs [data-tab="mine"]'); await p.waitForTimeout(150);
      must(await cards('mineList') >= 1 && /Pursuing/.test(await p.textContent('#mineList')), 'my pursuits');
      must(id && (await p.textContent('#cMine')) !== '', 'pursuit count');
      // Early signs: the programs by where they stand, a program's screen with its sourced facts, the projects in design, the
      // council agendas; a program marked "Pursue" lands in My pursuits
      await p.click('.tabs [data-tab="early"]'); await p.waitForSelector('#earlyList [data-open^="p:"]', { timeout: 15000 });
      must(await p.isVisible('#earlyHead .estages') && await p.locator('#earlyList .egrp').count() >= 3 && Number(await p.textContent('#cEarly')) >= 10, 'early signs: programs by where they stand');
      await p.locator('#earlyList [data-open^="p:"] h3').first().click(); await p.waitForTimeout(200);
      must(await p.isVisible('#sheet') && /Open the program page/.test(await p.textContent('#sheetBody')) && await p.locator('#sheetBody .pfacts li a[href^="https://"]').count() >= 1, 'a program screen with its sourced facts');
      await p.click('#sheetBody [data-dec="Go"]'); await p.waitForTimeout(150);
      await p.goBack(); await p.waitForTimeout(250);
      must(!(await p.isVisible('#sheet')), 'Back did not close the program screen');
      await p.click('#earlyHead [data-early="projects"]'); await p.waitForTimeout(150);
      must(await p.locator('#earlyList .pj').count() >= 20 && await p.isVisible('#earlyHead .mbars'), 'early signs: projects in design');
      await p.click('#earlyHead [data-early="council"]'); await p.waitForTimeout(150);
      must(/early signs?/i.test(await p.textContent('#earlyHead')), 'early signs: council agendas');
      // a council sign is a date and its wording side by side: the wording has the card's width, not the date's narrow column
      if (await p.locator('#earlyList .sig').count()) {
        const sigCard = await p.locator('#earlyList .sig').first().boundingBox(), sigText = await p.locator('#earlyList .sig .sbody').first().boundingBox();
        must(sigText.width > sigCard.width * 0.6, 'a council sign: its wording is squeezed into ' + Math.round(sigText.width) + ' of ' + Math.round(sigCard.width) + ' pixels');
        must(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the council agendas view is wider than the screen');
      }
      // opportunities: the single projects inside a program, by where design stands. Each has a page of its own: the facts as the
      // client states them, BonRadar's reading under its own name, the council records that name it, and a way to its program and back
      await p.click('#earlyHead [data-early="opps"]'); await p.waitForSelector('#earlyList [data-open^="o:"]', { timeout: 5000 });
      must(await p.isVisible('#earlyHead .esteps') && await p.locator('#earlyList [data-open^="o:"]').count() >= 10 && /Design is ahead/.test(await p.locator('#earlyList .egrp').first().textContent()), 'early signs: opportunities by where design stands');
      must(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the opportunities view is wider than the screen');
      // many programs are broken out now: a long group shows its first cards, and one tap shows the rest
      const capped = await p.locator('#earlyList [data-open^="o:"]').count();
      must(capped <= 40 && await p.locator('#earlyList [data-earlyall]').count() >= 1, 'a long group of opportunities is not cut short: ' + capped);
      await p.locator('#earlyList [data-earlyall]').first().click(); await p.waitForTimeout(200);
      must(await p.locator('#earlyList [data-open^="o:"]').count() >= 150 && await p.locator('#earlyList [data-earlyall]').count() === 0, 'Show all did not show every opportunity');
      await p.click('#earlyHead [data-estate="AR"]'); await p.waitForTimeout(150);
      must(await p.locator('#earlyList [data-open^="o:"]').count() >= 8 && !/, TX/.test(await p.textContent('#earlyList')), 'the Arkansas chip shows Arkansas opportunities only');
      await p.click('#earlyHead [data-estate=""]'); await p.waitForTimeout(100);
      // the requests that clients have announced on their own lists of upcoming work: the soonest six, the rest one tap away, each opening its page
      must(/Requests the clients have announced/.test(await p.textContent('#earlyHead .easks')) && await p.locator('#earlyHead .easks > ol > li').count() === 6, 'the announced requests stand in the head of the opportunities');
      await p.click('#earlyHead .easks details summary'); await p.waitForTimeout(100);
      must(await p.locator('#earlyHead .easks li:visible').count() >= 14, 'the other announced requests did not open');
      await p.click('#earlyHead .easks [data-goto="o:dwu-flood-2027"]'); await p.waitForTimeout(250);
      must(await p.isVisible('#sheet') && /Request planned for summer 2027/.test(await p.textContent('#sheetBody')) && /A plan, not a promise/.test(await p.textContent('#sheetBody')) && /Curran Stokes/.test(await p.textContent('#sheetBody')), 'an announced request opens its page, with the season the client gives');
      await p.goBack(); await p.waitForTimeout(250);
      must(!(await p.isVisible('#sheet')), 'Back did not close the page of an announced request');
      // a project that a state fund pays for is shown under the town that hires the designer; a search finds it
      await p.fill('#q', 'clarksville'); await p.waitForTimeout(250);
      must(await p.locator('#earlyList [data-open="o:aw-clarksville"]').count() === 1 && /City of Clarksville/.test(await p.textContent('#earlyList [data-open="o:aw-clarksville"]')), 'a search finds a town that a state fund pays for');
      await p.fill('#q', 'peak complete'); await p.waitForTimeout(250);
      await p.locator('#earlyList [data-open="o:dal-peak"] h3').click(); await p.waitForTimeout(200);
      await p.waitForFunction(() => /No record found|that hires? a firm and names? this project|did not download/.test(document.getElementById('sheetBody').textContent), null, { timeout: 8000 });
      must(/Council District 2, 7/.test(await p.textContent('#sheetBody')) && /start date of 2027/.test(await p.textContent('#sheetBody')), 'a Dallas project page: its district and what the handout says');
      await p.goBack(); await p.waitForTimeout(250);
      await p.fill('#q', ''); await p.waitForTimeout(250);
      must(/programs with no project pages/.test(await p.textContent('#earlyHead')), 'the head of the list names the programs that have no project pages');
      await p.click('#earlyHead details.cover summary'); await p.waitForTimeout(100);
      await p.click('#earlyHead details.cover [data-goto="p:okc-2025-bond"]'); await p.waitForTimeout(250);
      must(await p.isVisible('#sheet') && /No single projects broken out/.test(await p.textContent('#sheetBody')) && /Oklahoma City/.test(await p.textContent('#sheetBody')), 'a program named in the head of the list opens its page');
      await p.goBack(); await p.waitForTimeout(250);
      await p.locator('#earlyList [data-open="o:fw-altamesa-east"] h3').click(); await p.waitForTimeout(200);
      const ob = await p.textContent('#sheetBody');
      must(await p.isVisible('#sheet') && /Open the project sheet/.test(ob) && /BonRadar's reading/.test(ob) && /not a statement by the client/.test(ob) && /Has a firm been hired for it\?/.test(ob), 'an opportunity page: its reading and the council records');
      must(await p.isVisible('#sheetBody .otrack') && await p.locator('#sheetBody .pfacts li a[href^="https://"]').count() >= 2, 'an opportunity page: the track and its sourced facts');
      await p.click('#sheetBody [data-goto="p:fw-2026-bond"]'); await p.waitForTimeout(200);
      must(/Opportunities inside/.test(await p.textContent('#sheetBody')) && await p.locator('#sheetBody .orow').count() >= 10, 'an opportunity leads to its program, which lists its opportunities');
      await p.goBack(); await p.waitForTimeout(250);
      must(/BonRadar's reading/.test(await p.textContent('#sheetBody')), 'Back did not return to the opportunity page');
      await p.goBack(); await p.waitForTimeout(250);
      must(!(await p.isVisible('#sheet')), 'Back did not close the opportunity page');
      await p.click('#earlyHead [data-early="programs"]'); await p.waitForTimeout(100);
      // the states as chips, and the dated steps that are still ahead
      must(await p.isVisible('#earlyHead .eahead') && /in \d+ days/.test(await p.textContent('#earlyHead .eahead')), 'early signs: the dates ahead');
      await p.click('#earlyHead [data-estate="AR"]'); await p.waitForTimeout(150);
      must(await p.locator('#earlyList [data-open^="p:"]').count() >= 8 && !/, TX/.test(await p.textContent('#earlyList')), 'the Arkansas chip shows Arkansas programs only');
      must(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the programs view is wider than the screen');
      await p.click('#earlyHead [data-estate=""]'); await p.waitForTimeout(100);
      // a program with no project pages says why on its own screen
      await p.fill('#q', 'plano'); await p.waitForTimeout(250);
      await p.locator('#earlyList [data-open="p:plano-2025-bond"] h3').click(); await p.waitForTimeout(200);
      must(/No single projects broken out/.test(await p.textContent('#sheetBody')), 'a program with no project pages says why');
      await p.goBack(); await p.waitForTimeout(250); await p.fill('#q', ''); await p.waitForTimeout(250);
      await p.click('.tabs [data-tab="mine"]'); await p.waitForTimeout(150);
      must(await p.locator('#mineList [data-open^="p:"]').count() === 1, 'a pursued program is in My pursuits');
      if (w >= 900) must(await p.locator('#mineList table.otable tbody tr').count() >= 2, 'My pursuits as a table keeps every saved row, whatever the sort');
      await p.click('#btnSettings'); await p.waitForTimeout(150);
      must(await p.isVisible('#settings') && await p.isVisible('#syncBar') && await p.locator('#health .hrow').count() === 3, 'settings');
      await p.goBack(); await p.waitForTimeout(250);
      must(!(await p.isVisible('#settings')) && /\/radar\/$/.test(new URL(p.url()).pathname), 'Back did not close Settings');
      await p.click('#btnSettings'); await p.waitForTimeout(150);
      await p.click('#btnFirm'); await p.waitForTimeout(150);
      await p.setInputFiles('#projFile', { name: 'projects.csv', mimeType: 'text/csv', buffer: Buffer.from('﻿Project name,Client,Year\n"Brays Bayou channel",HCFCD,2024\n') }); await p.waitForTimeout(300);
      must(await p.evaluate(() => JSON.parse(localStorage.getItem('radar.firm')).projects[0].client === 'HCFCD'), 'project saved');
      // a return visit draws the saved lists before any data file has arrived
      must(await p.evaluate(() => (localStorage.getItem('radar.board') || '').length > 1000), 'the lists were not saved for the next visit');
      // A second window with the same saved data and no service worker, so the hold below is real: a service worker
      // would answer from its own copy, and older Playwright versions cannot hold the requests a service worker makes.
      const ctx2 = await browser.newContext({ viewport: { width: w, height: 900 }, storageState: await ctx.storageState(), serviceWorkers: 'block' });
      await ctx2.route('https://**', (r) => r.abort());
      await ctx2.route('**/*.json', async (r) => { await new Promise((res) => setTimeout(res, 4000)); r.continue().catch(() => {}); });   // every data file is held for 4 seconds
      const p2 = await ctx2.newPage(), errs2 = watch(p2);
      await p2.goto(base + '/radar/', { waitUntil: 'commit' }); await p2.waitForSelector('#mineList [data-open]', { timeout: 3000 });   // My pursuits is the open tab
      must(/checking for newer/.test(await p2.textContent('#fresh')) && await p2.locator('#nowList [data-open]').count() > 0, 'saved lists did not show first');
      await p2.waitForFunction(() => !/checking for newer|Loading/.test(document.getElementById('fresh').textContent), null, { timeout: 20000 });
      must(await p2.locator('#nowList [data-open]').count() > 0, 'lists after the data arrived');
      must(!errs2.length, errs2.join(' | ')); await ctx2.close();
      must(!errs.length, errs.join(' | ')); await ctx.close();
    });
    await check('old addresses forward to Radar', async () => {
      for (const app of ['national', 'texas']) {
        const { p, ctx, errs } = await page('/' + app + '/', w, theme);
        must(/\/radar\/$/.test(new URL(p.url()).pathname), app + ' did not forward: ' + p.url());
        must(await p.locator('[data-open]').count() > 0, 'radar did not load after forwarding from ' + app);
        must(!errs.length, errs.join(' | ')); await ctx.close();
      }
    });
    await check('radar: the Home button opens the home page, and Open BonRadar comes back', async () => {
      const { p, ctx, errs } = await page('/radar/', w, theme);
      const b = await p.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), h = r('btnHome'), s = r('btnSettings'); return { w: h.width, h: h.height, left: h.left, right: h.right, top: h.top, sLeft: s.left, vw: window.innerWidth, name: document.getElementById('btnHome').getAttribute('aria-label') }; });
      must(b.w >= 44 && b.h >= 44 && b.left > 0 && b.right <= b.sLeft && b.top >= 0 && b.top < 80, 'the Home button is not a full-size button beside Settings: ' + JSON.stringify(b));
      must(b.name === 'Home page' && await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the Home button has no name, or the header is too wide');
      await p.click('#btnHome'); await p.waitForSelector('.hero h1');
      must(new URL(p.url()).pathname === '/' && await p.isVisible('.hero h1'), 'Home did not open the home page: ' + p.url());
      await p.click('.nav a.pill'); await p.waitForSelector('[data-open]');
      must(/\/radar\/$/.test(new URL(p.url()).pathname), 'Open BonRadar did not come back to the app: ' + p.url());
      must(!errs.length, errs.join(' | ')); await ctx.close();
    });
  }
  // The installed app. Its home page sends you straight to Radar, so the Home button has to ask for the home page by name (?home),
  // or it would bounce back at once. And with no connection the button must never end on a browser error page with no way back.
  console.log('the Home button in the installed app, and with no connection');
  await check('installed app: Home stays on the home page, a plain start still opens Radar', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => { try { Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }); } catch (e) { /* */ } });   // what an iPhone reports inside an installed app
    await ctx.route('https://**', (r) => r.abort());
    const p = await ctx.newPage(), errs = watch(p);
    await p.goto(base + '/'); await p.waitForSelector('[data-open]');
    must(/\/radar\/$/.test(new URL(p.url()).pathname), 'the installed app did not open straight into Radar: ' + p.url());
    must(/\/\?home$/.test(await p.evaluate(() => document.getElementById('btnHome').href)), 'in the installed app the Home button must ask for ?home');
    await p.click('#btnHome'); await p.waitForSelector('.hero h1'); await p.waitForTimeout(800);
    must(new URL(p.url()).pathname === '/' && await p.isVisible('.hero h1'), 'the home page bounced back to Radar: ' + p.url());
    await p.click('.hero a.btn[href="radar/"]'); await p.waitForSelector('[data-open]');
    must(/\/radar\/$/.test(new URL(p.url()).pathname), 'Open BonRadar did not come back to the app: ' + p.url());
    must(!errs.length, errs.join(' | ')); await ctx.close();
  });
  await check('no connection: Home opens the saved home page, even if this device never opened it before', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route('https://**', (r) => r.abort());
    const p = await ctx.newPage(), errs = watch(p);
    await p.goto(base + '/radar/'); await p.waitForSelector('[data-open]');
    // the app asks the home page's worker to save that page: wait until it has, and until that worker is in charge of the home page
    await p.evaluate(async () => {
      for (let i = 0; i < 150; i++) {
        const r = await navigator.serviceWorker.getRegistration('../');
        if (r && r.active && r.active.state === 'activated' && await caches.match(new URL('../index.html', location.href).href)) return;
        await new Promise((res) => setTimeout(res, 100));
      }
      throw new Error('the app did not get the home page saved');
    });
    net.down = true; await ctx.setOffline(true);
    await p.click('#btnHome'); await p.waitForSelector('.hero h1', { timeout: 8000 });
    must(new URL(p.url()).pathname === '/' && await p.isVisible('.hero h1') && await p.isVisible('.nav a.pill'), 'the saved home page did not open: ' + p.url());
    must(await p.evaluate(() => document.fonts.ready.then(() => getComputedStyle(document.querySelector('.nav')).position === 'fixed' && document.fonts.check('500 40px Newsreader'))), 'the saved home page came without its style or its font');
    await p.click('.nav a.pill'); await p.waitForSelector('[data-open]', { timeout: 20000 });
    must(/\/radar\/$/.test(new URL(p.url()).pathname), 'Open BonRadar did not come back to the app with no connection: ' + p.url());
    netOk(); await ctx.setOffline(false);
    must(!errs.length, errs.join(' | ')); await ctx.close();
  });
  await check('no connection and no saved home page: the app says so and stays open', async () => {
    netOk();
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.route('https://**', (r) => r.abort());
    const p = await ctx.newPage(), errs = watch(p);
    await p.goto(base + '/radar/'); await p.waitForSelector('[data-open]');
    await ctx.setOffline(true);
    await p.click('#btnHome'); await p.waitForSelector('#toast:not([hidden])', { timeout: 3000 });
    must(/offline/i.test(await p.textContent('#toast')) && /\/radar\/$/.test(new URL(p.url()).pathname) && await p.locator('[data-open]').count() > 0, 'the app did not stay open with a plain message: ' + p.url());
    await ctx.setOffline(false);
    must(!errs.length, errs.join(' | ')); await ctx.close();
  });
  netOk();
  // Reduced motion, and a week with no numbers file: nothing is pinned or hidden, and the filter is told as a plain list.
  console.log('home page without motion, and without its numbers');
  for (const [name, opts, block] of [['reduced motion', { reducedMotion: 'reduce' }, null], ['numbers file missing', {}, /\/home\/stats\.json$/]]) {
    await check('home: ' + name, async () => {
      net.fail = block;
      const ctx = await browser.newContext(Object.assign({ viewport: { width: 1300, height: 900 }, serviceWorkers: 'block' }, opts));
      await ctx.route('https://**', (r) => r.abort());
      const p = await ctx.newPage(), errs = watch(p);
      await p.goto(base + '/'); await p.waitForTimeout(1200);
      must(!(await p.evaluate(() => document.documentElement.classList.contains('flt'))), 'the scroll scene should be off');
      must(await p.isVisible('#fltPlain') && await p.locator('#fltPlainList li').count() >= 3, 'the plain list of what is left out');
      must(await p.evaluate(() => getComputedStyle(document.querySelector('.filter .pin')).position !== 'sticky'), 'nothing is pinned');
      if (opts.reducedMotion) must(await p.evaluate(() => [...document.querySelectorAll('[data-reveal], #sayText .w, #sayText')].every((e) => getComputedStyle(e).opacity === '1')) && !(await p.isVisible('.stage')), 'with reduced motion every part is shown, still');
      must(/^\d/.test(await p.textContent('.week [data-n="openNow"]')), 'a number is still shown');
      netOk();
      must(!errs.length, errs.join(' | ')); await ctx.close();
    });
  }
  netOk();
  // A phone on a bad connection. The detail screen must never stay on "Loading": a download that fails or goes silent ends in the
  // device's saved copy, or in a plain "did not download" with a Try again that works.
  console.log('bad connection, width 390');
  const DATA = /\/data\/[^/]+\.json$/;
  const state = (p) => p.evaluate(() => { const q = (k) => { const el = document.querySelector('#sheetDeep details[data-fold="' + k + '"]'); return el ? (el.hasAttribute('data-ready') ? 'ready' : el.querySelector('.fv').textContent) : 'none'; }; return { gng: q('gng'), intel: q('intel'), alert: document.getElementById('staleAlert').textContent, fresh: document.getElementById('fresh').textContent, deep: document.getElementById('sheetDeep') ? document.getElementById('sheetDeep').textContent : '' }; });
  async function phone(sw, saved) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: sw ? 'allow' : 'block', storageState: saved });
    await ctx.route('https://**', (r) => r.abort());
    const p = await ctx.newPage(), errs = watch(p);
    return { p, ctx, errs };
  }
  await check('an opportunity has an address of its own', async () => {
    const { p, ctx, errs } = await phone(false);
    await p.goto(base + '/radar/#o:fw-risinger'); await p.waitForSelector('#sheetBody .otrack', { timeout: 15000 });
    must(/West Risinger Road/.test(await p.textContent('#sheetTitle')) && /Copy the link to this page/.test(await p.textContent('#sheetBody')), 'the address did not open the opportunity page');
    await p.waitForFunction(() => !/Looking in the council records/.test(document.querySelector('#sheetDeep').textContent), null, { timeout: 15000 });
    must(/No record found|record of the|records of the|did not download/.test(await p.textContent('#sheetDeep .orec')), 'the council records were not looked up');
    must(errs.length === 0, 'errors: ' + errs.join(' | '));
    await ctx.close();
  });
  const ahead = async (p, sec) => { for (let i = 0; i < sec; i += 5) { await p.clock.fastForward(5000); await p.waitForTimeout(60); } };   // let the time limits pass without waiting for them
  await check('downloads fail: the detail screen says so, and Try again fills it in', async () => {
    const a = await phone(false); await a.p.goto(base + '/radar/'); await a.p.waitForSelector('#nowList [data-open]');
    const id = await a.p.locator('#nowList [data-open]').first().getAttribute('data-open'), saved = await a.ctx.storageState(); await a.ctx.close();
    net.fail = DATA;
    const { p, ctx, errs } = await phone(false, saved);
    await p.goto(base + '/radar/#' + encodeURIComponent(id)); await p.waitForSelector('#sheetDeep details');
    must(/Loading today/.test((await state(p)).intel), 'the saved list did not open the detail screen while loading');
    await p.waitForFunction(() => /Not downloaded/.test(document.querySelector('#sheetDeep [data-fold="intel"] .fv').textContent), null, { timeout: 15000 });
    let s = await state(p);
    must(/Not downloaded/.test(s.gng) && /did not download/.test(s.deep) && !/Still loading/.test(s.deep), 'the folds do not say the data did not download: ' + s.deep.slice(0, 120));
    must(/Could not download today/.test(s.alert), 'no alert for the failed download');
    netOk(); await p.click('#sheetDeep [data-fold="intel"] summary'); await p.click('#sheetDeep [data-fold="intel"] [data-retry]');
    await p.waitForFunction(() => document.querySelectorAll('#sheetDeep details[data-ready]').length === 2, null, { timeout: 15000 });
    s = await state(p);
    must(!/Could not download|did not download/.test(s.alert + s.deep) && !/checking/.test(s.fresh), 'Try again left a failure message: ' + s.alert);
    must(await p.locator('#sheetDeep [data-fold="intel"][open]').count() === 1, 'the Intel room you opened while it was loading closed when it filled in');
    must(!errs.length, errs.join(' | ')); await ctx.close();
  });
  await check('a download goes silent: the rest still shows, and what is missing is named', async () => {
    netOk(); net.hang = /local-awards\.json$/;
    const { p, ctx, errs } = await phone(false); await p.clock.install();
    await p.goto(base + '/radar/'); await p.waitForSelector('#nowList [data-open]', { timeout: 15000 });
    await p.locator('#nowList [data-open] :is(h3, .ttl b)').first().click(); await p.waitForSelector('#sheetDeep details');
    must(/Loading today/.test((await state(p)).intel), 'the Intel room should be loading while a file is silent');
    await ahead(p, 60);
    await p.waitForFunction(() => document.querySelectorAll('#sheetDeep details[data-ready]').length === 2, null, { timeout: 15000 });
    let s = await state(p);
    must(/Some records did not download: city, county and board awards/.test(s.deep), 'the missing award file is not named: ' + s.deep.slice(0, 160));
    netOk(); await p.click('#sheetDeep [data-fold="intel"] summary'); await p.click('#sheetDeep [data-fold="intel"] [data-retry]');
    await p.waitForFunction(() => !/did not download|Loading/.test(document.getElementById('sheetDeep').textContent) && document.querySelectorAll('#sheetDeep details[data-ready]').length === 2, null, { timeout: 15000 });
    must(!errs.length, errs.join(' | ')); await ctx.close();
  });
  await check('every download goes silent on a phone that used the app before: its saved copy fills the detail screen', async () => {
    netOk();
    const { p, ctx, errs } = await phone(true); await p.clock.install();
    await p.goto(base + '/radar/'); await p.waitForSelector('#nowList [data-open]', { timeout: 15000 });
    const id = await p.locator('#nowList [data-open]').first().getAttribute('data-open');
    // Wait until this device really holds its saved copy: the app's own worker is in control and every data file is kept.
    // (A waitForFunction with an async condition does not wait: it asks once and returns the answer, so this asks again by hand.)
    const kept = () => p.evaluate(async () => {
      const c = navigator.serviceWorker.controller; if (!c || !/\/radar\/sw\.js$/.test(c.scriptURL)) return false;
      const files = ['data/peps.json', 'data/local-awards.json', 'data/federal-awards.json', 'data/state-awards.json', '../national/data/national.json', '../national/data/roadway.json', '../national/data/pse.json', '../texas/data/opportunities.json', '../national/data/source-status.json', '../texas/data/source-status.json', '../national/data/portals.json', '../national/data/portals-status.json'];
      for (const f of files) if (!(await caches.match(new URL(f, location.href).href))) return false;
      return true;
    });
    for (const t0 = Date.now(); !(await kept());) { if (Date.now() - t0 > 30000) throw new Error('this device never saved its copy of the data (the app\'s worker did not finish in 30 seconds)'); await new Promise((r) => setTimeout(r, 100)); }
    net.hang = DATA;
    await p.goto(base + '/radar/#' + encodeURIComponent(id)); await p.reload(); await p.waitForSelector('#sheetDeep details');
    try {
      await p.waitForFunction(() => document.querySelectorAll('#sheetDeep details[data-ready]').length === 2, null, { timeout: 10000 });   // well before any time limit: the device's copy
    } catch (e) {   // say what the screen showed and what the device held, so a failure here can be read from the log alone
      const seen = await state(p).catch((x) => ({ error: String(x) }));
      const kept = await p.evaluate(async () => {
        const out = {}, files = ['data/peps.json', 'data/local-awards.json', 'data/federal-awards.json', 'data/state-awards.json', '../national/data/national.json', '../national/data/roadway.json', '../national/data/pse.json', '../texas/data/opportunities.json', '../national/data/source-status.json', '../texas/data/source-status.json', '../national/data/portals.json', '../national/data/portals-status.json'];
        for (const f of files) { const t = Date.now(); let v; try { const r = await Promise.race([caches.match(new URL(f, location.href).href, { ignoreVary: true }), new Promise((res) => setTimeout(() => res('slow'), 4000))]); v = r === 'slow' ? 'slow' : r ? (r.ok ? 'kept, ' + (await Promise.race([r.text().then((x) => x.length + ' chars'), new Promise((res) => setTimeout(() => res('body slow'), 4000))])) : 'status ' + r.status) : 'none'; } catch (x) { v = 'error ' + x.message; } out[f.replace(/^\.\.\//, '')] = v + ', ' + (Date.now() - t) + ' ms'; }
        return { files: out, caches: await caches.keys(), worker: !!navigator.serviceWorker.controller };
      }).catch((x) => ({ error: String(x) }));
      throw new Error(String(e.message).split('\n')[0] + ' | screen: ' + JSON.stringify({ gng: seen.gng, intel: seen.intel, fresh: seen.fresh, alert: seen.alert, deep: String(seen.deep || '').slice(0, 300) }) + ' | device: ' + JSON.stringify(kept) + ' | errors: ' + errs.join(' ; '));
    }
    let s = await state(p);
    must(/checking for newer/.test(s.fresh), 'the saved copy should show while the download is still tried: ' + s.fresh);
    await ahead(p, 60);
    await p.waitForFunction(() => /Could not download today/.test(document.getElementById('staleAlert').textContent), null, { timeout: 15000 });
    s = await state(p);
    must(s.gng === 'ready' && s.intel === 'ready' && !/did not download/.test(s.deep), 'the saved copy did not stay on the detail screen');
    netOk(); await p.keyboard.press('Escape'); await p.waitForTimeout(150); await p.click('#staleAlert [data-retry]');
    await p.waitForFunction(() => document.getElementById('staleAlert').textContent === '' && !/checking/.test(document.getElementById('fresh').textContent), null, { timeout: 15000 });
    must(!errs.length, errs.join(' | ')); await ctx.close();
  });

  // An update. On 2026-12-29 a reload minutes after a release showed the new page (four tabs) run by the app.js and style.css the
  // browser had saved before it: the Early signs tab with nothing in it. These contexts set no route, because a route switches the
  // browser's own file cache off and that cache is what is being tested.
  console.log('an update, width 1280');
  const BUILD = Number(/var VERSION = (\d+);/.exec(fs.readFileSync(path.join(ROOT, 'shared/cache.js'), 'utf8'))[1]);
  async function desk(sw) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: sw ? 'allow' : 'block' });
    const p = await ctx.newPage(), errs = watch(p), n = { loads: 0 };
    p.on('load', () => { n.loads++; });
    return { p, ctx, errs, n };
  }
  // Wait until the page has stopped loading itself again and its lists are filled, then say what is on it.
  async function settled(p, n) {
    for (let seen = -1, t0 = Date.now(); seen !== n.loads && Date.now() - t0 < 40000;) { seen = n.loads; await new Promise((r) => setTimeout(r, 2000)); }
    await p.waitForFunction(() => /\d/.test((document.getElementById('cNow') || {}).textContent || '') && /\d/.test((document.getElementById('cEarly') || {}).textContent || ''), null, { timeout: 20000 }).catch(() => {});
    return Object.assign(await p.evaluate(() => ({ page: Number(document.documentElement.getAttribute('data-build')), script: window.RadarBuild, tabs: document.querySelectorAll('[data-tab]').length,
      early: (document.getElementById('cEarly') || {}).textContent, note: (document.getElementById('radar-renew') || {}).textContent || '' })), { loads: n.loads });
  }
  const whole = (s, build) => s.page === build && s.script === build && s.tabs === 4 && /\d/.test(s.early) && !s.note;
  for (const sw of [true, false]) {
    await check('a release is published while the app is open, then the page is reloaded: the new release, whole' + (sw ? ' (the worker asks the server for every file)' : ' (no worker: the page reloads itself once)'), async () => {
      netOk(); net.pages = true;
      const { p, ctx, errs, n } = await desk(sw);
      await p.goto(base + '/radar/'); let s = await settled(p, n);
      must(whole(s, BUILD), 'the app did not open as build ' + BUILD + ': ' + JSON.stringify(s));
      if (sw) for (const t0 = Date.now(); !(await p.evaluate(() => !!navigator.serviceWorker.controller));) { if (Date.now() - t0 > 30000) throw new Error('the app\'s worker never took over'); await new Promise((r) => setTimeout(r, 100)); }
      net.next = true; n.loads = 0;
      await p.reload(); s = await settled(p, n);
      must(whole(s, BUILD + 1), 'a page and a script of two releases: ' + JSON.stringify(s));
      must(s.loads === (sw ? 1 : 2), 'the page loaded ' + s.loads + ' times');
      await p.click('[data-tab="early"]'); await p.waitForSelector('#earlyList [data-open]', { timeout: 5000 });
      must(!errs.length, errs.join(' | ')); await ctx.close();
    });
  }
  await check('an older page arrives with the newer script: the page reloads itself once and is whole', async () => {
    netOk(); net.pages = true; net.next = true; net.stale = { re: /^\/radar\/index\.html$/, times: 1 };
    const { p, ctx, errs, n } = await desk(false);
    await p.goto(base + '/radar/'); const s = await settled(p, n);
    must(whole(s, BUILD + 1) && s.loads === 2, 'not whole after one reload: ' + JSON.stringify(s));
    must(!errs.length, errs.join(' | ')); await ctx.close();
  });
  await check('a page and a script that stay two releases apart: one reload, then a note with a Reload button, never a loop', async () => {
    netOk(); net.pages = true; net.next = true; net.stale = { re: /^\/radar\/index\.html$/, times: 1e9 };
    const { p, ctx, errs, n } = await desk(false);
    await p.goto(base + '/radar/'); let s = await settled(p, n); await p.waitForTimeout(3000); s.loads = n.loads;
    must(s.loads === 2, 'the page loaded ' + s.loads + ' times');
    must(/was updated a moment ago/.test(s.note) && /\d/.test(s.early), 'no note, or the app did not start: ' + JSON.stringify(s));
    n.loads = 0; await p.click('#radar-renew button'); s = await settled(p, n); await p.waitForTimeout(3000);
    must(n.loads === 1 && /was updated a moment ago/.test(s.note), 'Reload should load the page once more: ' + n.loads + ' loads, ' + JSON.stringify(s));
    must(!errs.length, errs.join(' | ')); await ctx.close();
  });
  netOk();
  await browser.close(); srv.close();
  if (fails.length) { console.error('smoke failed:\n' + fails.join('\n')); process.exit(1); }
  console.log('smoke ok');
})();
