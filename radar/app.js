/* Radar: the one overall radar. National and Texas records in one list, one map, one watchlist.
   This file is only the screen: data rules live in model.js, stars and notes in watch.js, the map drawing in map.js,
   and the shared pieces (briefing, fit, sync, who-wins) in ../shared. Display only: no record or amount is changed. */
(function () {
  'use strict';
  var M = window.RadarModelAll, F = window.RadarFormat, BRIEF = window.RadarBrief, FITUI = window.RadarFitUI, COMP = window.RadarCompete;
  var TOOLS = window.RadarTools, MAP = window.RadarMap, NRC = window.NRC, CP = window.RadarCapture, GEO = window.US_GEO || { states: {} };
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var store = null; try { store = window.localStorage; } catch (e) { store = null; }
  function todayCentral() { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); }

  var W = window.RadarWatch.open(store, new Date().toISOString());
  var S = { all: [], byId: {}, shown: [], f: loadFilters(), sort: 'soon', tab: 'list', rows: 60, today: todayCentral(), gen: {}, health: [], visit: null, comp: null, mapState: null };
  try { S.sort = store.getItem('radar.sort') || 'soon'; S.tab = store.getItem('radar.tab') || 'list'; } catch (e) { /* private mode */ }

  function loadFilters() {
    var f = M.freshFilters();
    try { var s = JSON.parse(store.getItem(W.K.filters) || 'null'); if (s && typeof s === 'object') Object.keys(f).forEach(function (k) { if (k in s && k !== 'watchOnly') f[k] = s[k]; }); } catch (e) { /* keep defaults */ }
    return f;
  }
  function saveFilters() { try { store.setItem(W.K.filters, JSON.stringify(S.f)); } catch (e) { /* private mode */ } }
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(function () { t.hidden = true; }, 3200); }
  function fitOf(r) { return FITUI.scoreOf(r.id, r.facts).score; }
  var ctx = function () { return { today: S.today, watch: W.map(), fitOf: fitOf }; };

  // ---------- small pieces ----------
  var STAGE_TONE = { open: 'ok', forecast: 'acc', pipeline: 'dim', awarded: 'dim', closed: 'faint' };
  function stageLabel(id) { for (var i = 0; i < M.STAGES.length; i++) if (M.STAGES[i].id === id) return M.STAGES[i].label; return id; }
  function cdHtml(r) { if (!r.due || r.stage === 'awarded') return ''; var c = F.countdown(r.due, S.today); return c ? '<span class="cd cd-' + c.tone + '">' + esc(c.text) + '</span>' : ''; }
  function moneyHtml(r, big) {
    if (r.fee) return '<span class="money fee' + (big ? ' big' : '') + '" title="' + esc(r.fee.label) + '">' + M.fmtMoney(r.fee.v) + ' <small>fee</small></span>';
    if (r.value) return '<span class="money val" title="' + esc(r.value.label) + '">' + M.fmtMoney(r.value.v) + ' <small>' + (/design-build/i.test(r.value.label) ? 'D-B value' : 'project cost') + '</small></span>';
    return '';
  }
  function where(r) { return [r.place, r.state].filter(Boolean).join(', '); }
  function card(r) {
    var on = W.has(r.id), cap = on ? W.cap(r.id) : null;
    return '<article class="rcard ' + r.origin + (r.stage === 'closed' ? ' past' : '') + '" data-id="' + esc(r.id) + '">' +
      '<button type="button" class="star' + (on ? ' on' : '') + '" data-star="' + esc(r.id) + '" aria-pressed="' + on + '" aria-label="' + (on ? 'Remove from' : 'Add to') + ' watchlist">' + (on ? '★' : '☆') + '</button>' +
      '<button type="button" class="rmain" data-open="' + esc(r.id) + '">' +
        '<span class="rtop2"><span class="stg stg-' + STAGE_TONE[r.stage] + '">' + esc(stageLabel(r.stage)) + '</span>' + cdHtml(r) + FITUI.chip(r.id, r.facts) +
          (cap && cap.decision !== 'Undecided' ? '<span class="dec dec-' + (cap.decision === 'Go' ? 'go' : 'no') + '">' + esc(cap.decision) + '</span>' : '') + '</span>' +
        '<span class="rt">' + esc(r.title) + '</span>' +
        '<span class="rm">' + esc(r.agency) + (where(r) ? ' · ' + esc(where(r)) : '') + '</span>' +
        (r.why ? '<span class="why">' + esc(r.why) + '</span>' : '') +
        '<span class="rfoot"><span class="src">' + esc(r.srcLabel) + (r.date ? ' · ' + esc(r.dateLabel ? shortLabel(r.dateLabel) + ' ' : '') + esc(M.fmtDate(r.date)) : '') + '</span>' + moneyHtml(r) + '</span>' +
      '</button></article>';
  }
  function shortLabel(l) { l = String(l).replace(/\s*\(.*$/, ''); return l.length > 28 ? '' : l; }

  // ---------- list ----------
  function apply() {
    var f = Object.assign({}, S.f);
    S.shown = M.sort(M.filter(S.all, f, ctx()), S.sort, ctx());
  }
  function renderStages() {
    var base = Object.assign({}, S.f, { stages: [] }), counts = M.countBy(M.filter(S.all, base, ctx()), function (r) { return r.stage; });
    $('stages').innerHTML = M.STAGES.map(function (s) {
      var on = S.f.stages.indexOf(s.id) >= 0;
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-stage="' + s.id + '" aria-pressed="' + on + '" title="' + esc(s.hint) + '">' + esc(s.label) + ' <b>' + (counts[s.id] || 0).toLocaleString('en-US') + '</b></button>';
    }).join('');
    document.querySelectorAll('[data-origin]').forEach(function (b) { var on = b.getAttribute('data-origin') === (S.f.origin || 'all'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    $('qConsult').setAttribute('aria-pressed', String(!!S.f.consult)); $('qConsult').classList.toggle('on', !!S.f.consult);
    $('qFit').setAttribute('aria-pressed', String(S.sort === 'fit')); $('qFit').classList.toggle('on', S.sort === 'fit');
    $('sort').value = S.sort;
    var extra = (S.f.states.length ? 1 : 0) + (S.f.due ? 1 : 0) + (S.f.fitMin ? 1 : 0) + (S.f.agencies.length ? 1 : 0);
    $('fbadge').hidden = !extra; $('fbadge').textContent = extra;
  }
  function renderList() {
    apply(); renderStages();
    var n = S.shown.length, bits = [];
    if (S.f.states.length) bits.push(S.f.states.join(', '));
    if (S.f.due) bits.push('closing within ' + S.f.due + ' days');
    if (S.f.fitMin) bits.push('fit ' + S.f.fitMin + '+');
    $('count').innerHTML = '<b>' + n.toLocaleString('en-US') + '</b> ' + (n === 1 ? 'record' : 'records') + (bits.length ? ' · ' + esc(bits.join(' · ')) : '') +
      (n === 0 ? ' <button type="button" class="linkbtn" data-reset>Reset filters</button>' : '');
    $('list').innerHTML = n ? S.shown.slice(0, S.rows).map(card).join('') :
      '<div class="empty"><b>Nothing matches.</b> Try another stage, turn off “Consultant work only”, or <button type="button" class="linkbtn" data-reset>reset the filters</button>.</div>';
    $('moreRows').hidden = n <= S.rows; $('moreRows').textContent = 'Show ' + Math.min(60, n - S.rows) + ' more of ' + (n - S.rows).toLocaleString('en-US');
    renderBrief();
  }
  function renderBrief() {
    if (!BRIEF) return;
    var watchRecs = W.ids().map(function (id) { return S.byId[id]; }).filter(Boolean);
    BRIEF.render($('brief'), { app: 'radar', today: S.today, records: S.shown.filter(function (r) { return r.stage === 'open'; }), watchRecords: watchRecs, watch: W.map(),
      newIds: S.visit ? S.visit.newIds.filter(function (id) { var r = S.byId[id]; return r && r.consult && (r.stage === 'open' || r.stage === 'forecast'); }) : [],
      firstVisit: S.visit ? S.visit.first : true,
      idOf: function (r) { return r.id; }, titleOf: function (r) { return r.title; }, dueOf: function (r) { return r.stage === 'awarded' ? null : r.due; },
      metaOf: function (r) { return [r.agency, r.state].filter(Boolean).join(' · '); } });
  }

  // ---------- detail sheet ----------
  function rows(pairs) { return '<dl class="facts">' + pairs.filter(function (p) { return p[1] !== null && p[1] !== undefined && p[1] !== ''; }).map(function (p) { return '<dt>' + esc(p[0]) + '</dt><dd>' + esc(p[1]) + '</dd>'; }).join('') + '</dl>'; }
  function reasons(r) {
    var raw = r.raw || {};
    if (r.origin === 'national') return (raw.rules || []).map(function (x) { return x.t; });
    return [raw.why].filter(Boolean);
  }
  function sourceFacts(r) {
    var raw = r.raw || {};
    if (r.origin === 'texas') return (raw.extra || []).slice(0, 10);
    return [['Notice', raw.noticeLabel || raw.noticeType], ['Solicitation number', raw.solNum], ['Office', raw.office], ['NAICS', raw.naics], ['PSC', raw.psc], ['Awarded to', raw.awardee], ['Sectors', (raw.sectors || raw.domains || []).join(', ')], ['First seen', raw.firstSeen]];
  }
  function winners(r) {
    if (!S.comp || !S.comp.size) return '';
    var raw = r.raw || {}, w = S.comp.forAgency(raw.agency || r.agency, raw.subagency || '', 3);
    if (!w.firms.length) return '';
    return '<section class="sec"><h3>Who usually wins here</h3><p class="hint">Past awards in this snapshot for ' + esc(F.tidyTitle(w.scope)) + ' (' + w.awards + '). History, not a prediction.</p><ol class="winners">' +
      w.firms.map(function (f) { return '<li><b>' + esc(f.firm) + '</b> <span class="hint">' + f.wins + ' win' + (f.wins === 1 ? '' : 's') + (f.total ? ' · ' + M.fmtMoney(f.total) + ' stated' : '') + '</span></li>'; }).join('') + '</ol></section>';
  }
  function capForm(r) {
    var c = W.cap(r.id);
    return '<section class="sec"><h3>My notes <span class="hint">saved on this device' + (window.RadarSync && RadarSync.status().on ? ' and synced' : '') + '</span></h3>' +
      '<div class="capgrid" data-cap="' + esc(r.id) + '">' +
      '<label>Go / no-go<select name="decision">' + CP.DECISIONS.map(function (d) { return '<option' + (c.decision === d ? ' selected' : '') + '>' + d + '</option>'; }).join('') + '</select></label>' +
      '<label>Our due date<input type="date" name="due" value="' + esc(c.due) + '"></label>' +
      '<label class="full">Next step<input name="next" value="' + esc(c.next) + '" maxlength="500" placeholder="Call the PM, find a sub…"></label>' +
      '<label class="full">Notes<textarea name="notes" rows="3" maxlength="5000">' + esc(c.notes) + '</textarea></label>' +
      '</div><div class="caprow"><span class="hint" id="capMsg">' + (c.updated ? 'Last saved ' + esc(c.updated.slice(0, 10)) : '') + '</span><button type="button" class="btn small pri" data-capsave="' + esc(r.id) + '">Save notes</button></div></section>';
  }
  function openSheet(id) {
    var r = S.byId[id]; if (!r) return;
    var fit = FITUI.scoreOf(r.id, r.facts), on = W.has(r.id), rs = reasons(r);
    $('sheetBody').innerHTML =
      '<header class="shead"><div class="rtop2"><span class="stg stg-' + STAGE_TONE[r.stage] + '">' + esc(stageLabel(r.stage)) + '</span>' + cdHtml(r) + '<span class="org org-' + r.origin + '">' + (r.origin === 'texas' ? 'Texas local' : 'Nationwide') + '</span></div>' +
      '<button type="button" class="btn small" data-close-sheet aria-label="Close">Close</button></header>' +
      '<h2 id="sheetTitle">' + esc(r.title) + '</h2>' +
      '<p class="sagency">' + esc(r.agency) + (r.sub ? ' · ' + esc(r.sub) : '') + (where(r) ? ' · ' + esc(where(r)) : '') + '</p>' +
      '<div class="sactions">' + (r.url ? '<a class="btn pri" href="' + esc(r.url) + '" target="_blank" rel="noopener">Open the source ↗</a>' : '') +
        '<button type="button" class="btn wbtn' + (on ? ' on' : '') + '" data-star="' + esc(r.id) + '" aria-pressed="' + on + '">' + (on ? '★ On watchlist' : '☆ Add to watchlist') + '</button></div>' +
      '<div class="stools"><button type="button" class="btn tool" data-gng="' + esc(r.id) + '" aria-expanded="false"><span aria-hidden="true">⚖</span> Go / no-go check</button>' +
        '<button type="button" class="btn tool" data-draft="' + esc(r.id) + '"><span aria-hidden="true">✎</span> Draft qualifications letter</button></div><div id="gngBox"></div>' +
      '<div class="skpis">' +
        '<div><span>' + esc(r.dateLabel || 'Date') + '</span><b>' + esc(r.date ? M.fmtDate(r.date) : 'not stated') + '</b></div>' +
        '<div><span>' + (r.fee ? esc(r.fee.label) : r.value ? esc(r.value.label) : 'Fee') + '</span><b>' + (r.fee ? M.fmtMoney(r.fee.v) : r.value ? M.fmtMoney(r.value.v) : 'not stated') + '</b></div>' +
        '<div><span>Fit for my firm</span><b class="fitv fitv-' + fit.level + '">' + fit.score + ' / 100</b></div>' +
      '</div>' +
      (r.why ? '<p class="why">' + esc(r.why) + '</p>' : '') +
      '<section class="sec"><h3>Fit reasons</h3><ul class="reasons">' + fit.reasons.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><button type="button" class="linkbtn" data-fit-edit>Change what my firm does</button></section>' +
      (rs.length ? '<section class="sec"><h3>Why it is listed</h3><ul class="reasons">' + rs.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></section>' : '') +
      winners(r) +
      capForm(r) +
      '<section class="sec"><h3>From the source</h3>' + rows([['Source', r.srcLabel], ['Phase', r.phase]].concat(sourceFacts(r))) + '</section>' +
      '<p class="hint small">Amounts are shown only as the source states them. A project cost or design-build value is never counted as a design fee.</p>';
    $('sheet').hidden = false; document.body.classList.add('sheet-open');
    try { history.replaceState(null, '', '#' + encodeURIComponent(r.id)); } catch (e) { /* file: */ }
    var c = $('sheetBody').querySelector('[data-close-sheet]'); if (c) c.focus();
  }
  // ---------- go / no-go and proposal starter (screens in tools-ui.js) ----------
  function gngOpts(r) {
    var raw = r.raw || {};
    return { today: S.today, fit: FITUI.scoreOf(r.id, r.facts), profile: FITUI.get(), winners: S.comp && S.comp.size ? S.comp.forAgency(raw.agency || r.agency, raw.subagency || '', 3) : null };
  }
  function toggleGng(id, btn) {
    var r = S.byId[id], box = $('gngBox'); if (!r || !box) return;
    var open = !box.innerHTML;
    box.innerHTML = open ? TOOLS.gonogoHtml(r, gngOpts(r)) : '';
    if (btn) btn.setAttribute('aria-expanded', String(open));
    if (open) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function useDecision(id, dec) {
    var r = S.byId[id]; if (!r) return;
    var e = W.cap(id), a = window.RadarGoNoGo.assess(r, Object.assign({ related: TOOLS.related(r) }, gngOpts(r)));
    e.decision = dec; e.reason = ('Go / no-go check (' + S.today + '): ' + a.verdict.label + '. ' + a.rows.map(function (x) { return x.text; }).join(' ')).slice(0, 1000);
    if (W.setCap(id, e, r)) { syncSoon(); refresh(); openSheet(id); toggleGng(id, document.querySelector('[data-gng]')); toast('Saved as ' + dec + ' in your notes, and starred.'); }
    else toast('Could not save on this device (storage is blocked).');
  }

  function closeSheet() {
    if ($('sheet').hidden) return;
    $('sheet').hidden = true; document.body.classList.remove('sheet-open');
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* file: */ }
  }
  function saveCap(id) {
    var box = document.querySelector('[data-cap="' + CSS.escape(id) + '"]'); if (!box) return;
    var e = W.cap(id); ['decision', 'due', 'next', 'notes'].forEach(function (k) { var i = box.querySelector('[name="' + k + '"]'); if (i) e[k] = i.value; });
    if (W.setCap(id, e, S.byId[id])) { $('capMsg').textContent = 'Saved'; syncSoon(); refresh(); } else toast('Could not save on this device (storage is blocked).');
  }

  // ---------- map ----------
  function renderMap() {
    apply();
    var base = M.filter(S.all, Object.assign({}, S.f, { states: [] }), ctx()), counts = M.countBy(base, function (r) { return r.state; }), max = 0;
    Object.keys(counts).forEach(function (k) { if (counts[k] > max) max = counts[k]; });
    $('map').innerHTML = MAP.svg(counts, S.f.states, GEO);
    $('mapLegend').innerHTML = MAP.legend(max);
    var pick = S.mapState || S.f.states[0] || null, side;
    if (pick) {
      var inSt = M.sort(base.filter(function (r) { return r.state === pick; }), S.sort, ctx());
      side = '<h2>' + esc((GEO.states[pick] || {}).n || pick) + ' <span class="hint">' + inSt.length + '</span></h2>' +
        '<p><button type="button" class="btn small pri" data-map-list="' + pick + '">Show ' + inSt.length + ' in the list</button> <button type="button" class="linkbtn" data-map-clear>Clear</button></p>' +
        '<ol class="mlist">' + inSt.slice(0, 8).map(function (r) { return '<li><button type="button" class="bi" data-open="' + esc(r.id) + '">' + cdHtml(r) + '<span class="bt">' + esc(r.title) + '</span><span class="bm">' + esc(r.agency) + '</span></button></li>'; }).join('') + '</ol>';
    } else {
      var top = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 8);
      side = '<h2>Where the work is</h2><p class="hint">' + base.length.toLocaleString('en-US') + ' records in the current filters. Tap a state to see its records.</p>' +
        '<ol class="tops">' + top.map(function (k) { return '<li><button type="button" class="linkbtn" data-map-pick="' + k + '">' + esc((GEO.states[k] || {}).n || k) + '</button><span class="bar"><i style="width:' + Math.round(100 * counts[k] / (max || 1)) + '%"></i></span><b>' + counts[k] + '</b></li>'; }).join('') + '</ol>';
    }
    $('mapSide').innerHTML = side;
  }

  // ---------- watchlist ----------
  function renderWatch() {
    var ids = W.ids(), list = ids.map(function (id) { return S.byId[id]; }).filter(Boolean);
    var gone = ids.filter(function (id) { return !S.byId[id]; });
    list = M.sort(list, 'soon', ctx());
    $('watchCount').textContent = ids.length ? ids.length : '';
    $('watchHint').textContent = ids.length ? ids.length + ' starred. Notes, go / no-go and due dates are saved with each one.' : '';
    $('watchList').innerHTML = (list.length ? list.map(card).join('') : '') +
      gone.map(function (id) { var s = W.cap(id).snap || { title: id }; return '<article class="rcard gone"><button type="button" class="star on" data-star="' + esc(id) + '" aria-label="Remove from watchlist">★</button><div class="rmain"><span class="rt">' + esc(s.title || id) + '</span><span class="rm">' + esc(s.agency || '') + ' · no longer in the latest data' + (s.url ? ' · <a href="' + esc(s.url) + '" target="_blank" rel="noopener">source ↗</a>' : '') + '</span></div></article>'; }).join('') +
      (!ids.length ? '<div class="empty"><b>No stars yet.</b> Tap ☆ on any record to track it here. Stars you made in the older National and Texas apps were brought over automatically.</div>' : '');
  }
  function download(name, type, text) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  // ---------- insights ----------
  function bars(obj, n, label) {
    var keys = Object.keys(obj).sort(function (a, b) { return obj[b] - obj[a]; }).slice(0, n), max = keys.length ? obj[keys[0]] : 1;
    return '<ol class="tops">' + keys.map(function (k) { return '<li><span>' + esc(label ? label(k) : k) + '</span><span class="bar"><i style="width:' + Math.round(100 * obj[k] / max) + '%"></i></span><b>' + obj[k].toLocaleString('en-US') + '</b></li>'; }).join('') + '</ol>';
  }
  function renderInsights() {
    apply();
    var base = M.filter(S.all, Object.assign({}, S.f, { stages: [] }), ctx());
    var open = base.filter(function (r) { return r.stage === 'open'; }), week = open.filter(function (r) { var c = r.due && F.countdown(r.due, S.today); return c && c.days >= 0 && c.days <= 7; });
    var fc = base.filter(function (r) { return r.stage === 'forecast'; }), fees = open.concat(fc).reduce(function (t, r) { return t + (r.fee ? r.fee.v : 0); }, 0);
    var kpi = function (n, l, h) { return '<div class="kpi"><b>' + n + '</b><span>' + esc(l) + '</span>' + (h ? '<small>' + esc(h) + '</small>' : '') + '</div>'; };
    var top = S.comp ? S.comp.top(8) : [];
    var hl = S.health.map(function (h) { return '<li><b>' + esc(h.name) + '</b> <span class="hint">updated ' + esc(h.age) + ' · ' + h.fresh + ' sources fresh' + (h.failing ? ', <span class="bad">' + h.failing + ' failing</span>' : '') + (h.stale ? ', ' + h.stale + ' stale' : '') + '</span></li>'; }).join('');
    $('insights').innerHTML =
      '<p class="hint">Everything here follows your current filters (all stages). Counts only, from the snapshot.</p>' +
      '<div class="kpis">' + kpi(open.length.toLocaleString('en-US'), 'Open now') + kpi(week.length, 'Close in 7 days') + kpi(fc.length.toLocaleString('en-US'), 'Forecast') + kpi(fees ? M.fmtMoney(fees) : '–', 'Stated fees, open + forecast', 'only where the source states a fee') + '</div>' +
      '<div class="igrid">' +
        '<section class="panel"><h3>By stage</h3>' + bars(M.countBy(base, function (r) { return r.stage; }), 5, stageLabel) + '</section>' +
        '<section class="panel"><h3>Busiest agencies</h3>' + bars(M.countBy(base.filter(function (r) { return r.stage === 'open' || r.stage === 'forecast'; }), function (r) { return r.agency; }), 8) + '</section>' +
        '<section class="panel"><h3>By source</h3>' + bars(M.countBy(base, function (r) { return r.srcLabel; }), 10) + '</section>' +
        '<section class="panel"><h3>Who wins most often</h3>' + (top.length ? '<ol class="winners">' + top.map(function (f) { return '<li><b>' + esc(f.firm) + '</b> <span class="hint">' + f.wins + ' wins' + (f.total ? ' · ' + M.fmtMoney(f.total) + ' stated' : '') + '</span></li>'; }).join('') + '</ol><p class="hint">From the award records in this snapshot (' + S.comp.size + '). History, not a prediction.</p>' : '<p class="hint">No award records loaded.</p>') + '</section>' +
        '<section class="panel"><h3>Data health</h3><ul class="health">' + (hl || '<li class="hint">Status files did not load.</li>') + '</ul><p class="hint">Both feeds refresh every morning. <a href="../?home">Full status</a></p></section>' +
      '</div>';
  }

  // ---------- drawer ----------
  var DUE = [[null, 'Any time'], [7, '7 days'], [14, '14 days'], [30, '30 days'], [60, '60 days']], FITS = [[0, 'Any'], [40, '40+'], [60, '60+'], [75, '75+']];
  function renderDrawer() {
    $('dueChips').innerHTML = DUE.map(function (d) { var on = S.f.due === d[0]; return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-due="' + (d[0] || '') + '" aria-pressed="' + on + '">' + d[1] + '</button>'; }).join('');
    $('fitChips').innerHTML = FITS.map(function (d) { var on = (S.f.fitMin || 0) === d[0]; return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-fitmin="' + d[0] + '" aria-pressed="' + on + '">' + d[1] + '</button>'; }).join('');
    var base = M.filter(S.all, Object.assign({}, S.f, { states: [] }), ctx()), c = M.countBy(base, function (r) { return r.state; });
    var keys = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; });
    S.f.states.forEach(function (s) { if (keys.indexOf(s) < 0) keys.unshift(s); });
    $('stateChips').innerHTML = keys.map(function (k) { var on = S.f.states.indexOf(k) >= 0; return '<button type="button" class="chip small' + (on ? ' on' : '') + '" data-statef="' + k + '" aria-pressed="' + on + '" title="' + esc((GEO.states[k] || {}).n || k) + '">' + k + ' <b>' + (c[k] || 0) + '</b></button>'; }).join('');
    var sets = W.sets();
    $('setChips').innerHTML = sets.length ? sets.map(function (s, i) { return '<span class="setchip"><button type="button" class="chip" data-set="' + i + '">' + esc(s.name) + '</button><button type="button" class="x" data-setdel="' + i + '" aria-label="Delete ' + esc(s.name) + '">×</button></span>'; }).join('') : '<span class="hint">Save the current filters to come back to them in one tap.</span>';
    $('fitSummary').textContent = FITUI.summary();
    var fm = TOOLS.get(); $('firmSummary').textContent = (fm.firm ? fm.firm + ' · ' : '') + fm.projects.length + ' past project' + (fm.projects.length === 1 ? '' : 's');
    if (window.RadarSyncUI) RadarSyncUI.render();
  }
  function openDrawer() { renderDrawer(); $('adv').hidden = false; document.body.classList.add('sheet-open'); }
  function closeDrawer() { $('adv').hidden = true; document.body.classList.remove('sheet-open'); }

  // ---------- tabs and refresh ----------
  function setTab(t) {
    if (['list', 'map', 'watch', 'insights'].indexOf(t) < 0) t = 'list';
    S.tab = t; try { store.setItem('radar.tab', t); } catch (e) { /* private mode */ }
    document.querySelectorAll('.tabs [data-tab]').forEach(function (b) { var on = b.getAttribute('data-tab') === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    $('vList').hidden = t !== 'list'; $('vMap').hidden = t !== 'map'; $('vWatch').hidden = t !== 'watch'; $('vInsights').hidden = t !== 'insights';
    refresh();
  }
  function refresh() {
    if (!S.all.length) return;
    if (S.tab === 'list') renderList(); else if (S.tab === 'map') renderMap(); else if (S.tab === 'watch') renderWatch(); else renderInsights();
    $('watchCount').textContent = W.ids().length || '';
  }
  function changed() { S.rows = 60; saveFilters(); refresh(); }
  function syncSoon() { if (window.RadarSync) RadarSync.soon(); }

  // ---------- events ----------
  document.addEventListener('click', function (e) {
    var t = e.target, b;
    if ((b = t.closest('[data-star]'))) {
      e.preventDefault(); var id = b.getAttribute('data-star'), now = W.toggle(id, S.byId[id]);
      toast(now ? 'Added to your watchlist.' : 'Removed from your watchlist.'); syncSoon();
      refresh(); if (!$('sheet').hidden && S.byId[id]) openSheet(id); return;
    }
    if ((b = t.closest('[data-open]'))) { openSheet(b.getAttribute('data-open')); return; }
    if ((b = t.closest('[data-gng]'))) { toggleGng(b.getAttribute('data-gng'), b); return; }
    if ((b = t.closest('[data-gng-save]'))) { useDecision(b.getAttribute('data-gng-save'), b.getAttribute('data-gng-dec')); return; }
    if ((b = t.closest('[data-draft]'))) { var dr = S.byId[b.getAttribute('data-draft')]; if (dr) TOOLS.openLetter(dr, S.today); return; }
    if (t.closest('#btnFirm')) { TOOLS.openFirm(); return; }
    if (t.closest('[data-close-sheet]')) { closeSheet(); return; }
    if ((b = t.closest('[data-capsave]'))) { saveCap(b.getAttribute('data-capsave')); return; }
    if (t.closest('[data-fit-edit]')) { closeSheet(); openFit(); return; }
    if ((b = t.closest('[data-tab]'))) { setTab(b.getAttribute('data-tab')); return; }
    if ((b = t.closest('[data-origin]'))) { S.f.origin = b.getAttribute('data-origin'); changed(); return; }
    if ((b = t.closest('[data-stage]'))) {
      var s = b.getAttribute('data-stage'), i = S.f.stages.indexOf(s);
      if (i >= 0) S.f.stages.splice(i, 1); else S.f.stages.push(s);
      changed(); return;
    }
    if (t.closest('[data-reset]') || t.closest('#btnReset')) { S.f = M.freshFilters(); $('q').value = ''; changed(); if (!$('adv').hidden) renderDrawer(); toast('Filters reset.'); return; }
    if ((b = t.closest('[data-due]'))) { S.f.due = +b.getAttribute('data-due') || null; changed(); renderDrawer(); return; }
    if ((b = t.closest('[data-fitmin]'))) { S.f.fitMin = +b.getAttribute('data-fitmin') || 0; changed(); renderDrawer(); return; }
    if ((b = t.closest('[data-statef]'))) { var k = b.getAttribute('data-statef'), j = S.f.states.indexOf(k); if (j >= 0) S.f.states.splice(j, 1); else S.f.states.push(k); changed(); renderDrawer(); return; }
    if ((b = t.closest('[data-set]'))) { var set = W.sets()[+b.getAttribute('data-set')]; if (set) { S.f = Object.assign(M.freshFilters(), set.f); S.sort = set.sort || S.sort; $('q').value = S.f.q || ''; changed(); renderDrawer(); toast('Showing “' + set.name + '”.'); } return; }
    if ((b = t.closest('[data-setdel]'))) { var ss = W.sets().slice(); ss.splice(+b.getAttribute('data-setdel'), 1); W.saveSets(ss); syncSoon(); renderDrawer(); return; }
    if ((b = t.closest('[data-state]')) && S.tab === 'map') { var st = b.getAttribute('data-state'); S.mapState = S.mapState === st ? null : st; renderMap(); return; }
    if ((b = t.closest('[data-map-pick]'))) { S.mapState = b.getAttribute('data-map-pick'); renderMap(); return; }
    if (t.closest('[data-map-clear]')) { S.mapState = null; S.f.states = []; changed(); return; }
    if ((b = t.closest('[data-map-list]'))) { S.f.states = [b.getAttribute('data-map-list')]; S.mapState = null; saveFilters(); setTab('list'); return; }
    if (t.closest('[data-close-adv]')) { closeDrawer(); return; }
    var mp = document.querySelector('details.menu[open]'); if (mp && !t.closest('details.menu')) mp.open = false;
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (!$('sheet').hidden) closeSheet(); else if (!$('adv').hidden) closeDrawer(); }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('path[data-state]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
  });
  var qT = null;
  $('q').addEventListener('input', function () { clearTimeout(qT); qT = setTimeout(function () { S.f.q = $('q').value.trim(); changed(); }, 160); });
  $('qConsult').addEventListener('click', function () { S.f.consult = !S.f.consult; changed(); });
  $('qFit').addEventListener('click', function () { setSort(S.sort === 'fit' ? 'soon' : 'fit'); });
  $('sort').addEventListener('change', function () { setSort($('sort').value); });
  function setSort(v) { S.sort = v; try { store.setItem('radar.sort', v); } catch (e) { /* private mode */ } S.rows = 60; refresh(); }
  $('moreRows').addEventListener('click', function () { S.rows += 60; renderList(); });
  $('btnMore').addEventListener('click', openDrawer);
  $('advClose').addEventListener('click', closeDrawer);
  function openFit() { FITUI.open(Object.keys(M.countBy(S.all.filter(function (r) { return r.stage === 'open' || r.stage === 'forecast'; }), function (r) { return r.agency; })).sort(), function () { FITUI.reset(); refresh(); renderDrawer(); }); }
  $('btnFit').addEventListener('click', openFit);
  TOOLS.onChange(function () { if (!$('adv').hidden) renderDrawer(); var box = $('gngBox'); if (box && box.innerHTML && !$('sheet').hidden) { var b = document.querySelector('#sheetBody [data-gng]'); box.innerHTML = ''; toggleGng(b.getAttribute('data-gng'), b); } });
  $('setSave').addEventListener('click', function () {
    var n = $('setName').value.trim(); if (!n) { $('setName').focus(); return; }
    var ss = W.sets().filter(function (s) { return s.name !== n; }); ss.push({ name: n, f: Object.assign({}, S.f), sort: S.sort }); W.saveSets(ss); syncSoon();
    $('setName').value = ''; renderDrawer(); toast('Saved “' + n + '”.');
  });
  $('btnCsv').addEventListener('click', function () {
    var ids = W.ids(); if (!ids.length) { toast('The watchlist is empty.'); return; }
    var rowsOut = CP.sortRows(ids.map(function (id) { var r = S.byId[id], c = W.cap(id); return { id: id, cap: c, snap: r ? window.RadarWatch.snapOf(r, S.today) : c.snap || { title: id } }; }), 'due');
    download('radar-watchlist-' + S.today + '.csv', 'text/csv;charset=utf-8', '﻿' + CP.toCSV(rowsOut, S.today)); toast('Exported ' + rowsOut.length + ' rows.');
  });
  $('btnBackup').addEventListener('click', function () { download('radar-backup-' + S.today + '.json', 'application/json', JSON.stringify(W.backup(), null, 1)); toast('Backup saved to your downloads.'); });
  $('fileRestore').addEventListener('change', function () {
    var f = this.files && this.files[0]; if (!f) return;
    var rd = new FileReader(); rd.onload = function () { var p = W.restore(String(rd.result), 'merge'); if (!p.ok) { toast(p.error); return; } toast('Restored ' + Object.keys(p.watch).length + ' stars from a ' + p.from + ' backup.'); syncSoon(); refresh(); };
    rd.readAsText(f); this.value = '';
  });
  if (window.RadarTheme) RadarTheme.bind(document, store);

  // ---------- load ----------
  function getJ(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(u + ': HTTP ' + r.status); return r.json(); }); }
  function soft(u) { return getJ(u).catch(function () { return null; }); }
  function ageText(iso) { var f = F.freshness(iso, Date.now(), 36); return f.text; }
  function health(st, name) {
    if (!st) return null; var c = st.counts || {};
    return { name: name, age: ageText(st.generatedAt), fresh: c.fresh || 0, stale: c.stale || 0, failing: c.failing || 0 };
  }
  Promise.all([getJ('../national/data/national.json'), soft('../national/data/roadway.json'), soft('../national/data/pse.json'), getJ('../texas/data/opportunities.json'), soft('../national/data/source-status.json'), soft('../texas/data/source-status.json')]).then(function (x) {
    var comb = NRC.merge(x[2], x[0], x[1]), tx = x[3];
    S.today = todayCentral();
    S.all = M.build(comb.records, tx.records || [], S.today, tx.sources);
    S.all.forEach(function (r) { S.byId[r.id] = r; });
    S.gen = { national: comb.generatedAt, texas: tx.generatedAt };
    S.health = [health(x[4], 'Nationwide feeds'), health(x[5], 'Texas feeds')].filter(Boolean);
    S.comp = COMP ? COMP.build(COMP.nationalAwards(comb.records)) : null;
    S.visit = BRIEF ? BRIEF.visit(store, 'radar.brief.seen', S.all.map(function (r) { return r.id; })) : null;
    var oldest = [S.gen.national, S.gen.texas].filter(Boolean).sort()[0];
    var fr = F.freshness(oldest, Date.now(), 36);
    $('freshTxt').textContent = S.all.length.toLocaleString('en-US') + ' records · updated ' + fr.text;
    $('freshDot').className = 'dot ' + (fr.stale ? 'bad' : 'ok');
    var stale = [];
    if (F.freshness(S.gen.national, Date.now(), 36).stale) stale.push(BRIEF.staleHtml(S.gen.national, Date.now(), 'The nationwide data has not refreshed since then'));
    if (F.freshness(S.gen.texas, Date.now(), 36).stale) stale.push(BRIEF.staleHtml(S.gen.texas, Date.now(), 'The Texas data has not refreshed since then'));
    $('staleAlert').innerHTML = stale.length ? '<div class="stalewrap">' + stale.join('') + '</div>' : '';
    $('q').value = S.f.q || '';
    if (W.moved) toast('Brought over ' + W.moved + ' star' + (W.moved === 1 ? '' : 's') + ' from the old apps.');
    setTab(S.tab);
    var h = decodeURIComponent((location.hash || '').slice(1)); if (h && S.byId[h]) openSheet(h);
    if (window.RadarSync) RadarSync.init({ app: 'radar', getText: function () { return JSON.stringify(W.backup()); }, applyText: function (t) { W.restore(t, 'replace'); refresh(); }, onStatus: function (st) { if (window.RadarSyncUI) RadarSyncUI.render(st); } });
  }).catch(function (e) {
    $('freshTxt').textContent = 'Could not load the data (' + e.message + '). Open the page once while online so it can be saved for offline use.';
    $('freshDot').className = 'dot bad';
  });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(function () {});
})();
