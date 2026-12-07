importScripts('./shared/cache.js');
/* Radars landing page service worker. Precaches the landing shell; stale-while-revalidate for it.
   The home page's pictures (./home/shots/) are saved the first time they are shown, then served the same way.
   The week's numbers (./home/stats.json) come from the network first, and from the saved copy only when offline.
   Requests under ./national/, ./texas/ and ./radar/ are NOT handled (they go straight to the network or to the app's own service worker).
   lbonil3.github.io is shared with other repos: only caches named radars-home-* are ever deleted. */
var CACHE = RadarCache.name('home');
var FILES = RadarCache.files('home');
var PREFIX = 'radars-home-';
var BASE = new URL('./', self.location).href;
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE && k.indexOf(PREFIX) === 0; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
var STATS = 'home/stats.json';
function relOf(url) { return url.indexOf(BASE) === 0 ? url.slice(BASE.length).split(/[?#]/)[0] : null; }
function isShell(url) {
  var rel = relOf(url); if (rel === null) return false;
  if (rel === '' || rel === 'index.html') return true;
  return FILES.indexOf('./' + rel) >= 0 || rel.indexOf('home/') === 0;
}
self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  if (!isShell(req.url)) return; // national/, texas/, radar/ and everything else: pass through untouched
  var key = req.mode === 'navigate' ? './index.html' : req.url.split(/[?#]/)[0];
  if (relOf(req.url) === STATS) { // today's numbers: the network first, the saved copy when there is no connection
    e.respondWith(caches.open(CACHE).then(function (c) {
      return fetch(req).then(function (r) { if (r && r.ok) c.put(key, r.clone()); return r; }).catch(function () { return c.match(key).then(function (hit) { return hit || Response.error(); }); });
    }));
    return;
  }
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(key).then(function (hit) {
      var net = fetch(req).then(function (r) { if (r && r.ok) c.put(key, r.clone()); return r; });
      if (hit) { e.waitUntil(net.catch(function () {})); return hit; }
      return net.catch(function () { return c.match('./index.html'); });
    });
  }));
});
