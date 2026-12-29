/* Intel room: for one opportunity, who is likely to bid, who to team with, and who to reach (browser global RadarIntel; Node module).
   Evidence only. Every firm shown comes from a published TxDOT PEPS selection result (radar/data/peps.json) or, for
   federal work, from award records already in the snapshot. Counts are counts of those documents; nothing is predicted.
   When the data has little or nothing for a client or a kind of work, the room says so instead of filling in.
   The people to know at the client come from radar/contacts.js (radar/data/contacts.json), each with its source.       */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./contacts.js'));
  else root.RadarIntel = factory(root.RadarContacts);
})(typeof window !== 'undefined' ? window : this, function (CONTACTS) {
  'use strict';

  // TxDOT work-type codes (from TxDOT's own acronym sheet), grouped into families of similar work
  var CODES = {
    'H&H': ['Hydraulics / hydrology', 'hh'],
    'PS&E': ['Plans, specifications and estimate', 'design'], 'SEP': ['Schematic, environmental and PS&E', 'design'], 'S&E': ['Schematic and environmental', 'design'],
    'SCH/ENV': ['Schematic and environmental', 'design'], 'S/E': ['Schematic and environmental', 'design'], 'SE': ['Schematic and environmental', 'design'],
    'FS&E': ['Feasibility, schematic and environmental', 'design'], 'RDWY': ['Roadway design', 'design'], 'PVMT': ['Pavement design', 'design'],
    'BRGD': ['Bridge design', 'design'], 'BGRD': ['Bridge design', 'design'],
    'TRFE': ['Traffic engineering', 'traffic'], 'TRF': ['Traffic engineering', 'traffic'], 'TE': ['Traffic engineering', 'traffic'], 'TRF-E&S': ['Traffic engineering and studies', 'traffic'],
    'ITS': ['Intelligent transportation systems', 'traffic'], 'SPMS': ['Signing, marking and signals', 'traffic'],
    'CEI': ['Construction engineering and inspection', 'cei'], 'OVT': ['Owner-verified testing and inspection', 'cei'], 'OVTI': ['Owner-verified testing and inspection', 'cei'],
    'IE': ['Independent engineer', 'cei'], 'CPM': ['Critical path scheduling', 'cei'], 'CSS': ['Construction scheduling support', 'cei'],
    'MAT': ['Materials engineering', 'mat'], 'GEO': ['Geotechnical', 'mat'], 'TST': ['Testing', 'mat'],
    'GEC': ['General engineering consultant', 'pm'], 'PMC': ['Program management', 'pm'], 'CEC': ['Comprehensive engineering consultant', 'pm'], 'PCE': ['Procurement engineer', 'pm'],
    'SVY': ['Surveying', 'svy'], 'SRV': ['Surveying', 'svy'], 'UE': ['Utility engineering', 'svy'], 'UT': ['Utility engineering', 'svy'],
    'HAZ': ['Hazardous materials', 'env'], 'ARCH': ['Architecture', 'arch'],
    'PLN': ['Planning', 'plan'], 'ENGR-PLN': ['Engineering planning', 'plan'], 'PEL': ['Planning and environmental linkage', 'plan'],
    'BRGI': ['Bridge inspection', 'brgi'],
    'ENGR': ['Engineering, other', 'engr'], 'ENG': ['Engineering, other', 'engr'], 'VE': ['Value engineering', 'engr']
  };
  var FAMILY = { hh: 'hydraulics & hydrology', design: 'roadway & bridge design', traffic: 'traffic engineering', cei: 'inspection (CEI)', mat: 'geotech & materials', pm: 'program management', svy: 'surveying & utilities', env: 'environmental', arch: 'architecture', plan: 'planning', brgi: 'bridge inspection', engr: 'other engineering' };
  // the app's work types, when the notice gives no TxDOT code
  var TYPE_FAMILY = { drain: 'hh', road: 'design', cei: 'cei', geo: 'mat', pm: 'pm', lab: 'mat', survey: 'svy', env: 'env', bldg: 'arch', water: 'engr', civil: 'engr' };
  var NAME_CODE = [[/hydraulic|hydrolog/i, 'H&H'], [/plans, specifications/i, 'PS&E'], [/construction engineering inspection|\bcei\b/i, 'CEI'], [/owner verif/i, 'OVTI'],
    [/geotechnical/i, 'GEO'], [/materials/i, 'MAT'], [/general engineering consultant/i, 'GEC'], [/procurement engineer/i, 'PCE'], [/bridge inspection/i, 'BRGI'],
    [/architect/i, 'ARCH'], [/traffic/i, 'TRFE'], [/survey/i, 'SVY'], [/schematic/i, 'S&E'], [/engineering, other/i, 'ENGR']];
  // what a sub likely brings, read from its name only (shown as "from the name")
  var ROLE = [[/survey|mapping|geodetic|aerial|lidar/i, 'survey'], [/subsurface utility|\bsue\b|utility/i, 'utilities'], [/testing|laborator|geotech|geotest|materials/i, 'geotech / testing'],
    [/traffic|counting|transportation planning/i, 'traffic'], [/environmental|ecolog|archeolog|archaeolog/i, 'environmental'], [/landscape/i, 'landscape'], [/public involvement|outreach|communications|strategist/i, 'public outreach'],
    [/hydro|water|drainage/i, 'water / drainage'], [/structur|bridge/i, 'structures'], [/architect/i, 'architecture']];

  var MIN = 3;   // fewer similar procurements than this at one level: widen the scope and say so

  function codeOf(raw) {
    var w = String((raw && raw.work) || '').trim(), m = /\(([A-Za-z&\/\-]+)\)\s*$/.exec(w), c;
    if (m && CODES[(c = m[1].toUpperCase())]) return c;
    if (CODES[w.toUpperCase()]) return w.toUpperCase();
    for (var i = 0; i < NAME_CODE.length; i++) if (NAME_CODE[i][0].test(w)) return NAME_CODE[i][1];
    return null;
  }
  function famOf(code) { var c = CODES[String(code || '').toUpperCase()]; return c ? c[1] : null; }
  function scName(s) {
    s = String(s || '').trim(); if (!s || /not listed|procuring/i.test(s)) return null;
    if (/division/i.test(s)) return 'Service Center for Divisions';
    return /service center/i.test(s) ? s : s + ' Service Center';
  }
  function extra(raw, re) { var e = (raw && raw.extra) || []; for (var i = 0; i < e.length; i++) if (re.test(e[i][0])) return e[i][1]; return null; }
  function isTxdot(it) {
    var r = it.rec || {}, a = (it.agency || '') + ' ' + (r.agency || '');
    return /^txdot/.test(r.src || '') || /bonfire-txdot/.test(r.src || '') || /\btxdot\b|texas department of transportation/i.test(a);
  }
  function inTexas(it) { var r = it.rec || {}; return r.origin === 'texas' || r.state === 'TX' || /texas|\btx\b/i.test(it.place || ''); }
  function median(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length % 2 ? s[h] : Math.round((s[h - 1] + s[h]) / 2); }
  var SUFFIX = /\b(inc|incorporated|llc|l l c|llp|l l p|pllc|pc|p c|corp|corporation|co|company|ltd|limited|lp|l p|group|the)\b\.?/g;
  function key(n) { return String(n || '').toLowerCase().split(/\s+\(?d\/?b\/?a\)?\s+/)[0].replace(/&/g, ' and ').replace(/[.,]/g, ' ').replace(SUFFIX, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }

  var LOCAL_FAM = { drain: 'hh', water: 'water', road: 'design', cei: 'cei', geo: 'mat', lab: 'mat', survey: 'svy', bldg: 'arch', pm: 'pm' };
  var LOCAL_FAM_LABEL = { hh: 'drainage & flood', water: 'water & wastewater', design: 'roads & bridges', cei: 'inspection', mat: 'geotech & materials', svy: 'surveying', arch: 'architecture & facilities', pm: 'program management' };
  var CLIENTS = {
    hc: { name: 'Harris County', court: 'Commissioners Court' },
    hou: { name: 'City of Houston', court: 'City Council' }
  };
  function clientOf(it) {
    var r = it.rec || {}, a = [it.agency, r.agency, r.sub, (r.raw || {}).agency, (r.raw || {}).dept].filter(Boolean).join(' ');
    if (/city of houston|\bhouston public works\b|houston airport/i.test(a) || /^(houston-|beacon|coh-)/.test(r.src || '')) return { c: 'hou' };
    if (/flood control|\bhcfcd\b/i.test(a)) return { c: 'hc', dept: 'Flood Control' };
    if (/\bhctra\b|toll road/i.test(a)) return { c: 'hc', dept: 'Toll Road Authority' };
    if (/harris county/i.test(a) || /harriscounty/.test(r.src || '')) return { c: 'hc' };
    return null;
  }
  /** A federal agency is named a little differently on SAM.gov and on USAspending ("DEPT OF THE ARMY", "Department of the Army"). */
  function agencyKey(s) { return String(s || '').toLowerCase().replace(/\bdept\b\.?/g, 'department').replace(/\bu\.?\s?s\.?(?=\s)|\bunited states\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }

  /** Every client that has its own award records, from the data files themselves. Each file is { sources, firms, awards }; a source says
      which board items are its client's: by feed id (srcs), by the agency's name (agency, a pattern) or by federal sub-agency (fed). */
  function registry(sets) {
    var reg = { byId: {}, bySrc: {}, byName: [], fed: {} };
    sets.forEach(function (ds) {
      Object.keys(ds.sources || {}).forEach(function (c) {
        var s = ds.sources[c] || {}, e = { c: c, ds: ds, src: s }, re = null;
        reg.byId[c] = e;
        (s.srcs || []).forEach(function (x) { reg.bySrc[x] = e; });
        if (s.agency) { try { re = new RegExp(s.agency, 'i'); } catch (err) { re = null; } if (re) reg.byName.push([re, e, s.title ? new RegExp(s.title, 'i') : null]); }
        [].concat(s.fed || []).forEach(function (n) { reg.fed[agencyKey(n)] = e; });
      });
    });
    return reg;
  }
  function entryFor(reg, it) {
    var r = it.rec || {}, raw = r.raw || {}, who = clientOf(it), i;
    if (who && reg.byId[who.c]) return { e: reg.byId[who.c], dept: who.dept || null };
    var a = [it.agency, r.agency, r.sub, raw.agency, raw.dept].filter(Boolean).join(' ');
    // a pattern with a title test first (TxDOT Aviation is TxDOT, but selects its own consultants)
    for (i = 0; i < reg.byName.length; i++) if (reg.byName[i][2] && reg.byName[i][0].test(a) && reg.byName[i][2].test(it.title || '')) return { e: reg.byName[i][1], dept: null };
    var e = null;
    (it.rec ? [r.src] : []).concat(it.srcs || []).some(function (x) { e = x && reg.bySrc[x] ? reg.bySrc[x] : null; return !!e; });
    if (!e) for (i = 0; i < reg.byName.length; i++) if (!reg.byName[i][2] && reg.byName[i][0].test(a)) { e = reg.byName[i][1]; break; }
    if (!e && r.origin === 'national' && (raw.subagency || raw.agency)) e = reg.fed[agencyKey(raw.subagency)] || reg.fed[agencyKey(String(raw.subagency || '').split('/')[0])] || reg.fed[agencyKey(raw.agency)] || null;   // the DHS forecast writes "USCG/CG-SHORE"
    if (!e) return null;
    var s = e.src, dept = null, label = null;
    if (s.offices) {   // a federal contracting office: the first six characters of its solicitation and contract numbers
      var p = String(raw.solNum || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase();
      if (p.length === 6 && s.offices[p]) { dept = p; label = s.offices[p]; }
    } else if (s.depts) {
      var low = a.toLowerCase();
      s.depts.some(function (d) { if (low.indexOf(String(d).toLowerCase()) >= 0) { dept = d; return true; } return false; });
    }
    return { e: e, dept: dept, deptLabel: label };
  }

  /** The record's own page. Legistar items carry the item id and GUID; the link is rebuilt from the client's site. */
  function linkOf(src, a) {
    if (a.u) return a.u;
    if (a.g && src.site && a.id) return 'https://' + src.site + '/LegislationDetail.aspx?ID=' + String(a.id).split(':').pop() + '&GUID=' + a.g;
    return src.page || '';
  }

  /** local: radar/data/local-awards.json, or a list of such files (councils and boards, federal awards, state agencies). */
  function buildLocal(local, pepsWins) {
    var sets = (Array.isArray(local) ? local : [local]).filter(function (d) { return d && d.awards; });
    if (!sets.length) return null;
    var reg = registry(sets);
    var forItem = function (it) {
      var hit = entryFor(reg, it); if (!hit) return null;
      var e = hit.e, c = e.c, firms = e.ds.firms || [], src = e.src || {}, base = CLIENTS[c] || {};
      var client = src.client || base.name || src.name || c, court = src.court || base.court || '';
      var unit = src.unit || (court ? court + ' approval' : 'award record');
      var all = e.ds.awards.filter(function (a) { return a.c === c; });
      var list = all, scope = [];
      if (hit.dept) { var d = all.filter(function (a) { return a.d === hit.dept; }); if (d.length >= (src.officeOnly ? 1 : 3)) { list = d; scope.push(hit.deptLabel || hit.dept); } }
      // a large federal department is shown office by office only: its other offices' awards say nothing about this one
      if (src.officeOnly && !scope.length) return null;
      // the same kind of work, when it holds at least three records and two of them are new awards, selections or short lists (amendments alone say little about who wins next)
      var fam = src.oneKind ? null : LOCAL_FAM[it.type], byFam = fam ? list.filter(function (a) { return a.w === fam; }) : [];
      if (fam && byFam.length >= 3 && byFam.filter(function (a) { return a.k !== 'amendment' && a.k !== 'renewal'; }).length >= 2) { list = byFam; scope.push(LOCAL_FAM_LABEL[fam]); }
      if (!list.length) return { id: c, client: client, court: court, unit: unit, n: 0, source: src };
      var W = {};
      list.forEach(function (a) {
        a.f.forEach(function (i) {
          var w = W[i] || (W[i] = { firm: firms[i], awards: 0, amend: 0, total: 0, last: '' });
          if (a.k === 'amendment' || a.k === 'renewal') w.amend++; else w.awards++;
          if (a.a > 0 && a.f.length === 1) w.total += a.a;
          if ((a.t || '') > w.last) w.last = a.t || '';
        });
      });
      // records that also name the firms that competed (a ranked list of proposers, or the short list a board picked from)
      var F = {}, fieldN = 0;
      list.forEach(function (a) {
        if (!a.b || !a.b.length) return; fieldN++;
        a.f.forEach(function (i) { var x = F[i] || (F[i] = { firm: firms[i], times: 0, won: 0 }); x.times++; x.won++; });
        a.b.forEach(function (i) { var x = F[i] || (F[i] = { firm: firms[i], times: 0, won: 0 }); x.times++; });
      });
      var field = Object.keys(F).map(function (k) { return F[k]; }).sort(function (x, y) { return y.times - x.times || y.won - x.won || (x.firm < y.firm ? -1 : 1); });
      // "also a TxDOT prime" is worth a chip on Texas work only
      var inTexas = !!(it.rec && (it.rec.origin === 'texas' || it.rec.state === 'TX'));
      var winners = Object.keys(W).map(function (k) { var w = W[k]; w.txdot = pepsWins && inTexas ? pepsWins(w.firm) : 0; return w; })
        .sort(function (x, y) { return y.awards - x.awards || (y.awards + y.amend) - (x.awards + x.amend) || y.total - x.total || (x.last < y.last ? 1 : -1); });
      var dates = list.map(function (a) { return a.t; }).filter(Boolean).sort();
      var recent = list.slice().sort(function (x, y) { return (x.t || '') < (y.t || '') ? 1 : -1; }).slice(0, 6)
        .map(function (a) { return { date: a.t, firms: a.f.map(function (i) { return firms[i]; }), also: (a.b || []).map(function (i) { return firms[i]; }), kind: a.k, amount: a.a, title: a.x, url: linkOf(src, a), offers: a.o || null, open: !!a.p }; });
      // how many firms answered, where the record says so (federal "offers received", a council item's "proposer of nine"): one count per solicitation
      var seenSol = {}, counts = [];
      list.forEach(function (a) { if (!(a.o > 0)) return; var k = a.s || (a.t + '|' + a.x); if (seenSol[k]) return; seenSol[k] = 1; counts.push(a.o); });
      return {
        id: c, client: client, court: court, unit: unit, scope: scope, wide: !scope.length && !!fam, n: list.length, from: dates[0], to: dates[dates.length - 1],
        newAwards: list.filter(function (a) { return a.k !== 'amendment' && a.k !== 'renewal' && a.k !== 'short'; }).length, winners: winners, recent: recent, source: src,
        offers: counts.length ? { typical: median(counts), n: counts.length } : null, field: field, fieldN: fieldN, shortLists: list.filter(function (a) { return a.k === 'short'; }).length
      };
    };
    /** The records of one client (its id: fw, hou, hc) whose wording holds any of the phrases, newest first. For a single project inside a
        capital program: has this road been on the council's agenda with a firm's name on it? null when the client has no records here. */
    forItem.named = function (c, phrases) {
      var e = reg.byId[c]; if (!e) return null;
      var firms = e.ds.firms || [], src = e.src || {}, base = CLIENTS[c] || {}, all = e.ds.awards.filter(function (a) { return a.c === c; });
      var ps = (phrases || []).map(function (p) { return String(p).toLowerCase(); }).filter(Boolean), dates = all.map(function (a) { return a.t; }).filter(Boolean).sort();
      var rows = !ps.length ? [] : all.filter(function (a) { var x = String(a.x || '').toLowerCase(); return ps.some(function (p) { return x.indexOf(p) >= 0; }); })
        .sort(function (x, y) { return (x.t || '') < (y.t || '') ? 1 : -1; })
        .map(function (a) { return { date: a.t, firms: a.f.map(function (i) { return firms[i]; }), kind: a.k, amount: a.a, title: a.x, url: linkOf(src, a), open: !!a.p, work: a.w || '' }; });
      return { id: c, client: src.client || base.name || src.name || c, court: src.court || base.court || '', n: all.length, from: dates[0] || '', to: dates[dates.length - 1] || '', rows: rows };
    };
    return forItem;
  }

  /** data: radar/data/peps.json. local: radar/data/local-awards.json, or a list of award files (optional).
      contacts: radar/data/contacts.json (optional): the people to know at each client. */
  function build(data, local, contacts) {
    var firms = (data && data.firms) || [], recs = ((data && data.recs) || []).filter(function (r) { return !r.cancelled && r.teams && r.teams.length; });
    var byKey = {}; firms.forEach(function (n, i) { byKey[key(n)] = i; });

    function select(code, fam, sc) {
      var levels = [];
      if (code) { levels.push({ f: function (r) { return r.type && r.type.toUpperCase() === code && r.sc === sc; }, label: code + ' at the ' + sc, needSc: true }); levels.push({ f: function (r) { return r.type && r.type.toUpperCase() === code; }, label: code + ' statewide' }); }
      if (fam) { levels.push({ f: function (r) { return famOf(r.type) === fam && r.sc === sc; }, label: FAMILY[fam] + ' at the ' + sc, needSc: true }); levels.push({ f: function (r) { return famOf(r.type) === fam; }, label: FAMILY[fam] + ' statewide' }); }
      var first = null, start = -1;
      for (var i = 0; i < levels.length; i++) {
        if (levels[i].needSc && !sc) continue;
        if (start < 0) start = i;
        var got = recs.filter(levels[i].f); if (!first && got.length) first = { list: got, label: levels[i].label, level: i, widened: i !== start };
        if (got.length >= MIN) return { list: got, label: levels[i].label, level: i, widened: i !== start };
      }
      return first || { list: [], label: code || FAMILY[fam] || 'this work', level: -1, widened: false };
    }

    function analyze(list) {
      var F = {}, primes = {}, subs = {};
      function f(i) { return F[i] || (F[i] = { i: i, firm: firms[i], tries: 0, short: 0, won: 0, last: '', hub: false, dbe: false, asSub: 0 }); }
      list.forEach(function (r) {
        var d = r.selected || r.closed || '';
        r.teams.forEach(function (t) {
          var p = f(t.p[0]); p.tries++; p.short++; p.won++; if (d > p.last) p.last = d; if (t.p[1] & 1) p.hub = true; if (t.p[1] & 2) p.dbe = true;
          var pr = primes[t.p[0]] || (primes[t.p[0]] = { i: t.p[0], firm: firms[t.p[0]], won: 0, subs: {}, hubSubs: 0, teamSizes: [] });
          pr.won++; pr.teamSizes.push(t.s.length);
          t.s.forEach(function (s) {
            pr.subs[s[0]] = 1; if (s[1]) pr.hubSubs++;
            f(s[0]).asSub++;
            var x = subs[s[0]] || (subs[s[0]] = { i: s[0], firm: firms[s[0]], teams: 0, primes: {}, hub: false, dbe: false, last: '' });
            x.teams++; x.primes[firms[t.p[0]]] = 1; if (s[1] & 1) x.hub = true; if (s[1] & 2) x.dbe = true; if (d > x.last) x.last = d;
          });
        });
        r.others.forEach(function (o) { var p = f(o[0]); p.tries++; if (o[3]) p.short++; if (d > p.last) p.last = d; if (o[1] & 1) p.hub = true; if (o[1] & 2) p.dbe = true; });
      });
      return { F: F, primes: primes, subs: subs };
    }

    function forTxdot(it, opts) {
      var raw = (it.rec && it.rec.raw) || {}, code = codeOf(raw);
      if (!code && /geotech/i.test(it.title)) code = 'GEO';
      var fam = famOf(code) || TYPE_FAMILY[it.type] || 'engr';
      var sc = scName(extra(raw, /service center/i));
      var pick = select(code, fam, sc), list = pick.list;
      return summarize(list, { code: code, fam: fam, sc: sc, label: pick.label, client: 'TxDOT', proxy: false, widened: pick.widened }, opts);
    }
    function forProxy(it, opts) {
      var fam = TYPE_FAMILY[it.type] || 'engr', pick = select(null, fam, null);
      return summarize(pick.list, { code: null, fam: fam, sc: null, label: pick.label, client: it.agency, proxy: true }, opts);
    }

    function summarize(list, scope, opts) {
      opts = opts || {};
      if (!list.length) return { kind: 'none', scope: scope, n: 0 };
      var a = analyze(list);
      var years = list.map(function (r) { return +r.fy || +(String(r.selected || r.closed || '').slice(0, 4)) || 0; }).filter(Boolean);
      var field = list.map(function (r) { return { id: r.id, n: r.responsive || (r.teams.length + r.others.length), won: r.teams.length, when: r.selected || r.closed, url: r.url }; })
        .sort(function (x, y) { return (x.when || '') < (y.when || '') ? -1 : 1; });
      var bidders = Object.keys(a.F).map(function (k) { return a.F[k]; }).filter(function (x) { return x.tries > 0; })
        .sort(function (x, y) { return y.won - x.won || y.tries - x.tries || y.short - x.short || (x.last < y.last ? 1 : -1); });
      var primes = Object.keys(a.primes).map(function (k) { var p = a.primes[k]; return { i: p.i, firm: p.firm, won: p.won, subsUsed: Object.keys(p.subs).length, hubSubs: p.hubSubs, avgTeam: Math.round(p.teamSizes.reduce(function (s, x) { return s + x; }, 0) / p.teamSizes.length) }; })
        .sort(function (x, y) { return y.won - x.won || y.subsUsed - x.subsUsed; });
      var subs = Object.keys(a.subs).map(function (k) { var s = a.subs[k], role = null; for (var j = 0; j < ROLE.length; j++) if (ROLE[j][0].test(s.firm)) { role = ROLE[j][1]; break; } return { i: s.i, firm: s.firm, teams: s.teams, primes: Object.keys(s.primes), hub: s.hub, dbe: s.dbe, role: role, alsoPrime: a.F[s.i] ? a.F[s.i].won : 0 }; })
        .sort(function (x, y) { return y.teams - x.teams || y.primes.length - x.primes.length; });
      var you = null, yk = key(opts.firmName);
      if (yk) {
        var yi = byKey[yk]; if (yi === undefined) Object.keys(byKey).some(function (k) { if (k.indexOf(yk) === 0 || yk.indexOf(k) === 0 && k.length > 4) { yi = byKey[k]; return true; } return false; });
        you = yi !== undefined ? (a.F[yi] ? { firm: firms[yi], tries: a.F[yi].tries, won: a.F[yi].won, asSub: a.F[yi].asSub, inData: true } : { firm: firms[yi], tries: 0, won: 0, asSub: 0, inData: true, notHere: true }) : { firm: opts.firmName, inData: false };
      }
      return {
        kind: 'txdot', scope: scope, n: list.length, from: years.length ? Math.min.apply(null, years) : null, to: years.length ? Math.max.apply(null, years) : null,
        field: field, typical: median(field.map(function (x) { return x.n; })), typicalWon: median(field.map(function (x) { return x.won; })),
        bidders: bidders, primes: primes, subs: subs, you: you, firmCount: bidders.length
      };
    }

    // TxDOT wins per firm, to show next to a local winner
    var winsBy = null;
    function pepsWins(name) {
      if (!winsBy) { winsBy = {}; recs.forEach(function (r) { r.teams.forEach(function (t) { winsBy[t.p[0]] = (winsBy[t.p[0]] || 0) + 1; }); }); }
      var i = byKey[key(name)]; return i === undefined ? 0 : winsBy[i] || 0;
    }
    var localFor = buildLocal(local, pepsWins);
    var clientFor = contacts && CONTACTS ? CONTACTS.build(contacts) : null;

    return {
      size: recs.length,
      /** it: a board item from RadarPursue. opts: { firmName, comp (RadarCompete index or null), today } */
      forItem: function (it, opts) {
        opts = opts || {};
        var out;
        var aviation = isTxdot(it) && /aviation/i.test(it.title);
        if (isTxdot(it) && !aviation) out = forTxdot(it, opts);
        else if (inTexas(it) && !aviation) out = forProxy(it, opts);
        else out = { kind: 'none', scope: { client: it.agency }, n: 0 };
        if (isTxdot(it) && /aviation/i.test(it.title)) out.note = 'TxDOT Aviation hires consultants outside the PEPS process, so TxDOT selection results do not cover it.';
        if (opts.comp && !isTxdot(it)) {
          var r = it.rec || {}, raw = r.raw || {}, c = opts.comp.forAgency(raw.agency || it.agency, raw.subagency || '', 6);
          if (c && c.firms.length) out.awards = c;
        }
        if (localFor) {
          var lo = localFor(it);
          if (lo) { out.local = lo; var mk = key(opts.firmName); if (mk && lo.winners) lo.you = lo.winners.filter(function (w) { return key(w.firm) === mk; })[0] || null; }
        }
        out.contacts = contactsOf(it);
        out.client = clientFor ? clientFor.forItem(it, { today: opts.today }) : null;   // null: the contacts file is not here
        return out;
      },
      /** A capital program (Early signs): there is no solicitation yet, so no race to read. What is known is the client: the firms
          its council or board has hired, and the people to know there. it: the program as a board item (RadarPrograms.item). */
      forClient: function (it, opts) {
        opts = opts || {};
        var out = { kind: 'none', scope: { client: it.agency }, n: 0, program: true, contacts: [] };
        if (localFor) {
          var lo = localFor(it);
          if (lo) { out.local = lo; var mk = key(opts.firmName); if (mk && lo.winners) lo.you = lo.winners.filter(function (w) { return key(w.firm) === mk; })[0] || null; }
        }
        out.client = clientFor ? clientFor.forItem(it, { today: opts.today }) : null;
        return out;
      },
      /** The council or board records of one client that name a project: see buildLocal's named. null: no records for that client here. */
      named: function (c, phrases) { return localFor && localFor.named ? localFor.named(c, phrases) : null; }
    };
  }

  /** The contact on the notice: only what the notice itself lists. The people to know at the client come from RadarContacts. */
  function contactsOf(it) {
    var r = it.rec || {}, raw = r.raw || {}, out = [];
    (raw.contacts || r.contacts || []).forEach(function (c) { out.push({ role: c.role, name: c.name, title: c.title, email: c.email, phone: c.phone }); });
    var pre = extra(raw, /pre-solicitation meeting/i); if (pre && !/not listed/i.test(pre)) out.push({ role: 'Pre-solicitation meeting', name: pre });
    var mgr = extra(raw, /managing district/i); if (mgr && !/not listed/i.test(mgr)) out.push({ role: 'Managing district / division', name: mgr });
    return out;
  }

  return { build: build, clientOf: clientOf, agencyKey: agencyKey, codeOf: codeOf, famOf: famOf, scName: scName, key: key, CODES: CODES, FAMILY: FAMILY };
});
