/* "My firm" settings sheet and fit chips, shared by both radars (browser global RadarFitUI).
   The profile is saved on this device (radars.fit.profile) and used by both apps. Display and sort only. */
(function () {
  'use strict';
  var FIT = window.RadarFit;
  var esc = function (s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var store = null; try { store = window.localStorage; } catch (e) { store = null; }
  var profile = FIT.load(store), cache = {};

  function get() { return profile; }
  function scoreOf(id, facts) { if (!cache[id]) cache[id] = FIT.score(facts, profile); return cache[id]; }
  function chip(id, facts) {
    var s = scoreOf(id, facts);
    return '<span class="fit fit-' + s.level + '" title="' + esc('Fit for my firm: ' + s.reasons.join('; ')) + '">Fit ' + s.score + '</span>';
  }
  function summary() {
    var w = profile.work.map(function (k) { return FIT.WORK[k].label; }).join(', ');
    return w + (profile.states.length ? ' · ' + profile.states.join(', ') : ' · any state');
  }
  function money(v) { return '$' + (v >= 1e6 ? (v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'M' : v.toLocaleString('en-US')); }

  /** Open the settings sheet. agencies: names to offer as favorite clients. onSave: called after saving. */
  function open(agencies, onSave) {
    var el = document.getElementById('fitSheet');
    if (!el) { el = document.createElement('div'); el.id = 'fitSheet'; el.className = 'fitsheet'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'My firm'); document.body.appendChild(el); }
    var p = profile, all = Object.keys(FIT.WORK).filter(function (k) { return k !== 'engineering'; });
    var ag = (agencies || []).slice().sort();
    el.innerHTML = '<div class="fitbg" data-fit-close></div><div class="fitcard">' +
      '<div class="fithead"><h2>My firm</h2><button type="button" class="btn small" data-fit-close>Close</button></div>' +
      '<p class="fitlead">Tell the radar what you chase. Every record gets a <b>fit score</b> from 0 to 100 with the reasons, and you can sort by it. Nothing is hidden. Saved on this device and used by both radars.</p>' +
      '<h3>Your work <span class="hint">tick what you do; the first ticked counts most</span></h3><div class="fitwork">' +
      all.map(function (k) { var on = p.work.indexOf(k) >= 0; return '<label class="chip' + (on ? ' on' : '') + '"><input type="checkbox" value="' + k + '"' + (on ? ' checked' : '') + '> ' + esc(FIT.WORK[k].label) + '</label>'; }).join('') + '</div>' +
      '<h3>Your states <span class="hint">two-letter codes, comma-separated; empty = anywhere</span></h3><input class="fitin" id="fitStates" value="' + esc(p.states.join(', ')) + '" placeholder="TX, LA" autocomplete="off">' +
      '<h3>Fee range you chase <span class="hint">only scored when the source states a fee</span></h3><div class="fitrow"><label>From <input class="fitin" id="fitMin" inputmode="numeric" value="' + esc(money(p.feeMin)) + '"></label><label>to <input class="fitin" id="fitMax" inputmode="numeric" value="' + esc(money(p.feeMax)) + '"></label></div>' +
      '<h3>Favorite clients <span class="hint">+10 each</span></h3><div class="fitag">' + (ag.length ? ag.map(function (a) { var on = p.agencies.indexOf(a) >= 0; return '<label class="chip small' + (on ? ' on' : '') + '"><input type="checkbox" value="' + esc(a) + '"' + (on ? ' checked' : '') + '> ' + esc(a) + '</label>'; }).join('') : '<p class="hint">No agencies loaded yet.</p>') + '</div>' +
      '<h3>Words that mean "not for us" <span class="hint">comma-separated; −30</span></h3><input class="fitin" id="fitAvoid" value="' + esc(p.avoid.join(', ')) + '" autocomplete="off">' +
      '<div class="fitfoot"><button type="button" class="btn" data-fit-reset>Reset to defaults</button><button type="button" class="btn pri" data-fit-save>Save</button></div></div>';
    el.hidden = false; document.body.classList.add('fit-open');
    var first = el.querySelector('.fitwork input'); if (first) first.focus();
    el.onchange = function (e) { var l = e.target.closest('label.chip'); if (l) l.classList.toggle('on', e.target.checked); };
    el.onclick = function (e) {
      if (e.target.closest('[data-fit-close]')) { close(); return; }
      if (e.target.closest('[data-fit-reset]')) { profile = FIT.save(store, null); cache = {}; close(); if (onSave) onSave(); return; }
      if (e.target.closest('[data-fit-save]')) {
        var num = function (s) { s = String(s).replace(/[$,\s]/g, '').toLowerCase(); var m = /^([\d.]+)(m|k)?$/.exec(s); return m ? +m[1] * (m[2] === 'm' ? 1e6 : m[2] === 'k' ? 1e3 : 1) : null; };
        var list = function (s) { return String(s).split(',').map(function (x) { return x.trim(); }).filter(Boolean); };
        var picked = function (sel) { return Array.prototype.map.call(el.querySelectorAll(sel + ' input:checked'), function (i) { return i.value; }); };
        var lo = num(document.getElementById('fitMin').value), hi = num(document.getElementById('fitMax').value);
        profile = FIT.save(store, { work: picked('.fitwork'), states: list(document.getElementById('fitStates').value), agencies: picked('.fitag'), feeMin: lo === null ? profile.feeMin : lo, feeMax: hi === null ? profile.feeMax : hi, avoid: list(document.getElementById('fitAvoid').value) });
        cache = {}; close(); if (onSave) onSave();
      }
    };
    el.onkeydown = function (e) { if (e.key === 'Escape') close(); };
  }
  function close() { var el = document.getElementById('fitSheet'); if (el) el.hidden = true; document.body.classList.remove('fit-open'); }

  window.RadarFitUI = { get: get, scoreOf: scoreOf, chip: chip, summary: summary, open: open, close: close, reset: function () { cache = {}; } };
})();
