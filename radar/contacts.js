/* Client key contacts (browser global RadarContacts; Node module).
   For one opportunity: the people to know at the client, and what changed there lately (appointments, departures, programs).
   The data (radar/data/contacts.json) is researched from public pages: the client's own site, a government press release, a
   news story. Every person and every news line carries the link it was read from, and every client the day it was last
   checked. Nothing is guessed, and a client nobody has looked up yet says so.

   File shape:
     { checked, clients: [ { id, name, match: { srcs, agency, text, not }, checked, people: [...], news: [...], pages: [...], rule } ],
       items: { '<board item id>': { checked, note, url, src, people: [...], news: [...] } } }   (note: what was read about the job itself)
   match.srcs    feed ids whose rows are this client's (bonfire-harriscountytx)
   match.agency  a pattern for the client's name as the notice writes it
   match.text    with it, the entry is a part of the client (a department, a district): the title or department must also match
   match.not     the entry is left out when the title or department matches this
   A person: { name, title, note, since, email, phone, url, src, types, when }. types = the app's work types the person matters
   for (drain, road, water ...); when = a pattern the title or department must match (a district engineer is shown on that
   district's jobs only). Without either, the person is shown on every job of that client.
   A news line: { date, kind, text, url, src, when }. when works as for a person.                                           */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RadarContacts = factory();
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';
  var KINDS = ['appointment', 'departure', 'funding', 'program', 'org', 'news'];
  var TYPES = ['cei', 'geo', 'pm', 'lab', 'drain', 'water', 'road', 'env', 'bldg', 'survey', 'civil'];
  var STALE_DAYS = 120;   // a client checked longer ago than this is shown with a caution: people move

  function rx(s) { if (!s) return null; try { return new RegExp(s, 'i'); } catch (e) { return null; } }
  /** The client's name, every way the notice writes it. */
  function agencyText(it) {
    var r = it.rec || {}, raw = r.raw || {};
    return [it.agency, r.agency, r.sub, raw.agency, raw.subagency, raw.office, raw.dept].filter(Boolean).join(' | ');
  }
  /** What the job is and which part of the client it is for: title, work category, department, district or service center. */
  function jobText(it) {
    var r = it.rec || {}, raw = r.raw || {};
    var named = (raw.extra || []).filter(function (e) { return /department|district|division|service center|organization|^site$|^for \(/i.test(e[0]) && !/not listed/i.test(e[1]); }).map(function (e) { return e[1]; });
    return [it.title, raw.work, raw.dept, raw.office, raw.subagency, it.place].concat(named).filter(Boolean).join(' | ');
  }
  function dayNum(s) { var m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(s || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +(m[3] || 1)) / 864e5 : null; }

  /** data: radar/data/contacts.json */
  function build(data) {
    var list = ((data && data.clients) || []).map(function (c) {
      var m = c.match || {};
      return { c: c, srcs: m.srcs || [], agency: rx(m.agency), text: rx(m.text), not: rx(m.not) };
    });
    var items = (data && data.items) || {};

    function groupsFor(it) {
      if (it.clientUnknown) return [];
      var r = it.rec || {}, srcs = (it.rec ? [r.src] : []).concat(it.srcs || []).filter(Boolean);
      var a = agencyText(it), t = jobText(it) + ' | ' + a;
      var hit = list.filter(function (e) {
        var base = e.srcs.some(function (s) { return srcs.indexOf(s) >= 0; }) || (e.agency ? e.agency.test(a) : false);
        return base && (!e.text || e.text.test(t)) && !(e.not && e.not.test(t));
      }).map(function (e) { return { c: e.c, text: e.text, job: t }; });
      // the part of the client the job is for comes first (a district, a department), then the client as a whole
      return hit.filter(function (e) { return e.text; }).concat(hit.filter(function (e) { return !e.text; }));
    }

    return {
      size: list.length,
      /** it: a board item from RadarPursue. opts: { today } */
      forItem: function (it, opts) {
        opts = opts || {};
        var groups = groupsFor(it).map(function (e) {
          var c = e.c, age = opts.today && c.checked ? dayNum(opts.today) - dayNum(c.checked) : null;
          return {
            id: c.id, name: c.name, part: !!e.text, checked: c.checked || '', stale: age !== null && age > STALE_DAYS,
            people: (c.people || []).filter(function (p) { var w = rx(p.when); return (!p.types || p.types.indexOf(it.type) >= 0) && (!p.when || (w && w.test(e.job))); }),
            news: (c.news || []).filter(function (n) { var w = rx(n.when); return !n.when || (w && w.test(e.job)); }), pages: c.pages || [], rule: c.rule || null
          };
        });
        var own = null;
        (it.ids || [it.id]).some(function (id) { own = items[id] || null; return !!own; });
        var seen = {}, news = [];
        groups.forEach(function (g) { g.news.forEach(function (n) { var k = n.url + '|' + n.date; if (!seen[k]) { seen[k] = 1; news.push(n); } }); });
        if (own) (own.news || []).forEach(function (n) { var k = n.url + '|' + n.date; if (!seen[k]) { seen[k] = 1; news.push(n); } });
        news.sort(function (x, y) { return (x.date || '') < (y.date || '') ? 1 : -1; });
        var checked = groups.map(function (g) { return g.checked; }).filter(Boolean).sort();
        return {
          known: groups.length > 0, client: groups.length ? groups[groups.length - 1].name : (it.clientUnknown ? '' : it.agency || ''),
          groups: groups, news: news, item: own, rule: (groups.filter(function (g) { return g.rule; })[0] || {}).rule || null,
          people: groups.reduce(function (n, g) { return n + g.people.length; }, 0) + (own && own.people ? own.people.length : 0),
          checked: checked[0] || (own && own.checked) || '', stale: groups.some(function (g) { return g.stale; })
        };
      }
    };
  }

  /** Everything that is wrong with a contacts file, as a list of sentences. Empty when the file is fit to ship. */
  function problems(data) {
    var out = [], ids = {};
    function bad(where, what) { out.push(where + ': ' + what); }
    function link(u) { return /^https:\/\/[^\s"<>]+$/.test(u || ''); }
    function day(s, monthOk) { return (monthOk ? /^\d{4}-\d{2}(-\d{2})?$/ : /^\d{4}-\d{2}-\d{2}$/).test(s || '') && dayNum(s) !== null; }
    function people(where, list) {
      (list || []).forEach(function (p, i) {
        var w = where + ' person ' + (i + 1) + (p && p.name ? ' (' + p.name + ')' : '');
        if (!p || !p.name || !p.title) return bad(w, 'needs a name and a title');
        if (!link(p.url)) bad(w, 'needs the https link it was read from');
        if (p.since && !/^\d{4}$/.test(p.since) && !day(p.since, true)) bad(w, 'since must be YYYY, YYYY-MM or YYYY-MM-DD');
        if (p.email && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(p.email)) bad(w, 'email does not look like one');
        if (p.phone && String(p.phone).replace(/\D/g, '').length < 10) bad(w, 'phone is too short');
        if (p.types && !(Array.isArray(p.types) && p.types.every(function (t) { return TYPES.indexOf(t) >= 0; }))) bad(w, 'types must be work types of the app');
        if (p.when && !rx(p.when)) bad(w, 'when is not a valid pattern');
      });
    }
    function news(where, list) {
      (list || []).forEach(function (n, i) {
        var w = where + ' news ' + (i + 1);
        if (!n || !n.text) return bad(w, 'needs its text');
        if (!day(n.date, true)) bad(w, 'needs a date, YYYY-MM-DD or YYYY-MM');
        if (!link(n.url)) bad(w, 'needs the https link it was read from');
        if (KINDS.indexOf(n.kind) < 0) bad(w, 'kind must be one of ' + KINDS.join(', '));
        if (n.when && !rx(n.when)) bad(w, 'when is not a valid pattern');
      });
    }
    if (!data || !Array.isArray(data.clients)) return ['the file needs a clients list'];
    data.clients.forEach(function (c, i) {
      var w = 'client ' + (c && c.id ? c.id : i + 1), m = (c && c.match) || {};
      if (!c || !c.id || !c.name) return bad(w, 'needs an id and a name');
      if (ids[c.id]) bad(w, 'id is used twice'); ids[c.id] = 1;
      if (!(m.srcs && m.srcs.length) && !m.agency) bad(w, 'match needs srcs or agency');
      ['agency', 'text', 'not'].forEach(function (k) { if (m[k] && !rx(m[k])) bad(w, 'match.' + k + ' is not a valid pattern'); });
      if (!day(c.checked)) bad(w, 'needs the day it was checked, YYYY-MM-DD');
      if (!(c.people && c.people.length) && !(c.news && c.news.length)) bad(w, 'has no people and no news');
      people(w, c.people); news(w, c.news);
      (c.pages || []).forEach(function (p) { if (!p || !p.label || !link(p.url)) bad(w, 'every page needs a label and an https link'); });
      if (c.rule && (!c.rule.text || !link(c.rule.url))) bad(w, 'rule needs its text and the https link it was read from');
    });
    Object.keys(data.items || {}).forEach(function (id) {
      var x = data.items[id], w = 'item ' + id;
      if (!day(x.checked)) bad(w, 'needs the day it was checked, YYYY-MM-DD');
      if (x.note && !link(x.url)) bad(w, 'a note needs the https link it was read from');
      people(w, x.people); news(w, x.news);
    });
    return out;
  }

  return { build: build, problems: problems, agencyText: agencyText, jobText: jobText, KINDS: KINDS, STALE_DAYS: STALE_DAYS };
});
