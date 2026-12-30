/* Radar: the screen. Four views, one job each:
     Open now      solicitations you can respond to today, soonest first
     Coming up     forecasts and announcements for the months ahead
     Early signs   what comes before any request for qualifications: bond programs, capital plans and funding rounds, the single
                   projects inside them (each with a page of its own), early signs on council agendas, capital projects in
                   design (programs.js, programs-ui.js)
     My pursuits   what you saved or are pursuing, with your next step
   The lists come from pursue.js (what counts, duplicates merged, what is left out and why). */
(function () {
  'use strict';
  // Which release this file belongs to. The page carries the same number (data-build on <html>). When the two differ, the browser
  // has paired a page and a script from two releases: the page's RadarRenew fetches its files again and loads once more.
  var BUILD = 60;
  window.RadarBuild = BUILD;
  if (document.documentElement.getAttribute('data-build') !== String(BUILD) && window.RadarRenew && window.RadarRenew()) return;
  var M = window.RadarModelAll, P = window.RadarPursue, F = window.RadarFormat, NRC = window.NRC, CP = window.RadarCapture;
  var TOOLS = window.RadarTools, COMP = window.RadarCompete, INTEL = window.RadarIntel, INTEL_UI = window.RadarIntelUI;
  var RP = window.RadarPrograms, RPU = window.RadarProgramsUI;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var store = null; try { store = window.localStorage; } catch (e) { store = null; }
  function todayCentral() { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); }
  function pref(k, d) { try { return (store && store.getItem(k)) || d; } catch (e) { return d; } }
  function setPref(k, v) { try { if (store) store.setItem(k, v); } catch (e) { /* private mode */ } }

  var W = window.RadarWatch.open(store, new Date().toISOString());
  var S = { tab: pref('radar.view', 'now'), where: pref('radar.where', 'all'), q: '', type: '', more: { now: false, soon: false },
    today: todayCentral(), layout: pref('radar.layout', 'table'), sortBy: { k: 'date', dir: 1 }, board: null, items: {}, recs: {}, gen: {}, status: {}, comp: null, intel: null, known: null, since: null, onlyNew: false,
    home: pref('radar.home', 'tx') === 'off' ? 'off' : 'tx',   // Coming up: Texas first, or by date only
    full: false,    // the full records are in (until then the lists may be the short copy saved on the last visit)
    deep: false,    // the Intel room's records are in
    early: null,    // the Early signs model (programs, their projects, council agenda items), once its files are in
    eview: pref('radar.early', 'programs'), sigKind: '', eall: false, estate: '',   // estate: the state chip chosen in Early signs
    load: { busy: true, main: '', deep: '', deepMissed: [], early: '' } };   // how the downloads are going: see "load" at the end of this file
  var TABS = ['now', 'soon', 'early', 'mine'];
  if (TABS.indexOf(S.tab) < 0) S.tab = 'now';
  if (['programs', 'opps', 'council', 'projects'].indexOf(S.eview) < 0) S.eview = 'programs';

  var TYPE_COLOR = { drain: '#1f6fd1', water: '#0f9aa8', road: '#d9822b', civil: '#6b5bd6', cei: '#8a8f99', geo: '#8d6e4f', pm: '#8a8f99', lab: '#8a8f99', env: '#3f9a4d', bldg: '#b0558f', survey: '#8a8f99' };
  var DEC = { 'Go': 'Pursuing', 'Undecided': 'Considering', 'No-go': 'Passed' };

  // ---------- helpers ----------
  function toast(msg, undo) {
    var t = $('toast'); t.innerHTML = esc(msg) + (undo ? ' <button type="button" class="linkbtn" id="toastUndo">Undo</button>' : ''); t.hidden = false;
    if (undo) $('toastUndo').onclick = function () { undo(); t.hidden = true; };
    clearTimeout(t._h); t._h = setTimeout(function () { t.hidden = true; }, 5000);
  }
  function syncSoon() { if (window.RadarSync) window.RadarSync.soon(); }
  // write a list only when it changed: when today's data replaces the saved copy and nothing moved, the screen does not flicker
  function put(el, html) { if (el._html !== html) { el.innerHTML = html; el._html = html; } }
  function addDays(iso, n) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)).toISOString().slice(0, 10) : ''; }
  function download(name, type, text) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function decOf(it) { for (var i = 0; i < it.ids.length; i++) if (W.has(it.ids[i])) return { id: it.ids[i], dec: W.cap(it.ids[i]).decision }; return null; }
  function passed(it) { var d = decOf(it); return d && d.dec === 'No-go'; }
  function where(it) { return S.where === 'all' || (S.where === 'texas' ? (it.origin === 'texas' || it.rec.state === 'TX') : !(it.origin === 'texas' || it.rec.state === 'TX')); }
  function matches(it) {
    if (!where(it)) return false;
    if (S.type && it.type !== S.type) return false;
    if (S.onlyNew && !isNew(it)) return false;
    if (!S.q) return true;
    var t = (it.title + ' ' + it.agency + ' ' + it.place + ' ' + it.typeLabel + ' ' + it.detail + ' ' + (it.num || '')).toLowerCase();
    return S.q.toLowerCase().split(/\s+/).filter(Boolean).every(function (w) { return t.indexOf(w) >= 0; });
  }
  // new since your last visit (pursue.js visit): on today's lists, and not on them when you last looked
  function isNew(it) { return P.isNewItem(it, S.known); }
  function newTag(it) { return isNew(it) ? '<span class="tag new" title="Not on the list when you last looked' + (S.since ? ' (' + esc(shortDate(new Date(S.since).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }))) + ')' : '') + '">New</span>' : ''; }
  function newLine(list) {
    var n = list.filter(function (it) { return !passed(it) && where(it) && isNew(it); }).length;
    if (S.onlyNew) return '<p class="newline on">Showing only what is new since your last visit' + sinceText() + '. <button type="button" class="linkbtn" data-onlynew>Show everything</button></p>';
    return n ? '<p class="newline"><span class="tag new">New</span> <button type="button" class="linkbtn" data-onlynew>' + n + ' new since your last visit' + sinceText() + '</button></p>' : '';
  }
  function sinceText() { return S.since ? ' (' + esc(shortDate(new Date(S.since).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }))) + ')' : ''; }
  function fmtDate(iso) { return M.fmtDate(iso); }
  function shortDate(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : ''; }

  // ---------- one card ----------
  function whenBlock(it, mode) {
    if (it.program && RPU) return RPU.when(it.program);
    if (it.opp && RPU) return RPU.oppWhen(it.opp);
    if (mode === 'soon') {
      if (it.announced) return '<div class="when w-ann"><b>New</b><span>no date</span></div>';
      if (it.undated || !it.date) return '<div class="when w-soon"><b class="nd">–</b><span class="nd">no date</span></div>';
      var qt = /^(\d)\w* Quarter (\d{4})$/.exec(it.dateText || '');   // the source states a quarter: show the quarter, not a day
      if (qt) return '<div class="when w-soon"><b>Q' + qt[1] + '</b><span>' + qt[2] + '</span></div>';
      var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(it.date), monthOnly = m && m[3] === '01' && /wave|month|est/i.test(it.dateLabel);
      var dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      return '<div class="when w-soon"><b>' + dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) + '</b><span>' + (monthOnly ? m[1] : dt.getUTCDate()) + '</span></div>';
    }
    var d = it.days;
    if (d === null) return '<div class="when"><b>?</b><span>no date</span></div>';
    if (d > 365) return '<div class="when w-pool"><b>Open</b><span>all year</span></div>';
    var tone = d <= 2 ? 'w-hot' : d <= 7 ? 'w-warm' : 'w-cool';
    return '<div class="when ' + tone + '"><b' + (d === 0 ? ' class="wd"' : '') + '>' + (d === 0 ? 'Today' : d) + '</b><span>' + (d === 0 ? shortDate(it.due) : d === 1 ? 'day left' : 'days left') + '</span></div>';
  }
  function moneyTag(m) {
    if (m.kind === 'stated') return '<span class="tag money" title="' + esc(m.long) + '">' + esc(m.short) + '</span>';
    if (m.kind === 'estimate') return '<span class="tag est" title="' + esc(m.long) + '">' + esc(m.short) + ' est. fee</span>';
    return '';
  }
  // Who is buying, where, and (when several notices share one title) the solicitation number that tells them apart.
  function whoLine(it, short) {
    var bits = [it.clientUnknown ? '<span class="noclient">' + esc(it.agency) + '</span>' : esc(it.agency)];
    if (it.place) bits.push(esc(it.place));
    if (it.num && (it.twin || !short)) bits.push('<span class="num">No. ' + esc(it.num) + '</span>');
    return '<p class="who">' + bits.filter(Boolean).join(' · ') + '</p>';
  }
  function card(it, mode) {
    var d = decOf(it), saved = d && d.dec !== 'No-go';
    var link = it.links[0];
    return '<article class="opp" style="--tc:' + (TYPE_COLOR[it.type] || '#888') + '" data-open="' + esc(it.id) + '">' + whenBlock(it, mode) +
      '<div class="obody"><h3>' + (mode !== 'mine' && !it.program && !it.opp ? newTag(it) : '') + esc(it.title) + '</h3>' + whoLine(it, true) + (it.program && RPU ? RPU.cardLine(it.program) : it.opp && RPU ? RPU.oppLine(it.opp) : '') +
      '</div><div class="ofoot"><p class="tags"><span class="tag type"><i></i>' + esc(it.typeLabel) + '</span>' + moneyTag(it.money) +
      (it.early ? '<span class="tag warn" title="Market research: answering it gets you on the list before the real solicitation">Sources sought</span>' : '') +
      (it.designBuild ? '<span class="tag warn" title="Design and construction in one contract: you would team with a contractor">Design-build</span>' : '') +
      (d && d.dec === 'Go' ? '<span class="tag go">Pursuing</span>' : '') + '</p>' +
      '<div class="acts">' + (link ? '<a class="act" href="' + esc(link.url) + '" target="_blank" rel="noopener" aria-label="' + (it.program ? 'Open the program page' : it.opp ? 'Open the project sheet' : 'Open the notice') + '">' + ICON.ext + '</a>' : '') +
      '<button type="button" class="act' + (saved ? ' on' : '') + '" data-save="' + esc(it.id) + '" aria-pressed="' + !!saved + '" aria-label="' + (saved ? 'Saved' : 'Save') + '">' + (saved ? ICON.starOn : ICON.star) + '</button>' +
      (mode !== 'mine' ? '<button type="button" class="act" data-pass="' + esc(it.id) + '" aria-label="Pass: hide it">' + ICON.x + '</button>' : '') + '</div></div></article>';
  }
  var ICON = {
    ext: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    starOn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
  };

  // ---------- graphics ----------
  /** Next 30 days as a strip: one dot per open solicitation, colored by type of work. */
  function timeline(items) {
    // drawn at the width it will be shown at, so the dots and labels keep their size on a wide screen instead of being stretched
    var vw = window.innerWidth || 390, wide = vw >= 900, Wd = wide ? 1000 : vw >= 600 ? 620 : 340, x0 = 14, x1 = Wd - 14, span = 30, cols = {}, later = 0, most = 1;
    var X = function (d) { return x0 + (x1 - x0) * d / span; };
    items.forEach(function (it) { if (it.days > span) { later++; return; } cols[it.days] = (cols[it.days] || 0) + 1; most = Math.max(most, cols[it.days]); });
    var step = Math.min(9, 40 / Math.max(1, most - 1)), at = {}, dots = '';
    items.forEach(function (it) {
      if (it.days > span) return;
      var c = at[it.days] = (at[it.days] || 0) + 1;
      dots += '<circle cx="' + X(it.days).toFixed(1) + '" cy="' + (52 - (c - 1) * step).toFixed(1) + '" r="3.8" fill="' + (TYPE_COLOR[it.type] || '#888') + '"><title>' + esc(it.title) + '</title></circle>';
    });
    var ticks = [[0, 'Today'], [7, '1 wk'], [14, '2 wk'], [21, '3 wk'], [28, '4 wk']].map(function (t) {
      var lab = t[0] && Wd > 340 ? shortDate(addDays(S.today, t[0])) : t[1];
      return '<line x1="' + X(t[0]) + '" x2="' + X(t[0]) + '" y1="58" y2="63" class="tk"/><text x="' + X(t[0]) + '" y="75" text-anchor="' + (t[0] ? 'middle' : 'start') + '">' + lab + '</text>';
    }).join('');
    return '<svg class="tline" viewBox="0 0 ' + Wd + ' 80" role="img" aria-label="Deadlines over the next 30 days">' +
      '<rect x="' + X(0) + '" y="12" width="' + (X(7) - X(0)) + '" height="46" class="wk"/>' +
      '<line x1="' + x0 + '" x2="' + x1 + '" y1="58" y2="58" class="ax"/>' + ticks + dots + '</svg>' +
      (later ? '<p class="tlater">+ ' + later + ' due later than 30 days</p>' : '');
  }
  function monthBars(items) {
    var by = {}, keys = [];
    items.forEach(function (it) { var k = it.announced ? 'New' : it.undated || !it.date ? 'None' : String(it.date).slice(0, 7); if (!by[k]) { by[k] = 0; keys.push(k); } by[k]++; });
    keys = keys.slice(0, 7); var max = Math.max.apply(null, keys.map(function (k) { return by[k]; }).concat([1]));
    return '<div class="mbars" role="img" aria-label="Upcoming work by month">' + keys.map(function (k) {
      var lab = k === 'New' ? 'New' : k === 'None' ? 'No date' : P.monthLabel(k).replace(/ \d{4}$/, '').slice(0, 3);
      return '<div class="mb"><span class="mbv">' + by[k] + '</span><i style="height:' + Math.max(6, Math.round(56 * by[k] / max)) + 'px"></i><span class="mbl">' + lab + '</span></div>';
    }).join('') + '</div>';
  }
  function typeChips(items) {
    var by = {}; items.forEach(function (it) { by[it.type] = by[it.type] || { n: 0, label: it.typeLabel }; by[it.type].n++; });
    var ks = Object.keys(by).sort(function (a, b) { return by[b].n - by[a].n; });
    if (ks.length < 2 && !S.type) return '';
    return '<div class="tchips" role="group" aria-label="Type of work">' + ks.map(function (k) {
      return '<button type="button" class="tchip' + (S.type === k ? ' on' : '') + '" data-type="' + k + '" aria-pressed="' + (S.type === k) + '" style="--tc:' + (TYPE_COLOR[k] || '#888') + '"><i></i>' + esc(by[k].label) + ' <b>' + by[k].n + '</b></button>';
    }).join('') + (S.type ? '<button type="button" class="tchip clear" data-type="">Show all types</button>' : '') + '</div>';
  }

  // ---------- desktop table (wide screens only; phones always get cards) ----------
  function isWide() { return window.matchMedia ? window.matchMedia('(min-width: 900px)').matches : false; }
  function useTable() { return S.layout === 'table' && isWide(); }
  var COLS = [
    { k: 'date', label: 'Due', v: function (it) { return it.announced ? '9999' : (it.due || it.date || '9999'); } },
    { k: 'title', label: 'Opportunity', v: function (it) { return it.title.toLowerCase(); } },
    { k: 'agency', label: 'Agency', v: function (it) { return it.agency.toLowerCase(); } },
    { k: 'place', label: 'Where', v: function (it) { return (it.rec.state || '') + ' ' + it.place.toLowerCase(); } },
    { k: 'type', label: 'Work', v: function (it) { return it.typeLabel; } },
    { k: 'money', label: 'Money', v: function (it) { return it.money.v || 0; }, num: true },
    { k: 'src', label: 'Posted on', v: function (it) { return (it.links[0] && it.links[0].label || '').toLowerCase(); } }
  ];
  function sorted(items) {
    var c = COLS.filter(function (x) { return x.k === S.sortBy.k; })[0] || COLS[0], d = S.sortBy.dir;
    var of = function (x) { return x.it || x; };   // My pursuits hands in rows that wrap the item
    return items.slice().sort(function (a, b) { var x = c.v(of(a)), y = c.v(of(b)); return (x < y ? -1 : x > y ? 1 : 0) * d || ((of(a).date || '') < (of(b).date || '') ? -1 : 1); });
  }
  function dueCell(it, mode) {
    if ((mode === 'soon' || !it.due) && (it.undated || (!it.date && !it.announced))) return '<span class="hint">No date given</span>';
    if ((mode === 'soon' || !it.due) && it.dateText) return esc(it.dateText);
    if (mode === 'soon' || !it.due) return it.announced ? '<span class="hint">Announced</span>' : esc(/-01$/.test(it.date || '') && /wave|est/i.test(it.dateLabel) ? P.monthLabel(it.date) : fmtDate(it.date)) ;
    var d = it.days, tone = d <= 2 ? 'hot' : d <= 7 ? 'warm' : '';
    return '<b class="' + tone + '">' + (d > 365 ? 'All year' : d === 0 ? 'Today' : d + ' d') + '</b><br><span class="hint">' + esc(shortDate(it.due)) + '</span>';
  }
  /** groups (optional): [{ label, items }] drawn one after the other under a divider row each (Coming up, Texas first). */
  function table(items, mode, extra, groups) {
    var head = COLS.map(function (c) {
      var on = S.sortBy.k === c.k, label = c.k === 'date' && mode === 'soon' ? 'Expected' : c.label;   // a forecast has an expected month, not a due date
      return '<th scope="col"' + (c.num ? ' class="num"' : '') + ' aria-sort="' + (on ? (S.sortBy.dir > 0 ? 'ascending' : 'descending') : 'none') + '"><button type="button" data-sort="' + c.k + '">' + label + (on ? (S.sortBy.dir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>';
    }).join('') + (extra ? '<th scope="col">Status</th>' : '') + '<th scope="col"><span class="sr">Actions</span></th>';
    var ncol = COLS.length + (extra ? 2 : 1);
    var row = function (x) {
      var it = x.it || x, d = decOf(it), saved = d && d.dec !== 'No-go', link = it.links[0];
      return '<tr data-open="' + esc(it.id) + '" tabindex="0" style="--tc:' + (TYPE_COLOR[it.type] || '#888') + '">' +
        '<td class="due">' + dueCell(it, mode) + '</td>' +
        '<td class="ttl">' + (mode !== 'mine' ? newTag(it) + ' ' : '') + '<b>' + esc(it.title) + '</b>' + (it.twin && it.num ? ' <span class="num">No. ' + esc(it.num) + '</span>' : '') + (it.early ? ' <span class="tag warn">Sources sought</span>' : '') + (it.designBuild ? ' <span class="tag warn">Design-build</span>' : '') + (x.cap && x.cap.next ? '<br><span class="hint">Next: ' + esc(x.cap.next) + '</span>' : '') + '</td>' +
        '<td>' + (it.clientUnknown ? '<span class="noclient">' + esc(it.agency) + '</span>' : esc(it.agency)) + '</td><td>' + esc(it.place) + '</td>' +
        '<td><span class="tag type"><i></i>' + esc(it.typeLabel) + '</span></td>' +
        '<td class="num">' + (it.money.kind === 'stated' ? '<span class="money">' + esc(it.money.short) + '</span>' : it.money.kind === 'estimate' ? '<span class="hint" title="' + esc(it.money.long) + '">' + esc(it.money.short) + ' est.</span>' : '') + '</td>' +
        '<td class="hint">' + esc(link ? link.label : '') + (it.copies > 1 ? ' +' + (it.copies - 1) : '') + '</td>' +
        (extra ? '<td>' + esc(DEC[x.cap.decision] || '') + '</td>' : '') +
        '<td class="tacts">' + (link ? '<a class="act" href="' + esc(link.url) + '" target="_blank" rel="noopener" aria-label="' + (it.program ? 'Open the program page' : it.opp ? 'Open the project sheet' : 'Open the notice') + '">' + ICON.ext + '</a>' : '') +
        '<button type="button" class="act' + (saved ? ' on' : '') + '" data-save="' + esc(it.id) + '" aria-label="' + (saved ? 'Saved' : 'Save') + '">' + (saved ? ICON.starOn : ICON.star) + '</button>' +
        (mode !== 'mine' ? '<button type="button" class="act" data-pass="' + esc(it.id) + '" aria-label="Pass: hide it">' + ICON.x + '</button>' : '') + '</td></tr>';
    };
    var rows = groups ? groups.map(function (g) { return '<tr class="rdiv"><th colspan="' + ncol + '" scope="rowgroup">' + esc(g.label) + ' <span>' + g.items.length + '</span></th></tr>' + sorted(g.items).map(row).join(''); }).join('') : sorted(items).map(row).join('');
    return '<div class="twrap"><table class="otable"><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  // ---------- views ----------
  function visible(list, key) {
    var all = list.filter(function (it) { return !passed(it) && matches(it); });
    var core = all.filter(function (it) { return it.core; });
    return { all: all, core: core, shown: S.more[key] || S.type ? all : core, extra: all.length - core.length };
  }
  function moreBtn(v, key) {
    if (S.type || !v.extra) return '';
    return '<button type="button" class="btn wide ghost" data-more="' + key + '">' + (S.more[key] ? 'Show civil work only' : 'Show ' + v.extra + ' more outside core civil work (buildings, inspection, testing, program management)') + '</button>';
  }
  function renderNow() {
    var v = visible(S.board.now, 'now'), its = v.shown;
    var week = its.filter(function (it) { return it.days <= 7; }).length;
    $('cNow').textContent = v.core.length;
    put($('nowHead'), '<p class="lead"><b>' + its.length + ' open solicitation' + (its.length === 1 ? '' : 's') + '</b> ' + (S.more.now || S.type ? 'shown' : 'for civil work') +
      (week ? ', <b class="hot">' + week + ' due this week</b>' : '') + '.</p>' + newLine(S.board.now) + timeline(its) + typeChips(v.all) + coverNote());
    var html = useTable() ? (its.length ? table(its, 'now') : '') : P.buckets(its).map(function (b) {
      return '<section class="grp"><h2>' + esc(b.label) + ' <span>' + b.items.length + '</span></h2>' + b.items.map(function (it) { return card(it, 'now'); }).join('') + '</section>';
    }).join('');
    put($('nowList'), (html || empty('Nothing open matches.')) + moreBtn(v, 'now'));
  }
  // What "Other states" is made of. Texas is read portal by portal; elsewhere only federal notices and a few forecast lists are,
  // so a short list there is a limit of the coverage, not of the market. The screen says so.
  var FORECAST_LISTS = { 'dc-pass': 'Washington, DC', 'cdot-sched': 'Colorado DOT', 'la-dotd': 'Louisiana DOTD', 'wsdot-proj': 'Washington State DOT', 'caltrans': 'Caltrans', 'sd-forecast': 'San Diego County', 'wssc': 'WSSC Water (Maryland)', 'dhs-apfs': 'Homeland Security', 'ag-forecast': 'the federal Acquisition Gateway' };
  function forecastLists() {
    var src = (S.status.national && S.status.national.sources) || [], names = [];
    src.forEach(function (x) { if (FORECAST_LISTS[x.id] && x.health !== 'disabled') names.push(FORECAST_LISTS[x.id]); });
    return names;
  }
  /** The large agencies outside Texas whose bid portal answered at the last update, as "Agency (ST)". */
  function statePortals() {
    var src = (S.status.states && S.status.states.sources) || [];
    return src.filter(function (x) { return x.health === 'fresh'; }).map(function (x) { return (x.agency || x.id) + (x.state && String(x.agency).indexOf(',') < 0 ? ' (' + x.state + ')' : ''); });
  }
  function coverNote() {
    if (S.where === 'texas') return '';
    var names = forecastLists(), ntx = ((S.status.texas || {}).counts || {}).fresh, ag = statePortals();
    var texas = '<p>In Texas, BonRadar reads ' + (ntx ? ntx + ' agency sites' : 'each agency\'s own site') + ' once a week. In the other states it reads <b>federal notices on SAM.gov</b>';
    var lists = names.length ? 'the forecast lists of <b>' + esc(names.join(', ')) + '</b>' : 'a few forecast lists';
    if (!ag.length) return '<details class="cover"><summary><b>Other states are covered thinly:</b> federal notices and a few forecast lists only.</summary>' +
      texas + ' and ' + lists + '. ' +
      'City, county, flood district and state bid sites outside Texas are not read, and that is where most drainage work is advertised. So this is not every opportunity in the country.</p></details>';
    return '<details class="cover"><summary><b>Other states are covered in part:</b> federal notices, a few forecast lists and ' + ag.length + ' large agencies.</summary>' +
      texas + ', ' + lists + ', and the bid portals of <b>' + ag.length + ' large agencies</b>: ' + esc(ag.join(', ')) + '. ' +
      'Every other city, county, flood district and state bid site outside Texas is not read. So this is not every opportunity in the country.</p></details>';
  }
  // Coming up, Texas first: the federal and other-state forecasts outnumber the Texas ones, so Texas is listed first unless you switch it off.
  function orderCtl(txFirst) {
    return '<div class="order" role="group" aria-label="Order"><span>Order</span>' + [['tx', 'Texas first', txFirst], ['off', 'By date', !txFirst]].map(function (o) {
      return '<button type="button" data-home="' + o[0] + '"' + (o[2] ? ' class="on"' : '') + ' aria-pressed="' + o[2] + '">' + o[1] + '</button>';
    }).join('') + '</div>';
  }
  function renderSoon() {
    var v = visible(S.board.soon, 'soon'), its = v.shown;
    $('cSoon').textContent = v.core.length;
    var parts = S.where === 'all' ? P.regions(its) : [], both = parts.length === 2;
    var txFirst = both && S.home === 'tx' && (!useTable() || (S.sortBy.k === 'date' && S.sortBy.dir > 0));
    put($('soonHead'), '<p class="lead"><b>' + its.length + ' coming up</b>: forecasts and announcements, not advertised yet. A head start to talk to the client and line up a team.</p>' + newLine(S.board.soon) + monthBars(its) + (both ? orderCtl(txFirst) : '') + typeChips(v.all) + coverNote());
    var byMonth = function (list) {
      return P.months(list).map(function (g) {
        return '<section class="grp"><h2>' + esc(g.label) + ' <span>' + g.items.length + '</span></h2>' + g.items.map(function (it) { return card(it, 'soon'); }).join('') + '</section>';
      }).join('');
    };
    var html = useTable() ? (its.length ? table(its, 'soon', false, txFirst ? parts : null) : '')
      : txFirst ? parts.map(function (g) { return '<div class="region"><h2 class="rhead">' + esc(g.label) + ' <span>' + g.items.length + '</span></h2>' + byMonth(g.items) + '</div>'; }).join('') : byMonth(its);
    put($('soonList'), (html || empty('No forecasts match.')) + moreBtn(v, 'soon'));
  }
  function mineRows() {
    return W.ids().map(function (id) {
      var it = S.items[id], c = W.cap(id);
      if (!it) {
        var r = S.recs[id], s = c.snap || {};
        it = r ? Object.assign(P.board([r], S.today).now[0] || P.board([r], S.today).soon[0] || itemFromRec(r), {}) : null;
        if (!it) it = { id: id, ids: [id], title: s.title || id, agency: s.agency || '', place: s.state || '', type: 'civil', typeLabel: 'Saved earlier', core: true, money: { kind: 'none' }, links: s.url ? [{ label: s.src, url: s.url }] : [], due: c.due || null, date: c.due || null, days: c.due ? P.daysBetween(S.today, c.due) : null, gone: !/^[po]:/.test(id), rec: { state: s.state } };
        if (/^p:/.test(id)) it.typeLabel = 'Program';   // a saved program whose file is not in yet: not "no longer listed"
        if (/^o:/.test(id)) it.typeLabel = 'Opportunity';
      }
      return { it: it, cap: c, id: id };
    });
  }
  function itemFromRec(r) { var b = P.board([Object.assign({}, r, { stage: 'open', due: r.due && r.due >= S.today ? r.due : S.today })], S.today); var it = b.now[0]; if (it) { it.closed = true; it.days = null; } return it; }
  function renderMine() {
    var rows = mineRows(), groups = [['Go', 'Pursuing'], ['Undecided', 'Considering'], ['No-go', 'Passed']];
    var live = rows.filter(function (x) { return x.cap.decision !== 'No-go'; });
    $('cMine').textContent = live.length || '';
    var next = live.filter(function (x) { return x.it.days !== null && x.it.days >= 0 && x.it.due; }).sort(function (a, b) { return a.it.days - b.it.days; })[0];
    put($('mineHead'), rows.length ? '<div class="mstats">' + groups.map(function (g) { var n = rows.filter(function (x) { return x.cap.decision === g[0]; }).length; return '<div class="ms ms-' + g[0].toLowerCase().replace('-', '') + '"><b>' + n + '</b><span>' + g[1] + '</span></div>'; }).join('') + '</div>' +
      (next ? '<p class="lead">Next deadline: <b>' + esc(next.it.title) + '</b>, ' + (next.it.days === 0 ? '<b class="hot">today</b>' : 'in <b>' + next.it.days + ' day' + (next.it.days === 1 ? '' : 's') + '</b>') + '.</p>' : '') : '');
    if (!rows.length) { put($('mineList'), empty('Nothing saved yet. Tap the star on anything in Open now or Coming up, and it lands here with your notes.')); return; }
    if (useTable()) { put($('mineList'), table(rows.filter(function (x) { return x.cap.decision !== 'No-go'; }), 'mine', true) + (rows.some(function (x) { return x.cap.decision === 'No-go'; }) ? '<details class="grp"><summary><h2>Passed <span>' + rows.filter(function (x) { return x.cap.decision === 'No-go'; }).length + '</span></h2></summary>' + table(rows.filter(function (x) { return x.cap.decision === 'No-go'; }), 'mine', true) + '</details>' : '')); return; }
    put($('mineList'), groups.map(function (g) {
      var list = rows.filter(function (x) { return x.cap.decision === g[0]; }).sort(function (a, b) { return (a.it.days === null ? 9e9 : a.it.days) - (b.it.days === null ? 9e9 : b.it.days); });
      if (!list.length) return '';
      var body = list.map(function (x) {
        // "no longer listed" is only said once today's data is in: the saved copy of the lists cannot tell
        return card(x.it, 'mine').replace('</h3>', '</h3>' + (S.full && (x.it.gone || x.it.closed) ? '<p class="gone">No longer listed as open. Kept from when you saved it.</p>' : '')) +
          (x.cap.next ? '<p class="nextstep"><b>Next:</b> ' + esc(x.cap.next) + '</p>' : '');
      }).join('');
      return g[0] === 'No-go' ? '<details class="grp"><summary><h2>Passed <span>' + list.length + '</span></h2></summary>' + body + '</details>' : '<section class="grp"><h2>' + g[1] + ' <span>' + list.length + '</span></h2>' + body + '</section>';
    }).join(''));
  }
  function empty(t) { return '<p class="empty">' + esc(t) + '</p>'; }
  function renderLeftout() {
    if (!S.board || !S.board.hidden) return;
    var parts = P.hiddenText(S.board.hidden), ag = statePortals().length;
    $('leftoutBody').innerHTML = '<p>BonRadar reads about ' + Object.keys(S.recs).length.toLocaleString('en-US') + ' public records a week. Most are not something you can respond to, so they stay off these lists:</p><ul>' + parts.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>' +
      '<p><b>Other states.</b> Texas is read agency by agency. Outside Texas, BonRadar reads federal notices (SAM.gov)' + (ag ? ', ' : ' and ') + (forecastLists().length ? 'the forecast lists of ' + esc(forecastLists().join(', ')) : 'a few forecast lists') +
      (ag ? ', and the bid portals of ' + ag + ' large agencies. Every other city, county, flood district and state bid site in other states is not read.</p>' : '. City, county, flood district and state bid sites in other states are not read.</p>') +
      '<p><b>Core civil work</b> means drainage and flood, water and wastewater, roads and bridges, and general engineering on-calls. The button under each list shows the rest of the A/E work too.</p>' +
      '<p><b>Fees.</b> A dollar amount without "est." is what the source states (a fee, a contract cap, or the consultant contract value on an agency\'s forecast, such as TxDOT\'s or TPWD\'s). "est. fee" is 5 to 10% of a stated project cost, as a rough design fee. Nothing is estimated from a design-build value.</p>';
  }
  function render() {
    TABS.forEach(function (t) { $('v' + t[0].toUpperCase() + t.slice(1)).hidden = S.tab !== t; });
    document.querySelectorAll('[data-tab]').forEach(function (b) { var on = b.getAttribute('data-tab') === S.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    document.querySelectorAll('[data-where]').forEach(function (b) { var on = b.getAttribute('data-where') === S.where; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    $('controls').hidden = S.tab === 'mine';
    document.querySelectorAll('[data-layout]').forEach(function (b) { var on = b.getAttribute('data-layout') === S.layout; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    document.querySelectorAll('.layout').forEach(function (el) { el.classList.toggle('off', S.tab === 'early'); });   // Early signs has one layout
    $('q').placeholder = S.tab === 'early' ? 'Search client, program, project…' : 'Search title, agency, city…';
    renderEarly();
    if (!S.board) return;
    renderNow(); renderSoon(); renderMine();
  }

  // ---------- Early signs ----------
  // What is known before a request for qualifications exists. Four views: the programs, the opportunities inside them, the council
  // agendas, the projects in design.
  function programItem(v) { if (!v.item) v.item = RP.item(v); return v.item; }
  function oppItem(o) { if (!o.item) o.item = RP.oppItem(o); return o.item; }
  function indexPrograms() { if (!S.early) return; S.early.list.forEach(function (v) { S.items[v.id] = programItem(v); }); S.early.opps.forEach(function (o) { S.items[o.id] = oppItem(o); }); }
  function earlyFilter(type, state) { return { where: S.where, q: S.q, type: type, state: state === undefined ? S.estate : state, hide: function (v) { return passed(programItem(v)); } }; }
  function oppFilter(type, state) { return { where: S.where, q: S.q, type: type, state: state === undefined ? S.estate : state, hide: function (o) { return passed(oppItem(o)); } }; }
  function projectHost() { return S.early ? S.early.list.filter(function (v) { return v.projects.length && (S.where === 'all' || (S.where === 'texas') === v.texas); })[0] || null : null; }
  var OPP_CAP = 8;   // cards of one group of opportunities before "Show all"
  function renderEarly() {
    var E = S.early, L = S.load;
    if (!RP || !RPU) { $('cEarly').textContent = ''; put($('earlyHead'), ''); put($('earlyList'), empty('This part of the app did not load. Reload the page.')); return; }
    if (!E) {
      $('cEarly').textContent = '';
      put($('earlyHead'), '');
      put($('earlyList'), L.early === 'none' ? '<p class="empty">The programs list did not download. ' + RETRY_BTN + '</p>' : empty('Loading the programs…'));
      return;
    }
    if (S.estate && !E.filter(earlyFilter('', '')).some(function (v) { return v.state === S.estate; })) S.estate = '';   // the chosen state is not on this list any more
    var all = E.filter(earlyFilter('')), host = projectHost(), oppAll = E.oppsFor(oppFilter(''));
    var sigAll = E.signalsFor({ where: S.where, q: S.q }), sigs = S.sigKind ? sigAll.filter(function (s) { return s.k === S.sigKind; }) : sigAll;
    var projAll = host ? RPU.projectsOf(host, { q: S.q }) : [];
    $('cEarly').textContent = all.length || '';
    var sw = RPU.switcher(S.eview, { programs: all.length, opps: oppAll.length, council: sigAll.length, projects: projAll.length });
    if (S.eview === 'opps') {
      var os = S.type ? E.oppsFor(oppFilter(S.type)) : oppAll;
      put($('earlyHead'), sw + RPU.oppsHead(E, os, oppAll, { type: S.type, state: S.estate, states: E.states(E.oppsFor(oppFilter('', ''))) }));
      var cap = S.eall || S.q || S.type ? Infinity : OPP_CAP;   // a long group shows its first cards until asked for all, or until a search or a kind of work narrows it
      put($('earlyList'), E.oppGroups(os).map(function (g) {
        return '<section class="grp egrp"><div class="ghead">' + RPU.groupHead(g) + '</div>' + g.items.slice(0, cap).map(function (o) { return card(oppItem(o), 'early'); }).join('') +
          (g.items.length > cap ? '<button type="button" class="btn wide ghost" data-earlyall>Show all ' + g.items.length + ' of this group</button>' : '') + '</section>';
      }).join('') || empty(E.opps.length ? 'No opportunity matches.' : 'The opportunities did not download.'));
    } else if (S.eview === 'council') {
      put($('earlyHead'), sw + RPU.councilHead(E, sigs, sigAll, { kind: S.sigKind }));
      put($('earlyList'), RPU.councilList(E, sigs, { all: S.eall }));
    } else if (S.eview === 'projects') {
      if (!host) { put($('earlyHead'), sw); put($('earlyList'), empty(S.where === 'national' ? 'No client outside Texas publishes its projects in design as data that BonRadar reads. Houston does.' : 'The project list did not download.')); return; }
      var pl = RPU.projectsOf(host, { q: S.q, type: S.type });
      put($('earlyHead'), sw + RPU.projectsHead(host, pl, { type: S.type }));
      put($('earlyList'), RPU.projectsList(host, pl, { all: S.eall }));
    } else {
      var vs = S.type ? E.filter(earlyFilter(S.type)) : all;
      put($('earlyHead'), sw + RPU.programsHead(E, vs, all, { where: S.where, type: S.type, state: S.estate, states: E.states(E.filter(earlyFilter('', ''))) }));
      var html = E.groups(vs).map(function (g) {
        return '<section class="grp egrp"><div class="ghead">' + RPU.groupHead(g) + '</div>' + g.items.map(function (v) {
          var hit = S.q && v.projects.length ? E.projectsMatching(v, S.q).length : 0;
          return card(programItem(v), 'early').replace('</article>', (hit ? '<p class="phit">' + hit + ' of its projects in design match "' + esc(S.q) + '"</p>' : '') + '</article>');
        }).join('') + '</section>';
      }).join('');
      put($('earlyList'), html || empty('No program matches.'));
    }
  }
  /** A program's detail screen: where it stands, your decision and notes, what the sources say, its projects, its council's agenda items, the client. */
  function openProgram(it, fromHistory) {
    var v = it.program, d = decOf(it), cap = d ? W.cap(d.id) : CP.blank(), cur = d ? d.dec : '';
    var stat = [['Undecided', 'Save'], ['Go', 'Pursue'], ['No-go', 'Pass']].map(function (x) { return '<button type="button" class="seg1' + (cur === x[0] ? ' on' : '') + '" data-dec="' + x[0] + '" aria-pressed="' + (cur === x[0]) + '">' + x[1] + '</button>'; }).join('');
    var same = !$('sheet').hidden && $('sheet').getAttribute('data-id') === it.id, open = same ? foldsOpen() : null;
    $('sheetBody').innerHTML =
      '<div class="shead"><span class="tag type" style="--tc:' + (RPU.COLOR[it.type] || '#888') + '"><i></i>' + esc(it.typeLabel) + '</span><button type="button" class="btn small" data-close>Close</button></div>' +
      '<h2 id="sheetTitle">' + esc(it.title) + '</h2>' + whoLine(it, false) + RPU.statusBlock(v) +
      '<div class="sacts">' + it.links.slice(0, 1).map(function (l) { return '<a class="btn pri" href="' + esc(l.url) + '" target="_blank" rel="noopener">Open the program page ' + ICON.ext + '</a>'; }).join('') + '</div>' +
      '<div class="decide" role="group" aria-label="Your decision">' + stat + '</div>' +
      '<section class="notes" aria-label="Your notes"><label>Next step<input id="capNext" maxlength="500" value="' + esc(cap.next) + '" placeholder="Meet the program manager, find out who is on the bond committee…"></label>' +
      '<label>Notes<textarea id="capNotes" rows="2" maxlength="5000" placeholder="Who you know there, what they want built, who to team with…">' + esc(cap.notes) + '</textarea></label>' +
      '<div class="nrow"><span class="hint" id="capMsg">' + (window.RadarSync && window.RadarSync.status().on ? 'Synced to your other devices.' : 'Saved on this device.') + '</span><button type="button" class="btn small" data-savenotes="' + esc(it.id) + '">Save notes</button></div></section>' +
      RPU.sheetFacts(v, S.early) + '<div id="sheetDeep">' + deepSafe(it, open) + '</div>';
    $('settings').hidden = true; $('sheet').hidden = false; $('sheet').setAttribute('data-id', it.id); document.body.classList.add('sheet-open');
    if (!same) $('sheetBody').scrollTop = 0;
    if (!fromHistory) histOpen(it.id);
  }
  /** An opportunity's page: one project inside a program. Where its design stands, your decision and notes, the facts as the client
      states them, BonRadar's reading, whether a firm has been hired for it, every source, the client. Its address is #o:<id>. */
  function openOpp(it, fromHistory) {
    var o = it.opp, d = decOf(it), cap = d ? W.cap(d.id) : CP.blank(), cur = d ? d.dec : '';
    var stat = [['Undecided', 'Save'], ['Go', 'Pursue'], ['No-go', 'Pass']].map(function (x) { return '<button type="button" class="seg1' + (cur === x[0] ? ' on' : '') + '" data-dec="' + x[0] + '" aria-pressed="' + (cur === x[0]) + '">' + x[1] + '</button>'; }).join('');
    var same = !$('sheet').hidden && $('sheet').getAttribute('data-id') === it.id, open = same ? foldsOpen() : null;
    $('sheetBody').innerHTML =
      '<div class="shead"><span class="tag type" style="--tc:' + (RPU.COLOR[it.type] || '#888') + '"><i></i>Opportunity · ' + esc(RP.TYPES[it.type] || '') + '</span><button type="button" class="btn small" data-close>Close</button></div>' +
      '<h2 id="sheetTitle">' + esc(it.title) + '</h2>' + whoLine(it, false) + RPU.oppStatus(o) +
      '<div class="sacts">' + it.links.slice(0, 1).map(function (l) { return '<a class="btn pri" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(/sheet/i.test(l.label) ? 'Open the project sheet' : 'Open the source') + ' ' + ICON.ext + '</a>'; }).join('') +
      '<button type="button" class="btn" data-copylink="' + esc(it.id) + '">Copy the link to this page</button></div>' +
      '<div class="decide" role="group" aria-label="Your decision">' + stat + '</div>' +
      '<section class="notes" aria-label="Your notes"><label>Next step<input id="capNext" maxlength="500" value="' + esc(cap.next) + '" placeholder="Call the project manager, ask where design stands…"></label>' +
      '<label>Notes<textarea id="capNotes" rows="2" maxlength="5000" placeholder="Who you know there, who has the neighboring stretch, who to team with…">' + esc(cap.notes) + '</textarea></label>' +
      '<div class="nrow"><span class="hint" id="capMsg">' + (window.RadarSync && window.RadarSync.status().on ? 'Synced to your other devices.' : 'Saved on this device.') + '</span><button type="button" class="btn small" data-savenotes="' + esc(it.id) + '">Save notes</button></div></section>' +
      RPU.oppFacts(o) + RPU.oppReading(o) + '<div id="sheetDeep">' + deepSafe(it, open) + '</div>';
    $('settings').hidden = true; $('sheet').hidden = false; $('sheet').setAttribute('data-id', it.id); document.body.classList.add('sheet-open');
    if (!same) $('sheetBody').scrollTop = 0;
    if (!fromHistory) histOpen(it.id);
  }
  /** Under an opportunity's facts: the council records that name it (looked up now, from the records in the Intel room), its sources, the client. */
  function oppDeep(it, open) {
    var o = it.opp, c = o.v && o.v.p.council, L = S.load, rec = '';
    if (c) {
      var named = S.deep && S.intel && S.intel.named ? S.intel.named(c, o.x.match) : null;
      var ps = (o.x.match || []), sigs = S.early ? S.early.signals.filter(function (g) { var x = String(g.x || '').toLowerCase(); return g.c === c && ps.some(function (p) { return x.indexOf(p) >= 0; }); }) : [];
      rec = RPU.oppRecords(o, named, sigs, !S.deep ? (L.busy ? 'loading' : 'none') : !S.intel ? 'none' : 'in', S.early);
    } else rec = RPU.oppRecords(o, null, [], 'in', S.early);
    return rec + RPU.oppSources(o) + programDeep(it, open);
  }
  /** The client behind a program: the people to know there and the firms its council or board has hired. */
  function programDeep(it, open) {
    if (!INTEL_UI) return '';
    var L = S.load, label = 'The client: contacts and past awards';
    if (!S.deep) return fold('client', 'intelfold', label, L.busy ? '<span class="hint">Loading…</span>' : '<span class="hint">Not downloaded</span>', '', open, L.busy ? '' : '<p class="hint">The award records did not download. ' + RETRY_BTN + '</p>');
    var firm = window.RadarFirm ? window.RadarFirm.load(store).firm : '', x = S.intel ? S.intel.forClient(it, { firmName: firm, today: S.today }) : null;
    if (!x) return fold('client', 'intelfold', label, '<span class="hint">Not available</span>', '', open, '<p class="hint">The award records behind this section did not download. ' + RETRY_BTN + '</p>');
    return fold('client', 'intelfold', label, esc(INTEL_UI.summary(x)), INTEL_UI.html(x, { agency: it.agency, program: true }), open);
  }

  // ---------- detail sheet ----------
  // Top to bottom: what it is and when, the two actions, your decision and notes, then the facts. The go / no-go check and the
  // Intel room sit under a one-line summary each, so the screen is about a phone screen and a half instead of five.
  function openSheet(id, fromHistory) {
    var it = itemById(id); if (!it) return;
    if (it.program && RPU) { openProgram(it, fromHistory); return; }
    if (it.opp && RPU) { openOpp(it, fromHistory); return; }
    var d = decOf(it), cap = d ? W.cap(d.id) : CP.blank(), cur = d ? d.dec : '';
    var cd = it.days;
    var due = it.due ? '<div class="bigdue ' + (cd <= 2 ? 'hot' : cd <= 7 ? 'warm' : '') + '"><b>' + (cd === 0 ? 'Due today' : cd === 1 ? 'Due tomorrow' : cd > 365 ? 'Open all year' : cd !== null && cd >= 0 ? cd + ' days left' : 'Deadline passed') + '</b><span>' + esc(fmtDate(it.due)) + (it.dateLabel ? ' · ' + esc(it.dateLabel) : '') + '</span></div>'
      : it.undated ? '<div class="bigdue"><b>No date given</b><span>' + esc(it.noDateWhy || 'On the agency\'s forecast list, with no expected date') + '</span></div>'
      : it.date ? '<div class="bigdue"><b>' + esc(it.dateText || (/wave|est/i.test(it.dateLabel) && /-01$/.test(it.date) ? P.monthLabel(it.date) : fmtDate(it.date))) + '</b><span>' + esc(it.dateLabel || 'Expected') + '</span></div>' : '';
    var stat = [['Undecided', 'Save'], ['Go', 'Pursue'], ['No-go', 'Pass']].map(function (s) { return '<button type="button" class="seg1' + (cur === s[0] ? ' on' : '') + '" data-dec="' + s[0] + '" aria-pressed="' + (cur === s[0]) + '">' + s[1] + '</button>'; }).join('');
    var same = !$('sheet').hidden && $('sheet').getAttribute('data-id') === it.id, open = same ? foldsOpen() : null;   // redrawn after a decision: keep what was unfolded
    var what = it.detail && it.detail !== it.title ? F.clip(it.detail, 600) : '';
    $('sheetBody').innerHTML =
      '<div class="shead"><span class="tag type" style="--tc:' + (TYPE_COLOR[it.type] || '#888') + '"><i></i>' + esc(it.typeLabel) + '</span><button type="button" class="btn small" data-close>Close</button></div>' +
      '<h2 id="sheetTitle">' + esc(it.title) + '</h2>' + whoLine(it, false) + due +
      '<div class="sacts">' + it.links.slice(0, 1).map(function (l) { return '<a class="btn pri" href="' + esc(l.url) + '" target="_blank" rel="noopener">Open the notice ' + ICON.ext + '</a>'; }).join('') +
      (it.due && cd >= 0 && cd <= 365 ? '<button type="button" class="btn" data-ics="' + esc(it.id) + '">Add to calendar</button>' : '') + '</div>' +
      '<div class="decide" role="group" aria-label="Your decision">' + stat + '</div>' +
      '<section class="notes" aria-label="Your notes"><label>Next step<input id="capNext" maxlength="500" value="' + esc(cap.next) + '" placeholder="Call the PM, find a survey sub…"></label>' +
      '<label>Notes<textarea id="capNotes" rows="2" maxlength="5000" placeholder="Contacts, incumbent, teaming…">' + esc(cap.notes) + '</textarea></label>' +
      '<div class="nrow"><span class="hint" id="capMsg">' + (window.RadarSync && window.RadarSync.status().on ? 'Synced to your other devices.' : 'Saved on this device.') + '</span><button type="button" class="btn small" data-savenotes="' + esc(it.id) + '">Save notes</button></div></section>' +
      (it.early ? '<p class="note">This is a <b>sources sought</b> notice: market research before the real solicitation. A short capabilities reply puts you on the agency\'s radar.</p>' : '') +
      (it.designBuild ? '<p class="note"><b>Design-build:</b> design and construction in one contract. You would join a contractor\'s team.</p>' : '') +
      (it.clientUnknown ? '<p class="note"><b>Who is buying?</b> BidNet\'s public list gives the title and dates only, and shows the buying agency to signed-in members. So the client is not filled in here. Open the notice and sign in to BidNet to see who it is.</p>' : '') +
      '<dl class="facts"><dt>Money</dt><dd' + (it.money.kind === 'estimate' ? ' class="est"' : '') + '>' + esc(it.money.long) + '</dd>' +
      (what ? '<dt>What it is</dt><dd>' + (what.length > 200 ? '<span class="long">' + esc(what) + '</span><button type="button" class="linkbtn more" data-unclamp>Show all</button>' : esc(what)) + '</dd>' : '') +
      (it.why ? '<dt>Why it\'s here</dt><dd>' + esc(it.why) + '</dd>' : '') +
      '<dt>Posted on</dt><dd>' + it.links.map(function (l) { return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + '</a>'; }).join('<br>') + (it.links.length > 1 ? '<br><span class="hint">The same bid on ' + it.links.length + ' sites, shown once.</span>' : '') + '</dd></dl>' +
      '<div id="sheetDeep">' + deepSafe(it, open) + '</div>' +
      '<div class="sacts"><button type="button" class="btn" data-draft="' + esc(it.id) + '">Draft a qualifications letter</button></div>';
    $('settings').hidden = true; $('sheet').hidden = false; $('sheet').setAttribute('data-id', it.id); document.body.classList.add('sheet-open');
    if (!same) $('sheetBody').scrollTop = 0;
    if (!fromHistory) histOpen(it.id);
  }
  // The two folded sections. Each says its headline in the summary line; the pref remembers which ones you like open.
  function foldsOpen() { var o = {}; document.querySelectorAll('#sheetDeep details[data-fold]').forEach(function (el) { if (el.hasAttribute('data-ready') || el.open) o[el.getAttribute('data-fold')] = el.open; }); return o; }   // one you opened while it was loading stays open when it fills in
  /** body '': the section is not there yet. It then shows wait, or a line that it is still loading. */
  function fold(key, cls, label, value, body, open, wait) {
    var on = open && key in open ? open[key] : pref('radar.fold.' + key, '0') === '1';
    return '<details class="fold ' + cls + '" data-fold="' + key + '"' + (body ? ' data-ready' : '') + (on ? ' open' : '') + '><summary><span class="fk">' + label + '</span><span class="fv">' + value + '</span></summary>' + (body || wait || '<p class="hint">Still loading. It fills in by itself.</p>') + '</details>';
  }
  var RETRY_BTN = '<button type="button" class="linkbtn" data-retry>Try again</button>';
  var INTEL_FILES = { 'data/peps.json': 'TxDOT selection results', 'data/local-awards.json': 'city, county and board awards', 'data/federal-awards.json': 'federal awards', 'data/state-awards.json': 'state agency awards', 'data/contacts.json': 'client contacts' };
  function deepHtml(it, open) {
    if (it.program) return programDeep(it, open);
    if (it.opp) return oppDeep(it, open);
    var L = S.load, gone = '<span class="hint">Not downloaded</span>';
    if (!S.full || it.rec.slim) {   // the lists can show before the full records are in; these two need them
      // Either the download is still running, or every try is over and it failed. The second is said plainly, with a way to try again.
      var wait = L.busy ? '<span class="hint">Loading today\'s data…</span>' : gone;
      var why = L.busy ? '' : '<p class="hint">Today\'s data did not download, so this part cannot be shown yet. ' + RETRY_BTN + '</p>';
      return fold('gng', 'tools', 'Go / no-go check', wait, '', open, why) + (INTEL_UI ? fold('intel', 'intelfold', 'Intel room', wait, '', open, why) : '');
    }
    if (!S.deep && L.busy) {
      var w2 = '<span class="hint">Loading today\'s data…</span>';
      return fold('gng', 'tools', 'Go / no-go check', w2, '', open) + (INTEL_UI ? fold('intel', 'intelfold', 'Intel room', w2, '', open) : '');
    }
    var r = it.rec, raw = r.raw || {};
    var comp = S.comp && S.comp.size ? S.comp.forAgency(raw.agency || it.agency, raw.subagency || '', 3) : null;
    var intel = intelFor(it);   // one read of the evidence, used by the Intel room and by the go / no-go check
    var g = TOOLS ? TOOLS.gonogo(r, { today: S.today, winners: comp, intel: intel, core: it.core, typeLabel: it.typeLabel, client: it.agency, clientUnknown: !!it.clientUnknown }) : null;
    var room = '';
    if (INTEL_UI && !intel) {   // the award records are not here: say that, never "no records for this client"
      room = fold('intel', 'intelfold', 'Intel room', L.deepMissed.length ? gone : '<span class="hint">Not available</span>', '', open, '<p class="hint">The award records behind this section ' + (L.deepMissed.length ? 'did not download' : 'could not be read') + '. ' + RETRY_BTN + '</p>');
    } else if (INTEL_UI) {
      var miss = L.deepMissed.map(function (u) { return INTEL_FILES[u] || u; });
      room = fold('intel', 'intelfold', 'Intel room', esc(INTEL_UI.summary(intel)) + (miss.length ? ' <span class="hint">· incomplete</span>' : ''),
        (miss.length ? '<p class="note"><b>Some records did not download:</b> ' + esc(miss.join(', ')) + '. What is shown below may be incomplete. ' + RETRY_BTN + '</p>' : '') + intelHtml(it, intel), open);
    }
    return (g ? fold('gng', 'tools', 'Go / no-go check', '<b class="v-' + esc(g.verdict.id) + '">' + esc(g.verdict.label) + '</b> <span class="hint">' + g.plus + ' for · ' + g.minus + ' against</span>', g.html, open) : '') + room;
  }
  /** deepHtml that cannot break the screen around it: if a section fails to draw, it says so instead of staying on "Loading". */
  function deepSafe(it, open) {
    try { return deepHtml(it, open); } catch (e) { return '<p class="note">This part could not be shown (' + esc(e && e.message) + '). ' + RETRY_BTN + '</p>'; }
  }
  /** Fill the two folded sections of the open detail screen once their data is in, without touching the notes being typed above them. */
  function fillDeep() {
    var el = $('sheetDeep'); if ($('sheet').hidden || !el) return;
    var it = itemById($('sheet').getAttribute('data-id'));
    put(el, it ? deepSafe(it, foldsOpen()) : '<p class="note">This listing is not on today\'s lists any more.</p>');
  }
  document.addEventListener('toggle', function (e) {   // remember which sections you keep unfolded
    var el = e.target, k = el && el.getAttribute && el.getAttribute('data-fold');
    if (k && el.hasAttribute('data-ready') && el.closest('#sheetDeep')) setPref('radar.fold.' + k, el.open ? '1' : '0');
  }, true);
  function intelFor(it) {
    if (!S.intel) return null;
    var firm = window.RadarFirm ? window.RadarFirm.load(store).firm : '';
    return S.intel.forItem(it, { firmName: firm, comp: S.comp && S.comp.size ? S.comp : null, today: S.today });
  }
  function intelHtml(it, x) {
    if (!INTEL_UI || !x) return '';
    var open = !!(S.board && S.board.now.indexOf(it) >= 0);   // taking responses now: the contact rules of an open solicitation apply
    return INTEL_UI.html(x, { noticeUrl: (it.links[0] || {}).url, agency: it.clientUnknown ? '' : it.agency, clientUnknown: !!it.clientUnknown, open: open });
  }

  // ---------- Back button ----------
  // An open detail screen (or Settings) is one step in the browser's history, so the phone's Back button closes it instead of leaving the app.
  function histState() { try { return history.state && history.state.sheet ? String(history.state.sheet) : ''; } catch (e) { return ''; } }
  function histOpen(key) {
    var url = key === 'settings' ? location.pathname + location.search : '#' + encodeURIComponent(key);
    try { if (histState()) history.replaceState({ sheet: key, depth: histDepth() }, '', url); else history.pushState({ sheet: key, depth: 1 }, '', url); } catch (e) { /* file:// */ }
  }
  // A screen opened from another screen (an opportunity's program, a program's opportunity) is one more step, so Back returns to the
  // screen it came from. depth counts the steps since the list, so Close can go back over all of them at once.
  function histDepth() { try { return (history.state && history.state.depth) || (histState() ? 1 : 0); } catch (e) { return 0; } }
  function histPush(key) { try { history.pushState({ sheet: key, depth: histDepth() + 1 }, '', '#' + encodeURIComponent(key)); } catch (e) { /* file:// */ } }
  function hideSheets() { ['sheet', 'settings'].forEach(function (k) { $(k).hidden = true; }); document.body.classList.remove('sheet-open'); }
  function closeSheets() {
    var was = !$('sheet').hidden || !$('settings').hidden;
    hideSheets();
    if (histState()) { try { var n = histDepth(); if (n > 1) history.go(-n); else history.back(); return; } catch (e) { /* file:// */ } }
    if (was || location.hash) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* file:// */ } }
  }
  window.addEventListener('popstate', function (e) {
    var key = e.state && e.state.sheet ? String(e.state.sheet) : '';
    if (TOOLS && TOOLS.isOpen()) {   // Back closes the letter or the firm screen first, and stays on the screen under it
      TOOLS.close();
      var under = !$('sheet').hidden ? $('sheet').getAttribute('data-id') : !$('settings').hidden ? 'settings' : '';
      if (under && !key) { histOpen(under); return; }
    }
    if (key === 'settings') { openSettings(true); return; }
    if (key && itemById(key)) { openSheet(key, true); return; }
    hideSheets();
  });
  function openSettings(fromHistory) {
    renderSettings(); $('sheet').hidden = true; $('settings').hidden = false; document.body.classList.add('sheet-open');
    if (!fromHistory) histOpen('settings');
  }
  /** A link that names a listing (from the weekly email, or a reload with a detail screen open) opens it. */
  function openFromLink() {
    var h = ''; try { h = decodeURIComponent((location.hash || '').slice(1)); } catch (e) { h = ''; }
    if (!$('sheet').hidden) return;
    if (h && itemById(h)) {
      if (!histState()) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* file:// */ } }   // the list stays one step back
      openSheet(h);
    } else if (S.full && histState()) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* file:// */ } }
  }

  // ---------- actions ----------
  function setDecision(it, dec, quiet) {
    var d = decOf(it), id = d ? d.id : it.id, before = d ? W.cap(id) : null, was = !!d;
    var e = W.cap(id); e.decision = dec; if (it.due && !e.due) e.due = it.due;
    if (!W.setCap(id, e, it.rec)) { toast('Could not save on this device (storage is blocked).'); return; }
    syncSoon(); render();
    if (quiet) return;
    var undo = function () { if (!was) W.toggle(id); else W.setCap(id, before, it.rec); syncSoon(); render(); if (!$('sheet').hidden) openSheet(it.id); };
    toast(dec === 'No-go' ? 'Passed. It is hidden from your lists.' : dec === 'Go' ? 'Marked as pursuing. It is in My pursuits.' : 'Saved to My pursuits.', undo);
  }
  function unsave(it) { var d = decOf(it); if (!d) return; var before = W.cap(d.id); W.toggle(d.id); syncSoon(); render(); toast('Removed from My pursuits.', function () { W.setCap(d.id, before, it.rec); syncSoon(); render(); }); }
  function itemById(id) { return S.items[id] || (mineRows().filter(function (x) { return x.id === id; })[0] || {}).it; }

  document.addEventListener('click', function (e) {
    var t = e.target, b;
    if ((b = t.closest('[data-close]'))) { closeSheets(); return; }
    if ((b = t.closest('[data-tab]'))) { S.tab = b.getAttribute('data-tab'); S.type = ''; S.eall = false; setPref('radar.view', S.tab); render(); window.scrollTo(0, 0); return; }
    if ((b = t.closest('[data-early]'))) {
      if (b.hasAttribute('data-close-first')) closeSheets();
      S.eview = b.getAttribute('data-early'); S.type = ''; S.sigKind = ''; S.eall = false; S.tab = 'early'; setPref('radar.early', S.eview); setPref('radar.view', S.tab); render(); window.scrollTo(0, 0); return;
    }
    if ((b = t.closest('[data-sigkind]'))) { S.sigKind = b.getAttribute('data-sigkind'); S.eall = false; render(); return; }
    if ((b = t.closest('[data-earlyall]'))) { S.eall = true; render(); return; }
    if ((b = t.closest('[data-where]'))) { S.where = b.getAttribute('data-where'); S.type = ''; S.estate = ''; setPref('radar.where', S.where); render(); return; }
    if ((b = t.closest('[data-goto]'))) {   // a button that leads to another screen: a program, an opportunity
      var to = b.getAttribute('data-goto'); if (!itemById(to)) return;
      if ($('sheet').hidden) openSheet(to); else { openSheet(to, true); $('sheetBody').scrollTop = 0; histPush(to); }
      return;
    }
    if ((b = t.closest('[data-estate]'))) { S.estate = b.getAttribute('data-estate'); S.type = ''; S.eall = false; render(); return; }
    if ((b = t.closest('[data-copylink]'))) {
      var url = location.origin + location.pathname + '#' + b.getAttribute('data-copylink'), said = function (t2) { b.textContent = t2; };
      try { navigator.clipboard.writeText(url).then(function () { said('Link copied'); }, function () { said(url); }); } catch (err) { said(url); }
      return;
    }
    if ((b = t.closest('[data-type]'))) { S.type = b.getAttribute('data-type'); render(); return; }
    if ((b = t.closest('[data-layout]'))) { S.layout = b.getAttribute('data-layout'); setPref('radar.layout', S.layout); render(); return; }
    if ((b = t.closest('[data-sort]'))) { var sk = b.getAttribute('data-sort'); S.sortBy = { k: sk, dir: S.sortBy.k === sk ? -S.sortBy.dir : (sk === 'money' ? -1 : 1) }; render(); return; }
    if ((b = t.closest('[data-onlynew]'))) { S.onlyNew = !S.onlyNew; S.more.now = S.more.soon = S.onlyNew; render(); return; }   // new items of every work type, not only core civil
    if ((b = t.closest('[data-more]'))) { var k = b.getAttribute('data-more'); S.more[k] = !S.more[k]; render(); return; }
    if ((b = t.closest('[data-home]'))) { S.home = b.getAttribute('data-home') === 'off' ? 'off' : 'tx'; setPref('radar.home', S.home); S.sortBy = { k: 'date', dir: 1 }; render(); return; }
    if ((b = t.closest('[data-unclamp]'))) { var lg = b.parentNode.querySelector('.long'); if (lg) lg.classList.remove('long'); b.remove(); return; }
    if ((b = t.closest('[data-save]'))) { var it = itemById(b.getAttribute('data-save')), d = it && decOf(it); if (!it) return; if (d && d.dec !== 'No-go') unsave(it); else setDecision(it, 'Undecided'); return; }
    if ((b = t.closest('[data-pass]'))) { var ip = itemById(b.getAttribute('data-pass')); if (ip) setDecision(ip, 'No-go'); return; }
    if ((b = t.closest('[data-dec]'))) { var id = $('sheet').getAttribute('data-id'), is = itemById(id); if (is) { setDecision(is, b.getAttribute('data-dec')); openSheet(id); } return; }
    if ((b = t.closest('[data-savenotes]'))) {
      var sid = b.getAttribute('data-savenotes'), si = itemById(sid), dd = decOf(si), cid = dd ? dd.id : si.id, c = W.cap(cid);
      c.next = $('capNext').value; c.notes = $('capNotes').value; if (si.due && !c.due) c.due = si.due;
      if (W.setCap(cid, c, si.rec)) { $('capMsg').textContent = 'Saved' + (dd ? '.' : ', and added to My pursuits.'); syncSoon(); render(); } else toast('Could not save on this device (storage is blocked).');
      return;
    }
    if ((b = t.closest('[data-ics]'))) { var ic = itemById(b.getAttribute('data-ics')); download('due-' + ic.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) + '.ics', 'text/calendar;charset=utf-8', P.ics(ic, new Date().toISOString())); toast('Calendar file saved. Open it to add the deadline, with a reminder 3 days before.'); return; }
    if ((b = t.closest('[data-draft]'))) { var il = itemById(b.getAttribute('data-draft')); if (il && il.rec.slim) toast('Still loading today\'s data. Try again in a moment.'); else if (il && TOOLS) TOOLS.openLetter(il.rec, S.today); return; }
    if ((b = t.closest('[data-gng-save]'))) { var ig = itemById($('sheet').getAttribute('data-id')); if (ig) { setDecision(ig, b.getAttribute('data-gng-dec')); openSheet(ig.id); } return; }
    if (t.closest('a, button, input, textarea, label, summary, details')) return;
    if ((b = t.closest('[data-open]'))) openSheet(b.getAttribute('data-open'));
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeSheets();
    if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-open]')) openSheet(e.target.getAttribute('data-open'));
  });
  if (window.matchMedia) { var mq = window.matchMedia('(min-width: 900px)'); var onMq = function () { render(); }; if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq); }
  var qT; $('q').addEventListener('input', function () { clearTimeout(qT); qT = setTimeout(function () { S.q = $('q').value.trim(); render(); }, 150); });
  $('btnSettings').addEventListener('click', function () { openSettings(); });
  // Home: back to the site's front page. In the installed app that page sends you straight back to Radar unless its address says
  // ?home, so the button says it. With no connection the front page opens from the copy saved on this device (see the end of
  // this file); when this device has no copy yet, stay here and say why instead of landing on a browser error with no way back.
  var homeBtn = $('btnHome');
  if ((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true) homeBtn.setAttribute('href', '../?home');
  homeBtn.addEventListener('click', function (e) {
    if (navigator.onLine !== false) return;
    e.preventDefault();
    var go = function () { location.href = homeBtn.href; }, home = new URL('../', location.href).href;
    // saved = the home page's worker is in charge of that page, and it holds a copy of it
    var saved = !window.caches || !navigator.serviceWorker ? Promise.resolve(false)
      : Promise.all([navigator.serviceWorker.getRegistration(home), window.caches.match(home + 'index.html')]).then(function (x) { return !!(x[0] && x[0].active && x[1]); });
    saved.then(function (yes) { if (yes) go(); else toast('You are offline, and the home page is not saved on this device yet.'); }, go);
  });
  $('btnFirm').addEventListener('click', function () { if (TOOLS) TOOLS.openFirm(); });
  $('btnCsv').addEventListener('click', function () {
    var ids = W.ids(); if (!ids.length) { toast('Nothing saved yet.'); return; }
    var rowsOut = CP.sortRows(ids.map(function (id) { var r = S.recs[id], c = W.cap(id); return { id: id, cap: c, snap: r ? window.RadarWatch.snapOf(r, S.today) : c.snap || { title: id } }; }), 'due');
    download('radar-pursuits-' + S.today + '.csv', 'text/csv;charset=utf-8', '﻿' + CP.toCSV(rowsOut, S.today)); toast('Exported ' + rowsOut.length + ' rows.');
  });
  $('btnBackup').addEventListener('click', function () { download('radar-backup-' + S.today + '.json', 'application/json', JSON.stringify(W.backup(), null, 1)); toast('Backup saved to your downloads.'); });
  $('fileRestore').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0]; if (!file) return;
    var rd = new FileReader(); rd.onload = function () { var p = W.restore(String(rd.result), 'merge'); if (!p.ok) { toast(p.error); return; } toast('Restored ' + Object.keys(p.watch).length + ' saved items from a ' + p.from + ' backup.'); syncSoon(); render(); };
    rd.readAsText(file); e.target.value = '';
  });
  if (TOOLS) TOOLS.onChange(function () { renderSettings(); });
  if (window.RadarTheme) window.RadarTheme.bind(document, store);

  // Which feeds are not working, by name, so "1 failing" is not a mystery.
  function feedName(x) { return x.group === 'states' && x.agency ? x.agency : String(x.name || x.id || '').split(/[:(,.]/)[0].replace(/\s+(open solicitations|current bids|solicitations|public project listings)\b.*$/i, '').trim(); }
  function nameList(xs) { var n = xs.map(feedName); return n.join(n.some(function (t) { return t.indexOf(',') >= 0; }) ? '; ' : ', '); }
  function feedNotes(st) {
    var src = (st && st.sources) || [], out = [], day = function (iso) { return shortDate(String(iso || '').slice(0, 10)); };
    var bad = src.filter(function (x) { return x.health === 'failing' || x.health === 'stale'; });
    // many at once (a bad day for one portal system): one line with the names, not a wall of repeats
    if (bad.length > 3) { out.push('<li><b>' + bad.length + ' did not answer at the last update:</b> ' + esc(nameList(bad)) + '. Nothing new comes from them until they answer again.</li>'); bad = []; }
    bad.forEach(function (x) {
      out.push('<li><b>' + esc(feedName(x)) + '</b> ' + (x.health === 'failing' ? 'has not answered' : 'has not updated') + (x.failingSince ? ' since ' + esc(day(x.failingSince)) : '') + (x.error ? ' (' + esc(F.clip(x.error, 90)) + ')' : '') + '. ' +
        (x.lastSuccess ? 'Last read ' + esc(day(x.lastSuccess)) + '. ' : '') + 'Nothing new comes from it until it answers again.</li>');
    });
    var blocked = src.filter(function (x) { return x.health === 'blocked by site'; });
    if (blocked.length) out.push('<li><b>' + esc(nameList(blocked)) + '</b>: ' + (blocked.length === 1 ? 'this site does' : 'these sites do') + ' not allow automated reading, so ' + (blocked.length === 1 ? 'it is' : 'they are') + ' not read. Check ' + (blocked.length === 1 ? 'it' : 'them') + ' by hand.</li>');
    return out.length ? '<ul class="feednotes">' + out.join('') + '</ul>' : '';
  }
  function renderSettings() {
    var f = TOOLS ? TOOLS.get() : null;
    $('firmSummary').textContent = f ? (f.firm ? f.firm + ' · ' : '') + f.projects.length + ' past project' + (f.projects.length === 1 ? '' : 's') + ' (used by the letter starter and the checklist)' : '';
    if (window.RadarSyncUI) window.RadarSyncUI.render();
    $('health').innerHTML = [['texas', 'Texas (about 50 agency sites)'], ['states', 'Other states: bid portals of large cities, counties and districts'], ['national', 'Other states: federal notices (SAM.gov) and forecast lists']].map(function (x) {
      var fr = F.freshness(S.gen[x[0]], Date.now()), st = S.status[x[0]] || {}, c = st.counts || {};
      if (x[0] === 'states' && !S.gen.states) return '<div class="hrow"><span class="dot"></span><div><b>' + x[1] + '</b><br><span class="hint">Not read yet. The next weekly update fills this in.</span>' + feedNotes(st) + '</div></div>';
      return '<div class="hrow"><span class="dot ' + (fr.stale ? 'bad' : 'ok') + '"></span><div><b>' + x[1] + '</b><br><span class="hint">Updated ' + esc(fr.text) + (c.fresh !== undefined ? ' · ' + c.fresh + ' feeds working' + (c.failing ? ', ' + c.failing + ' failing' : '') + (c['blocked by site'] ? ', ' + c['blocked by site'] + ' blocked by the site' : '') : '') + '</span>' + feedNotes(st) + '</div></div>';
    }).join('');
  }
  /** checking: the lists on screen are the copy saved on the last visit, and today's data is still downloading. */
  function freshLine(checking) {
    var n = F.freshness(S.gen.national, Date.now()), t = F.freshness(S.gen.texas, Date.now());
    if (checking) { $('fresh').innerHTML = '<span class="dot"></span>Updated: Texas ' + esc(t.text) + ' · other states ' + esc(n.text) + ' · checking for newer…'; $('staleAlert').innerHTML = ''; return; }
    $('fresh').innerHTML = '<span class="dot ' + (n.stale || t.stale ? 'bad' : 'ok') + '"></span>Updated: Texas ' + esc(t.text) + ' · other states ' + esc(n.text);
    var warn = [], L = S.load.main;
    // what the download could not get, said first
    if (L === 'old' || L === 'none') warn.push('<b>Could not download today\'s data.</b> These are the lists saved on this device at your last visit.');
    else if (L === 'part') warn.push('<b>Part of today\'s data did not download</b>, so some listings may be missing or older.');
    var again = warn.length ? ' ' + RETRY_BTN : '';
    if (t.stale) warn.push('<b>Texas listings are ' + esc(t.text.replace(' ago', '')) + ' old.</b> The weekly update has not run since then, so newer Texas bids are missing and some dates may have changed.');
    if (n.stale) warn.push('<b>Listings for other states are ' + esc(n.text.replace(' ago', '')) + ' old.</b> The weekly update has not run since then.');
    $('staleAlert').innerHTML = warn.length ? '<div class="stale" role="alert">' + warn.join(' ') + ' Check the notice before you rely on a date.' + again + '</div>' : '';
  }

  // ---------- load ----------
  // 1. Draw the lists saved on the last visit, at once. 2. Download today's data and replace them. The Intel room's records, which only
  //    the detail screen needs, download at the same time; the list never waits for them.
  // 3. No download can keep the screen waiting. Each file gets two tries, and a try ends when nothing has arrived for STALL_MS (a phone
  //    waking up, a dead spot). While a download is slow, and when it fails, the copy this device kept from an earlier visit is shown
  //    instead. What could not be downloaded is said on the screen with a "Try again", and it is tried again by itself when the phone
  //    is back online or the app comes back to the front.
  var MAIN = ['../national/data/national.json', '../national/data/roadway.json', '../national/data/pse.json', '../texas/data/opportunities.json', '../national/data/source-status.json', '../texas/data/source-status.json', '../national/data/portals.json', '../national/data/portals-status.json'];
  var NEED = [0, 3];   // the two files the lists cannot be built without
  var DEEP = ['data/peps.json', 'data/local-awards.json', 'data/federal-awards.json', 'data/state-awards.json', 'data/contacts.json'];
  var EARLY = ['data/programs.json', 'data/program-projects.json', 'data/council-signals.json', 'data/program-opps.json'];   // Early signs: the first is needed, the others add to it
  var STALL_MS = 20000, RETRY_MS = 2500, GRACE_MS = 1500, AGAIN_MS = 5000, AUTO_TRIES = 6;
  function later(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  /** One try at one file from the network. A slow download that keeps moving is left alone; one that goes silent ends as a failure. */
  function fromNet(u) {
    return new Promise(function (res, rej) {
      var ctl = window.AbortController ? new AbortController() : null, t = null, over = false;
      function end(fn, v) { if (over) return; over = true; clearTimeout(t); fn(v); }
      function alive(ms) { clearTimeout(t); t = setTimeout(function () { end(rej, new Error(u + ' stalled')); if (ctl) { try { ctl.abort(); } catch (e) { /* already over */ } } }, ms); }
      alive(STALL_MS);
      fetch(u, ctl ? { cache: 'no-cache', signal: ctl.signal } : { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error(u + ' ' + r.status);
        var rd = r.body && r.body.getReader && window.TextDecoder ? r.body.getReader() : null;
        if (!rd) { alive(STALL_MS * 3); return r.json(); }   // an old browser: one limit for the whole file
        var dec = new TextDecoder(), text = '';
        var pump = function () { alive(STALL_MS); return rd.read().then(function (c) { if (c.done) return JSON.parse(text + dec.decode()); text += dec.decode(c.value, { stream: true }); return pump(); }); };
        return pump();
      }).then(function (v) { end(res, v); }, function (e) { end(rej, e); });
    });
  }
  function fromNetTwice(u) { return fromNet(u).catch(function () { return later(RETRY_MS).then(function () { return fromNet(u); }); }); }
  /** The copy of a file this device kept from an earlier visit (the offline helper saves one each time), or null. Never waits long. */
  function fromDevice(u) {
    var read = null;
    try { read = window.caches ? window.caches.match(new URL(u, location.href).href, { ignoreVary: true }).then(function (r) { return r && r.ok ? r.json() : null; }).catch(function () { return null; }) : null; } catch (e) { read = null; }
    return read ? Promise.race([read, later(8000).then(function () { return null; })]) : Promise.resolve(null);
  }
  /** Get a set of files and hand them to use(values, how, info) as they come in. usable(values) says whether a set is worth showing.
      how 'saved': the device's copy, shown while the download is slow; another call follows.
      how 'done':  the download is over. info.old = files that are the device's copy because their download failed, info.missed = files not there at all (null). */
  function loadSet(urls, usable, use) {
    var over = false;
    setTimeout(function () {
      if (over) return;
      Promise.all(urls.map(fromDevice)).then(function (d) { if (!over && usable(d)) use(d, 'saved', { old: urls.slice(), missed: [] }); });
    }, GRACE_MS);
    return Promise.all(urls.map(function (u) { return fromNetTwice(u).then(function (v) { return { ok: true, v: v }; }, function () { return { ok: false, v: null }; }); })).then(function (a) {
      return Promise.all(a.map(function (x, i) { return x.ok ? x.v : fromDevice(urls[i]); })).then(function (v) {
        over = true;
        use(v, 'done', { old: urls.filter(function (u, i) { return !a[i].ok && v[i]; }), missed: urls.filter(function (u, i) { return !a[i].ok && !v[i]; }) });
      });
    });
  }
  function indexItems() { S.items = {}; S.board.now.concat(S.board.soon).forEach(function (it) { it.ids.forEach(function (id) { S.items[id] = it; }); }); indexPrograms(); }
  function quickStart() {
    var snap = null; try { snap = JSON.parse(pref('radar.board', 'null')); } catch (e) { snap = null; }
    var b = P.revive(snap, S.today); if (!b || !(b.now.length + b.soon.length)) return false;
    S.board = b; S.gen = snap.gen || {}; indexItems();
    freshLine(true);
    return true;
  }
  var quick = false, synced = false;
  /** The lists and their full records. Runs once for the device's copy (when the download is slow) and once when the download is over. */
  function useMain(x, how, info) {
    var L = S.load, have = x[NEED[0]] && x[NEED[1]];
    if (how === 'saved' && (S.full || !have)) return;   // the device's copy is only for a screen that has nothing better yet
    if (!have) {   // nothing to build the lists from, from the network or from this device
      L.main = 'none';
      if (quick || S.full) freshLine();
      else $('fresh').innerHTML = '<span>Could not load the data. Open the page once while online so it can be saved for offline use. ' + RETRY_BTN + '</span>';
      return;
    }
    // today's copy of both files the lists are built from: 'today', or 'part' when a smaller file is missing or older. Otherwise the device's copy.
    var fresh = how === 'done' && info.old.indexOf(MAIN[NEED[0]]) < 0 && info.old.indexOf(MAIN[NEED[1]]) < 0;
    try {
      var comb = NRC.merge(x[2], x[0], x[1]), tx = x[3], portals = x[6] || {};
      S.today = todayCentral();
      var all = M.build(comb.records, tx.records || [], S.today, tx.sources, portals.records || []);
      S.recs = {}; all.forEach(function (r) { S.recs[r.id] = r; });
      S.board = P.board(all, S.today); indexItems();
      S.gen = { national: comb.generatedAt, texas: tx.generatedAt, states: portals.generatedAt || null };
      S.status = { national: x[4], texas: x[5], states: x[7] };
      S.comp = COMP ? COMP.build(COMP.nationalAwards(comb.records)) : null;
      S.full = true;
      L.main = how === 'saved' ? 'saved' : fresh ? (info.old.length + info.missed.length ? 'part' : 'today') : 'old';
      if (fresh) {
        // what is new since the last visit: compare with the ids saved then, and save today's for next time (this device only)
        var was = null; try { was = JSON.parse(pref('radar.seen', 'null')); } catch (e) { was = null; }
        var vis = P.visit(was, Object.keys(S.items), Date.now());
        S.known = vis.known; S.since = vis.since; setPref('radar.seen', JSON.stringify(vis.state));
        try { setPref('radar.board', JSON.stringify(P.snapshot(S.board, { gen: S.gen }))); } catch (e) { /* storage full or blocked: the next visit simply waits for the data */ }
      }
      freshLine(how === 'saved'); renderLeftout(); render();
      if (!$('settings').hidden) renderSettings();
      openFromLink(); fillDeep();
    } catch (e) {
      if (how === 'saved') return;   // the device's copy could not be used: today's download follows
      $('fresh').innerHTML = '<span>Today\'s data could not be shown (' + esc(e && e.message) + '). ' + RETRY_BTN + '</span>';
      return;
    }
    if (!synced && window.RadarSync) { synced = true; window.RadarSync.init({ app: 'radar', getText: function () { return JSON.stringify(W.backup()); }, applyText: function (t) { W.restore(t, 'replace'); render(); }, onStatus: function (st) { if (window.RadarSyncUI) window.RadarSyncUI.render(st); } }); }
  }
  /** The Intel room's evidence: TxDOT selection results, then each client's own award records (councils and boards, federal offices, state agencies),
      then the people to know at each client. */
  function useDeep(y, how, info) {
    var L = S.load;
    if (how === 'saved' && S.deep) return;
    var any = y.some(Boolean);
    try { S.intel = INTEL && any ? INTEL.build(y[0], [y[1], y[2], y[3]].filter(Boolean), y[4]) : null; } catch (e) { S.intel = null; }
    L.deep = how; L.deepMissed = how === 'done' ? info.missed : [];
    S.deep = true; fillDeep();
  }
  /** Early signs: the programs, with their projects and the council agenda items when those files are in. */
  function useEarly(z, how) {
    var L = S.load;
    if (how === 'saved' && S.early) return;
    if (!z[0] || !RP) { if (how === 'done' && !S.early) { L.early = 'none'; render(); } return; }
    try { S.early = RP.build(z[0], z[1], z[2], S.today, z[3]); L.early = how; } catch (e) { if (how === 'done' && !S.early) L.early = 'none'; render(); return; }
    indexPrograms(); render(); openFromLink();
    if (!$('sheet').hidden) { var cur = itemById($('sheet').getAttribute('data-id')); if (cur && (cur.program || cur.opp)) openSheet(cur.id, true); }   // an open program or opportunity screen takes today's facts
  }
  function hasEarly(z) { return !!z[0]; }
  function hasMain(x) { return !!(x[NEED[0]] && x[NEED[1]]); }
  function hasAll(y) { return y.every(Boolean); }
  var lastLoad = 0, autoTries = 0;
  function loadToday() {
    var L = S.load; L.busy = true; lastLoad = Date.now();
    var a = loadSet(MAIN, hasMain, useMain), b = loadSet(DEEP, hasAll, useDeep), c = loadSet(EARLY, hasEarly, useEarly);
    var end = function () { L.busy = false; lastLoad = Date.now(); fillDeep(); if (!S.early) render(); };
    return Promise.all([a, b, c]).then(end, end);
  }
  /** Whether a download left something out: then it is worth another try. */
  function incomplete() { var L = S.load; return L.main !== 'today' || L.deep !== 'done' || L.deepMissed.length > 0 || (INTEL && !S.intel) || (RP && L.early !== 'done'); }
  function tryAgain(byHand) {
    var L = S.load; if (L.busy || !incomplete()) return;
    if (!byHand && (autoTries >= AUTO_TRIES || Date.now() - lastLoad < AGAIN_MS)) return;   // by itself: not in a tight loop, and not without end
    if (!byHand) autoTries++;
    L.busy = true;
    if (S.board) freshLine(true); else $('fresh').textContent = 'Loading data…';
    fillDeep();
    loadToday();
  }
  document.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('[data-retry]')) { e.preventDefault(); tryAgain(true); } });
  window.addEventListener('online', function () { tryAgain(false); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) tryAgain(false); });

  if (histState() === 'settings') { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* file:// */ } }
  try { quick = quickStart(); } catch (e) { quick = false; S.board = null; S.items = {}; }
  render();
  if (quick) openFromLink();
  var workers = 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost');
  // The home page's own worker saves that page on this device, so the Home button (and the installed app, which starts on the home
  // page) works with no connection. It is asked for after today's downloads, so it never competes with them on a slow connection.
  var homeWorker = function () { if (workers) navigator.serviceWorker.register('../sw.js', { updateViaCache: 'none' }).catch(function () {}); };
  loadToday().then(homeWorker, homeWorker);
  // updateViaCache none: the check for a newer worker also asks the server for ../shared/cache.js, where the version number lives.
  if (workers) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(function () {});
})();
