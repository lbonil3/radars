/* Radar (one overall radar): the data model. Browser global RadarModelAll; Node module for tests.
   Turns National Radar and Texas Opportunity records into ONE record shape, so the app has one list, one set of
   filters and one detail sheet. Adapters only read what the sources state; no amount is estimated or moved between
   "fee" and "project cost".

   Record shape:
     id        'n:<id>', 't:<id>' or 's:<id>' (stable; watchlists are keyed by it)
     origin    'national' | 'texas' | 'state' (an agency bid portal outside Texas)      src / srcLabel   feed id and its plain name
     title, agency, sub, state, place    place = city or county, as stated
     stage     'open' | 'forecast' | 'pipeline' | 'awarded' | 'closed'
     consult   true when it is consultant (A/E) work
     due       YYYY-MM-DD response / closing date when the source gives one
     date, dateLabel                     the record's key date and what it is
     fee       { v, label } only when the source states a consultant fee or contract value
     value     { v, label } any other stated dollar figure (project cost, design-build value): never a fee
     url, why, facts (for the fit score), raw (the original record)                                          */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../national/combined.js'), require('../texas/model.js'), require('../shared/format.js'), require('../shared/fit.js'));
  else root.RadarModelAll = factory(root.NRC, root.RadarModel, root.RadarFormat, root.RadarFit);
})(typeof window !== 'undefined' ? window : this, function (NRC, TXM, F, FIT) {
  'use strict';

  var STAGES = [
    { id: 'open', label: 'Open now', hint: 'taking responses' },
    { id: 'forecast', label: 'Forecast', hint: 'announced, not yet advertised' },
    { id: 'pipeline', label: 'Pipeline', hint: 'projects in planning or design that may need consultants' },
    { id: 'awarded', label: 'Awarded', hint: 'past awards: who won, for how much' },
    { id: 'closed', label: 'Closed', hint: 'deadline passed' }
  ];
  var NAT_SRC = { 'srf-cw': 'EPA Clean Water SRF', 'srf-dw': 'EPA Drinking Water SRF', sam: 'SAM.gov', usaspending: 'USAspending', 'txdot-pcl': 'TxDOT projected contracts', nyc: 'NYC City Record', chicago: 'Chicago contracts', 'dhs-apfs': 'DHS forecast', 'ag-forecast': 'Acquisition Gateway forecasts', 'caltrans-lar': 'Caltrans A&E look-ahead', 'caltrans-awards': 'Caltrans A&E awards', 'usaspending-rw': 'USAspending', 'usaspending-sub': 'USAspending subawards', 'wsdot-proj': 'WSDOT projected design list', 'pse-usaspending': 'USAspending', austin: 'City of Austin', 'txdot-pi': 'TxDOT Project Information', wssc: 'WSSC Water', 'cdot-sched': 'CDOT advertisement schedule', 'la-dotd': 'Louisiana DOTD', 'dc-pass': 'DC PASS forecast', 'sd-forecast': 'San Diego County forecast' };

  function natStage(r, today) {
    var s = NRC.stageOf(r);
    if (s === 'awarded' || s === 'closed') return s;
    var due = natDue(r);
    if (s === 'open' && due && due < today) return 'closed';
    return s === 'forecast' ? 'forecast' : 'open';
  }
  function natDue(r) { var d = r.dates || {}; return d.due || d.responseDue || null; }
  // Some forecast lists state a quarter, not a day ("4th Quarter 2026", Louisiana DOTD: calendar quarters). The quarter's last month
  // is used to sort it and to tell when it has passed; the screen shows the source's own words, never a made-up day.
  function quarterOf(text) {
    var m = /\b([1-4])(?:st|nd|rd|th)\s+quarter\s+(\d{4})\b/i.exec(text || '');
    return m ? { end: m[2] + '-' + ('0' + (+m[1] * 3)).slice(-2) + '-01', text: m[1] + ['st', 'nd', 'rd', 'th'][+m[1] - 1] + ' Quarter ' + m[2] } : null;
  }
  function natDate(r) {
    var d = r.dates || {};
    if (natDue(r)) return [natDue(r), 'Response due'];
    if (d.est) return [d.est, d.estLabel || 'Forecast date'];
    var q = quarterOf(d.estText); if (q) return [q.end, d.estLabel || 'Projected quarter', q.text];
    if (d.award) return [d.award, 'Awarded'];
    if (d.posted) return [d.posted, 'Posted'];
    return [null, ''];
  }
  function natMoney(r) {
    // a stated consultant fee / contract value counts as a fee; design-build values and project costs never do
    if (r._ln === 'pse') {
      if (r.lens === 'fee' && r.amt) return { fee: { v: r.amt.v, label: 'Stated fee / contract value' } };
      if (r.lens === 'db' && (r.dbValue || r.amt)) return { value: { v: (r.dbValue || r.amt).v, label: 'Design-build value (not a design fee)' } };
      if (r.projectCost) return { value: { v: r.projectCost.v, label: 'Project cost (not a fee)' } };
      return {};
    }
    var o = {};
    if (r.amt) o.fee = { v: r.amt.v, label: 'Stated fee / contract value' };
    if (r.projectCost) o.value = { v: r.projectCost.v, label: 'Project cost (not a fee)' };
    return o;
  }
  function fromNational(r, today) {
    var d = natDate(r), m = natMoney(r);
    return {
      id: 'n:' + r.id, origin: 'national', src: r.src, srcLabel: NAT_SRC[r.src] || r.src,
      title: F.tidyTitle(r.title), agency: F.tidyTitle(r.agency || ''), sub: r.subagency && r.subagency !== r.agency ? F.tidyTitle(r.subagency) : '',
      state: r.state || '', place: r.city || '', stage: natStage(r, today), consult: true,
      due: natDue(r), date: d[0], dateLabel: d[1], dateText: d[2] || '', fee: m.fee || null, value: m.value || null,
      awardee: r.awardee || '', url: r.url || '', why: F.whyNational(r), facts: FIT.nationalFacts(r), raw: r
    };
  }

  function txStage(r, today) {
    if (r.kind === 'contract') return 'awarded';
    if (TXM.isConsultant(r)) { var a = TXM.aeStatus(r, today); if (a === 'open') return 'open'; if (a === 'forecast') return 'forecast'; if (a === 'past') return 'closed'; }
    if (r.kind === 'solicitation') return r.date && r.date < today ? 'closed' : 'open';
    return 'pipeline';
  }
  function fromTexas(r, today, names) {
    var sol = r.kind === 'solicitation';
    return {
      id: 't:' + r.id, origin: 'texas', src: r.src, srcLabel: (names && names[r.src]) || r.src,
      // the Texas Purchasing Group is BidNet's portal, not a client: its public list does not name the buying agency
      title: F.tidyTitle(r.title), agency: r.src === 'bidnet-tpg' ? '' : (r.agency || ''), noClient: r.src === 'bidnet-tpg', sub: '', state: 'TX', place: r.county ? r.county + ' County' : '',
      stage: txStage(r, today), consult: !!TXM.isConsultant(r),
      due: sol && r.date ? r.date : null, date: r.date || null, dateLabel: r.dateLabel || '', dateText: r.dateText || '',   // dateText: a quarter in the list's own words
      fee: null, value: r.cost ? { v: r.cost, label: (r.costLabel || 'Cost') + ' (not a fee)' } : null,
      awardee: '', url: r.url || '', why: F.whyTexas(r, TXM.engLabel, TXM.kwLabel) || (r.why ? F.clip(r.why, 150) : ''),
      phase: TXM.phaseLabel(r.phase), lat: typeof r.lat === 'number' ? r.lat : r.alat, lon: typeof r.lon === 'number' ? r.lon : r.alon,
      facts: FIT.texasFacts(r), raw: r
    };
  }

  /** A row from an agency bid portal outside Texas (national/data/portals.json). It has the Texas record shape, because the same
      two portal systems are read the same way, plus the state and city of the portal's owner. */
  function fromPortal(r, today) {
    var u = fromTexas(r, today, null);
    u.id = 's:' + r.id; u.origin = 'state'; u.state = r.state || ''; u.place = r.place || '';
    u.srcLabel = (r.agency || 'Agency') + ' bid portal';
    if (u.facts) u.facts.state = u.state;
    return u;
  }

  function normKey(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  /** Short source names from the Texas snapshot's source list: "City of Austin (Socrata …)" -> "City of Austin". */
  function sourceNames(sources) {
    var o = {}; (sources || []).forEach(function (s) { if (s && s.id) o[s.id] = String(s.name || s.id).replace(/\s*[(:,].*$/, '').trim() || s.id; }); return o;
  }
  /** Build the combined record list. Texas wins a duplicate (it has the county and the local source).
      txSources (optional) is the Texas snapshot's source list, for plain source names.
      portals (optional) are the rows from agency bid portals outside Texas. */
  function build(nat, tx, today, txSources, portals) {
    var out = [], seen = {}, names = sourceNames(txSources);
    (tx || []).forEach(function (r) { var u = fromTexas(r, today, names); out.push(u); if (u.due || u.stage === 'open') seen[normKey(u.title) + '|' + normKey(u.agency).slice(0, 12)] = u.id; });
    (portals || []).forEach(function (r) { if (r && r.id && r.title) out.push(fromPortal(r, today)); });
    (nat || []).forEach(function (r) {
      var u = fromNational(r, today), k = normKey(u.title) + '|' + normKey(u.agency).slice(0, 12);
      if (u.state === 'TX' && seen[k]) return; // same notice already listed from a Texas feed
      out.push(u);
    });
    return out;
  }

  function freshFilters() { return { q: '', origin: 'all', stages: ['open', 'forecast'], consult: true, states: [], agencies: [], fitMin: 0, due: null, watchOnly: false }; }
  function searchText(r) { return r._t || (r._t = [r.title, r.agency, r.sub, r.place, r.state, r.srcLabel, r.why, r.raw && (r.raw.desc || r.raw.work || '')].join(' ').toLowerCase()); }
  /** Filter. fitOf(r) gives the fit score when fitMin is set; watch is { id: true }. */
  function filter(recs, f, ctx) {
    f = f || freshFilters(); ctx = ctx || {};
    var q = f.q ? String(f.q).toLowerCase().split(/\s+/).filter(Boolean) : [];
    return recs.filter(function (r) {
      if (f.watchOnly) return !!(ctx.watch && ctx.watch[r.id]) && q.every(function (w) { return searchText(r).indexOf(w) >= 0; });
      if (f.origin && f.origin !== 'all' && r.origin !== f.origin) return false;
      if (f.stages && f.stages.length && f.stages.indexOf(r.stage) < 0) return false;
      if (f.consult && !r.consult && r.stage !== 'pipeline') return false; // pipeline = planned projects; consultants are not hired yet
      if (f.states && f.states.length && f.states.indexOf(r.state || '??') < 0) return false;
      if (f.agencies && f.agencies.length && f.agencies.indexOf(r.agency) < 0) return false;
      if (f.due) { var cd = r.due ? F.countdown(r.due, ctx.today) : null; if (!cd || cd.days < 0 || cd.days > f.due) return false; }
      if (f.fitMin && ctx.fitOf && ctx.fitOf(r) < f.fitMin) return false;
      for (var i = 0; i < q.length; i++) if (searchText(r).indexOf(q[i]) < 0) return false;
      return true;
    });
  }
  var STAGE_ORDER = { open: 0, forecast: 1, pipeline: 2, awarded: 3, closed: 4 };
  function sort(list, key, ctx) {
    ctx = ctx || {};
    var dk = function (r) { return r.due || r.date || '9999'; };
    var cmp = {
      soon: function (a, b) { var ga = a.due && a.due >= ctx.today ? 0 : 1, gb = b.due && b.due >= ctx.today ? 0 : 1; return ga - gb || (ga === 0 ? (a.due < b.due ? -1 : a.due > b.due ? 1 : 0) : 0) || STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage] || (dk(a) < dk(b) ? -1 : 1); },
      fit: function (a, b) { return ctx.fitOf(b) - ctx.fitOf(a) || (dk(a) < dk(b) ? -1 : 1); },
      fee: function (a, b) { return ((b.fee && b.fee.v) || 0) - ((a.fee && a.fee.v) || 0) || (dk(a) < dk(b) ? -1 : 1); },
      newest: function (a, b) { return dk(a) > dk(b) ? -1 : dk(a) < dk(b) ? 1 : 0; },
      agency: function (a, b) { return a.agency < b.agency ? -1 : a.agency > b.agency ? 1 : (dk(a) < dk(b) ? -1 : 1); }
    }[key] || null;
    return cmp ? list.slice().sort(cmp) : list.slice();
  }
  function countBy(list, fn) { var o = {}; list.forEach(function (r) { var k = fn(r); if (k === null || k === undefined || k === '') return; o[k] = (o[k] || 0) + 1; }); return o; }
  function fmtMoney(v) { if (!v) return ''; return v >= 1e9 ? '$' + (v / 1e9).toFixed(1) + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e8 ? 0 : 1) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + v; }
  function fmtDate(iso) { if (!iso) return ''; var m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(iso); if (!m) return iso; var d = new Date(Date.UTC(+m[1], +m[2] - 1, +(m[3] || 1))); return d.toLocaleDateString('en-US', m[3] ? { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' } : { month: 'short', year: 'numeric', timeZone: 'UTC' }); }

  /** Map an old watchlist id to the combined id. */
  function migrateId(app, id) { return (app === 'texas' ? 't:' : 'n:') + id; }

  return { STAGES: STAGES, build: build, fromNational: fromNational, fromTexas: fromTexas, fromPortal: fromPortal, freshFilters: freshFilters, sourceNames: sourceNames, filter: filter, sort: sort, countBy: countBy, fmtMoney: fmtMoney, fmtDate: fmtDate, migrateId: migrateId, searchText: searchText };
});
