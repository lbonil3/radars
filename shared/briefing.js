/* Today briefing: the panel at the top of the List view in both radars (browser global RadarBrief; Node module for tests).
   It reads the records the app already filtered and shows what needs attention first: what closes next, what on the
   watchlist is due, and what is new since the last visit. Display only. Every item opens the record's detail sheet
   through the app's own [data-open] handler. */
(function (root) {
  'use strict';
  var F = root.RadarFormat || (typeof require === 'function' ? require('./format.js') : null);
  var esc = function (s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var HOLD_MS = 6 * 3600000; // a visit's "new" baseline is kept this long, so a reload does not clear the New list

  /** Remember which record ids were seen, and return the ids that are new since the previous visit.
      store: a localStorage-like object (or null). Returns { newIds: [...], since: ISO or null, first: bool }. */
  function visit(store, key, ids, now) {
    now = typeof now === 'number' ? now : Date.now();
    var prev = null;
    try { prev = store ? JSON.parse(store.getItem(key) || 'null') : null; } catch (e) { prev = null; }
    if (!prev || !Array.isArray(prev.ids)) {
      try { if (store) store.setItem(key, JSON.stringify({ at: now, ids: ids, base: null, baseAt: null })); } catch (e) { /* storage full or blocked */ }
      return { newIds: [], since: null, first: true };
    }
    var base, baseAt;
    if (prev.base && now - prev.at < HOLD_MS) { base = prev.base; baseAt = prev.baseAt; } else { base = prev.ids; baseAt = prev.at; }
    var had = {}; base.forEach(function (id) { had[id] = 1; });
    var fresh = ids.filter(function (id) { return !had[id]; });
    try { if (store) store.setItem(key, JSON.stringify({ at: now, ids: ids, base: base, baseAt: baseAt })); } catch (e) { /* storage full or blocked */ }
    return { newIds: fresh, since: baseAt ? new Date(baseAt).toISOString() : null, first: false };
  }

  function pill(cd) { return cd ? '<span class="cd cd-' + cd.tone + '">' + esc(cd.text) + '</span>' : ''; }
  function item(o, r, cd) {
    var title = F.tidyTitle(o.titleOf(r));
    return '<li><button type="button" class="bi" data-open="' + esc(o.idOf(r)) + '">' + pill(cd) +
      '<span class="bt">' + esc(title) + '</span><span class="bm">' + esc(o.metaOf(r)) + '</span></button></li>';
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  /** Pick the items for each column. Pure, so it is tested without a DOM. */
  function pick(o) {
    var today = o.today, recs = o.records || [], dueOf = o.dueOf;
    var dated = recs.map(function (r) { var d = dueOf(r); return d ? { r: r, cd: F.countdown(d, today) } : null; })
      .filter(function (x) { return x && x.cd && x.cd.days >= 0; })
      .sort(function (a, b) { return a.cd.days - b.cd.days; });
    var week = dated.filter(function (x) { return x.cd.days <= 7; });
    var watch = o.watch || {};
    var mine = (o.watchRecords || recs.filter(function (r) { return watch[o.idOf(r)]; })).map(function (r) { var d = dueOf(r); return { r: r, cd: d ? F.countdown(d, today) : null }; })
      .sort(function (a, b) { return (a.cd ? a.cd.days : 1e9) - (b.cd ? b.cd.days : 1e9); });
    var newSet = {}; (o.newIds || []).forEach(function (id) { newSet[id] = 1; });
    var fresh = recs.filter(function (r) { return newSet[o.idOf(r)]; }).map(function (r) { var d = dueOf(r); return { r: r, cd: d ? F.countdown(d, today) : null }; });
    return { next: dated.slice(0, o.max || 6), weekCount: week.length, mine: mine.slice(0, 3), mineCount: mine.length, mineSoon: mine.filter(function (x) { return x.cd && x.cd.days >= 0 && x.cd.days <= 14; }).length, fresh: fresh.slice(0, 3), freshCount: fresh.length };
  }

  /** One plain sentence that sums up the day. */
  function headline(p, o) {
    var bits = [];
    bits.push(p.weekCount ? plural(p.weekCount, o.noun || 'opportunity', o.nouns || 'opportunities') + ' close' + (p.weekCount === 1 ? 's' : '') + ' in the next 7 days' : 'Nothing in this view closes in the next 7 days');
    if (p.mineSoon) bits.push(plural(p.mineSoon, 'watchlist item is', 'watchlist items are') + ' due within 2 weeks');
    if (p.freshCount) bits.push(p.freshCount + ' new since your last visit');
    return bits.join('. ') + '.';
  }

  /** The briefing panel's HTML. */
  function html(o) {
    var p = pick(o), today = o.today;
    var d = F.dayNum(today), dateTxt = d === null ? '' : new Date(d * 86400000).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
    var col = function (title, hint, body, extra, cls) { return '<div class="bcol' + (cls ? ' ' + cls : '') + '"><h3>' + esc(title) + (hint ? ' <span class="bh">' + esc(hint) + '</span>' : '') + '</h3>' + body + (extra || '') + '</div>'; };
    var list = function (xs) { return '<ol class="bl">' + xs.map(function (x) { return item(o, x.r, x.cd); }).join('') + '</ol>'; };
    var cols = [];
    cols.push(col('Closing next', p.weekCount ? p.weekCount + ' this week' : '', p.next.length ? list(p.next) : '<p class="be">No upcoming due dates in this view.</p>', '', 'bnext' + (p.next.length ? '' : ' bempty')));
    cols.push(col('Your watchlist', p.mineCount ? p.mineCount + ' tracked' : '', p.mine.length ? list(p.mine) : '<p class="be">Tap the ☆ on any record to track it here. Saved on this device.</p>', '', 'bmine' + (p.mine.length ? '' : ' bempty')));
    if (o.newIds) cols.push(col('New since last visit', p.freshCount ? String(p.freshCount) : '', p.fresh.length ? list(p.fresh) : '<p class="be">' + (o.firstVisit ? 'Come back tomorrow: new records will show here.' : 'Nothing new since your last visit.') + '</p>', p.freshCount > 3 && o.newAction ? '<button type="button" class="linkbtn bmore" ' + o.newAction + '>Show all ' + p.freshCount + ' new &rsaquo;</button>' : '', 'bnew' + (p.fresh.length ? '' : ' bempty')));
    return '<div class="bhead"><div><p class="bday">' + esc(dateTxt) + '</p><h2 class="btitle">' + esc(headline(p, o)) + '</h2></div>' +
      '<button type="button" class="bx" data-brief-toggle aria-expanded="true" aria-label="Collapse the briefing">&#8722;</button></div>' +
      '<div class="bcols">' + cols.join('') + '</div>';
  }

  /** Render into el (and wire the collapse toggle once). Collapsed state is per app, on this device. */
  function render(el, o) {
    if (!el) return;
    var key = 'radars.brief.' + (o.app || 'app') + '.collapsed', collapsed = false;
    try { collapsed = localStorage.getItem(key) === '1'; } catch (e) { collapsed = false; }
    el.innerHTML = html(o);
    el.classList.toggle('collapsed', collapsed);
    var t = el.querySelector('[data-brief-toggle]'); if (t) { t.setAttribute('aria-expanded', String(!collapsed)); t.innerHTML = collapsed ? '+' : '&#8722;'; t.setAttribute('aria-label', collapsed ? 'Expand the briefing' : 'Collapse the briefing'); }
    el.hidden = false;
    if (!el._briefWired) {
      el._briefWired = true;
      el.addEventListener('click', function (e) {
        if (!e.target.closest('[data-brief-toggle]')) return;
        var now = !el.classList.contains('collapsed');
        el.classList.toggle('collapsed', now);
        try { localStorage.setItem(key, now ? '1' : '0'); } catch (er) { /* private mode */ }
        var b = el.querySelector('[data-brief-toggle]'); b.setAttribute('aria-expanded', String(!now)); b.innerHTML = now ? '+' : '&#8722;'; b.setAttribute('aria-label', now ? 'Expand the briefing' : 'Collapse the briefing');
      });
    }
  }

  /** Stale-data alert HTML: empty when the snapshot is fresh. */
  function staleHtml(generatedAt, now, what) {
    var f = F.freshness(generatedAt, now, 36);
    if (!f.stale) return '';
    return '<div class="stale" role="alert"><b>This data is ' + esc(f.text === 'unknown age' ? 'of unknown age' : f.text.replace(' ago', ' old')) + '.</b> ' +
      esc(what || 'The automatic daily refresh has not finished since then') + ', so new bids and date changes after that are missing. Every record still links to its source, so check the source before you rely on a date.</div>';
  }

  var api = { visit: visit, pick: pick, headline: headline, html: html, render: render, staleHtml: staleHtml, HOLD_MS: HOLD_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RadarBrief = api;
})(typeof window !== 'undefined' ? window : this);
