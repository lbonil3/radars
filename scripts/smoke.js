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
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/net::ERR_FAILED|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await p.goto(base + url); await p.waitForTimeout(1500);
    return { p, ctx, errs };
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
    await check('radar: list, sheet, star, notes, filters, every view', async () => {
      const { p, ctx, errs } = await page('/radar/', w, theme);
      must(await p.locator('#list .rcard').count() > 0, 'no cards');
      must(await p.isVisible('#brief'), 'briefing hidden');
      must(await p.locator('#list .rcard .fit').count() > 0, 'no fit chips');
      for (const o of ['texas', 'national', 'all']) { await p.click('[data-origin="' + o + '"]'); await p.waitForTimeout(150); must(await p.locator('#list .rcard').count() > 0, 'no cards for ' + o); }
      await p.click('[data-stage="pipeline"]'); await p.waitForTimeout(150); await p.click('[data-stage="pipeline"]');
      await p.locator('#list [data-open]').first().click(); await p.waitForTimeout(250);
      must(await p.isVisible('#sheet'), 'sheet did not open');
      const id = await p.locator('#sheet [data-star]').getAttribute('data-star');
      await p.locator('#sheet [data-star]').click(); await p.waitForTimeout(150);
      await p.fill('#sheet textarea[name="notes"]', 'smoke note'); await p.click('#sheet [data-capsave]'); await p.waitForTimeout(150);
      must(await p.evaluate((i) => i in JSON.parse(localStorage.getItem('radar.watch') || '{}') && JSON.parse(localStorage.getItem('radar.capture'))[i].notes === 'smoke note', id), 'star or note not saved');
      // go / no-go check, past projects, and the letter draft
      await p.click('#sheet [data-gng]'); await p.waitForTimeout(150);
      must(await p.isVisible('#gngBox .gng') && await p.locator('#gngBox .gngrows li').count() > 2, 'go / no-go panel');
      await p.click('#sheet [data-draft]'); await p.waitForTimeout(150);
      must(await p.isVisible('#letterText') && /pleased to submit/.test(await p.inputValue('#letterText')), 'letter draft');
      await p.click('#letterSheet [data-firm-open]'); await p.waitForTimeout(150);
      await p.setInputFiles('#projFile', { name: 'projects.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeffProject name,Client,Year\n"Brays Bayou channel",HCFCD,2024\n') }); await p.waitForTimeout(300);
      must(await p.locator('#firmSheet .projrow').count() === 1, 'pasted project listed');
      must(await p.evaluate(() => JSON.parse(localStorage.getItem('radar.firm')).projects[0].client === 'HCFCD'), 'project saved');
      await p.keyboard.press('Escape'); await p.waitForTimeout(150);
      must(await p.isHidden('#firmSheet') && await p.isVisible('#sheet'), 'Escape closes only the top sheet');
      await p.click('#gngBox [data-gng-save]'); await p.waitForTimeout(200);
      must(await p.evaluate((i) => /Go \/ no-go check/.test(JSON.parse(localStorage.getItem('radar.capture'))[i].reason), id), 'decision saved from the check');
      await p.keyboard.press('Escape'); await p.waitForTimeout(150);
      await p.click('#btnMore'); await p.waitForTimeout(150);
      must(await p.isVisible('#adv') && await p.isVisible('#btnFit') && await p.isVisible('#syncBar'), 'drawer rows');
      await p.click('#btnFit'); await p.waitForTimeout(150); must(await p.isVisible('#fitSheet'), 'fit sheet');
      await p.click('[data-fit-save]'); await p.click('#advClose');
      for (const t of ['map', 'watch', 'insights', 'list']) { await p.click('.tabs [data-tab="' + t + '"]'); await p.waitForTimeout(200); }
      await p.click('.tabs [data-tab="map"]'); await p.locator('#map path[data-state="TX"]').click(); await p.waitForTimeout(150);
      must(await p.locator('#mapSide [data-map-list]').count() === 1, 'map state pick');
      must(await p.locator('#watchCount').textContent() !== '', 'watch count');
      must(!errs.length, errs.join(' | ')); await ctx.close();
    });
    await check('old addresses forward to Radar', async () => {
      for (const app of ['national', 'texas']) {
        const { p, ctx, errs } = await page('/' + app + '/', w, theme);
        must(/\/radar\/$/.test(new URL(p.url()).pathname), app + ' did not forward: ' + p.url());
        must(await p.locator('#list .rcard').count() > 0, 'radar did not load after forwarding from ' + app);
        must(!errs.length, errs.join(' | ')); await ctx.close();
      }
    });
  }
  await browser.close(); srv.close();
  if (fails.length) { console.error('smoke failed:\n' + fails.join('\n')); process.exit(1); }
  console.log('smoke ok');
})();
