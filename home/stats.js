/* The counting behind the home page, shared by the page (window.RadarHomeStats) and the tests (Node module).
   home/stats.json holds the last reading as the weekly refresh left it (scripts/build-home-stats.js writes it).
   derive() counts it for the day the page is opened, so the home page says the same thing as the app on any day of the week:
   a notice due on Wednesday is no longer "open" on Thursday, and joins "deadlines already passed". Pure: no DOM, no network. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RadarHomeStats = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TYPE_ORDER = ['civil', 'road', 'drain', 'water']; // the four kinds of core civil work, in the order the dots are grouped
  function dayNum(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : NaN; }
  /** Today in US Central time, as the app counts days. */
  function todayCentral(now) { var d = now ? new Date(now) : new Date(); try { return d.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); } catch (e) { return d.toISOString().slice(0, 10); } }
  /** Is this a stats file the page can draw from? */
  function valid(s) { return !!s && Array.isArray(s.now) && Array.isArray(s.soon) && Array.isArray(s.leftOut) && s.read > 0; }

  // What is left off the lists, in the words the app and the showcase video use. keys are the counts radar/pursue.js keeps.
  var LEFT = [
    { keys: ['letting'], label: 'TxDOT construction lettings', why: 'TxDOT construction lettings: the design is usually <em>already under contract</em>.', plain: 'TxDOT construction lettings: the design is usually already under contract.' },
    { keys: ['planning'], label: 'local projects still in planning', why: 'Local projects still in planning: <em>no consultant is being hired yet</em>.', plain: 'local projects still in planning: no consultant is being hired yet.' },
    { keys: ['loan'], label: 'EPA loan-list entries', why: 'EPA loan-list entries: <em>funding, not solicitations</em>.', plain: 'EPA loan-list entries: funding, not solicitations.' },
    { keys: ['award'], label: 'past awards', why: 'Past awards: <em>already decided</em>.', plain: 'past awards: already decided.' },
    { keys: ['notConsult'], label: 'bids that are not consultant work', why: 'Construction, maintenance, supplies, software: <em>not consultant work</em>.', plain: 'bids that are not consultant work: construction, maintenance, supplies, software.' },
    { keys: ['closed'], label: 'deadlines already passed', why: 'Deadlines that have <em>already passed</em>.', plain: 'deadlines that have already passed.' },
    { keys: ['dupes', 'oldForecast', 'noDate'], label: 'repeat postings, old forecasts', why: 'Repeat postings, and forecasts dated in <em>past months</em>.', plain: 'repeat postings, and forecasts dated in past months.', last: true }
  ];

  /** Count the week's file for a given day. A notice due yesterday is no longer open; a forecast for last month is no longer coming up. */
  function derive(s, today) {
    var now = s.now.filter(function (x) { return x[0] >= today; });
    var soon = s.soon.filter(function (x) { return x[0] === null || x[0] >= today; });
    var out = {}; s.leftOut.forEach(function (x) { out[x.k] = (out[x.k] || 0) + x.n; });
    out.closed = (out.closed || 0) + (s.now.length - now.length);
    out.oldForecast = (out.oldForecast || 0) + (s.soon.length - soon.length);
    var known = {}, groups = LEFT.map(function (g) {
      var n = 0; g.keys.forEach(function (k) { known[k] = 1; n += out[k] || 0; });
      return { n: n, label: g.label, why: g.why, plain: g.plain, last: !!g.last };
    });
    Object.keys(out).forEach(function (k) { if (!known[k]) groups[groups.length - 1].n += out[k]; });
    groups = groups.filter(function (g) { return g.n > 0; }).sort(function (a, b) { return (a.last ? 1 : 0) - (b.last ? 1 : 0) || b.n - a.n; });
    var t0 = dayNum(today), rank = function (t) { var i = TYPE_ORDER.indexOf(t); return i < 0 ? 9 : i; };
    var byType = function (a, b) { return rank(a.t) - rank(b.t); };
    var kn = now.filter(function (x) { return x[2]; }).map(function (x) { return { t: x[1], core: 1, list: 0 }; }).sort(byType);
    var ks = soon.filter(function (x) { return x[2]; }).map(function (x) { return { t: x[1], core: 1, list: 1 }; }).sort(byType);
    var ko = now.concat(soon).filter(function (x) { return !x[2]; }).map(function (x) { return { t: x[1], core: 0, list: 2 }; });
    var src = s.sources || {}, tx = src.texas || {}, st = src.states || {}, fed = src.federal || {}, it = s.intel || {};
    var at = [tx.at, st.at, fed.at].map(function (x) { return Date.parse(x); }).filter(function (x) { return !isNaN(x); });
    var readDate = '';
    if (at.length) { try { readDate = new Date(Math.max.apply(null, at)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' }); } catch (e) { readDate = ''; } }
    return {
      read: s.read, board: now.length + soon.length, groups: groups, kept: kn.concat(ks, ko),
      openNow: kn.length, comingUp: ks.length, other: ko.length,
      week: now.filter(function (x) { var d = dayNum(x[0]) - t0; return x[2] && d >= 0 && d <= 7; }).length,
      readDate: readDate,
      srcTexas: tx.read || 0, srcStates: st.read || 0, srcStateCount: st.states || 0, srcFederal: fed.read || 0, srcTotal: (tx.read || 0) + (st.read || 0) + (fed.read || 0),
      blocked: [].concat(tx.blocked || [], st.blocked || [], fed.blocked || []), quiet: [].concat(tx.quiet || [], st.quiet || [], fed.quiet || []),
      intelCouncils: it.councils || 0, intelFederal: it.federal || 0, intelState: it.state || 0, intelTxdot: it.txdot || 0,
      intelTotal: (it.councils || 0) + (it.federal || 0) + (it.state || 0) + (it.txdot || 0)
    };
  }

  return { LEFT: LEFT, TYPE_ORDER: TYPE_ORDER, derive: derive, valid: valid, todayCentral: todayCentral, dayNum: dayNum };
});
