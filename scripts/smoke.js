#!/usr/bin/env node
// Browser smoke test: loads the home page and Radar in Chromium at phone and desktop widths, in Day and Night,
// and walks every view and the main controls, failing on any page error or console error.
// This tests behavior, not source text, so the big app files can be split up safely later.
// Needs Playwright (npm i --no-save playwright && npx playwright install chromium). Run: node scripts/smoke.js
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('smoke: playwright not installed, skipped'); process.exit(0); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.pdf': 'application/pdf' };
function serve() {
  return new Promise((res) => {
    const s = http.createServer((q, r) => {
      let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
      const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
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
    await check('home', async () => {
      const { p, ctx, errs } = await page('/', w, theme);
      must(await p.isVisible('a.app.one'), 'Radar card');
      await p.waitForFunction(() => !/Checking/.test(document.getElementById('stUS').textContent), null, { timeout: 5000 });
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
      if (w >= 900) must(await p.locator('#soonList table.otable').count() === 1, 'desktop table');
      if (w >= 900) { await p.click('#soonList [data-sort="money"]'); await p.waitForTimeout(100); }
      const id = await p.locator('#soonList [data-open]').first().getAttribute('data-open');
      await p.locator('#soonList [data-open] :is(h3, .ttl b)').first().click(); await p.waitForTimeout(200);
      must(await p.isVisible('#sheet') && await p.isVisible('#sheetTitle'), 'sheet did not open');
      // the detail screen is short: the checklist and the Intel room are folded under a one-line summary each
      must(await p.locator('#sheetDeep details[data-fold][data-ready]').count() === 2 && await p.locator('#sheetDeep details[open]').count() === 0, 'checklist and Intel room are not folded');
      must(/\d+ for · \d+ against/.test(await p.textContent('#sheetDeep [data-fold="gng"] summary')), 'checklist summary line');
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
  }
  await browser.close(); srv.close();
  if (fails.length) { console.error('smoke failed:\n' + fails.join('\n')); process.exit(1); }
  console.log('smoke ok');
})();
