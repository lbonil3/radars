/* "Who usually wins": past winners by agency, from award records already in the snapshot (browser global
   RadarCompete; Node module for tests). Counts and stated award values only. It describes the past; it predicts nothing. */
(function (root) {
  'use strict';
  var SUFFIX = /\b(inc|incorporated|llc|l\.l\.c|llp|pllc|pc|p\.c|corp|corporation|co|company|ltd|limited|group|the)\b\.?/gi;
  function firmKey(s) { return String(s || '').toLowerCase().replace(/&/g, ' and ').replace(SUFFIX, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function agencyKey(s) {
    return String(s || '').toLowerCase().replace(/\bdept\.?\b/g, 'department').replace(/^department of the\b/, 'department of').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function titleish(s) { s = String(s || '').trim(); return /[a-z]/.test(s) ? s : s.toLowerCase().replace(/\b([a-z])/g, function (m, c) { return c.toUpperCase(); }).replace(/\b(Llc|Jv|Llp|Pllc)\b/g, function (m) { return m.toUpperCase(); }); }

  /** Build the index. awards: [{ agency, sub, firm, value, date }]. */
  function build(awards) {
    var by = {}, all = {};
    function add(map, key, a) {
      var k = firmKey(a.firm); if (!k || !key) return;
      var g = map[key] || (map[key] = {}), f = g[k] || (g[k] = { firm: titleish(a.firm), wins: 0, total: 0, last: '' });
      f.wins++; f.total += a.value > 0 ? a.value : 0; if ((a.date || '') > f.last) f.last = a.date || '';
    }
    (awards || []).forEach(function (a) {
      add(by, agencyKey(a.agency), a);
      if (a.sub && agencyKey(a.sub) !== agencyKey(a.agency)) add(by, agencyKey(a.agency) + ' / ' + agencyKey(a.sub), a);
      add(all, '*', a);
    });
    function rank(g) { return Object.keys(g || {}).map(function (k) { return g[k]; }).sort(function (x, y) { return y.wins - x.wins || y.total - x.total || (x.firm < y.firm ? -1 : 1); }); }
    return {
      size: (awards || []).length,
      /** Top firms for an agency (and sub-agency when it has enough history). */
      forAgency: function (agency, sub, n) {
        var subKey = sub ? agencyKey(agency) + ' / ' + agencyKey(sub) : null, s = subKey && rank(by[subKey]);
        var useSub = s && s.reduce(function (t, f) { return t + f.wins; }, 0) >= 3;
        var list = useSub ? s : rank(by[agencyKey(agency)]);
        return { scope: useSub ? sub : agency, firms: list.slice(0, n || 3), awards: list.reduce(function (t, f) { return t + f.wins; }, 0) };
      },
      top: function (n) { return rank(all['*']).slice(0, n || 10); }
    };
  }

  /** Award facts from National Radar records (those that name an awardee). */
  function nationalAwards(recs) {
    return (recs || []).filter(function (r) { return r.awardee; }).map(function (r) {
      var d = r.dates || {};
      return { agency: r.agency, sub: r.subagency, firm: r.awardee, value: r.amt && /award|obligat|ceiling|base/i.test(r.amt.kind || '') ? r.amt.v : (r.amt ? r.amt.v : 0), date: d.award || d.posted || '' };
    });
  }

  var api = { build: build, nationalAwards: nationalAwards, firmKey: firmKey, agencyKey: agencyKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RadarCompete = api;
})(typeof window !== 'undefined' ? window : this);
