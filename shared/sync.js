/* Watchlist sync across devices through one private GitHub Gist (browser global RadarSync; Node module for tests).
   Each app keeps its own file in the gist (national.json / texas.json), in the same format as its backup file.
   A three-way merge against the last synced state keeps adds AND removals from every device:
     on both sides -> kept (newer capture file wins)    only here, was synced before -> removed elsewhere -> dropped
     only here, never synced -> new here -> kept       only remote, was synced before -> removed here -> dropped
   The token is a GitHub token with the "gist" scope only. It is stored on this device and sent only to api.github.com. */
(function (root) {
  'use strict';
  var API = 'https://api.github.com', DESC = 'Radars watchlist sync (private)';
  var K = { token: 'radars.sync.token', gist: 'radars.sync.gist' };
  function baseKey(app) { return 'radars.sync.base.' + app; }

  function newer(a, b) { if (!a) return b; if (!b) return a; return (b.updated || '') > (a.updated || '') ? b : a; }

  /** Three-way merge of two backup objects (local, remote) against base ids. Pure. Returns the merged backup. */
  function merge3(local, remote, baseIds) {
    local = local || {}; remote = remote || {};
    var base = {}; (baseIds || []).forEach(function (id) { base[id] = 1; });
    var lw = local.watch || {}, rw = remote.watch || {}, out = { app: local.app || remote.app, version: local.version || remote.version || 2, exportedAt: new Date().toISOString(), watch: {}, capture: {}, meta: {} };
    var ids = {}; Object.keys(lw).concat(Object.keys(rw)).forEach(function (id) { ids[id] = 1; });
    Object.keys(ids).forEach(function (id) {
      var inL = !!lw[id], inR = !!rw[id], keep = (inL && inR) || (inL && !inR && !base[id]) || (!inL && inR && !base[id]);
      if (!keep) return;
      out.watch[id] = true;
      var c = newer((local.capture || {})[id], (remote.capture || {})[id]); if (c) out.capture[id] = c;
      var m = ((local.meta || {})[id]) || ((remote.meta || {})[id]); if (m) out.meta[id] = m;
    });
    // saved filter sets: union by name, this device's version wins
    var fs = [], seen = {};
    (local.filtersets || []).concat(remote.filtersets || []).forEach(function (s) { if (s && s.name && !seen[s.name]) { seen[s.name] = 1; fs.push(s); } });
    if (fs.length) out.filtersets = fs;
    return out;
  }
  function sameSet(a, b) { var x = Object.keys((a && a.watch) || {}).sort().join('\n'), y = Object.keys((b && b.watch) || {}).sort().join('\n'); return x === y && JSON.stringify((a && a.capture) || {}) === JSON.stringify((b && b.capture) || {}); }

  // ---------- browser side ----------
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  function api(method, path, body) {
    return fetch(API + path, { method: method, headers: { authorization: 'Bearer ' + get(K.token), accept: 'application/vnd.github+json', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { if (r.status === 401) throw new Error('The token was refused. Paste a new one.'); if (!r.ok) throw new Error('GitHub answered ' + r.status + '.'); return r.status === 204 ? null : r.json(); });
  }
  function findGist() {
    var id = get(K.gist);
    if (id) return api('GET', '/gists/' + id).catch(function () { set(K.gist, null); return findGist(); });
    return api('GET', '/gists?per_page=100').then(function (list) {
      var g = (list || []).filter(function (x) { return x.description === DESC; })[0];
      if (g) { set(K.gist, g.id); return api('GET', '/gists/' + g.id); }
      return api('POST', '/gists', { description: DESC, public: false, files: { 'README.md': { content: 'Radars watchlist sync. Each app keeps its watchlist and capture notes here. Delete this gist to reset sync.' } } })
        .then(function (n) { set(K.gist, n.id); return n; });
    });
  }

  var cfg = null, busy = false, timer = null, lastErr = null, lastAt = null;
  function status() { return { on: !!get(K.token), busy: busy, error: lastErr, at: lastAt }; }
  function report() { if (cfg && cfg.onStatus) cfg.onStatus(status()); }

  /** Pull, merge, apply locally, push. Safe to call often. */
  function now() {
    if (!cfg || !get(K.token) || busy) return Promise.resolve(status());
    busy = true; lastErr = null; report();
    var file = cfg.app + '.json';
    return findGist().then(function (g) {
      var f = g.files && g.files[file], remoteText = f && f.content, remote = null;
      var p = f && f.truncated && f.raw_url ? fetch(f.raw_url).then(function (r) { return r.text(); }) : Promise.resolve(remoteText);
      return p.then(function (t) {
        try { remote = t ? JSON.parse(t) : null; } catch (e) { remote = null; }
        var local = JSON.parse(cfg.getText());
        var base = []; try { base = JSON.parse(get(baseKey(cfg.app)) || '[]'); } catch (e) { base = []; }
        var merged = merge3(local, remote, base);
        if (!sameSet(merged, local)) cfg.applyText(JSON.stringify(merged));
        set(baseKey(cfg.app), JSON.stringify(Object.keys(merged.watch)));
        if (remote && sameSet(merged, remote)) return null;
        var files = {}; files[file] = { content: JSON.stringify(merged, null, 1) };
        return api('PATCH', '/gists/' + g.id, { files: files });
      });
    }).then(function () { lastAt = new Date().toISOString(); }).catch(function (e) { lastErr = e.message || String(e); })
      .then(function () { busy = false; report(); return status(); });
  }
  /** Ask for a sync soon (debounced), e.g. after a star or a note changes. */
  function soon() { if (!get(K.token)) return; clearTimeout(timer); timer = setTimeout(now, 4000); }

  function init(o) {
    cfg = o;
    if (get(K.token)) setTimeout(now, 800);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') now(); });
    setInterval(function () { if (document.visibilityState === 'visible') now(); }, 5 * 60000);
    report();
  }
  function connect(token) { set(K.token, String(token || '').trim()); set(K.gist, null); return now(); }
  function disconnect() { set(K.token, null); set(K.gist, null); if (cfg) set(baseKey(cfg.app), null); lastErr = null; lastAt = null; report(); }

  var apiObj = { merge3: merge3, sameSet: sameSet, init: init, now: now, soon: soon, connect: connect, disconnect: disconnect, status: status, KEYS: K, DESC: DESC };
  if (typeof module !== 'undefined' && module.exports) module.exports = apiObj;
  else root.RadarSync = apiObj;
})(typeof window !== 'undefined' ? window : this);
