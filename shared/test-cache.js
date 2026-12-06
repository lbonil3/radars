// Shared PWA cache lists. Run: node shared/test-cache.js
const assert = require('assert');
const fs = require('fs'), path = require('path');
const C = require('./cache.js');
const root = path.resolve(__dirname, '..');

assert.strictEqual(C.VERSION, 39);
assert.strictEqual(C.name('home'), 'radars-home-v39');
assert.strictEqual(C.name('radar'), 'radars-radar-v39');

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

for (const [rel, script, app] of [['radar/sw.js', '../shared/cache.js', 'radar'], ['sw.js', './shared/cache.js', 'home']]) {
  const sw = fs.readFileSync(path.join(root, rel), 'utf8');
  assert.ok(sw.indexOf("importScripts('" + script + "')") >= 0, rel + ' importScripts cache.js');
  assert.ok(sw.indexOf("RadarCache.name('" + app + "')") >= 0 && sw.indexOf("RadarCache.files('" + app + "')") >= 0, rel + ' uses the shared list');
}
const app = fs.readFileSync(path.join(root, 'radar/app.js'), 'utf8');
assert.ok(/navigator\.serviceWorker\.register\('sw\.js'\)/.test(app) && /location\.protocol === 'https:' \|\| location\.hostname === 'localhost'/.test(app), 'Radar registers sw.js on HTTPS or localhost only');

console.log('shared cache tests passed');
