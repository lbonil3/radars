/* Radar watchlist: stars and capture notes for the one overall radar (browser global RadarWatch; Node module for tests).
   Ids are the combined ids ('n:<id>' National, 't:<id>' Texas). On first run it copies the two old watchlists in, once,
   and it reads backups from the old apps too. Storage is passed in, so everything here is testable without a browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../shared/capture.js'));
  else root.RadarWatch = factory(root.RadarCapture);
})(typeof window !== 'undefined' ? window : this, function (CP) {
  'use strict';
  var K = { watch: 'radar.watch', cap: 'radar.capture', migrated: 'radar.migrated', filters: 'radar.filters', sets: 'radar.filtersets' };
  var APP = CP.APPS.radar.id;

  function readObj(store, key) {
    try { var v = store ? JSON.parse(store.getItem(key) || 'null') : null; return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch (e) { return null; }
  }
  function write(store, key, v) { try { if (store) store.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } }

  /** Copy the old National and Texas watchlists (and their notes) into the combined one. Runs once per device.
      Returns { watch, capture, moved } where moved counts stars brought over this time. */
  function migrate(store, nowIso) {
    var w = readObj(store, K.watch) || {}, c = readObj(store, K.cap) || {}, moved = 0;
    var done = false; try { done = !!(store && store.getItem(K.migrated)); } catch (e) { done = true; }
    if (done) return { watch: w, capture: c, moved: 0 };
    var nw = readObj(store, 'national.watch') || readObj(store, 'nr.watch') || {}, nc = readObj(store, 'national.capture') || readObj(store, 'nr.capture') || {};
    Object.keys(nw).forEach(function (id) {
      var k = 'n:' + id; if (!w[k]) { w[k] = { at: nowIso || '' }; moved++; }
      if (nc[id] && !c[k]) c[k] = CP.clean(nc[id]);
    });
    var tw = readObj(store, 'texas.watch') || readObj(store, 'opportunityRadar.watch.v1') || {};
    Object.keys(tw).forEach(function (id) {
      var e = tw[id] && typeof tw[id] === 'object' ? tw[id] : {}, k = 't:' + id;
      if (!w[k]) { w[k] = { at: e.at || nowIso || '' }; moved++; }
      if (!c[k]) {
        var cap = e.cap ? CP.clean(e.cap) : CP.blank();
        if (!cap.snap && (e.t || e.a || e.u)) cap = CP.clean(Object.assign({}, cap, { snap: { title: e.t, agency: e.a, url: e.u, state: 'TX' } }));
        if (!CP.isEmpty(cap) || cap.snap) c[k] = cap;
      }
    });
    write(store, K.watch, w); write(store, K.cap, c);
    try { if (store) store.setItem(K.migrated, nowIso || '1'); } catch (e) { /* private mode */ }
    return { watch: w, capture: c, moved: moved };
  }

  /** The small summary kept next to a note, so the CSV still works when a later snapshot drops the record.
      fee is only a stated consultant fee; any other dollar figure goes to notFee with its label. */
  function snapOf(r, asOf) {
    return CP.clean({ snap: {
      title: r.title, agency: r.agency, state: r.state, status: r.stage, src: r.srcLabel, url: r.url, asOf: asOf || '',
      fee: r.fee ? r.fee.v : null, feeKind: r.fee ? r.fee.label : '', notFee: r.value ? r.value.v : null, notFeeKind: r.value ? r.value.label : ''
    } }).snap;
  }

  function makeBackup(watch, caps, sets, nowIso) {
    var b = CP.makeBackup(watch, caps, nowIso, APP); b.filtersets = sets || []; return b;
  }
  /** Read a backup from this radar or from either old app (old ids get their prefix). */
  function parseBackup(text) {
    var tries = [[APP, ''], [CP.APPS.national.id, 'n:'], [CP.APPS.texas.id, 't:']];
    for (var i = 0; i < tries.length; i++) {
      var p = CP.parseBackup(text, tries[i][0]);
      if (!p.ok) { if (/not a BonRadar capture/.test(p.error)) continue; return p; }
      var pre = tries[i][1], w = {}, c = {};
      Object.keys(p.watch).forEach(function (id) { w[pre && id.indexOf(pre) !== 0 ? pre + id : id] = true; });
      Object.keys(p.capture).forEach(function (id) { c[pre && id.indexOf(pre) !== 0 ? pre + id : id] = p.capture[id]; });
      var j = {}; try { j = JSON.parse(String(text).replace(/^﻿/, '')); } catch (e) { j = {}; }
      return { ok: true, watch: w, capture: c, skipped: p.skipped, from: pre === 'n:' ? 'National Radar' : pre === 't:' ? 'Texas Opportunity' : 'BonRadar', filtersets: Array.isArray(j.filtersets) ? j.filtersets : [] };
    }
    return { ok: false, error: 'That is not a BonRadar backup file.' };
  }

  /** A small store object: the app calls these and never touches localStorage keys itself. */
  function open(store, nowIso) {
    var m = migrate(store, nowIso), watch = m.watch, cap = m.capture;
    var sets = []; try { sets = JSON.parse(store.getItem(K.sets) || '[]') || []; } catch (e) { sets = []; }
    var api = {
      moved: m.moved, K: K,
      has: function (id) { return !!watch[id]; },
      ids: function () { return Object.keys(watch); },
      map: function () { return watch; },
      toggle: function (id, rec) {
        if (watch[id]) { delete watch[id]; }
        else { watch[id] = { at: new Date().toISOString() }; if (rec) { var c = api.cap(id); if (!c.snap) { c.snap = snapOf(rec, ''); cap[id] = c; write(store, K.cap, cap); } } }
        return write(store, K.watch, watch) && !!watch[id];
      },
      cap: function (id) { return cap[id] ? CP.clean(cap[id]) : CP.blank(); },
      setCap: function (id, entry, rec) {
        var e = CP.clean(entry); e.updated = new Date().toISOString();
        if (!e.snap && rec) e.snap = snapOf(rec, ''); else if (!e.snap && cap[id] && cap[id].snap) e.snap = cap[id].snap;
        cap[id] = e; if (!watch[id]) { watch[id] = { at: e.updated }; write(store, K.watch, watch); }
        return write(store, K.cap, cap);
      },
      sets: function () { return sets; },
      saveSets: function (s) { sets = s; write(store, K.sets, s); },
      backup: function () { return makeBackup(watch, cap, sets, new Date().toISOString()); },
      restore: function (text, mode) {
        var p = parseBackup(text); if (!p.ok) return p;
        var next = CP.applyBackup({ watch: watch, capture: cap }, p, mode || 'merge');
        var old = Object.assign({}, watch);
        Object.keys(watch).forEach(function (k) { delete watch[k]; });
        Object.keys(next.watch).forEach(function (k) { watch[k] = old[k] && typeof old[k] === 'object' ? old[k] : { at: '' }; });
        cap = next.capture;
        if (p.filtersets && p.filtersets.length) { var seen = {}; sets = sets.concat(p.filtersets).filter(function (s) { if (!s || !s.name || seen[s.name]) return false; seen[s.name] = 1; return true; }); write(store, K.sets, sets); }
        write(store, K.watch, watch); write(store, K.cap, cap);
        return p;
      }
    };
    return api;
  }

  return { K: K, APP: APP, migrate: migrate, snapOf: snapOf, makeBackup: makeBackup, parseBackup: parseBackup, open: open };
});
