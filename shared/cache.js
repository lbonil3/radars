/* Shared PWA cache names and precache lists. Browser (service worker) + Node, no dependencies. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RadarCache = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // One number per release. radar/index.html (data-build) and radar/app.js (BUILD) carry the same number: see "Updates" in the README.
  var VERSION = 60;
  var SHARED = ['storage.js', 'theme.js', 'capture.js', 'cache.js', 'format.js', 'briefing.js', 'design.css', 'fit.js', 'fit-ui.js', 'sync.js', 'sync-ui.js', 'compete.js'];
  function shared(prefix) { return SHARED.map(function (f) { return prefix + f; }); }
  function name(app) {
    var prefix = app === 'home' ? 'radars-home-' : 'radars-radar-';
    return prefix + 'v' + VERSION;
  }
  function files(app) {
    if (app === 'home') {
      // The home page's own files (style, scripts, the three fonts) are saved with the shell. Its pictures and the week's numbers
      // (home/shots/, home/stats.json) are saved the first time they are shown: see sw.js.
      return ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon.svg', './icons/favicon-32.png',
        './home/home.css', './home/home.js', './home/stats.js', './home/fonts/newsreader-latin-wght-normal.woff2', './home/fonts/newsreader-latin-wght-italic.woff2', './home/fonts/inter-latin-opsz-normal.woff2'].concat(shared('./shared/'));
    }
    if (app === 'radar') {
      return ['./', './index.html', './style.css', './model.js', './pursue.js', './watch.js', './gonogo.js', './firm.js', './tools-ui.js', './contacts.js', './intel.js', './intel-ui.js', './programs.js', './programs-ui.js', './data/programs.json', './data/program-projects.json', './data/council-signals.json', './data/program-opps.json', './data/peps.json', './data/local-awards.json', './data/federal-awards.json', './data/state-awards.json', './data/contacts.json', './app.js', './manifest.webmanifest', '../national/combined.js', '../texas/model.js', '../national/data/national.json', '../national/data/roadway.json', '../national/data/pse.json', '../national/data/source-status.json', '../national/data/portals.json', '../national/data/portals-status.json', '../texas/data/opportunities.json', '../texas/data/source-status.json', '../icons/icon-192.png', '../icons/icon-512.png', '../icons/apple-touch-icon.png', '../icons/favicon.svg', '../icons/favicon-32.png'].concat(shared('../shared/'));
    }
    return [];
  }
  return { VERSION: VERSION, name: name, files: files };
});
