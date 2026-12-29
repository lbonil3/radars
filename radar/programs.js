/* Early signs (browser global RadarPrograms; Node module): what is known about work before a request for qualifications exists.
   Three kinds of evidence, each from its own file:
     radar/data/programs.json          capital programs: bond programs and capital improvement plans of large cities, counties and
                                       agencies. Researched from public pages, like the client contacts. Every fact carries the link
                                       it was read from, and every program the day it was last checked. Nothing is written from memory.
     radar/data/program-projects.json  the projects inside a program, where the client publishes them as data (scripts/build-programs.js)
     radar/data/council-signals.json   items on council and court agendas that come before a design contract: a bond election called,
                                       a capital plan adopted, a grant or a partner agreement for a project (scripts/build-signals.js)

   A program: { id, client, state, place, name, kind, stage, amount, amountNote, decided, next: { date, label }, horizon, types,
                parts: [{ label, amount, type }], facts: [{ text, url, src, date }], pages: [{ label, url }], note, feed, council, checked }
     kind     bond (a bond program) | cip (a capital plan)
     stage    vote      voters decide on a day that is still ahead (next.date)
              approved  voters approved it (decided: the day). The app shows it as "work is starting" for NEW_MONTHS, then as "under way".
              plan      a plan the governing body adopts (a five-year CIP, a ten-year program)
     amount   dollars as the source states them, or null when no total is announced
     types    the kinds of work the program pays for (road, drain, water, park, bldg)
     feed     the id of its project list in program-projects.json
     council  the id of the client's records in council-signals.json and local-awards.json (hou, hc, fw, dal, aus)                */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RadarPrograms = factory();
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';
  var KINDS = { bond: 'Bond program', cip: 'Capital plan' };
  var STAGES = ['vote', 'approved', 'plan'];
  var TYPES = { drain: 'Drainage & flood', road: 'Roads & bridges', water: 'Water & wastewater', park: 'Parks & trails', bldg: 'Buildings', other: 'Other' };
  var CIVIL = ['drain', 'road', 'water'];
  var NEW_MONTHS = 24;   // "approved, work is starting" for this long after the vote; then "under way"
  var STALE_DAYS = 75;   // the file is checked once a month: a program checked longer ago than this is shown with a caution
  var GROUPS = [
    { id: 'vote', label: 'A vote is ahead', why: 'Voters have not decided yet, and the project list is still being shaped. This is the time to learn what the client wants built, long before a request for qualifications.' },
    { id: 'new', label: 'Approved, work is starting', why: 'Approved in the last two years. The first design contracts of a new program usually follow in its first one to two years.' },
    { id: 'plan', label: 'Capital plans', why: 'A plan the governing body adopts. It names the projects that get design and construction money in each of the years ahead.' },
    { id: 'run', label: 'Under way', why: 'Approved more than two years ago. Much of the design is under contract; later phases, inspection and testing are what is still to come.' }
  ];
  var SIGNAL_KINDS = { bond: 'Bond election', plan: 'Plan', grant: 'Grant', fund: 'Partner funding', rfq: 'Request ahead', study: 'Study' };
  var SIGNAL_WHY = {
    bond: 'The council is calling, shaping or reporting on a bond election.',
    plan: 'A capital plan or a master plan is being adopted or changed: it names the projects that come next.',
    grant: 'Money is being asked for or accepted for a project. Design usually follows the award.',
    fund: 'Two public bodies agree to share the cost of a project. The one that leads it hires the designer.',
    rfq: 'The body is being asked to let a request for qualifications go out.',
    study: 'A study or a preliminary engineering report is being accepted. Design is the next step.'
  };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function parts(s) { var m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(s || ''); return m ? { y: +m[1], m: m[2] ? +m[2] : 0, d: m[3] ? +m[3] : 0 } : null; }
  function dayNum(s) { var p = parts(s); return p ? Date.UTC(p.y, (p.m || 1) - 1, p.d || 1) / 864e5 : null; }
  /** "May 1, 2027", "May 2027" or "2027", as much as the date gives. */
  function fmtWhen(s) { var p = parts(s); if (!p) return ''; return p.d ? MONTHS[p.m - 1] + ' ' + p.d + ', ' + p.y : p.m ? MONTHS[p.m - 1] + ' ' + p.y : String(p.y); }
  function shortWhen(s) { var p = parts(s); if (!p) return ''; return p.d ? MON[p.m - 1] + ' ' + p.d + ', ' + p.y : p.m ? MON[p.m - 1] + ' ' + p.y : String(p.y); }
  /** Whole months from one date to another (a month-only date counts as its first day). */
  function monthsBetween(a, b) { var x = parts(a), y = parts(b); if (!x || !y) return null; return (y.y - x.y) * 12 + ((y.m || 1) - (x.m || 1)) - ((y.d || 1) < (x.d || 1) ? 1 : 0); }
  /** Has a date passed? A month-only date has passed when its month is over. */
  function isPast(date, today) { var p = parts(date), t = parts(today); if (!p || !t) return false; if (p.d) return date < today; if (p.m) return p.y < t.y || (p.y === t.y && p.m < t.m); return p.y < t.y; }
  function money(v) { return v >= 1e9 ? '$' + (v / 1e9).toFixed(v >= 1e10 ? 0 : 1).replace(/\.0$/, '') + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e8 ? 0 : 1).replace(/\.0$/, '') + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v); }
  function words(q) { return String(q || '').toLowerCase().split(/\s+/).filter(Boolean); }
  function has(text, ws) { return ws.every(function (w) { return text.indexOf(w) >= 0; }); }

  /** Which group a program is shown in today. */
  function groupOf(p, today) {
    if (p.stage === 'vote') return 'vote';
    if (p.stage === 'plan') return 'plan';
    var m = p.decided ? monthsBetween(p.decided, today) : null;
    return m !== null && m <= NEW_MONTHS ? 'new' : 'run';
  }
  /** The money by kind of work, largest first: [{ type, label, amount }] for the parts that carry an amount. */
  function byType(p) {
    var sum = {}, out = [];
    (p.parts || []).forEach(function (x) { if (x.amount > 0) sum[x.type] = (sum[x.type] || 0) + x.amount; });
    Object.keys(sum).forEach(function (t) { out.push({ type: t, label: TYPES[t] || TYPES.other, amount: sum[t] }); });
    return out.sort(function (a, b) { return b.amount - a.amount; });
  }

  /** data: programs.json. feeds: program-projects.json (or null). signals: council-signals.json (or null). today: YYYY-MM-DD. */
  function build(data, feeds, signals, today) {
    var F = (feeds && feeds.feeds) || {}, sigs = ((signals && signals.signals) || []).slice().sort(function (a, b) { return a.t < b.t ? 1 : a.t > b.t ? -1 : 0; });
    var sources = (signals && signals.sources) || {};
    var list = ((data && data.programs) || []).map(function (p) {
      var g = groupOf(p, today), feed = p.feed ? F[p.feed] || null : null, age = p.checked ? dayNum(today) - dayNum(p.checked) : null;
      var civil = byType(p).filter(function (x) { return CIVIL.indexOf(x.type) >= 0; });
      var types = (p.types || []).filter(function (t) { return TYPES[t]; }), main = types.filter(function (t) { return CIVIL.indexOf(t) >= 0; })[0] || types[0] || 'other';
      var nextDate = p.next && p.next.date ? p.next.date : null;
      var text = [p.client, p.name, p.place, p.state, KINDS[p.kind], p.amountNote, p.note].concat((p.facts || []).map(function (f) { return f.text; }), (p.parts || []).map(function (x) { return x.label; }), types.map(function (t) { return TYPES[t]; })).filter(Boolean).join(' ').toLowerCase();
      var v = {
        id: 'p:' + p.id, p: p, group: g, texas: p.state === 'TX', types: types, main: main, civil: civil, text: text,
        title: p.client + ': ' + p.name, kindLabel: KINDS[p.kind] || 'Program',
        amount: p.amount > 0 ? p.amount : 0, amountShort: p.amount > 0 ? money(p.amount) : '',
        nextDate: nextDate, votePassed: g === 'vote' && !!nextDate && isPast(nextDate, today),
        daysToVote: g === 'vote' && nextDate && parts(nextDate).d && !isPast(nextDate, today) ? dayNum(nextDate) - dayNum(today) : null,
        stale: age !== null && age > STALE_DAYS, checked: p.checked || '',
        feed: feed, projects: feed && Array.isArray(feed.projects) ? feed.projects : [],
        signals: p.council ? sigs.filter(function (s) { return s.c === p.council; }) : []
      };
      v.when = whenOf(v);
      v.status = statusOf(v);
      return v;
    });
    var order = {}; GROUPS.forEach(function (g, i) { order[g.id] = i; });
    var key = function (v) {
      var p = v.p;
      if (v.group === 'vote') return (v.votePassed ? '1' : '0') + (v.nextDate || '9999');
      if (v.group === 'plan') return String(1e13 - v.amount);
      return String(1e8 - (dayNum(p.decided) || 0));   // newest decision first; no date last
    };
    list.sort(function (a, b) { return order[a.group] - order[b.group] || (a.texas === b.texas ? 0 : a.texas ? -1 : 1) || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0); });
    var byId = {}; list.forEach(function (v) { byId[v.id] = v; });

    return {
      list: list, byId: byId, size: list.length, checked: (data && data.checked) || '',
      signals: sigs, sources: sources, signalsAt: (signals && signals.generatedAt) || null,
      feeds: F, feedsAt: (feeds && feeds.generatedAt) || null,
      /** The programs to show: f = { where: all|texas|national, type, q, hide(v) }. */
      filter: function (f) {
        f = f || {}; var ws = words(f.q);
        return list.filter(function (v) {
          if (f.where === 'texas' && !v.texas) return false;
          if (f.where === 'national' && v.texas) return false;
          if (f.type && v.types.indexOf(f.type) < 0) return false;
          if (f.hide && f.hide(v)) return false;
          if (!ws.length) return true;
          return has(v.text, ws) || projectsMatching(v, ws).length > 0;
        });
      },
      /** Split a list into the four groups, in order, leaving out the empty ones. */
      groups: function (vs) {
        return GROUPS.map(function (g) { return { id: g.id, label: g.label, why: g.why, items: vs.filter(function (v) { return v.group === g.id; }) }; }).filter(function (g) { return g.items.length; });
      },
      /** How many programs pay for each kind of work: [{ type, label, n }] */
      typeCounts: function (vs) {
        var n = {}; vs.forEach(function (v) { v.types.forEach(function (t) { n[t] = (n[t] || 0) + 1; }); });
        return Object.keys(n).map(function (t) { return { type: t, label: TYPES[t], n: n[t] }; }).sort(function (a, b) { return b.n - a.n; });
      },
      /** The council items to show: f = { where, kind, type, q, c }. Every source read is a Texas client today. */
      signalsFor: function (f) {
        f = f || {}; var ws = words(f.q);
        return sigs.filter(function (s) {
          var src = sources[s.c] || {};
          if (f.where === 'national' && (src.state || 'TX') === 'TX') return false;
          if (f.where === 'texas' && (src.state || 'TX') !== 'TX') return false;
          if (f.c && s.c !== f.c) return false;
          if (f.kind && s.k !== f.kind) return false;
          if (f.type && s.w !== f.type) return false;
          return !ws.length || has(((src.client || '') + ' ' + s.x + ' ' + (SIGNAL_KINDS[s.k] || '')).toLowerCase(), ws);
        });
      },
      projectsMatching: function (v, q) { return projectsMatching(v, words(q)); }
    };
  }
  function projectsMatching(v, ws) {
    if (!ws.length || !v.projects.length) return [];
    return v.projects.filter(function (x) { return has((x.t + ' ' + x.no + ' ' + (TYPES[x.k] || '')).toLowerCase(), ws); });
  }
  /** The two lines of the date block on a card. */
  function whenOf(v) {
    var p = v.p, d = parts(v.nextDate);
    if (v.group === 'vote') return d ? { top: MON[(d.m || 1) - 1], bottom: d.d ? String(d.d) : String(d.y), tone: 'vote' } : { top: 'Vote', bottom: 'no date', tone: 'vote' };
    if (v.group === 'plan') return { top: 'Plan', bottom: p.horizon || 'adopted', tone: 'plan' };
    var y = parts(p.decided);
    return { top: y ? String(y.y) : 'Yes', bottom: v.group === 'new' ? 'approved' : 'under way', tone: v.group };
  }
  /** One sentence on where the program stands, from its dates. */
  function statusOf(v) {
    var p = v.p;
    if (v.group === 'vote') {
      if (!v.nextDate) return 'A vote is planned; no date is set yet.';
      var lab = (p.next && p.next.label) || 'Vote';
      if (v.votePassed) return lab + ' was ' + fmtWhen(v.nextDate) + '. The result has not been checked here yet.';
      return lab + ': ' + fmtWhen(v.nextDate) + (v.daysToVote !== null ? ' (' + (v.daysToVote === 0 ? 'today' : v.daysToVote === 1 ? 'tomorrow' : 'in ' + v.daysToVote + ' days') + ')' : '') + '.';
    }
    if (v.group === 'plan') return (p.kind === 'cip' ? 'Adopted plan' : 'Plan') + (p.horizon ? ', ' + p.horizon : '') + (p.decided ? ', approved in ' + fmtWhen(p.decided) : '') + '.';
    return p.decided ? 'Approved by voters ' + (parts(p.decided).d ? 'on ' : 'in ') + fmtWhen(p.decided) + '.' : 'Approved by voters. Work is under way.';
  }
  /** A program as a board item, so it can be saved to My pursuits with a decision and notes like any listing. */
  function item(v) {
    var p = v.p, pages = (p.pages || []).map(function (x) { return { label: x.label, url: x.url }; });
    return {
      id: v.id, ids: [v.id], program: v, title: v.title, agency: p.client, place: p.place && p.place !== p.client ? p.place + (p.state ? ', ' + p.state : '') : p.state || '',
      type: v.main, typeLabel: v.kindLabel, core: true, money: { kind: v.amount ? 'stated' : 'none', v: v.amount, short: v.amountShort, long: v.amount ? v.amountShort + ': the size of the program' + (p.amountNote ? ' (' + p.amountNote + ')' : '') + ', as the source states it. Not a fee.' : 'No total announced.' },
      links: pages, due: null, date: v.nextDate || p.decided || '0000', dateText: v.group === 'vote' && v.nextDate ? 'Vote ' + shortWhen(v.nextDate) : v.group === 'plan' ? 'Plan' : p.decided ? 'Approved ' + shortWhen(p.decided) : 'Under way',
      days: null, undated: false, detail: '', why: '',
      rec: { id: v.id, title: v.title, agency: p.client, state: p.state, stage: 'program', srcLabel: 'Program page', url: pages.length ? pages[0].url : '', src: '', raw: {} }
    };
  }

  /** Everything that is wrong with a programs file, as a list of sentences. Empty when the file is fit to ship. */
  function problems(data) {
    var out = [], ids = {};
    function bad(where, what) { out.push(where + ': ' + what); }
    function link(u) { return /^https:\/\/[^\s"<>]+$/.test(u || ''); }
    function date(s, loose) { var p = parts(s); return !!p && (loose || p.d > 0) && (!p.m || (p.m >= 1 && p.m <= 12)) && (!p.d || (p.d >= 1 && p.d <= 31)); }
    if (!data || !Array.isArray(data.programs)) return ['the file needs a programs list'];
    if (!date(data.checked)) bad('file', 'needs the day it was checked, YYYY-MM-DD');
    data.programs.forEach(function (p, i) {
      var w = 'program ' + (p && p.id ? p.id : i + 1);
      if (!p || !p.id || !p.client || !p.name) return bad(w, 'needs an id, a client and a name');
      if (!/^[a-z0-9-]+$/.test(p.id)) bad(w, 'id may hold small letters, digits and dashes only');
      if (ids[p.id]) bad(w, 'id is used twice'); ids[p.id] = 1;
      if (!/^[A-Z]{2}$/.test(p.state || '')) bad(w, 'needs its state, two letters');
      if (!KINDS[p.kind]) bad(w, 'kind must be one of ' + Object.keys(KINDS).join(', '));
      if (STAGES.indexOf(p.stage) < 0) bad(w, 'stage must be one of ' + STAGES.join(', '));
      if (p.amount !== null && !(typeof p.amount === 'number' && p.amount > 0)) bad(w, 'amount is dollars as a number, or null when no total is announced');
      if (p.stage === 'vote' && !(p.next && date(p.next.date, true) && p.next.label)) bad(w, 'a vote that is ahead needs next.date (YYYY-MM or YYYY-MM-DD) and next.label');
      if (p.decided && !date(p.decided, true)) bad(w, 'decided must be YYYY, YYYY-MM or YYYY-MM-DD');
      if (!(Array.isArray(p.types) && p.types.length && p.types.every(function (t) { return TYPES[t] && t !== 'other'; }))) bad(w, 'types must name the kinds of work it pays for: ' + Object.keys(TYPES).filter(function (t) { return t !== 'other'; }).join(', '));
      if (!date(p.checked)) bad(w, 'needs the day it was checked, YYYY-MM-DD');
      if (!(p.facts && p.facts.length)) bad(w, 'needs at least one fact');
      (p.facts || []).forEach(function (f, j) {
        var fw = w + ' fact ' + (j + 1);
        if (!f || !f.text) return bad(fw, 'needs its text');
        if (!link(f.url)) bad(fw, 'needs the https link it was read from');
        if (!f.src) bad(fw, 'needs the name of its source');
        if (f.date && !date(f.date, true)) bad(fw, 'date must be YYYY-MM or YYYY-MM-DD');
      });
      if (!(p.pages && p.pages.length)) bad(w, 'needs at least one page to open');
      (p.pages || []).forEach(function (x) { if (!x || !x.label || !link(x.url)) bad(w, 'every page needs a label and an https link'); });
      var sum = 0;
      (p.parts || []).forEach(function (x, j) {
        var pw = w + ' part ' + (j + 1);
        if (!x || !x.label) return bad(pw, 'needs a label');
        if (!(typeof x.amount === 'number' && x.amount > 0)) bad(pw, 'needs its amount in dollars');
        if (!TYPES[x.type]) bad(pw, 'type must be one of ' + Object.keys(TYPES).join(', '));
        sum += x.amount || 0;
      });
      if (p.amount && sum > p.amount * 1.02) bad(w, 'its parts add up to more than its total');
    });
    return out;
  }

  return { build: build, problems: problems, item: item, groupOf: groupOf, byType: byType, money: money, fmtWhen: fmtWhen, shortWhen: shortWhen, monthsBetween: monthsBetween, isPast: isPast,
    KINDS: KINDS, TYPES: TYPES, GROUPS: GROUPS, SIGNAL_KINDS: SIGNAL_KINDS, SIGNAL_WHY: SIGNAL_WHY, NEW_MONTHS: NEW_MONTHS, STALE_DAYS: STALE_DAYS };
});
