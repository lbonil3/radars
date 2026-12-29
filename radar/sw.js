importScripts('../shared/cache.js');
/* Offline cache for Radar. Network-first, same policy as the classic apps; the data files live in ../national and ../texas.
   "Network" means the server's file as it is now. GitHub Pages lets a browser reuse its own copy of a file for ten minutes without
   asking, each file on its own clock, so a reload right after an update paired the new page with the app.js and style.css saved a
   few minutes earlier (the Early signs tab with nothing in it, 2026-12-29). Every request here is sent with cache "no-cache": the
   browser asks the server each time and gets a short "not changed" answer when its copy is still the current one. */
var CACHE = RadarCache.name('radar');
var FILES = RadarCache.files('radar');
function current(req) { return fetch(req, { cache: 'no-cache' }); }
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES.map(function (u) { return new Request(u, { cache: 'no-cache' }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE && k.indexOf('radars-radar-') === 0; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var url = new URL(req.url); if (url.origin !== location.origin) return;
  e.respondWith(current(req).then(function (r) {
    if (r && r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {}); }
    return r;
  }).catch(function () { return caches.match(req).then(function (m) { return m || caches.match('./index.html'); }); }));
});
