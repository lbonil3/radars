/* Early signs (browser global RadarPrograms; Node module): what is known about work before a request for qualifications exists.
   Four kinds of evidence, each from its own file:
     radar/data/programs.json          capital programs: bond programs, capital improvement plans and state funding rounds of cities,
                                       counties and agencies. Researched from public pages, like the client contacts. Every fact carries
                                       the link it was read from, and every program the day it was last checked. Nothing from memory.
     radar/data/program-opps.json      opportunities: single projects inside a program, each with a page of its own in the app
                                       (#o:<id>). Read from the client's own project sheets, with the same rules as the programs.
     radar/data/program-projects.json  the projects inside a program, where the client publishes them as data (scripts/build-programs.js)
     radar/data/council-signals.json   items on council and court agendas that come before a design contract: a bond election called,
                                       a capital plan adopted, a grant or a partner agreement for a project (scripts/build-signals.js)

   A program: { id, client, state, place, name, kind, stage, amount, amountNote, decided, next: { date, label }, horizon, types,
                parts: [{ label, amount, type }], facts: [{ text, url, src, date }], pages: [{ label, url }], note, feed, council, oppsNote, checked }
     kind     bond (a bond program) | cip (a capital plan) | fund (a state fund that pays for local projects, round by round)
     stage    vote      voters decide on a day that is still ahead (next.date)
              approved  voters approved it (decided: the day). The app shows it as "work is starting" for NEW_MONTHS, then as "under way".
              plan      a plan the governing body adopts (a five-year CIP, a ten-year program)
     amount   dollars as the source states them, or null when no total is announced
     types    the kinds of work the program pays for (road, drain, water, park, bldg)
     feed     the id of its project list in program-projects.json
     draft    true for a plan that is published as a draft
     next     for a vote: the election. For any other program: a dated step that is still ahead (an application deadline).
     council  the id of the client's records in council-signals.json and local-awards.json (hou, hc, fw, dal, aus)
     oppsNote for a program with no opportunities: why its single projects are not broken out (the client names none, a site refuses readers)

   An opportunity: { id, program, client, place, name, limits, district, step, stepWhy, ask: { text, from, to }, short, what, types, cost, costNote,
                     bond: { amount, note }, partners: [..], watch: [..], facts, pages, reading: [..], match: [..], checked }
     program  the id of the program it belongs to
     client   only where the body that hires the designer is not the program's client (a town that a state fund pays for), with its place
     step     where its design stands, as the sources state it (STEPS below)
     ask      when the client itself says it will ask for qualifications, on its own list of upcoming work: text as the list words it
              ("summer 2027"), from and to as the first and last month of that span (YYYY-MM). Only for a project whose design is ahead.
     cost     the client's estimate for the whole project, in dollars, or null. Never a fee.
     costNote words that go with the cost. Where cost is null it says what the source does state: a citywide program line has no
              project cost, so its yearly design money is said here and it is not counted as a project's size.
     bond     the money the program holds for it, where that is not the whole cost: a bond line shared with other work, a state loan
     watch    what the client itself flags about the project (complexity, floodplain, railroad), in the sheet's words
     reading  BonRadar's own reading of the facts. Shown under that name, apart from the facts.
     match    phrases (small letters) that find the project in the council's records: "altamesa", "bonds ranch road"          */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RadarPrograms = factory();
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';
  var KINDS = { bond: 'Bond program', cip: 'Capital plan', fund: 'Funding round' };
  var STAGES = ['vote', 'approved', 'plan'];
  var TYPES = { drain: 'Drainage & flood', road: 'Roads & bridges', water: 'Water & wastewater', park: 'Parks & trails', bldg: 'Buildings', other: 'Other' };
  var CIVIL = ['drain', 'road', 'water'];
  var NEW_MONTHS = 24;   // "approved, work is starting" for this long after the vote; then "under way"
  var STALE_DAYS = 75;   // the file is checked once a month: a program checked longer ago than this is shown with a caution
  var GROUPS = [
    { id: 'vote', label: 'A vote is ahead', why: 'Voters have not decided yet, and the project list is still being shaped. This is the time to learn what the client wants built, long before a request for qualifications.' },
    { id: 'new', label: 'Approved, work is starting', why: 'Approved in the last two years. The first design contracts of a new program usually follow in its first one to two years.' },
    { id: 'plan', label: 'Plans and funding rounds', why: 'A plan the governing body adopts, or a state fund that pays for local projects. Both name the work that gets design and construction money in the years ahead.' },
    { id: 'run', label: 'Under way', why: 'Approved more than two years ago. Much of the design is under contract; later phases, inspection and testing are what is still to come.' }
  ];
  // Where the design of one project stands. The order is the order of the list: the earliest chance first.
  var STEPS = [
    { id: 'design', label: 'Design is ahead', top: 'Design', bottom: 'ahead', why: 'The source says the design is still to come, or that the money is for design. The design contract is the thing to go after.' },
    { id: 'open', label: 'Funded, designer not named', top: 'Funded', bottom: 'designer unknown', why: 'The program pays for the project, and its sources do not say who designs it. Ask the client where design stands.' },
    { id: 'partly', label: 'Partly designed', top: 'Part', bottom: 'designed', why: 'Part of the design was paid for earlier. The rest of the design and the services during construction are still to come.' },
    { id: 'idea', label: 'Planned, no approved money', top: 'Idea', bottom: 'no money yet', why: 'On the client\'s plan or on a bond list that voters have not decided, with no approved money. Worth knowing early. Not a contract soon.' },
    { id: 'designed', label: 'Design taken or done', top: 'Design', bottom: 'taken', why: 'The source names a designer, or shows the design as under way or done. What is left: services during construction, inspection and testing.' }
  ];
  var STEP = {}; STEPS.forEach(function (x, i) { STEP[x.id] = x; x.n = i; });
  // The road from money to construction, and how far each step of STEPS has come on it: done | now (the next thing to happen) | ask (the sources do not say) | todo
  var TRACK = ['Money approved', 'Designer hired', 'Design', 'Construction'];
  var TRACK_AT = { design: ['done', 'now', 'todo', 'todo'], open: ['done', 'ask', 'ask', 'todo'], partly: ['done', 'done', 'now', 'todo'], idea: ['now', 'todo', 'todo', 'todo'], designed: ['done', 'done', 'done', 'now'] };
  var STATES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'Washington, DC', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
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

  /** How far off a date is: { date, label, past, days } (days: null for a month-only date or one that has passed). */
  function nextOf(p, today) {
    var d = p.next && p.next.date ? p.next.date : null; if (!d) return null;
    var past = isPast(d, today);
    return { date: d, label: p.next.label || '', past: past, days: parts(d).d && !past ? dayNum(d) - dayNum(today) : null };
  }
  function inDays(n) { return n === 0 ? 'today' : n === 1 ? 'tomorrow' : 'in ' + n + ' days'; }

  /** data: programs.json. feeds: program-projects.json (or null). signals: council-signals.json (or null). today: YYYY-MM-DD.
      odata: program-opps.json (or null). */
  function build(data, feeds, signals, today, odata) {
    var F = (feeds && feeds.feeds) || {}, sigs = ((signals && signals.signals) || []).slice().sort(function (a, b) { return a.t < b.t ? 1 : a.t > b.t ? -1 : 0; });
    var sources = (signals && signals.sources) || {};
    var list = ((data && data.programs) || []).map(function (p) {
      var g = groupOf(p, today), feed = p.feed ? F[p.feed] || null : null, age = p.checked ? dayNum(today) - dayNum(p.checked) : null;
      var civil = byType(p).filter(function (x) { return CIVIL.indexOf(x.type) >= 0; });
      var types = (p.types || []).filter(function (t) { return TYPES[t]; }), main = types.filter(function (t) { return CIVIL.indexOf(t) >= 0; })[0] || types[0] || 'other';
      var nextDate = p.next && p.next.date ? p.next.date : null;
      var text = [p.client, p.name, p.place, p.state, STATES[p.state], KINDS[p.kind], p.amountNote, p.note, p.next && p.next.label].concat((p.facts || []).map(function (f) { return f.text; }), (p.parts || []).map(function (x) { return x.label; }), types.map(function (t) { return TYPES[t]; })).filter(Boolean).join(' ').toLowerCase();
      var v = {
        id: 'p:' + p.id, p: p, group: g, texas: p.state === 'TX', types: types, main: main, civil: civil, text: text,
        title: p.client + ': ' + p.name, kindLabel: KINDS[p.kind] || 'Program',
        amount: p.amount > 0 ? p.amount : 0, amountShort: p.amount > 0 ? money(p.amount) : '',
        nextDate: nextDate, next: nextOf(p, today), state: p.state || '', opps: [], votePassed: g === 'vote' && !!nextDate && isPast(nextDate, today),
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
    var byId = {}, byPid = {}; list.forEach(function (v) { byId[v.id] = v; byPid[v.p.id] = v; });

    // the opportunities: single projects inside a program
    var opps = ((odata && odata.opps) || []).filter(function (x) { return x && x.id && x.name; }).map(function (x) {
      var v = byPid[x.program] || null, p = v ? v.p : {};
      var types = (x.types || []).filter(function (t) { return TYPES[t]; }), main = types.filter(function (t) { return CIVIL.indexOf(t) >= 0; })[0] || types[0] || 'other';
      var st = STEP[x.step] || STEP.open, age = x.checked ? dayNum(today) - dayNum(x.checked) : null;
      var ask = x.ask && x.ask.text && parts(x.ask.from) ? { text: x.ask.text, from: x.ask.from, to: x.ask.to || x.ask.from, past: isPast(x.ask.to || x.ask.from, today) } : null;
      var o = {
        id: 'o:' + x.id, x: x, v: v, client: x.client || p.client || '', state: p.state || '', place: x.place || p.place || '', texas: p.state === 'TX',
        step: st.id, stepLabel: st.label, ask: ask, types: types, main: main,
        title: x.name + (x.limits ? ', ' + x.limits : ''), cost: x.cost > 0 ? x.cost : 0, costShort: x.cost > 0 ? money(x.cost) : '',
        stale: age !== null && age > STALE_DAYS, checked: x.checked || '',
        text: [x.name, x.limits, x.short, x.what, x.client, x.place, p.client, p.name, p.place, p.state, STATES[p.state], st.label, ask ? 'request for qualifications rfq ' + ask.text : '', x.district ? 'district ' + x.district : ''].concat(x.partners || [], x.watch || [], (x.facts || []).map(function (f) { return f.text; }), types.map(function (t) { return TYPES[t]; })).filter(Boolean).join(' ').toLowerCase()
      };
      if (v) v.opps.push(o);
      return o;
    });
    // the earliest chance first; inside a step the projects whose request the client has announced, the soonest first, then Texas first,
    // then the largest, then by client so that one client's projects stay together
    // announced requests in order: the soonest first; one whose season has passed comes after those that are still ahead
    function askKey(o) { return o.ask ? (o.ask.past ? '9990-' : '') + o.ask.from : '9999'; }
    opps.sort(function (a, b) { return STEP[a.step].n - STEP[b.step].n || (a.texas === b.texas ? 0 : a.texas ? -1 : 1) || b.cost - a.cost || (askKey(a) < askKey(b) ? -1 : askKey(a) > askKey(b) ? 1 : 0) || (a.client < b.client ? -1 : a.client > b.client ? 1 : 0) || (a.title < b.title ? -1 : 1); });
    list.forEach(function (v) { v.opps.sort(function (a, b) { return STEP[a.step].n - STEP[b.step].n || (askKey(a) < askKey(b) ? -1 : askKey(a) > askKey(b) ? 1 : 0) || b.cost - a.cost; }); });
    var oppById = {}; opps.forEach(function (o) { oppById[o.id] = o; });

    return {
      list: list, byId: byId, size: list.length, checked: (data && data.checked) || '',
      opps: opps, oppById: oppById, oppsChecked: (odata && odata.checked) || '',
      /** The opportunities to show: f = { where, state, type, q, program, hide(o) }. */
      oppsFor: function (f) {
        f = f || {}; var ws = words(f.q);
        return opps.filter(function (o) {
          if (f.where === 'texas' && !o.texas) return false;
          if (f.where === 'national' && o.texas) return false;
          if (f.state && o.state !== f.state) return false;
          if (f.program && (!o.v || o.v.id !== f.program)) return false;
          if (f.type && o.types.indexOf(f.type) < 0) return false;
          if (f.hide && f.hide(o)) return false;
          return !ws.length || has(o.text, ws);
        });
      },
      /** Split opportunities by where their design stands, the earliest chance first, leaving out the empty steps. */
      oppGroups: function (os) {
        return STEPS.map(function (s) { return { id: s.id, label: s.label, why: s.why, items: os.filter(function (o) { return o.step === s.id; }) }; }).filter(function (g) { return g.items.length; });
      },
      /** The requests for qualifications that clients have announced on their own lists, the soonest first: the opportunities that carry ask. */
      asks: function (os) { return os.filter(function (o) { return o.ask; }).sort(function (a, b) { return askKey(a) < askKey(b) ? -1 : askKey(a) > askKey(b) ? 1 : b.cost - a.cost; }); },
      /** How many of a list are in each state, the largest first: [{ state, label, n }] */
      states: function (xs) {
        var n = {}; xs.forEach(function (x) { if (x.state) n[x.state] = (n[x.state] || 0) + 1; });
        return Object.keys(n).map(function (k) { return { state: k, label: STATES[k] || k, n: n[k] }; }).sort(function (a, b) { return b.n - a.n || (a.label < b.label ? -1 : 1); });
      },
      /** The dated steps that are still ahead, the soonest first: [{ v, date, label, days }] */
      ahead: function (vs) {
        return vs.filter(function (v) { return v.next && !v.next.past; }).map(function (v) { return { v: v, date: v.next.date, label: v.next.label, days: v.next.days }; })
          .sort(function (a, b) { return dayNum(a.date) - dayNum(b.date); });
      },
      /** The money of a list of programs by kind of work, the largest first: [{ type, label, amount }]. Only parts that state an amount count. */
      moneyByType: function (vs) {
        var sum = {}; vs.forEach(function (v) { byType(v.p).forEach(function (x) { sum[x.type] = (sum[x.type] || 0) + x.amount; }); });
        return Object.keys(sum).map(function (t) { return { type: t, label: TYPES[t] || TYPES.other, amount: sum[t] }; }).sort(function (a, b) { return b.amount - a.amount; });
      },
      signals: sigs, sources: sources, signalsAt: (signals && signals.generatedAt) || null,
      feeds: F, feedsAt: (feeds && feeds.generatedAt) || null,
      /** The programs to show: f = { where: all|texas|national, state, type, q, hide(v) }. */
      filter: function (f) {
        f = f || {}; var ws = words(f.q);
        return list.filter(function (v) {
          if (f.where === 'texas' && !v.texas) return false;
          if (f.where === 'national' && v.texas) return false;
          if (f.state && v.state !== f.state) return false;
          if (f.type && v.types.indexOf(f.type) < 0) return false;
          if (f.hide && f.hide(v)) return false;
          if (!ws.length) return true;
          return has(v.text, ws) || projectsMatching(v, ws).length > 0 || v.opps.some(function (o) { return has(o.text, ws); });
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
    if (v.next && !v.next.past && d) return { top: MON[(d.m || 1) - 1], bottom: d.d ? String(d.d) : String(d.y), tone: 'vote' };   // a deadline ahead
    if (v.group === 'plan') return { top: p.kind === 'fund' ? 'Fund' : 'Plan', bottom: p.horizon || 'adopted', tone: 'plan' };
    var y = parts(p.decided);
    return { top: y ? String(y.y) : 'Yes', bottom: v.group === 'new' ? 'approved' : 'under way', tone: v.group };
  }
  /** What a plan is called: a draft is a draft, and only a plan with its approval date is called adopted. */
  function planWord(p) { return p.kind === 'fund' ? 'Funding round' : p.draft ? 'Draft plan' : p.decided ? 'Adopted plan' : 'Capital plan'; }
  /** One sentence on where the program stands, from its dates. */
  function statusOf(v) {
    var p = v.p;
    if (v.group === 'vote') {
      if (!v.nextDate) return 'A vote is planned; no date is set yet.';
      var lab = (p.next && p.next.label) || 'Vote';
      if (v.votePassed) return lab + ' was ' + fmtWhen(v.nextDate) + '. The result has not been checked here yet.';
      return lab + ': ' + fmtWhen(v.nextDate) + (v.daysToVote !== null ? ' (' + inDays(v.daysToVote) + ')' : '') + '.';
    }
    var step = v.next && !v.next.past ? ' ' + (v.next.label || 'Next step') + ': ' + fmtWhen(v.next.date) + (v.next.days !== null ? ' (' + inDays(v.next.days) + ')' : '') + '.' : '';
    if (v.group === 'plan') return planWord(p) + (p.horizon ? ', ' + p.horizon : '') + (p.decided ? ', approved ' + (parts(p.decided).d ? 'on ' : 'in ') + fmtWhen(p.decided) : '') + '.' + step;
    return (p.decided ? 'Approved by voters ' + (parts(p.decided).d ? 'on ' : 'in ') + fmtWhen(p.decided) + '.' : 'Approved by voters. Work is under way.') + step;
  }
  /** A program as a board item, so it can be saved to My pursuits with a decision and notes like any listing. */
  function item(v) {
    var p = v.p, pages = (p.pages || []).map(function (x) { return { label: x.label, url: x.url }; });
    return {
      id: v.id, ids: [v.id], program: v, title: v.title, agency: p.client, place: p.place && p.place !== p.client ? p.place + (p.state ? ', ' + p.state : '') : p.state || '',
      type: v.main, typeLabel: v.kindLabel, core: true, money: { kind: v.amount ? 'stated' : 'none', v: v.amount, short: v.amountShort, long: v.amount ? v.amountShort + ': the size of the program' + (p.amountNote ? ' (' + p.amountNote + ')' : '') + ', as the source states it. Not a fee.' : 'No total announced.' },
      links: pages, due: null, date: v.nextDate || p.decided || '0000', dateText: v.group === 'vote' && v.nextDate ? 'Vote ' + shortWhen(v.nextDate) : v.next && !v.next.past ? 'Next step ' + shortWhen(v.next.date) : v.group === 'plan' ? 'Plan' : p.decided ? 'Approved ' + shortWhen(p.decided) : 'Under way',
      days: null, undated: false, detail: '', why: '',
      rec: { id: v.id, title: v.title, agency: p.client, state: p.state, stage: 'program', srcLabel: 'Program page', url: pages.length ? pages[0].url : '', src: '', raw: {} }
    };
  }

  /** An opportunity as a board item: it has its own address (#o:<id>) and can be saved to My pursuits with a decision and notes. */
  function oppItem(o) {
    var x = o.x, pages = (x.pages || []).map(function (g) { return { label: g.label, url: g.url }; });
    return {
      id: o.id, ids: [o.id], opp: o, title: o.title, agency: o.client, place: o.place && o.place !== o.client ? o.place + (o.state ? ', ' + o.state : '') : o.state || '',
      type: o.main, typeLabel: TYPES[o.main] || 'Opportunity', core: true, money: { kind: o.cost ? 'stated' : 'none', v: o.cost, short: o.costShort, long: o.cost ? o.costShort + ': the client\'s estimate for the whole project' + (x.costNote ? ' (' + x.costNote + ')' : '') + '. Not a fee.' : 'No cost stated.' },
      links: pages, due: null, date: (o.v && o.v.p.decided) || '0000', dateText: o.stepLabel, days: null, undated: false, detail: x.short || '', why: '',
      rec: { id: o.id, title: o.title, agency: o.client, state: o.state, stage: 'program', srcLabel: 'Project sheet', url: pages.length ? pages[0].url : '', src: '', raw: {} }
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
      if (p.stage !== 'vote' && p.next && !(date(p.next.date, true) && p.next.label)) bad(w, 'a next step needs next.date (YYYY-MM or YYYY-MM-DD) and next.label');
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

  /** Everything that is wrong with an opportunities file. programs: programs.json, to check that each one names a program in it. */
  function oppProblems(data, programs) {
    var out = [], ids = {}, pids = {};
    function bad(where, what) { out.push(where + ': ' + what); }
    function link(u) { return /^https:\/\/[^\s"<>]+$/.test(u || ''); }
    function date(s, loose) { var p = parts(s); return !!p && (loose || p.d > 0) && (!p.m || (p.m >= 1 && p.m <= 12)) && (!p.d || (p.d >= 1 && p.d <= 31)); }
    function texts(a) { return Array.isArray(a) && a.every(function (t) { return typeof t === 'string' && t.trim().length > 0; }); }
    ((programs && programs.programs) || []).forEach(function (p) { pids[p.id] = 1; });
    if (!data || !Array.isArray(data.opps)) return ['the file needs an opps list'];
    if (!date(data.checked)) bad('file', 'needs the day it was checked, YYYY-MM-DD');
    data.opps.forEach(function (x, i) {
      var w = 'opportunity ' + (x && x.id ? x.id : i + 1);
      if (!x || !x.id || !x.name) return bad(w, 'needs an id and a name');
      if (!/^[a-z0-9-]+$/.test(x.id)) bad(w, 'id may hold small letters, digits and dashes only');
      if (ids[x.id]) bad(w, 'id is used twice'); ids[x.id] = 1;
      if (!pids[x.program]) bad(w, 'program must be the id of a program in programs.json');
      if (!STEP[x.step]) bad(w, 'step must be one of ' + STEPS.map(function (s) { return s.id; }).join(', '));
      if (!x.stepWhy) bad(w, 'needs stepWhy: what the source says about where design stands');
      if (x.ask !== undefined) {
        if (!(x.ask && typeof x.ask.text === 'string' && x.ask.text.trim() && /^\d{4}-\d{2}$/.test(x.ask.from || '') && date(x.ask.from, true) && (x.ask.to === undefined || (/^\d{4}-\d{2}$/.test(x.ask.to) && date(x.ask.to, true) && x.ask.to >= x.ask.from)))) bad(w, 'ask needs text (the client\'s words for when it will ask for qualifications) and from, with an optional to, as YYYY-MM');
        if (x.step !== 'design') bad(w, 'ask is only for a project whose design is ahead (step design)');
      }
      if (!x.short) bad(w, 'needs short: one line on what is to be built');
      if (!(Array.isArray(x.types) && x.types.length && x.types.every(function (t) { return TYPES[t] && t !== 'other'; }))) bad(w, 'types must name the kinds of work: ' + Object.keys(TYPES).filter(function (t) { return t !== 'other'; }).join(', '));
      if (x.cost !== null && !(typeof x.cost === 'number' && x.cost > 0)) bad(w, 'cost is dollars as a number, or null when the source states none');
      if (x.bond && !(typeof x.bond.amount === 'number' && x.bond.amount > 0 && x.bond.note)) bad(w, 'bond needs an amount in dollars and a note saying where the figure is from');
      if (x.client !== undefined && !(typeof x.client === 'string' && x.client.trim())) bad(w, 'client, when given, is the name of the body that hires the designer');
      if (x.partners && !texts(x.partners)) bad(w, 'partners is a list of names');
      if (x.watch && !texts(x.watch)) bad(w, 'watch is a list of sentences');
      if (x.reading && !texts(x.reading)) bad(w, 'reading is a list of sentences');
      if (!(Array.isArray(x.match) && x.match.length && x.match.every(function (m) { return typeof m === 'string' && m.length >= 5 && m === m.toLowerCase(); }))) bad(w, 'match needs at least one phrase of five or more small letters that finds it in council records');
      if (!date(x.checked)) bad(w, 'needs the day it was checked, YYYY-MM-DD');
      if (!(x.facts && x.facts.length)) bad(w, 'needs at least one fact');
      (x.facts || []).forEach(function (f, j) {
        var fw = w + ' fact ' + (j + 1);
        if (!f || !f.text) return bad(fw, 'needs its text');
        if (!link(f.url)) bad(fw, 'needs the https link it was read from');
        if (!f.src) bad(fw, 'needs the name of its source');
        if (f.date && !date(f.date, true)) bad(fw, 'date must be YYYY-MM or YYYY-MM-DD');
      });
      if (!(x.pages && x.pages.length)) bad(w, 'needs at least one page to open');
      (x.pages || []).forEach(function (g) { if (!g || !g.label || !link(g.url)) bad(w, 'every page needs a label and an https link'); });
    });
    return out;
  }

  return { build: build, problems: problems, oppProblems: oppProblems, item: item, oppItem: oppItem, planWord: planWord, STEPS: STEPS, TRACK: TRACK, TRACK_AT: TRACK_AT, STATES: STATES, inDays: inDays, groupOf: groupOf, byType: byType, money: money, fmtWhen: fmtWhen, shortWhen: shortWhen, monthsBetween: monthsBetween, isPast: isPast,
    KINDS: KINDS, TYPES: TYPES, GROUPS: GROUPS, SIGNAL_KINDS: SIGNAL_KINDS, SIGNAL_WHY: SIGNAL_WHY, NEW_MONTHS: NEW_MONTHS, STALE_DAYS: STALE_DAYS };
});
