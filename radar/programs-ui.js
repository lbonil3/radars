/* Early signs tab: the drawings (browser global RadarProgramsUI). Everything here is built from RadarPrograms' model and returns HTML;
   app.js decides what is shown and handles the taps. Three views inside the tab:
     programs   bond programs and capital plans, grouped by where they stand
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
  var VIEWS = [['programs', 'Programs'], ['council', 'Council agendas'], ['projects', 'Projects in design']];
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
    return '<p class="lead"><b>' + plural(vs.length, 'capital program') + '</b>' + (o.where === 'all' && tx && tx < vs.length ? ' (' + tx + ' in Texas)' : '') + ': bond programs and capital plans, long before a request for qualifications. The time to meet the client and shape a team.</p>' +
      stages(model, vs) + typeChips(model.typeCounts(all), o.type) +
      '<details class="cover"><summary><b>Read by hand, not by a feed:</b> ' + plural(model.size, 'program') + ', last checked ' + esc(RP.fmtWhen(model.checked)) + '.</summary>' +
      '<p>Each program was read on the client\'s own pages (and, where those say less, in local news), and every fact links to the page it came from. The list is the largest Texas cities and counties first, then large cities in other states. It is <b>not every program</b>: most cities announce a bond in council meetings and news months before any list has it.</p>' +
      '<p>For every bond election in Texas, with its ballot wording and result, the State Comptroller keeps the ' + link('https://comptroller.texas.gov/transparency/local/hb103/hb103-simple.php', 'Local Government Bond, Tax and Project Database') + '.</p></details>';
  }
  function groupHead(g) { return '<h2>' + esc(g.label) + ' <span>' + g.items.length + '</span></h2><p class="gwhy">' + esc(g.why) + '</p>'; }

  // ---------- council agendas ----------
  function sourceLine(model) {
    var src = model.sources, ks = Object.keys(src);
    if (!ks.length) return '';
    var ok = ks.filter(function (k) { return src[k].ok; }), bad = ks.filter(function (k) { return !src[k].ok; });
    var names = function (a) { return a.map(function (k) { return esc(src[k].client); }).join(', '); };
    if (!model.signalsAt) return '<p class="note">The council agendas have <b>not been read yet</b>. The first reading comes with the next weekly refresh: ' + names(ks) + '.</p>';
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
    return '<p class="lead"><b>' + plural(list.length, 'early sign') + '</b> on council and court agendas' + (ahead ? ', <b class="hot">' + ahead + ' at meetings still ahead</b>' : '') + ': bond elections, capital plans, grants and cost-sharing agreements. Each comes before a design contract.</p>' +
      kindChips(model, all, o.kind) + sourceLine(model) +
      '<details class="cover"><summary><b>How to read these:</b> the item\'s own wording, nothing added.</summary><ul class="ekinds">' + Object.keys(RP.SIGNAL_KINDS).map(function (k) { return '<li><b>' + esc(RP.SIGNAL_KINDS[k]) + '.</b> ' + esc(RP.SIGNAL_WHY[k]) + '</li>'; }).join('') +
      '</ul><p>"On the agenda" means the outcome was not published when the agenda was read. Items that hire a named firm are not here: they are in each client\'s Intel room.</p></details>';
  }
  function councilList(model, list, o) {
    if (!list.length) return '<p class="empty">' + (model.signalsAt ? 'No agenda item matches.' : 'Nothing to show until the council agendas are first read.') + '</p>';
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
    else if (v.group === 'plan') { big = v.amountShort || 'Capital plan'; small = (p.horizon ? p.horizon + ' · ' : '') + (p.decided ? 'approved ' + RP.fmtWhen(p.decided) : 'adopted plan'); }
    else { big = p.decided ? 'Approved ' + RP.fmtWhen(p.decided) : 'Approved by voters'; small = v.group === 'new' ? 'Work is starting: first design contracts usually follow in one to two years' : 'Under way: later phases, inspection and testing are what is still to come'; }
    return '<div class="bigdue ' + (v.group === 'vote' && !v.votePassed ? 'warm' : '') + '"><b>' + esc(big) + '</b><span>' + esc(small) + '</span></div>';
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
      '<dt>Checked</dt><dd>' + esc(RP.fmtWhen(p.checked)) + ', by reading the pages above. Checked again each month.</dd></dl>';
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
    projectsOf: projectsOf, projectsHead: projectsHead, projectsList: projectsList, statusBlock: statusBlock, sheetFacts: sheetFacts, COLOR: COLOR, VIEWS: VIEWS };
});
