/* Pursue: turns the combined records into the short lists a person can act on (browser global RadarPursue; Node module).
   The question it answers: "what is worth my time today?"

     now    open consultant solicitations with a response date today or later, each listed once
     soon   forecasts and announcements dated this month or later (real upcoming work, not old forecasts)
     hidden counts of what was left out and why, so nothing disappears silently

   Each item carries a work type (Drainage & flood, Roads & bridges, ...) and whether it is core civil work.
   Money: a stated fee or consultant contract value is shown as stated; otherwise a labeled design-fee estimate of
   5 to 10% of a stated project cost; never an estimate from a design-build value.                                  */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RadarPursue = factory();
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  // ---- work type. Checked in order; the first match wins. core = civil work the firm chases first.
  var TYPES = [
    { id: 'cei', label: 'Inspection (CEI)', core: false, re: /\bcei\b|inspection|verification testing|\bovti\b|construction management/ },
    { id: 'geo', label: 'Geotech & materials', core: false, re: /geotech|materials (engineering|testing)|\(mat\)|\(geo\)|materials? (and|&) tests? division/ },
    { id: 'pm', label: 'Program management', core: false, re: /program management|pm support|procurement engineer|staff augmentation|\bgec\b|general engineering consultant/ },
    { id: 'lab', label: 'Testing & sampling', core: false, re: /\blab\b|laborator|sampling|testing services/ },
    { id: 'drain', label: 'Drainage & flood', core: true, re: /drain|flood|storm ?water|storm ?sewer|\bms4\b|\bswppp\b|hydraul|hydrolog|\bh&h\b|detention(?! (center|facilit|officer|services))|channel|culvert|levee|\bdams?\b|watershed|erosion|coastal|resilien|outfall|\blid\b|green infrastructure|\bgi\b|natural and hybrid|nature.based|natural infrastructure/ },
    { id: 'water', label: 'Water & wastewater', core: true, re: /water|sewer|wastewater|utilit|\bwtp\b|\bwwtp\b|lift station|pipeline/ },
    { id: 'road', label: 'Roads & bridges', core: true, re: /\broads?\b|roadway|street|highway|bridge|paving|ps&e|plans, specifications|interchange|\b(ih|us|sh|fm|sl|rm|i)[ -]?\d|traffic|transportation|sidewalk|\btrails?\b|quiet zone|\brail|airport|aviation|tunnel|mobility|ped\/bike/ },
    { id: 'env', label: 'Environmental', core: false, re: /environmental|remediation|ecolog/ },
    { id: 'bldg', label: 'Buildings & architecture', core: false, re: /roof|hvac|\bmep\b|loanstar|energy (assessment|audit|efficiency|conservation)|building|facilit|landscape|interior|campus|school|housing|museum|library|\bjail\b|courthouse|fire station|^(?!.*engineer).*architectur/ },
    { id: 'survey', label: 'Surveying', core: false, re: /^(?!.*engineer).*survey/ },
    { id: 'civil', label: 'General engineering', core: true, re: /civil|engineering|architect.?engineer|\ba\/?e\b|idiq|indefinite delivery|professional services/ }
  ];
  var TYPE_BY = {}; TYPES.forEach(function (t) { TYPE_BY[t.id] = t; });
  // not consultant work, whatever the feed says
  var NOT_CONSULT = /\brental\b|supplies|janitor|mowing|furnish(ing)? and install|purchase of|\bdemolition\b|^replace |\brepairs? (of|to)\b|uniforms|vehicles?\b|catering|security guard|construction manager[- ]at[- ]risk|\bcmar\b|job order contract|\belevators?\b|vertical transportation|naval architecture|\bvessels? engineering|^discipline of procurement\b/;   // the last one is a spreadsheet header row that an older data file still carries
  var NOT_SOLICITATION = /award|intent to award|justification|sole source|modification/i;
  var EARLY_NOTICE = /sources sought|request for information|\brfi\b/i;  // A/E presolicitations with an SF330 date are real solicitations
  // feeds that are lists of funded loans or construction lettings, not consultant opportunities
  var NOT_LEADS = { 'srf-cw': 'loan', 'srf-dw': 'loan', 'txdot-pi': 'letting', 'txdot-tracker': 'letting' };
  var NO_DUE_WINDOW = 45;   // an open notice with no response date counts as "announced" for this many days after posting

  function text(r) {
    var raw = r.raw || {};
    return [r.title, raw.work, raw.desc, raw.noticeType, raw.solType].filter(Boolean).join(' ').toLowerCase();
  }
  // the title (and TxDOT's work category) decide first; the long description only when they say nothing specific
  function typeOf(r) {
    var raw = r.raw || {}, head = [r.title, raw.work].filter(Boolean).join(' ').toLowerCase(), body = String(raw.desc || '').toLowerCase().slice(0, 600);
    var last = TYPES.length - 1, i;
    // a road or bridge "over" a channel or a creek is a crossing: road work, not drainage
    if (/\b(bridge|freeway|highway|road|street|avenue|ave|blvd|boulevard|parkway)\b[^,;()]{0,40}\bover\b/.test(head) && !/drain|flood|storm ?water|hydraul|hydrolog|culvert/.test(head)) return TYPE_BY.road;
    for (i = 0; i < last; i++) if (TYPES[i].re.test(head)) return TYPES[i];
    // a multi-discipline A/E contract is general engineering, whatever its long description happens to mention first
    if (/\bidiq\b|indefinite[- ]delivery|multiple[- ]award/.test(head) && /architect|engineer|\ba[-\/ ]?e\b/.test(head)) return TYPES[last];
    for (i = 0; i < last; i++) if (TYPES[i].re.test(body)) return TYPES[i];
    return TYPES[last];
  }
  /** Is this consultant (A/E) work? Texas rows carry the feed's own test; SAM rows use their NAICS / PSC codes. */
  function isConsult(r) {
    var raw = r.raw || {};
    if (NOT_CONSULT.test(String(r.title || '').toLowerCase())) return false;
    if (r.origin === 'texas' || r.origin === 'state') return !!r.consult;   // agency portals, in Texas or not, carry the feed's own test
    if (r.src === 'sam') {
      // A federal notice filed under a product class buys goods, whatever industry code it carries: product classes are numbers
      // (4920 is aircraft maintenance equipment), service classes start with a letter (C is architect-engineer services).
      if (/^\d/.test(raw.psc || '') && !/architect|engineer/i.test(r.title)) return false;
      return /^5413/.test(raw.naics || '') || /^C/.test(raw.psc || '') || /architect|engineer/i.test(r.title);
    }
    return true;
  }
  function isDesignBuild(r) { return /design.?build|\bdb\b|p3\b|public.private/i.test(text(r)) || (r.value && /design-build/i.test(r.value.label)); }
  function noticeKind(r) {
    var raw = r.raw || {}, nt = raw.noticeType || raw.noticeLabel || '';
    if (EARLY_NOTICE.test(nt) || /^rfi\b|request for information|sources sought/i.test(r.title)) return 'early';
    if (NOT_SOLICITATION.test(nt)) return 'award';
    return 'solicitation';
  }

  // ---- dates (YYYY-MM-DD strings; today is US Central)
  function dn(s) { var m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(s || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +(m[3] || 1)) / 864e5 : null; }
  function daysBetween(a, b) { var x = dn(a), y = dn(b); return x === null || y === null ? null : y - x; }
  function monthOf(s) { return String(s || '').slice(0, 7); }

  // ---- money
  function money(v) { return v >= 1e9 ? '$' + (v / 1e9).toFixed(1) + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e8 ? 0 : 1) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v); }
  /** { kind: 'stated' | 'estimate' | 'db' | 'none', short, long } */
  function moneyOf(r) {
    var raw = r.raw || {};
    if (r.fee && r.fee.v > 0) return { kind: 'stated', v: r.fee.v, short: money(r.fee.v), long: money(r.fee.v) + ': ' + r.fee.label.toLowerCase() + ', as the source states it.' };
    // An agency's forecast states the consultant contract value itself: TxDOT a maximum on its projected contracts list ("up to"),
    // TPWD an estimated award on its solicitation forecast. Shown as stated; never turned into a fee estimate.
    if (r.value && r.value.v > 0 && /consultant/i.test(raw.costLabel || '')) {
      var cap = /\bmax/i.test(raw.costLabel), by = /parks and wildlife/i.test(r.agency || '') ? 'TPWD' : (r.agency || 'the agency');
      return { kind: 'stated', v: r.value.v, short: (cap ? 'up to ' : '') + money(r.value.v), long: (cap ? 'Up to ' : '') + money(r.value.v) + ': ' + raw.costLabel + ', as ' + by + ' states it.' };
    }
    if (r.value && r.value.v > 0 && /design-build/i.test(r.value.label)) return { kind: 'db', v: 0, short: '', long: money(r.value.v) + ' design-build value. That includes construction, so no design fee is estimated from it.' };
    if (r.value && r.value.v > 0) {
      var lo = r.value.v * 0.05, hi = r.value.v * 0.10, base = r.value.label.replace(/\s*\(not a fee\)/i, '').toLowerCase();
      return { kind: 'estimate', v: lo, short: '~' + money(lo) + '–' + money(hi).replace('$', ''), long: 'Estimate, not from the source: about ' + money(lo) + ' to ' + money(hi) + ' for design, which is 5 to 10% of the stated ' + money(r.value.v) + ' ' + base + '.' };
    }
    return { kind: 'none', v: 0, short: '', long: 'No fee or project cost stated.' };
  }

  // ---- one listing, many feeds: the same bid often appears on the agency portal, BidNet and ESBD
  var NOISE = /\b(rfq|rfp|rfsq|rfi|request for (qualifications|proposals|statements? of qualifications)|notice to consultants|solicitation|the|for|of|and|services?|no|number)\b/g;
  function titleKey(t) {
    var k = String(t || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(NOISE, ' ').replace(/\s+/g, ' ').trim();
    // a solicitation number or year in front ("C2360-27-002- 2027 Texas ...", "RFQ 2027-1200 Design ...") is not part of the name: one portal adds it, another does not
    var bare = k.replace(/^(?:\S*\d\S*\s+)+/, '');
    return (bare.length >= 12 ? bare : k).slice(0, 70);
  }
  function sameListing(a, b) {
    if (titleKey(a.title) !== titleKey(b.title)) return false;
    // "On-call engineering services" is advertised by many agencies. In two states, or on the own portals of two agencies outside
    // Texas, the same title is two jobs. (Texas rows are still matched across feeds: BidNet and ESBD repeat an agency's bid.)
    if (a.state && b.state && a.state !== b.state) return false;
    if ((a.origin === 'state' || b.origin === 'state') && a.agency && b.agency && a.agency !== b.agency) return false;
    // a state advance notice carries no date, so its title is all there is to go by: the same words from two agencies are two jobs
    if ((NOTICE_SRC[a.src] || NOTICE_SRC[b.src]) && a.agency && b.agency && agencyKey(a.agency) !== agencyKey(b.agency)) return false;
    var d = daysBetween(a.due || a.date, b.due || b.date);
    if (d !== null && Math.abs(d) > 3) return false;   // same title, different dates: different jobs (e.g. one notice per airport)
    var an = numOf(a), bn = numOf(b);
    if (a.src === b.src && an && bn && an !== bn) return false;   // one feed, two solicitation numbers: two jobs (TxDOT Aviation posts one notice per airport under the same title)
    var ad = a.raw && a.raw.desc, bd = b.raw && b.raw.desc;
    return !(ad && bd && a.src === b.src && ad !== bd);
  }
  // the agency's own page first; then its page on BidNet, which names it; last the statewide BidNet board, which does not
  function rank(r) { return (r.url ? 0 : 8) + (clientHidden(r) ? 4 : /bidnet|tpg/i.test(r.src) ? 2 : 0) + (r.origin === 'national' ? 1 : 0); }
  function group(list) {
    var out = [], byKey = {};
    list.forEach(function (r) {
      var k = titleKey(r.title), bucket = byKey[k] || (byKey[k] = []);
      for (var i = 0; i < bucket.length; i++) if (sameListing(bucket[i].rec, r)) { bucket[i].all.push(r); return; }
      var it = { rec: r, all: [r] }; bucket.push(it); out.push(it);
    });
    return foldNotices(out).map(function (it) {
      it.all.sort(function (a, b) { return rank(a) - rank(b); });
      it.rec = it.all[0];
      return it;
    });
  }
  // A state agency can announce one job twice: on its own forecast page and as a pre-solicitation notice on the state board, under
  // titles worded differently ("Statewide Architectural and Engineering Professional Services" on TPWD's forecast, "Notice of
  // Intent to Procure Statewide IDIQ Professional Design Services" on its notice, as read on 2026-12-09). When the agency is the
  // same and every word of the shorter title is in the longer one, the notice is folded into the forecast row, which keeps its
  // month and its dollar figure. "Architectural and engineering", "A/E" and "design" count as one word: they name the same service.
  var NOTICE_SRC = { 'esbd-pre': 1 };
  var NOTICE_WORDS = /\b(pre|presolicitation|notice|notification|intent|intends?|procure|procurement|upcoming|idiq|indefinite|delivery|quantity|qualifications?|proposals?|request)\b/g;
  var AE_WORDS = /\b(architect\w*|engineer\w*|design\w*|a e)\b/g;
  function titleWords(t) {
    var o = {}, n = 0;
    String(t || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(AE_WORDS, ' aework ').replace(NOISE, ' ').replace(NOTICE_WORDS, ' ').split(' ').forEach(function (w) {
      if (w.length < 3) return; w = w.slice(0, 6); if (!o[w]) { o[w] = 1; n++; }
    });
    return { has: o, n: n };
  }
  function agencyKey(a) { return String(a || '').toLowerCase().replace(/\btxdot\b/, 'transportation').replace(/[^a-z]+/g, ' ').replace(/\b(texas|department|dept|of|the|and|commission|state)\b/g, ' ').replace(/\s+/g, ' ').trim(); }
  function sameWords(a, b) {
    var small = a.n <= b.n ? a : b, big = small === a ? b : a;
    return small.n >= 3 && Object.keys(small.has).every(function (w) { return big.has[w]; });
  }
  function foldNotices(items) {
    if (!items.some(function (it) { return NOTICE_SRC[it.rec.src]; })) return items;
    var gone = [];
    items.forEach(function (n, i) {
      if (!NOTICE_SRC[n.rec.src] || n.rec.stage !== 'forecast') return;
      var ak = agencyKey(n.rec.agency), w = titleWords(n.rec.title);
      if (!ak) return;
      for (var j = 0; j < items.length; j++) {
        var f = items[j];
        if (j === i || gone.indexOf(j) >= 0 || NOTICE_SRC[f.rec.src] || f.rec.stage !== 'forecast' || agencyKey(f.rec.agency) !== ak) continue;
        if (!sameWords(w, titleWords(f.rec.title))) continue;
        n.all.forEach(function (x) { f.all.push(x); });
        gone.push(i); return;
      }
    });
    return items.filter(function (it, i) { return gone.indexOf(i) < 0; });
  }

  // BidNet's public list for the Texas Purchasing Group names the portal, not the buyer: the buying agency is shown to registered members only.
  var NO_CLIENT = 'Client not named on BidNet';
  function clientHidden(r) { return !!r.noClient || r.src === 'bidnet-tpg' || /^texas purchasing group$/i.test(r.agency || ''); }
  function numOf(r) {
    var raw = r.raw || {}, n = String(raw.solNum || '').trim();
    return n && !/^(not listed|n\/a|x)$/i.test(n) ? n : '';
  }
  function itemOf(g, today) {
    var r = g.rec, ty = typeOf(r), m = moneyOf(r);
    var named = g.all.filter(function (x) { return !clientHidden(x) && (x.agency || (x.raw && x.raw.agency)); })[0];
    var agency = named ? (named.agency || named.raw.agency) : (clientHidden(r) ? NO_CLIENT : (r.agency || (r.raw && r.raw.agency) || ''));
    var num = ''; g.all.some(function (x) { num = numOf(x); return !!num; });
    var detail = (r.raw && (r.raw.desc || r.raw.work)) || ''; if (/^type not stated$/i.test(detail)) detail = '';
    g.all.forEach(function (x) { var mm = moneyOf(x); if (mm.kind === 'stated' && (m.kind !== 'stated' || mm.v > m.v)) m = mm; });
    // a forecast whose only date is the day the row was posted has no expected date: it is listed, with no date
    var undated = r.stage === 'forecast' && !r.due && (!r.date || r.dateLabel === 'Posted');
    var date = undated ? null : (r.due || r.date || null);
    var links = [], seen = {};
    g.all.forEach(function (x) { if (x.url && !seen[x.url]) { seen[x.url] = 1; links.push({ label: x.srcLabel, url: x.url }); } });
    return {
      id: r.id, ids: g.all.map(function (x) { return x.id; }), rec: r,
      title: r.title, agency: agency, clientUnknown: !named && clientHidden(r), num: num, place: [r.place, r.state].filter(Boolean).join(', '),
      origin: r.origin, due: r.due || null, date: date, days: date ? daysBetween(today, date) : null, dateLabel: undated ? '' : (r.dateLabel || ''), dateText: undated ? '' : (r.dateText || ''), undated: undated,
      noDateWhy: undated && r.dateLabel && r.dateLabel !== 'Posted' ? r.dateLabel : '',   // what the list says in place of a date
      type: ty.id, typeLabel: ty.label, core: ty.core, designBuild: isDesignBuild(r), early: noticeKind(r) === 'early',
      money: m, links: links, copies: g.all.length, detail: detail, why: r.why || ''
    };
  }

  /** Build the board. all = RadarModelAll.build(...) output. */
  function board(all, today) {
    var hidden = { loan: 0, letting: 0, oldForecast: 0, closed: 0, notConsult: 0, award: 0, planning: 0, noDate: 0, dupes: 0 };
    var nowRecs = [], soonRecs = [], monthNow = monthOf(today);
    (all || []).forEach(function (r) {
      var nl = NOT_LEADS[r.src]; if (nl) { hidden[nl]++; return; }
      if (r.stage === 'awarded') { hidden.award++; return; }
      if (r.stage === 'closed') { hidden.closed++; return; }
      if (r.stage === 'pipeline') { hidden.planning++; return; }
      if (!isConsult(r)) { hidden.notConsult++; return; }
      var nk = noticeKind(r); if (nk === 'award') { hidden.award++; return; }
      if (r.stage === 'open') {
        if (r.due) { if (r.due >= today) nowRecs.push(r); else hidden.closed++; return; }
        var posted = (r.raw && r.raw.dates && r.raw.dates.posted) || (r.dateLabel === 'Posted' ? r.date : null);
        var age = posted ? daysBetween(posted, today) : null;
        if (age !== null && age <= NO_DUE_WINDOW) soonRecs.push(r); else hidden.noDate++;
        return;
      }
      if (r.stage === 'forecast') {
        // on an agency's current forecast list with no expected date: still a lead, shown last under "no date given"
        if (!r.date || r.dateLabel === 'Posted') { soonRecs.push(r); return; }
        if (monthOf(r.date) < monthNow) { hidden.oldForecast++; return; }
        soonRecs.push(r);
      }
    });
    var nowG = group(nowRecs), soonG = group(soonRecs);
    hidden.dupes = nowRecs.length - nowG.length + soonRecs.length - soonG.length;
    var now = nowG.map(function (g) { return itemOf(g, today); }).sort(function (a, b) { return a.days - b.days || (b.money.v - a.money.v); });
    var soon = soonG.map(function (g) { var it = itemOf(g, today); it.announced = it.rec.stage === 'open'; return it; })
      .sort(function (a, b) { return (a.announced ? 0 : 1) - (b.announced ? 0 : 1) || (a.undated ? 1 : 0) - (b.undated ? 1 : 0) || (a.date < b.date ? -1 : a.date > b.date ? 1 : b.money.v - a.money.v); });
    markTwins(now); markTwins(soon);
    return { now: now, soon: soon, hidden: hidden, today: today };
  }
  /** Several notices can carry the very same title (TxDOT Aviation posts one per airport). Flag them so the list shows the solicitation number. */
  function markTwins(items) {
    var n = {};
    items.forEach(function (it) { var k = it.title.toLowerCase() + '|' + it.agency.toLowerCase(); n[k] = (n[k] || 0) + 1; });
    items.forEach(function (it) { it.twin = n[it.title.toLowerCase() + '|' + it.agency.toLowerCase()] > 1; });
  }

  /** "New since your last visit". stored: what the last load saved ({ at, since, base, cur }) or null; ids: every id on today's lists.
      A visit ends after VISIT_GAP_H hours away. The next visit compares against the lists as they were when you last looked, and keeps
      doing so across reloads until you are away again. On the very first visit nothing is called new.
      Returns { state: what to save, known: { id: 1 } for ids seen before this visit, since: time (ms) of the visit compared against, or null }. */
  var VISIT_GAP_H = 3;
  function visit(stored, ids, nowMs) {
    var s = stored && Array.isArray(stored.cur) ? stored : null, known = {};
    if (!s) { ids.forEach(function (id) { known[id] = 1; }); return { state: { at: nowMs, since: null, base: ids.slice(), cur: ids.slice() }, known: known, since: null }; }
    var away = nowMs - (+s.at || 0) > VISIT_GAP_H * 36e5;
    var base = away ? s.cur : (Array.isArray(s.base) ? s.base : s.cur), since = away ? (+s.at || null) : (s.since || null);
    base.forEach(function (id) { known[id] = 1; });
    return { state: { at: nowMs, since: since, base: base, cur: ids.slice() }, known: known, since: since };
  }
  function isNewItem(it, known) { return !!known && !it.ids.some(function (id) { return known[id]; }); }

  /** Texas first: split a list into Texas and everything else, each part keeping its order. Parts with nothing in them are left out. */
  function inTexas(it) { return it.origin === 'texas' || !!(it.rec && it.rec.state === 'TX'); }
  function regions(items) {
    var tx = [], rest = [];
    (items || []).forEach(function (it) { (inTexas(it) ? tx : rest).push(it); });
    return [{ id: 'tx', label: 'Texas', items: tx }, { id: 'rest', label: 'Other states', items: rest }].filter(function (g) { return g.items.length; });
  }

  /** A small copy of the two lists, kept on the device so the next visit can draw them at once, before today's data has downloaded.
      Each item keeps what a card and the top of the detail screen show; the full record is swapped for the few fields a saved pursuit needs. */
  var SNAP_V = 1;
  function slimRec(r) {
    return { id: r.id, title: r.title, agency: r.agency, state: r.state, stage: r.stage, srcLabel: r.srcLabel, url: r.url, origin: r.origin, due: r.due || null, date: r.date || null, fee: r.fee || null, value: r.value || null, slim: true };
  }
  function snapshot(b, extra) {
    function slim(it) {
      var o = {}; Object.keys(it).forEach(function (k) { if (k !== 'rec') o[k] = it[k]; });
      o.detail = String(it.detail || '').slice(0, 700); o.rec = slimRec(it.rec || {});
      return o;
    }
    var out = { v: SNAP_V, today: b.today, now: b.now.map(slim), soon: b.soon.map(slim) };
    Object.keys(extra || {}).forEach(function (k) { out[k] = extra[k]; });
    return out;
  }
  /** Read a saved copy back for today: day counts are worked out again, and anything whose deadline or forecast month has passed is dropped.
      Returns a board ({ now, soon, saved: true }) or null when there is no usable copy. */
  function revive(snap, today) {
    if (!snap || snap.v !== SNAP_V || !Array.isArray(snap.now) || !Array.isArray(snap.soon)) return null;
    var ok = function (it) { return it && typeof it.id === 'string' && typeof it.title === 'string' && Array.isArray(it.ids) && Array.isArray(it.links) && it.money && it.rec && typeof it.agency === 'string' && typeof it.place === 'string'; };
    var fix = function (it) { it.days = it.date ? daysBetween(today, it.date) : null; return it; };
    var monthNow = monthOf(today);
    var now = snap.now.filter(ok).map(fix).filter(function (it) { return it.due && it.due >= today; });
    var soon = snap.soon.filter(ok).map(fix).filter(function (it) { return it.announced || it.undated || (it.date && monthOf(it.date) >= monthNow); });
    return { now: now, soon: soon, hidden: null, today: today, saved: true };
  }

  /** Split the open list into time buckets for display. */
  var BUCKETS = [
    { id: 'week', label: 'Due this week', max: 7 },
    { id: 'two', label: 'Due in the next 3 weeks', max: 21 },
    { id: 'later', label: 'Due later', max: 365 },
    { id: 'pool', label: 'Always open: prequalification pools', max: Infinity }
  ];
  function buckets(items) {
    return BUCKETS.map(function (b, i) {
      var lo = i ? BUCKETS[i - 1].max : -1;
      return { id: b.id, label: b.label, items: items.filter(function (it) { return it.days > lo && it.days <= b.max; }) };
    }).filter(function (b) { return b.items.length; });
  }
  function months(items) {
    var out = [], by = {};
    items.forEach(function (it) {
      var k = it.announced ? 'ann' : it.undated ? 'nodate' : monthOf(it.date);
      if (!by[k]) { by[k] = { id: k, label: k === 'ann' ? 'Announced, no deadline listed yet' : k === 'nodate' ? 'On a forecast list, no date given' : monthLabel(k), items: [] }; out.push(by[k]); }
      by[k].items.push(it);
    });
    return out;
  }
  function monthLabel(ym) { var m = /^(\d{4})-(\d{2})/.exec(ym); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : ym; }

  /** Plain sentence for what was left out. */
  function hiddenText(h0) {
    var parts = [], h = {};
    Object.keys(h0).forEach(function (k) { h[k] = h0[k] ? Number(h0[k]).toLocaleString('en-US') : 0; });
    if (h.loan) parts.push(h.loan + ' EPA loan-list entries (funding, not solicitations)');
    if (h.oldForecast) parts.push(h.oldForecast + ' forecasts dated in past months');
    if (h.dupes) parts.push(h.dupes + ' repeat postings of the same bid');
    if (h.notConsult) parts.push(h.notConsult + ' bids that are not consultant work: construction (bids, sealed proposals, construction manager at risk), maintenance, supplies, software, and other purchases that only share a word with engineering');
    if (h.letting) parts.push(h.letting + ' TxDOT construction lettings (design is usually already under contract)');
    if (h.closed) parts.push(h.closed + ' with a deadline already passed');
    if (h.planning) parts.push(h.planning + ' local projects still in planning');
    if (h.award) parts.push(h.award + ' past awards');
    if (h.noDate) parts.push(h.noDate + ' older notices with no date');
    return parts;
  }

  /** A calendar file (.ics) for a response date, so the deadline lands on the phone's calendar. */
  function ics(it, nowIso) {
    var d = String(it.due || it.date || '').replace(/-/g, ''); if (!/^\d{8}$/.test(d)) return '';
    var esc = function (s) { return String(s || '').replace(/[\\,;]/g, function (c) { return '\\' + c; }).replace(/\n/g, '\\n'); };
    var stamp = String(nowIso || '').replace(/[-:]/g, '').replace(/\.\d+/, '').slice(0, 15) + 'Z';
    var link = it.links[0] ? it.links[0].url : '';
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Radars//Radar//EN', 'BEGIN:VEVENT', 'UID:' + esc(it.id) + '@radars', 'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + d, 'SUMMARY:' + esc('Due: ' + it.title), 'DESCRIPTION:' + esc(it.agency + (link ? '\n' + link : '')), link ? 'URL:' + link : '',
      'BEGIN:VALARM', 'TRIGGER:-P3D', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc('Due in 3 days: ' + it.title), 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
  }

  return { TYPES: TYPES, typeOf: typeOf, isConsult: isConsult, noticeKind: noticeKind, moneyOf: moneyOf, money: money, titleKey: titleKey, group: group, board: board, NO_CLIENT: NO_CLIENT, visit: visit, isNewItem: isNewItem, VISIT_GAP_H: VISIT_GAP_H, inTexas: inTexas, regions: regions, snapshot: snapshot, revive: revive, buckets: buckets, months: months, monthLabel: monthLabel, hiddenText: hiddenText, daysBetween: daysBetween, ics: ics };
});
