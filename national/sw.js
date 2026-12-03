/* The old app here was merged into Radar (../radar/). This worker replaces the old one, clears its caches and
   removes itself, so an installed copy of the old app picks up the forwarding page. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return /^radars-(national|texas)-/.test(k); }).map(function (k) { return caches.delete(k); })); })
    .then(function () { return self.registration.unregister(); })
    .then(function () { return self.clients.matchAll(); })
    .then(function (cs) { cs.forEach(function (c) { if (c.navigate) c.navigate(c.url); }); }));
});
