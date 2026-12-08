// Shared PWA cache lists. Run: node shared/test-cache.js
const assert = require('assert');
const fs = require('fs'), path = require('path');
const C = require('./cache.js');
const root = path.resolve(__dirname, '..');

assert.strictEqual(C.VERSION, 46);
assert.strictEqual(C.name('home'), 'radars-home-v46');
assert.strictEqual(C.name('radar'), 'radars-radar-v46');

const dirOf = { home: root, radar: path.join(root, 'radar') };
for (const app of ['home', 'radar']) {
  const list = C.files(app);
  assert.ok(Array.isArray(list) && list.length, app + ' file list');
  for (const f of list) assert.ok(fs.existsSync(path.resolve(dirOf[app], f === './' ? 'index.html' : f)), app + ' missing ' + f);
  for (const name of ['storage.js', 'theme.js', 'format.js', 'briefing.js', 'design.css', 'fit.js', 'sync.js']) assert.ok(list.join('\n').indexOf('shared/' + name) >= 0, app + ' lists shared/' + name);
}
// every script and stylesheet the Radar page loads is precached
const html = fs.readFileSync(path.join(root, 'radar/index.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"#?]+\.(?:js|css))"/g)) assert.ok(C.files('radar').indexOf(m[1].startsWith('.') ? m[1] : './' + m[1]) >= 0, 'radar caches ' + m[1]);

// so is every script, stylesheet and font the home page needs before anything is shown
const homeHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const m of homeHtml.matchAll(/(?:src|href)="([^"#?]+\.(?:js|css|woff2))"/g)) assert.ok(C.files('home').indexOf('./' + m[1]) >= 0, 'home caches ' + m[1]);
for (const m of fs.readFileSync(path.join(root, 'home/home.css'), 'utf8').matchAll(/url\((fonts\/[^)]+\.woff2)\)/g)) assert.ok(C.files('home').indexOf('./home/' + m[1]) >= 0, 'home caches the font ' + m[1]);
// the home page's pictures and the week's numbers are saved as they are used, the numbers network-first
const homeSw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
assert.ok(/rel\.indexOf\('home\/'\) === 0/.test(homeSw) && /var STATS = 'home\/stats\.json'/.test(homeSw) && /relOf\(req\.url\) === STATS[\s\S]*?return fetch\(req\)/.test(homeSw), 'home sw: pictures saved on first use, numbers from the network first');
assert.ok(C.files('home').indexOf('./home/stats.json') < 0, 'the week\'s numbers are not frozen into the precache');

for (const [rel, script, app] of [['radar/sw.js', '../shared/cache.js', 'radar'], ['sw.js', './shared/cache.js', 'home']]) {
  const sw = fs.readFileSync(path.join(root, rel), 'utf8');
  assert.ok(sw.indexOf("importScripts('" + script + "')") >= 0, rel + ' importScripts cache.js');
  assert.ok(sw.indexOf("RadarCache.name('" + app + "')") >= 0 && sw.indexOf("RadarCache.files('" + app + "')") >= 0, rel + ' uses the shared list');
}
const app = fs.readFileSync(path.join(root, 'radar/app.js'), 'utf8');
assert.ok(/navigator\.serviceWorker\.register\('sw\.js'\)/.test(app) && /location\.protocol === 'https:' \|\| location\.hostname === 'localhost'/.test(app), 'Radar registers sw.js on HTTPS or localhost only');

console.log('shared cache tests passed');
