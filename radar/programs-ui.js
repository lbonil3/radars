/* Early signs tab: the drawings (browser global RadarProgramsUI). Everything here is built from RadarPrograms' model and returns HTML;
   app.js decides what is shown and handles the taps. Four views inside the tab:
     programs   bond programs, capital plans and funding rounds, grouped by where they stand
     opps       opportunities: single projects inside a program, each with a page of its own, grouped by where design stands
     council    early signs read from council and court agendas
     projects   a client's capital projects that are in design (Houston publishes them as data) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./programs.js'));
  else root.RadarProgramsUI = factory(root.RadarPrograms);
})(typeof window !== 'undefined' ? window : this, function (RP) {
  'use strict';
  var esc = function (s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var COLOR = { drain: '#1f6fd1', water: '#0f9aa8', road: '#d9822b', park: '#3f9a4d', bldg: '#b0558f', other: '#8a8f99' };
  var SIG_COLOR = { bond: '#6b5bd6', plan: '#1f6fd1', grant: '#3f9a4d', fund: '#d9822b', rfq: '#c0263b', study: '#0f9aa8' };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var VIEWS = [['programs', 'Programs'], ['opps', 'Opportunities'], ['council', 'Council agendas'], ['projects', 'Projects in design']];
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }
  function link(url, label) { return '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(label) + '</a>'; }
  function dayParts(s) { var m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(s || ''); return m ? { y: +m[1], m: +m[2], d: m[3] ? +m[3] : 0 } : null; }
  function sum(vs) { return vs.reduce(function (a, v) { return a + v.amount; }, 0); }

  /** The date block of a program's card. */
  function when(v) { return '<div class="when w-prog w-' + esc(v.when.tone) + '"><b>' + esc(v.when.top) + '</b><span>' + esc(v.when.bottom) + '</span></div>'; }
  /** One line under the client's name: what the card is about in plain words. */
  function cardLine(v) {
    var bits = [];
    if (v.group === 'vote') bits.push(v.votePassed ? 'Vote held, result not checked yet' : v.daysToVote !== null ? 'Vote in ' + plural(v.daysToVote, 'day') : 'Vote ' + RP.fmtWhen(v.nextDate));
    else if (v.next && !v.next.past) bits.push('<b class="hot">' + esc(v.next.label) + ' ' + (v.next.days !== null ? RP.inDays(v.next.days) : RP.fmtWhen(v.next.date)) + '</b>');
    if (v.opps.length) bits.push('<b>' + plural(v.opps.length, 'opportunity', 'opportunities') + ' inside</b>');
    if (v.civil.length) bits.push(v.civil.slice(0, 3).map(function (c) { return esc(c.label.replace(' & flood', '').replace(' & bridges', '').replace(' & wastewater', '')) + ' ' + RP.money(c.amount); }).join(' · '));
    else if (!v.amount) bits.push('No total announced yet');
    if (v.projects.length) bits.push('<b>' + v.projects.length + ' projects in design</b>');
    if (v.signals.length) bits.push(plural(v.signals.length, 'council item'));
    return bits.length ? '<p class="pline">' + bits.join(' <span class="sep">|</span> ') + '</p>' : '';
  }

  /** The switch between the tab's three views. counts: { programs, council, projects } */
  function switcher(view, counts) {
    return '<div class="eviews" role="group" aria-label="What to show">' + VIEWS.map(function (x) {
      var n = counts[x[0]];
      return '<button type="button" data-early="' + x[0] + '"' + (view === x[0] ? ' class="on"' : '') + ' aria-pressed="' + (view === x[0]) + '">' + x[1] + (n ? ' <b>' + n + '</b>' : '') + '</button>';
    }).join('') + '</div>';
  }
  /** Where the programs stand, as four steps from left (earliest) to right. */
  function stages(model, vs) {
    var gs = {}; model.groups(vs).forEach(function (g) { gs[g.id] = g; });
    return '<div class="estages" role="img" aria-label="Programs by where they stand">' + RP.GROUPS.map(function (g, i) {
      var items = gs[g.id] ? gs[g.id].items : [], total = sum(items);
      return '<div class="est est-' + g.id + (items.length ? '' : ' none') + '"><span class="estn">' + (i + 1) + '</span><b>' + items.length + '</b><span class="estl">' + esc(g.label) + '</span><span class="estm">' + (total ? RP.money(total) : '&nbsp;') + '</span></div>';
    }).join('') + '</div>';
  }
  function typeChips(counts, cur) {
    if (counts.length < 2 && !cur) return '';
    return '<div class="tchips" role="group" aria-label="Type of work">' + counts.map(function (c) {
      return '<button type="button" class="tchip' + (cur === c.type ? ' on' : '') + '" data-type="' + c.type + '" aria-pressed="' + (cur === c.type) + '" style="--tc:' + (COLOR[c.type] || '#888') + '"><i></i>' + esc(c.label) + ' <b>' + c.n + '</b></button>';
    }).join('') + (cur ? '<button type="button" class="tchip clear" data-type="">Show all types</button>' : '') + '</div>';
  }
  /** Head of the programs view. vs: the programs shown. all: before the type filter (for the chips). */
  function programsHead(model, vs, all, o) {
    var tx = vs.filter(function (v) { return v.texas; }).length;
    return '<p class="lead"><b>' + plural(vs.length, 'capital program') + '</b>' + (o.where === 'all' && !o.state && tx && tx < vs.length ? ' (' + tx + ' in Texas)' : '') + ': bond programs, capital plans and funding rounds, long before a request for qualifications. The time to meet the client and shape a team.</p>' +
      stages(model, vs) + stateChips(o.states || [], o.state) + typeChips(model.typeCounts(all), o.type) + ahead(model, vs) +
      '<details class="cover"><summary><b>Read by hand, not by a feed:</b> ' + plural(model.size, 'program') + ', last checked ' + esc(RP.fmtWhen(model.checked)) + '.</summary>' +
      '<p>Each program was read on the client\'s own pages (and, where those say less, in local news), and every fact links to the page it came from. The list is Texas cities, counties and agencies first, then Arkansas, then large cities in other states. It is <b>not every program</b>: most cities announce a bond in council meetings and news months before any list has it.</p>' +
      '<p>For every bond election in Texas, with its ballot wording and result, the State Comptroller keeps the ' + link('https://comptroller.texas.gov/transparency/local/hb103/hb103-simple.php', 'Local Government Bond, Tax and Project Database') + '.</p></details>';
  }
  /** The states of what is listed, as chips. states: model.states(list before the state filter). */
  function stateChips(states, cur) {
    if (states.length < 2 && !cur) return '';
    return '<div class="tchips schips" role="group" aria-label="State">' + states.map(function (x) {
      return '<button type="button" class="tchip st' + (cur === x.state ? ' on' : '') + '" data-estate="' + esc(x.state) + '" aria-pressed="' + (cur === x.state) + '">' + esc(x.label) + ' <b>' + x.n + '</b></button>';
    }).join('') + (cur ? '<button type="button" class="tchip clear" data-estate="">Show all states</button>' : '') + '</div>';
  }
  /** The dated steps that are still ahead (a vote, an application deadline), the soonest first. Each opens its program. */
  function ahead(model, vs) {
    var a = model.ahead(vs); if (!a.length) return '';
    return '<section class="eahead" aria-label="Dates ahead"><h3>Dates ahead</h3><ol>' + a.slice(0, 6).map(function (x) {
      var d = dayParts(x.date);
      return '<li><button type="button" data-goto="' + esc(x.v.id) + '"><span class="ead"><b>' + (d ? MON[d.m - 1] + (d.d ? ' ' + d.d : '') : '') + '</b><i>' + (d ? d.y : '') + '</i></span>' +
        '<span class="eat"><b>' + esc(x.v.p.client) + '</b><span>' + esc(x.label || 'Next step') + (x.days !== null ? ' · ' + RP.inDays(x.days) : '') + (x.v.amountShort ? ' · ' + esc(x.v.amountShort) : '') + '</span></span></button></li>';
    }).join('') + '</ol></section>';
  }
  function groupHead(g) { return '<h2>' + esc(g.label) + ' <span>' + g.items.length + '</span></h2><p class="gwhy">' + esc(g.why) + '</p>'; }

  // ---------- opportunities: single projects inside a program ----------
  function stepOf(o) { return RP.STEPS.filter(function (x) { return x.id === o.step; })[0] || RP.STEPS[1]; }
  function li(t) { return '<li>' + esc(t) + '</li>'; }
  /** The date block of an opportunity's card says where its design stands. */
  function oppWhen(o) {
    var st = stepOf(o);
    if (o.ask) return '<div class="when w-prog w-step w-s-design w-ask' + (o.ask.past ? ' w-askpast' : '') + '" title="The client says it will ask for qualifications: ' + esc(o.ask.text) + '"><b>RFQ</b><span>' + esc(o.ask.text) + '</span></div>';
    return '<div class="when w-prog w-step w-s-' + esc(o.step) + '"><b>' + esc(st.top) + '</b><span>' + esc(st.bottom) + '</span></div>';
  }
  /** The requests for qualifications that clients have announced, the soonest first. Each opens its page. The first six show; the rest open with one tap. */
  function asksAhead(model, os) {
    var a = model.asks(os); if (!a.length) return '';
    var SHOW = 6;
    function row(o) {
      var m = /^(.*?)\s*(\d{4})$/.exec(o.ask.text) || [null, o.ask.text, ''];
      return '<li><button type="button" data-goto="' + esc(o.id) + '"><span class="ead' + (o.ask.past ? ' past' : '') + '"><b>' + esc(cap1(m[1])) + '</b><i>' + esc(m[2]) + '</i></span>' +
        '<span class="eat"><b>' + esc(o.x.name) + '</b><span>' + esc(o.client) + (o.ask.past ? ' · that season has passed' : '') + '</span></span></button></li>';
    }
    return '<section class="eahead easks" aria-label="Requests the clients have announced"><h3>Requests the clients have announced <span>' + a.length + '</span></h3>' +
      '<p class="hint">From the clients\' own lists of upcoming work: the season in which each says it will ask for qualifications. Such dates move.</p>' +
      '<ol>' + a.slice(0, SHOW).map(row).join('') + '</ol>' +
      (a.length > SHOW ? '<details><summary>Show the other ' + (a.length - SHOW) + '</summary><ol>' + a.slice(SHOW).map(row).join('') + '</ol></details>' : '') + '</section>';
  }
  function cap1(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function oppLine(o) {
    return '<p class="pline">' + esc(o.x.short) + (o.v ? ' <span class="sep">|</span> In the ' + esc(o.v.p.name) : '') + '</p>';
  }
  /** Where design stands across a list, as one row per step with a bar. */
  function steps(model, os) {
    var gs = {}; model.oppGroups(os).forEach(function (g) { gs[g.id] = g; });
    var max = Math.max.apply(null, RP.STEPS.map(function (x) { return gs[x.id] ? gs[x.id].items.length : 0; }).concat([1]));
    return '<div class="esteps" role="img" aria-label="Opportunities by where design stands">' + RP.STEPS.map(function (x) {
      var items = gs[x.id] ? gs[x.id].items : [], total = items.reduce(function (a, o) { return a + o.cost; }, 0);
      return '<div class="estp estp-' + x.id + (items.length ? '' : ' none') + '"><span class="espl">' + esc(x.label) + '</span><span class="espb"><i style="width:' + (items.length ? Math.max(6, Math.round(100 * items.length / max)) : 0) + '%"></i></span><b>' + items.length + '</b><span class="espm">' + (total ? RP.money(total) : '') + '</span></div>';
    }).join('') + '</div>';
  }
  /** Head of the opportunities view. list: what is shown. all: before the type filter. o: { type, state, states } */
  function oppsHead(model, list, all, o) {
    var n = {}; all.forEach(function (x) { x.types.forEach(function (t) { n[t] = (n[t] || 0) + 1; }); });
    var counts = Object.keys(n).map(function (t) { return { type: t, label: RP.TYPES[t], n: n[t] }; }).sort(function (a, b) { return b.n - a.n; });
    var hosts = {}, withOpps = 0; model.opps.forEach(function (x) { if (x.v) hosts[x.v.p.client] = 1; });
    var none = model.list.filter(function (v) { return !v.opps.length; }); withOpps = model.list.length - none.length;
    return '<p class="lead"><b>' + plural(list.length, 'opportunity', 'opportunities') + '</b>: single projects inside a bond program or a capital plan, each with a page of its own. The earliest chance comes first: the projects whose design has not been bought yet.</p>' +
      steps(model, list) + stateChips(o.states || [], o.state) + typeChips(counts, o.type) + asksAhead(model, list) +
      '<details class="cover"><summary><b>' + plural(model.opps.length, 'project') + ' from ' + withOpps + ' of the ' + plural(model.list.length, 'program') + '</b>, read by hand, last on ' + esc(RP.fmtWhen(model.oppsChecked)) + '.</summary>' +
      '<p>Each project was read on the client\'s own pages where it has them: its bond book, its project sheets, its council papers. Where the client publishes no list, a local news report of the list was read. Every fact links to the page it came from. Costs are the client\'s estimates for the whole project, never a fee.</p>' +
      '<p>For long lists BonRadar took the drainage and flood projects, the larger roads, and every project whose design is still ahead. The client\'s own list, linked on each page, is the whole one.</p>' +
      '<p><b>BonRadar\'s reading</b> on each page is an analysis of those facts, and is marked as one. The council records on each page are looked up when you open it.</p>' +
      (none.length ? '<p><b>' + plural(none.length, 'program') + ' with no project pages</b>, and why:</p><ul class="pfacts">' + none.map(function (v) { return '<li><button type="button" class="linkbtn" data-goto="' + esc(v.id) + '">' + esc(v.p.client) + '</button>, ' + esc(v.p.name) + ': ' + esc(v.p.oppsNote || 'not read yet.') + '</li>'; }).join('') + '</ul>' : '') + '</details>';
  }
  /** The road from money to construction as four dots: what is done, what comes next, what the sources do not say. */
  function oppTrack(o) {
    var at = RP.TRACK_AT[o.step] || RP.TRACK_AT.open, WORD = { done: 'done', now: 'next', ask: 'not stated', todo: 'later' };
    return '<ol class="otrack" aria-label="How far this project has come">' + RP.TRACK.map(function (t, i) {
      return '<li class="ot-' + at[i] + '"><i>' + (at[i] === 'done' ? '✓' : at[i] === 'ask' ? '?' : '') + '</i><b>' + esc(t) + '</b><span>' + WORD[at[i]] + '</span></li>';
    }).join('') + '</ol>';
  }
  function oppStatus(o) {
    var st = stepOf(o);
    return '<div class="bigdue ' + (o.step === 'design' ? 'warm' : '') + '"><b>' + esc(o.ask ? (o.ask.past ? 'Request was planned for ' : 'Request planned for ') + o.ask.text : st.label) + '</b><span>' + esc(o.x.stepWhy || st.why) + '</span></div>' + oppTrack(o);
  }
  /** The facts of one opportunity, as the sources state them. */
  function oppFacts(o) {
    var x = o.x, v = o.v, st = stepOf(o), out = '';
    if (o.stale) out += '<p class="note"><b>Checked a while ago</b> (' + esc(RP.fmtWhen(o.checked)) + '). Projects move: open the client\'s page before you rely on this.</p>';
    out += '<dl class="facts"><dt>What it is</dt><dd>' + esc(x.short) + '.</dd>' +
      '<dt>Where</dt><dd>' + esc(x.limits || o.place) + (x.district ? ' · Council District ' + esc(x.district) : '') + '</dd>' +
      (v ? '<dt>Part of</dt><dd><button type="button" class="linkbtn" data-goto="' + esc(v.id) + '">' + esc(v.title) + '</button>' + (v.amountShort ? ' (' + esc(v.amountShort) + ')' : '') + '</dd>' : '') +
      '<dt>Design</dt><dd><b>' + esc(st.label) + '.</b> ' + esc(st.why) + '</dd>' +
      (o.ask ? '<dt>Request for qualifications</dt><dd>' + (o.ask.past
        ? '<b>Was planned for ' + esc(o.ask.text) + '.</b> That season has passed. Look for it under Open now, or ask the client whether it moved.'
        : '<b>Planned for ' + esc(o.ask.text) + '</b>, on the client\'s own list of upcoming work. A plan, not a promise: such dates move.') + '</dd>' : '') +
      '<dt>Project cost</dt><dd>' + (o.cost ? '<b>' + esc(o.costShort) + '</b>' + (x.costNote ? (/^(?:in|with) /.test(x.costNote) ? ' ' : ', ') + esc(x.costNote) : '') + '. The client\'s estimate for the whole project, not a fee.' : x.costNote ? esc(x.costNote) : 'Not stated in the sources read.') + '</dd>' +
      (x.bond ? '<dt>In the program</dt><dd><b>' + RP.money(x.bond.amount) + '</b>, from ' + esc(x.bond.note) + '.</dd>' : '') +
      (x.partners && x.partners.length ? '<dt>Who pays</dt><dd>' + x.partners.map(esc).join(' · ') + '</dd>' : '') +
      (x.watch && x.watch.length ? '<dt>What the client flags</dt><dd><ul class="pfacts">' + x.watch.map(li).join('') + '</ul></dd>' : '') + '</dl>';
    return out;
  }
  /** BonRadar's own analysis, kept apart from the facts and named as what it is. */
  function oppReading(o) {
    var r = o.x.reading || []; if (!r.length) return '';
    return '<section class="psec oread"><h3>BonRadar\'s reading</h3><p class="hint">An analysis by BonRadar of the facts on this page. It is not a statement by the client: check it before you act on it.</p><ul class="pfacts">' + r.map(li).join('') + '</ul></section>';
  }
  function recordRow(r) {
    var kind = r.open ? 'on the agenda' : r.kind === 'amendment' ? 'amendment' : r.kind === 'renewal' ? 'renewal' : 'approved';
    return '<li><b>' + esc(r.firms.join(', ') || 'No firm named') + '</b>' + (r.amount > 0 ? ' · ' + RP.money(r.amount) : '') + ' · ' + esc(RP.fmtWhen(r.date)) + ' · ' + kind +
      '<span class="orx">' + esc(r.title) + (r.title && r.title.length >= 140 ? '…' : '') + '</span>' + (r.url ? '<span class="hint">' + link(r.url, 'Open the record') + '</span>' : '') + '</li>';
  }
  /** Has a firm been hired for it? named: RadarIntel's named() for the client's council (null: the client has no records here).
      state: 'loading' | 'none' (the records did not download) | 'in'. sigs: the council's agenda items that name it. */
  function oppRecords(o, named, sigs, state, model) {
    var head = '<section class="psec orec"><h3>Has a firm been hired for it?' + (named && named.rows.length ? ' <span>' + named.rows.length + '</span>' : '') + '</h3>';
    if (state === 'loading') return head + '<p class="hint">Looking in the council records… It fills in by itself.</p></section>';
    if (state === 'none') return head + '<p class="hint">The council records did not download, so this cannot be answered now.</p></section>';
    if (!named) return head + '<p class="hint">BonRadar does not read this client\'s council records, so it cannot say. Ask the client.</p></section>';
    var span = named.from && named.to ? ' (' + esc(RP.fmtWhen(named.from.slice(0, 7))) + ' to ' + esc(RP.fmtWhen(named.to.slice(0, 7))) + ')' : '';
    var body = named.rows.length
      ? '<p class="hint">' + plural(named.rows.length, 'record') + ' of the ' + esc(named.court || 'council') + (named.rows.length === 1 ? ' that hires a firm and names this project' : ' that hire a firm and name this project') + span + '. Read the wording: a record can be about another part of the same road or creek.</p><ul class="orows">' + named.rows.slice(0, 8).map(recordRow).join('') + '</ul>'
      : '<p class="onone"><b>No record found.</b> None of the ' + named.n + ' ' + esc(named.court || 'council') + ' items BonRadar holds for the ' + esc(named.client) + span + ' that hire a firm names this project.</p><p class="hint">That is a sign that design has not been awarded, not proof. BonRadar keeps the first words of each item, so a project named late in a long title is missed.</p>';
    if (sigs && sigs.length) body += '<h4>On the agendas</h4>' + sigs.slice(0, 4).map(function (g) { return signalRow(g, model); }).join('');
    return head + body + '</section>';
  }
  /** Every fact with the page it was read from, the pages to open, and the day it was checked. */
  function oppSources(o) {
    var x = o.x;
    return '<section class="psec"><h3>What the sources say</h3><ul class="pfacts">' + (x.facts || []).map(factRow).join('') + '</ul>' +
      '<dl class="facts"><dt>Pages</dt><dd>' + (x.pages || []).map(function (g) { return link(g.url, g.label); }).join('<br>') + '</dd>' +
      '<dt>Checked</dt><dd>' + esc(RP.fmtWhen(o.checked)) + ', by reading the pages above.</dd></dl></section>';
  }
  /** One opportunity as a row inside its program's screen. */
  function oppRow(o) {
    return '<li><button type="button" class="orow" data-goto="' + esc(o.id) + '"><span class="orow-s s-' + esc(o.step) + '">' + esc(o.ask ? (o.ask.past ? 'Request was planned for ' : 'Request planned for ') + o.ask.text : o.stepLabel) + '</span><b>' + esc(o.title) + '</b><span class="hint">' + esc(o.x.short) + (o.costShort ? ' · ' + esc(o.costShort) : '') + '</span></button></li>';
  }

  // ---------- council agendas ----------
  function sourceLine(model) {
    var src = model.sources, ks = Object.keys(src);
    if (!ks.length) return '';
    var ok = ks.filter(function (k) { return src[k].ok; }), bad = ks.filter(function (k) { return !src[k].ok; });
    var names = function (a) { return a.map(function (k) { return esc(src[k].client); }).join(', '); };
    if (!model.signalsAt) return '<p class="note"><b>Nothing is wrong: this list has not been filled yet.</b> The council agendas are read once a week, and the first reading comes with the next weekly refresh (Monday morning): ' + names(ks) + '.</p>';
    return '<p class="hint esrc">Read once a week from the agendas of ' + names(ok.length ? ok : ks) + '.' + (bad.length && ok.length ? ' <b>Not read at the last refresh:</b> ' + names(bad) + '.' : '') + '</p>';
  }
  function kindChips(model, list, cur) {
    var n = {}; list.forEach(function (s) { n[s.k] = (n[s.k] || 0) + 1; });
    var ks = Object.keys(RP.SIGNAL_KINDS).filter(function (k) { return n[k]; });
    if (ks.length < 2 && !cur) return '';
    return '<div class="tchips" role="group" aria-label="Kind of item">' + ks.map(function (k) {
      return '<button type="button" class="tchip' + (cur === k ? ' on' : '') + '" data-sigkind="' + k + '" aria-pressed="' + (cur === k) + '" style="--tc:' + SIG_COLOR[k] + '"><i></i>' + esc(RP.SIGNAL_KINDS[k]) + ' <b>' + n[k] + '</b></button>';
    }).join('') + (cur ? '<button type="button" class="tchip clear" data-sigkind="">Show all kinds</button>' : '') + '</div>';
  }
  function signalRow(s, model) {
    var d = dayParts(s.t), src = model.sources[s.c] || {};
    var state = s.up ? '<span class="tag go">Meeting ahead</span>' : s.p ? '<span class="tag">On the agenda</span>' : '<span class="tag money">Approved</span>';
    return '<article class="sig" style="--tc:' + (SIG_COLOR[s.k] || '#888') + '"><div class="when w-soon"><b>' + (d ? MON[d.m - 1] : '') + '</b><span>' + (d ? d.d : '') + '</span></div>' +
      '<div class="sbody"><p class="tags"><span class="tag type"><i></i>' + esc(RP.SIGNAL_KINDS[s.k] || 'Item') + '</span>' + state + '</p>' +
      '<p class="who">' + esc(src.client || s.c) + (s.d ? ' · ' + esc(s.d) : '') + (d ? ' · ' + d.y : '') + '</p><p class="sx">' + esc(s.x) + '</p>' +
      '<p class="slink">' + link(s.u, 'Open the agenda') + '</p></div></article>';
  }
  function councilHead(model, list, all, o) {
    var ahead = list.filter(function (s) { return s.up; }).length;
    return '<p class="lead"><b>' + (model.signalsAt ? plural(list.length, 'early sign') : 'Early signs') + '</b> on council and court agendas' + (ahead ? ', <b class="hot">' + ahead + ' at meetings still ahead</b>' : '') + ': bond elections, capital plans, grants and cost-sharing agreements. Each comes before a design contract.</p>' +
      kindChips(model, all, o.kind) + sourceLine(model) +
      '<details class="cover"><summary><b>How to read these:</b> the item\'s own wording, nothing added.</summary><ul class="ekinds">' + Object.keys(RP.SIGNAL_KINDS).map(function (k) { return '<li><b>' + esc(RP.SIGNAL_KINDS[k]) + '.</b> ' + esc(RP.SIGNAL_WHY[k]) + '</li>'; }).join('') +
      '</ul><p>"On the agenda" means the outcome was not published when the agenda was read. Items that hire a named firm are not here: they are in each client\'s Intel room.</p></details>';
  }
  function councilList(model, list, o) {
    if (!list.length) return '<p class="empty">' + (model.signalsAt ? 'No agenda item matches.' : 'No agenda items yet. They appear here after the first weekly reading. Programs and Opportunities are filled now.') + '</p>';
    var max = o.all ? list.length : 30;
    return list.slice(0, max).map(function (s) { return signalRow(s, model); }).join('') + (list.length > max ? '<button type="button" class="btn wide ghost" data-earlyall>Show all ' + list.length + '</button>' : '');
  }

  // ---------- projects in design ----------
  function startText(p) { var d = dayParts(p.cs); return d ? MON[d.m - 1] + ' ' + d.y : 'No date'; }
  function projectRow(p) {
    return '<li class="pj" style="--tc:' + (COLOR[p.k] || '#888') + '"><span class="pjd' + (p.late ? ' late' : p.cs ? '' : ' nd') + '">' + esc(startText(p)) + '</span><span class="pjt"><b>' + esc(p.t) + '</b><span class="hint">' + esc(RP.TYPES[p.k] || '') + ' · No. ' + esc(p.no) +
      (p.cd ? ' · District ' + esc(p.cd) : '') + (p.late ? ' · the city\'s start date has passed' : '') + '</span></span></li>';
  }
  /** Construction starts by year, as bars. */
  function startBars(ps) {
    var by = {}, keys = [];
    ps.forEach(function (p) { var k = p.late ? 'Passed' : p.cs ? p.cs.slice(0, 4) : 'No date'; if (!by[k]) { by[k] = 0; keys.push(k); } by[k]++; });
    keys.sort(function (a, b) { var r = function (k) { return k === 'Passed' ? 'zz' : k === 'No date' ? 'zy' : k; }; return r(a) < r(b) ? -1 : 1; });
    var max = Math.max.apply(null, keys.map(function (k) { return by[k]; }).concat([1]));
    return '<div class="mbars" role="img" aria-label="Projects in design by the year construction starts">' + keys.map(function (k) {
      return '<div class="mb"><span class="mbv">' + by[k] + '</span><i style="height:' + Math.max(6, Math.round(56 * by[k] / max)) + 'px"></i><span class="mbl">' + esc(k) + '</span></div>';
    }).join('') + '</div>';
  }
  function projectsOf(v, o) {
    var ws = String(o.q || '').toLowerCase().split(/\s+/).filter(Boolean);
    return v.projects.filter(function (p) { return (!o.type || p.k === o.type) && (!ws.length || ws.every(function (w) { return (p.t + ' ' + p.no).toLowerCase().indexOf(w) >= 0; })); });
  }
  function projectsHead(v, list, o) {
    var f = v.feed || {}, n = {}; v.projects.forEach(function (p) { n[p.k] = (n[p.k] || 0) + 1; });
    var counts = Object.keys(n).map(function (k) { return { type: k, label: RP.TYPES[k], n: n[k] }; }).sort(function (a, b) { return b.n - a.n; });
    return '<p class="lead"><b>' + plural(list.length, 'capital project') + ' in design</b> at the ' + esc(v.p.client) + ', with the year the city expects construction to start. Inspection, testing and later design phases are bought before that date.</p>' +
      startBars(list) + typeChips(counts, o.type) +
      '<details class="cover"><summary><b>Read from the city\'s own map data</b>' + (f.read ? ', last on ' + esc(RP.fmtWhen(String(f.read).slice(0, 10))) : '') + (f.ok === false ? ' (the last try failed, this is the earlier copy)' : '') + '.</summary>' +
      '<p>Houston Public Works publishes its active capital projects as map data (' + link(f.url || 'https://geogimsms.houstontx.gov/arcgis/rest/services/CIP/CIPDashboard/MapServer/0', 'the service') + '). Each row carries a stage letter, E or C. Rows marked E have construction dates ahead of them and rows marked C behind them, so BonRadar reads <b>E as engineering (design)</b> and C as construction. That reading is BonRadar\'s, not a statement by the city.</p>' +
      '<p>A project here is every row that shares one project number: a street, its storm sewer and its water line are one line. ' + (f.design ? f.design + ' rows in design, ' + f.building + ' in construction (left out). ' : '') + 'The data names no consultant and no fee.</p></details>';
  }
  function projectsList(v, list, o) {
    if (!list.length) return '<p class="empty">No project matches.</p>';
    var max = o.all ? list.length : 40;
    return '<ul class="pjs">' + list.slice(0, max).map(projectRow).join('') + '</ul>' + (list.length > max ? '<button type="button" class="btn wide ghost" data-earlyall>Show all ' + list.length + '</button>' : '');
  }

  // ---------- one program's detail screen (the part between its title and your notes is drawn by app.js) ----------
  function statusBlock(v) {
    var p = v.p, big, small;
    if (v.group === 'vote') { big = v.nextDate ? RP.fmtWhen(v.nextDate) : 'Vote planned'; small = ((p.next && p.next.label) || 'Vote') + (v.votePassed ? ' · held, result not checked here yet' : v.daysToVote !== null ? ' · in ' + plural(v.daysToVote, 'day') : ''); }
    else if (v.next && !v.next.past) { big = RP.fmtWhen(v.next.date); small = (v.next.label || 'Next step') + (v.next.days !== null ? ' · ' + RP.inDays(v.next.days) : ''); }
    else if (v.group === 'plan') { big = v.amountShort || RP.planWord(p); small = (p.horizon ? p.horizon + ' · ' : '') + (p.decided ? 'approved ' + RP.fmtWhen(p.decided) : RP.planWord(p).toLowerCase()); }
    else { big = p.decided ? 'Approved ' + RP.fmtWhen(p.decided) : 'Approved by voters'; small = v.group === 'new' ? 'Work is starting: first design contracts usually follow in one to two years' : 'Under way: later phases, inspection and testing are what is still to come'; }
    return '<div class="bigdue ' + ((v.group === 'vote' && !v.votePassed) || (v.next && !v.next.past) ? 'warm' : '') + '"><b>' + esc(big) + '</b><span>' + esc(small) + '</span></div>';
  }
  function moneyBars(v) {
    var ps = (v.p.parts || []).filter(function (x) { return x.amount > 0; }); if (!ps.length) return '';
    var max = Math.max.apply(null, ps.map(function (x) { return x.amount; }));
    return '<div class="pbars">' + ps.map(function (x) {
      return '<div class="pb"><span class="pbl">' + esc(x.label) + '</span><span class="pbt"><i style="width:' + Math.max(3, Math.round(100 * x.amount / max)) + '%;background:' + (COLOR[x.type] || COLOR.other) + '"></i></span><span class="pbv">' + RP.money(x.amount) + '</span></div>';
    }).join('') + '</div>';
  }
  function factRow(f) { return '<li>' + esc(f.text) + ' <span class="hint">' + link(f.url, f.src || 'Source') + (f.date ? ', ' + esc(RP.fmtWhen(f.date)) : '') + '</span></li>'; }
  /** The facts of a program: its size, where the money goes, what the sources say, its pages, when it was checked. */
  function sheetFacts(v, model) {
    var p = v.p, out = '';
    if (v.stale) out += '<p class="note"><b>Checked a while ago</b> (' + esc(RP.fmtWhen(p.checked)) + '). Programs move: open its page before you rely on this.</p>';
    if (v.votePassed) out += '<p class="note"><b>The vote has been held.</b> BonRadar has not read the result yet. Open the program page for it.</p>';
    out += '<dl class="facts"><dt>Size</dt><dd>' + (v.amount ? '<b>' + esc(v.amountShort) + '</b>' + (p.amountNote ? ' ' + esc(p.amountNote) : '') + '. The size of the program as the source states it, not a fee.' : 'No total announced' + (p.amountNote ? ': ' + esc(p.amountNote) : '') + '.') + '</dd>' +
      (moneyBars(v) ? '<dt>Where it goes</dt><dd>' + moneyBars(v) + '</dd>' : '') +
      '<dt>What is known</dt><dd><ul class="pfacts">' + (p.facts || []).map(factRow).join('') + '</ul></dd>' +
      (p.note ? '<dt>BonRadar\'s note</dt><dd>' + esc(p.note) + '</dd>' : '') +
      '<dt>Pages</dt><dd>' + (p.pages || []).map(function (x) { return link(x.url, x.label); }).join('<br>') + '</dd>' +
      '<dt>Checked</dt><dd>' + esc(RP.fmtWhen(p.checked)) + ', by reading the pages above.</dd></dl>';
    if (v.opps.length) {
      out += '<section class="psec"><h3>Opportunities inside <span>' + v.opps.length + '</span></h3><p class="hint">Single projects of this program, each with a page of its own. The earliest chance first.</p><ul class="orowl">' + v.opps.map(oppRow).join('') + '</ul></section>';
    } else if (p.oppsNote) {
      out += '<section class="psec"><h3>Opportunities inside <span>0</span></h3><p class="hint"><b>No single projects broken out.</b> ' + esc(p.oppsNote) + '</p></section>';
    }
    if (v.projects.length) {
      out += '<section class="psec"><h3>Projects in design <span>' + v.projects.length + '</span></h3><p class="hint">Soonest construction start first. Read weekly from the city\'s map data.</p><ul class="pjs">' + v.projects.slice(0, 6).map(projectRow).join('') + '</ul>' +
        '<button type="button" class="btn wide ghost" data-early="projects" data-close-first>See all ' + v.projects.length + ' projects</button></section>';
    }
    if (p.council) {
      var src = model.sources[p.council] || {};
      out += '<section class="psec"><h3>On the ' + esc((src.court || 'council').toLowerCase()) + '\'s agendas <span>' + v.signals.length + '</span></h3>' +
        (v.signals.length ? v.signals.slice(0, 5).map(function (s) { return signalRow(s, model); }).join('') + (v.signals.length > 5 ? '<button type="button" class="btn wide ghost" data-early="council" data-close-first>See all ' + v.signals.length + ' items</button>' : '')
          : '<p class="hint">' + (model.signalsAt && src.ok ? 'No early sign in this client\'s agendas of the last months.' : model.signalsAt ? 'This client\'s agendas were not read at the last refresh.' : 'This client\'s agendas have not been read yet. The first reading comes with the next weekly refresh.') + '</p>') + '</section>';
    }
    return out;
  }

  return { when: when, cardLine: cardLine, switcher: switcher, stages: stages, programsHead: programsHead, groupHead: groupHead, councilHead: councilHead, councilList: councilList, signalRow: signalRow,
    projectsOf: projectsOf, projectsHead: projectsHead, projectsList: projectsList, statusBlock: statusBlock, sheetFacts: sheetFacts, COLOR: COLOR, VIEWS: VIEWS,
    stateChips: stateChips, ahead: ahead, steps: steps, oppWhen: oppWhen, asksAhead: asksAhead, oppLine: oppLine, oppsHead: oppsHead, oppStatus: oppStatus, oppFacts: oppFacts, oppReading: oppReading, oppRecords: oppRecords, oppSources: oppSources, oppRow: oppRow };
});
