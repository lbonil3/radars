/* Intel room markup for the detail sheet (browser global RadarIntelUI; Node module for tests).
   Takes RadarIntel.forItem() output and draws it: the client's key contacts (people, the contact on the notice, news and
   appointments), field size, likely competitors, teaming partners, and the documents behind every number.
   Plain HTML + CSS bars; no chart library. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RadarIntelUI = factory();
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function flags(x) { return (x.hub ? '<span class="chip hub" title="Certified Historically Underutilized Business, as printed on the TxDOT result">HUB</span>' : '') + (x.dbe ? '<span class="chip dbe" title="Disadvantaged Business Enterprise, as printed on the TxDOT result">DBE</span>' : ''); }
  function lookup(firm) { return '<a class="ilook" href="https://www.google.com/search?q=' + encodeURIComponent('"' + firm + '" Texas office contact') + '" target="_blank" rel="noopener">Find contact</a>'; }
  function short(n) { return String(n).replace(/,?\s+(Inc\.?|LLC|L\.L\.C\.|LLP|PLLC|Corporation|Corp\.?|Ltd\.?|L\.P\.|LP|P\.C\.)$/i, ''); }
  function plural(n, a, b) { return n + ' ' + (n === 1 ? a : (b || a + 's')); }
  function fmtDay(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : ''; }
  function fmtDate(s) { var m = /^(\d{4})-(\d{2})/.exec(s || ''); return m ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + ' ' + m[1] : ''; }

  function fieldChart(x) {
    var max = Math.max.apply(null, x.field.map(function (f) { return f.n; }).concat([1]));
    var bars = x.field.map(function (f) {
      var h = Math.max(6, Math.round(f.n / max * 100)), w = Math.max(3, Math.round(Math.min(f.won, f.n) / max * 100));
      return '<a class="fbar" href="' + esc(f.url || '#') + '" target="_blank" rel="noopener" title="' + esc(f.id + ' · ' + fmtDate(f.when) + ': ' + f.n + ' firms submitted, ' + f.won + ' selected') + '"><i style="height:' + h + '%"></i><b style="height:' + w + '%"></b></a>';
    }).join('');
    return '<figure class="field"><div class="fbars" role="img" aria-label="' + esc(x.field.length + ' past procurements; typically ' + x.typical + ' firms submitted and ' + x.typicalWon + ' were selected') + '">' + bars + '</div>' +
      '<figcaption><span class="key k1"></span>firms that submitted <span class="key k2"></span>selected · one bar per past procurement, oldest first</figcaption></figure>';
  }

  function competitors(x, you) {
    var max = Math.max.apply(null, x.bidders.slice(0, 8).map(function (b) { return b.tries; }).concat([1]));
    var yi = you && you.inData ? you.firm : null;
    function row(b) {
      var me = yi && b.firm === yi;
      return '<li class="crow' + (me ? ' me' : '') + '"><div class="cname"><b>' + esc(short(b.firm)) + '</b>' + (me ? '<span class="chip you">You</span>' : '') + flags(b) + '</div>' +
        '<div class="cbar"><i style="width:' + Math.round(b.tries / max * 100) + '%"></i><b style="width:' + Math.round(b.won / max * 100) + '%"></b></div>' +
        '<div class="cnum">' + (b.won ? '<b>won ' + b.won + '</b> of ' + b.tries : 'tried ' + b.tries + (b.short > b.won ? ', short-listed ' + (b.short - b.won) : '')) + '</div></li>';
    }
    var top = x.bidders.slice(0, 8), rest = x.bidders.slice(8);
    return '<ol class="clist">' + top.map(row).join('') + '</ol>' +
      (rest.length ? '<details class="imore"><summary>All ' + x.bidders.length + ' firms that went after this work</summary><ol class="clist">' + rest.map(row).join('') + '</ol></details>' : '');
  }

  function partners(x) {
    // subs that fill a role on winning teams, led by firms that are not themselves winning primes here
    var subs = x.subs.filter(function (s) { return !s.alsoPrime; }).slice(0, 6);
    var primes = x.primes.slice(0, 5);
    return '<div class="pgrid">' +
      '<div class="pcol"><h5>If you lead: subs that keep landing on winning teams</h5>' + (subs.length ? '<ul class="plist">' + subs.map(function (s) {
        return '<li><div class="cname"><b>' + esc(short(s.firm)) + '</b>' + flags(s) + (s.role ? '<span class="chip role" title="Read from the firm name only">' + esc(s.role) + '</span>' : '') + '</div>' +
          '<p>On ' + plural(s.teams, 'winning team') + ' with ' + esc(s.primes.slice(0, 3).map(short).join(', ')) + (s.primes.length > 3 ? ' and ' + (s.primes.length - 3) + ' more' : '') + '. ' + lookup(s.firm) + '</p></li>';
      }).join('') + '</ul>' : '<p class="hint">No subs listed on these results.</p>') + '</div>' +
      '<div class="pcol"><h5>If you join: primes that win this work</h5>' + (primes.length ? '<ul class="plist">' + primes.map(function (p) {
        return '<li><div class="cname"><b>' + esc(short(p.firm)) + '</b></div><p>Won ' + plural(p.won, 'time') + ', bringing ' + plural(p.subsUsed, 'different sub') + (p.hubSubs ? ' (' + p.hubSubs + ' HUB/DBE spots)' : '') + '. ' + lookup(p.firm) + '</p></li>';
      }).join('') + '</ul>' : '') + '</div></div>';
  }

  // ---- Client key contacts: the people to know at the client and what changed there lately (RadarContacts), plus the contact on the notice
  var NEWS_KIND = { appointment: 'Appointment', departure: 'Departure', funding: 'Funding', program: 'Program', org: 'Reorganization', news: 'News' };
  function site(u) { var m = /^https?:\/\/(?:www\.)?([^\/?#]+)/.exec(u || ''); return m ? m[1] : ''; }
  function srcLink(p) { return p.url ? '<a class="ksrc" href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.src || site(p.url)) + '</a>' : ''; }
  function mail(e) { return '<a href="mailto:' + esc(e) + '">' + esc(e) + '</a>'; }
  function tel(n) { return '<a href="tel:' + esc(String(n).replace(/[^\d+]/g, '')) + '">' + esc(n) + '</a>'; }
  function search(q, label) { return '<a class="ilook" href="https://www.google.com/search?q=' + encodeURIComponent(q) + '" target="_blank" rel="noopener">' + label + '</a>'; }
  /** The contact the notice itself lists (SAM.gov puts it in its data; most bid sites show it on the page only). */
  function noticeContacts(x, noticeUrl) {
    var c = x.contacts || [];
    return '<ul class="who">' + c.map(function (p) {
      return '<li><span class="hint">' + esc(p.role) + '</span><b>' + esc(p.name || '') + '</b>' + (p.title ? ' <span class="hint">' + esc(p.title) + '</span>' : '') +
        (p.email ? '<br>' + mail(p.email) : '') + (p.phone ? '<br>' + tel(p.phone) : '') + '</li>';
    }).join('') +
      (c.some(function (p) { return p.email || p.phone; }) ? '' : '<li><span class="hint">Buyer contact</span>The notice names who to contact; it is not in the data feed. ' + (noticeUrl ? '<a href="' + esc(noticeUrl) + '" target="_blank" rel="noopener">Open the notice</a>' : '') + '</li>') + '</ul>';
  }
  function personRow(p) {
    var reach = [p.email ? mail(p.email) : '', p.phone ? tel(p.phone) : '', srcLink(p) ? 'Read at ' + srcLink(p) : ''].filter(Boolean).join(' · ');
    return '<li><div class="cname"><b>' + esc(p.name) + '</b>' + (p.since ? '<span class="chip since">since ' + esc(fmtDate(p.since) || p.since) + '</span>' : '') + '</div>' +
      '<div class="ktitle">' + esc(p.title) + '</div>' + (p.note ? '<p>' + esc(p.note) + '</p>' : '') + (reach ? '<p class="kreach">' + reach + '</p>' : '') + '</li>';
  }
  function newsRow(n) {
    var when = /^\d{4}-\d{2}-\d{2}/.test(n.date || '') ? fmtDay(n.date) : fmtDate(n.date);
    return '<li><div class="khead"><span class="kdate">' + esc(when) + '</span><span class="chip k-' + esc(n.kind) + '">' + esc(NEWS_KIND[n.kind] || 'News') + '</span></div>' +
      '<p>' + esc(n.text) + (srcLink(n) ? ' ' + srcLink(n) : '') + '</p></li>';
  }
  /** x.client: RadarContacts.forItem() result, or null when the contacts file is not here. o: { noticeUrl, agency, clientUnknown, open } */
  function clientBlock(x, o) {
    var c = x.client, name = (c && c.client) || (o.clientUnknown ? '' : o.agency || ''), lead, left = [], right = [];
    if (!c) lead = o.program ? 'The list of client contacts did not load.' : 'The list of client contacts did not load, so only the contact on the notice is shown.';
    else if (c.known) {
      // a client on file can still have nobody for this kind of job (its people are filed by work type or district)
      lead = (c.people ? 'Who to know at <b>' + esc(name) + '</b>: ' + plural(c.people, 'person', 'people') + (c.news.length ? ' and ' + plural(c.news.length, 'news item') : '')
        : 'No person is on file at <b>' + esc(name) + '</b> for this kind of job' + (c.news.length ? ', only ' + plural(c.news.length, 'news item') : '')) + ', read from public pages' +
        (c.checked ? ' and last checked on <b>' + esc(fmtDay(c.checked)) + '</b>' : '') + '. Each line links to the page it was read from.' + (c.stale ? ' That check is a while ago and people move: confirm before you call.' : '');
    } else if (o.clientUnknown || !name) lead = '<b>BidNet does not name the client, so there is nobody to look up yet.</b> The notice itself names the buyer.';
    else {
      lead = '<b>Nobody has looked up ' + esc(name) + ' yet.</b> ' + (o.program ? '' : 'Only the contact on the notice is shown. ') + 'Two searches to start from: ' +
        search('"' + name + '" director OR "chief engineer" OR "city engineer" OR "executive director"', 'its leadership') + ' and ' + search('"' + name + '" appointed OR named OR hires OR retires director engineer', 'its news') + '.';
    }
    var rule = c && c.rule;
    var caution = o.open ? '<p class="note kopen"><b>This solicitation is open.</b> Many public clients take questions only through the contact on the notice until the contract is awarded, and reaching other staff about it can disqualify a firm. Read the rule in the notice before you call.' +
      (rule ? ' ' + esc(rule.text) + ' <a href="' + esc(rule.url) + '" target="_blank" rel="noopener">' + esc(rule.src || 'Source') + '</a>' : '') + '</p>' : '';
    var own = c && c.item;
    if (own && ((own.people && own.people.length) || own.note)) left.push('<h5>About this job</h5>' + (own.note ? '<p class="knote">' + esc(own.note) + (srcLink(own) ? ' <span class="hint">Read at ' + srcLink(own) + '</span>' : '') + '</p>' : '') + (own.people && own.people.length ? '<ul class="kp">' + own.people.map(personRow).join('') + '</ul>' : ''));
    ((c && c.groups) || []).forEach(function (g) {
      if (!g.people.length && !g.pages.length) return;
      left.push('<h5>' + esc(g.name) + '</h5>' + (g.people.length ? '<ul class="kp">' + g.people.map(personRow).join('') + '</ul>' : '') +
        (g.pages.length ? '<p class="hint kpages">Check it yourself: ' + g.pages.map(function (p) { return '<a href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.label) + '</a>'; }).join(' · ') + '</p>' : ''));
    });
    if (!o.program) right.push('<h5>On the notice</h5>' + noticeContacts(x, o.noticeUrl));   // a program has no notice yet
    var news = (c && c.news) || [];
    if (news.length) right.push('<h5>News and appointments</h5><ul class="knews">' + news.slice(0, 4).map(newsRow).join('') + '</ul>' +
      (news.length > 4 ? '<details class="imore"><summary>All ' + news.length + ' news items</summary><ul class="knews">' + news.slice(4).map(newsRow).join('') + '</ul></details>' : ''));
    else if (c && c.known) right.push('<h5>News and appointments</h5><p class="hint">Nothing recorded for this client yet.</p>');
    return '<div class="kclient"><h3>Client key contacts</h3><p class="ibasis">' + lead + '</p>' + caution +
      '<div class="kgrid' + (left.length && right.length ? '' : ' one') + '">' + (left.length ? '<div class="kcol">' + left.join('') + '</div>' : '') + (right.length ? '<div class="kcol">' + right.join('') + '</div>' : '') + '</div></div>';
  }

  // the three calls the evidence points to first: two subs (one HUB/DBE when there is one) and one prime
  function startHere(x) {
    var where = x.scope && x.scope.proxy ? ' at TxDOT' : ' here';
    var subs = x.subs.filter(function (s) { return !s.alsoPrime; }), picks = [];
    if (subs[0]) picks.push(['If you lead', subs[0], 'on ' + plural(subs[0].teams, 'winning team') + where]);
    var hub = subs.filter(function (s) { return (s.hub || s.dbe) && s !== subs[0]; })[0] || subs[1];
    if (hub) picks.push(['If you lead', hub, (hub.hub || hub.dbe ? 'certified ' + [hub.hub ? 'HUB' : '', hub.dbe ? 'DBE' : ''].filter(Boolean).join('/') + ', ' : '') + 'on ' + plural(hub.teams, 'winning team')]);
    var p = x.primes[0]; if (p) picks.push(['If you join', p, 'won ' + plural(p.won, 'time') + where + ', with ' + plural(p.subsUsed, 'different sub')]);
    if (!picks.length) return '';
    return '<div class="istart"><b>Start here</b><ol>' + picks.map(function (k) { return '<li><span class="hint">' + k[0] + '</span><b>' + esc(short(k[1].firm)) + '</b> ' + esc(k[2]) + '. ' + lookup(k[1].firm) + '</li>'; }).join('') + '</ol>' +
      (x.n < 3 ? '<p class="hint">Few results behind this. Check before relying on it.</p>' : '') + '</div>';
  }

  function money(v) { return v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v); }
  var KIND = { award: 'Awarded', selected: 'Selected to negotiate', amendment: 'Amendment', renewal: 'Renewal', task: 'Task order', short: 'Short list' };
  // an item read from an agenda, its outcome not read: what was put before the board, not what was decided
  var OPEN_KIND = { award: 'award', selected: 'selection', amendment: 'amendment', renewal: 'renewal', task: 'task order', short: 'short list' };

  /** A source the last refresh could not read (source.stale): say so next to its records, with the day of the last good read
      (source.readAt) and whether the site refused the reader (source.blocked) or just did not answer. Empty when it was read.
      A client that posts its meetings in a second place (source.other, read while the usual site is closed or has gone quiet):
      say that the newer records come from there, since when, and how many. */
  function frozenNote(src) {
    if (!src) return '';
    var day = fmtDay(src.readAt), o = src.other;
    if (o && !o.stale && (src.stale || o.awards)) {
      // o.why: the client's own reason (Fort Worth left the records site), which holds whether or not that site answers
      var why = o.why ? esc(o.why) : src.stale ? (src.blocked ? 'The site that usually holds these records has refused automated reading' : 'The site that usually holds these records has not answered') + (day ? ' since ' + esc(day) : '') + '.'
        : 'The site that usually holds these records has nothing newer.';
      var link = '<a href="' + esc(o.page || '#') + '" target="_blank" rel="noopener">' + esc(o.name) + '</a>';
      return '<p class="note ifrozen iother"><b>' + (o.awards ? 'Newer records come from a second source.' : 'A second source was checked: nothing newer there yet.') + '</b> ' + why + ' ' +
        (o.awards ? 'The ' + plural(o.awards, 'record') + ' since ' + esc(fmtDay(o.from)) + ' ' + (o.awards === 1 ? 'is' : 'are') + ' read from ' + link + '.'
          : 'BonRadar also reads ' + link + (fmtDay(o.readAt) ? ', last on ' + esc(fmtDay(o.readAt)) : '') + '.') + (o.lag ? ' ' + esc(o.lag) : '') + '</p>';
    }
    if (!src.stale) return '';
    return '<p class="note ifrozen"><b>Not updated' + (day ? ' since ' + esc(day) : ' at the last refresh') + '.</b> ' +
      (src.blocked ? 'The site that holds these records is refusing automated reading for now' : 'The site that holds these records did not answer at the last refresh') +
      ', so newer records are missing here.' + (o && o.stale ? ' The client\'s other public source (' + esc(o.name) + ') did not answer either.' : '') +
      (src.page ? ' <a href="' + esc(src.page) + '" target="_blank" rel="noopener">See the newest at the source</a>.' : '') + '</p>';
  }
  // the client's own award records: who wins there, and the latest items with links
  function localBlock(L) {
    var span = L.from && L.to ? fmtDate(L.from) + ' to ' + fmtDate(L.to) : '', unit = L.unit || ((L.court ? L.court + ' ' : '') + 'approval');
    var srcName = (L.source && L.source.name) || L.court || L.client;
    var frozen = frozenNote(L.source), usualOff = !!(L.source && L.source.stale), second = L.source && L.source.other && !L.source.other.stale ? L.source.other : null;
    var readHow = usualOff ? (fmtDay(L.source.readAt) ? 'last read ' + fmtDay(L.source.readAt) : 'not read at the last refresh') : 'read weekly';
    if (second && (usualOff || second.awards)) readHow += ', and ' + second.name + ', read weekly';
    var anyOpen = L.recent && L.recent.some(function (a) { return a.open; });
    if (!L.n) return '<h4>Who wins at ' + esc(L.client) + '</h4><p class="ibasis">' + esc(srcName) + (frozen ? ' (' + esc(readHow) + ')' : ' is read every week, and it') + ' holds no engineering-type ' + esc(unit) + ' for ' + esc(L.client) + ' yet.</p>' + frozen;
    var top = L.winners.slice(0, 8), max = Math.max.apply(null, top.map(function (w) { return w.awards + w.amend; }).concat([1]));
    var lists = L.fieldN || 0, amend = L.n - L.newAwards - (L.shortLists || 0);
    var cells = ['<div><b>' + L.newAwards + '</b><span>new awards or selections</span></div>'];
    if (amend > 0) cells.push('<div><b>' + amend + '</b><span>amendments and renewals</span></div>');
    cells.push('<div><b>' + L.winners.length + '</b><span>different winning firms</span></div>');
    if (L.offers) cells.push('<div><b>' + L.offers.typical + '</b><span>firms typically submitted (' + plural(L.offers.n, 'record states', 'records state') + ' it)</span></div>');
    else if (lists) cells.push('<div><b>' + lists + '</b><span>' + (lists === 1 ? 'record lists' : 'records list') + ' the firms that competed</span></div>');
    var field = (L.field || []).slice(0, 10);
    return '<h4>Who wins at ' + esc(L.client) + '</h4>' +
      '<p class="ibasis">From <b>' + plural(L.n, esc(unit)) + '</b>' + (L.scope.length ? ' for <b>' + esc(L.scope.join(', ')) + '</b>' : ' for engineering-type work') + (span ? ', ' + esc(span) : '') + '.' +
      (L.wide ? ' Too few matched this kind of work, so this is all of the client\'s engineering ' + esc(unit) + 's.' : '') +
      (lists ? ' ' + (lists === L.n ? (lists === 1 ? 'It also lists' : 'They also list') : lists === 1 ? 'One of them also lists' : lists + ' of them also list') + ' the firms that competed.' : ' These records name the winner only.') + '</p>' + frozen +
      '<div class="istats' + (cells.length === 4 ? ' four' : cells.length === 2 ? ' two' : '') + '">' + cells.join('') + '</div>' +
      (top.length ? '<ol class="clist">' + top.map(function (w) {
        return '<li class="crow"><div class="cname"><b>' + esc(short(w.firm)) + '</b>' + (w.txdot ? '<span class="chip" title="Times this firm was selected as prime in TxDOT results since FY2022">TxDOT prime ' + w.txdot + '</span>' : '') + '</div>' +
          '<div class="cbar"><i style="width:' + Math.round((w.awards + w.amend) / max * 100) + '%"></i><b style="width:' + Math.round(w.awards / max * 100) + '%"></b></div>' +
          '<div class="cnum">' + (w.awards ? '<b>' + plural(w.awards, 'award') + '</b>' + (w.amend ? ' + ' + w.amend + ' amend.' : '') : plural(w.amend, 'amendment')) + (w.total ? '<br>' + money(w.total) + ' stated' : '') + '</div></li>';
      }).join('') + '</ol>' +
      '<p class="hint">Dark bar: new awards or selections.' + (amend > 0 ? ' Light: amendments and renewals of existing contracts.' : '') + ' Dollar figures are the amounts stated on single-firm items.</p>' : '') +
      (L.winners.length > 8 ? '<details class="imore"><summary>All ' + L.winners.length + ' firms in these records</summary><ul class="docs">' + L.winners.slice(8).map(function (w) { return '<li><b>' + esc(short(w.firm)) + '</b> <span class="hint">' + (w.awards ? plural(w.awards, 'award') : plural(w.amend, 'amendment')) + '</span></li>'; }).join('') + '</ul></details>' : '') +
      (field.length ? '<h4 class="isub">Who competes at ' + esc(L.client) + '</h4>' +
        '<p class="ibasis">From the ' + plural(lists, 'record') + ' that ' + (lists === 1 ? 'lists' : 'list') + ' every firm considered: the proposers by rank, or the short list the selection was made from.</p>' +
        '<ul class="docs">' + field.map(function (f) { return '<li><b>' + esc(short(f.firm)) + '</b> <span class="hint">competed ' + (f.times === 1 ? 'once' : f.times + ' times') + (f.won ? ', won ' + f.won : '') + '</span></li>'; }).join('') + '</ul>' +
        (L.field.length > 10 ? '<details class="imore"><summary>All ' + L.field.length + ' firms that competed</summary><ul class="docs">' + L.field.slice(10).map(function (f) { return '<li><b>' + esc(short(f.firm)) + '</b> <span class="hint">' + (f.times === 1 ? 'once' : f.times + ' times') + (f.won ? ', won ' + f.won : '') + '</span></li>'; }).join('') + '</ul></details>' : '') : '') +
      '<details class="imore"><summary>Latest ' + plural(L.recent.length, 'record') + '</summary><ul class="docs">' + L.recent.map(function (a) {
        var who = a.firms.length ? '<b>' + esc(a.firms.map(short).join(', ')) + '</b>' : '';
        var others = a.also && a.also.length ? ' <span class="hint">' + (a.firms.length ? 'also competed: ' : 'short-listed: ') + esc(a.also.map(short).join(', ')) + '</span>' : '';
        return '<li><a href="' + esc(a.url) + '" target="_blank" rel="noopener">' + esc(fmtDate(a.date)) + ' · ' + esc(a.open ? 'On the agenda (' + (OPEN_KIND[a.kind] || a.kind) + ')' : KIND[a.kind] || a.kind) + '</a> ' + who + (a.amount ? ' <span class="hint">' + money(a.amount) + '</span>' : '') + (a.offers ? ' <span class="hint">' + plural(a.offers, 'firm') + ' submitted</span>' : '') + others + '<br><span class="hint">' + esc(String(a.title).slice(0, 180)) + '</span></li>';
      }).join('') + '</ul><p class="hint">Source: ' + esc(srcName) + ', ' + esc(readHow) + (L.court ? ' (approved items and consent-agenda items)' : '') + '. Firm names as written in each record.' +
        (anyOpen ? ' "On the agenda" marks an item read from the posted agenda of a meeting that was held; its outcome is not published yet, or not where BonRadar can read it.' : '') + '</p></details>';
  }

  /** One line for the folded Intel room: what the evidence is, before you open it. */
  function summary(x) {
    var bits = [];
    if (!x) return '';
    if (x.local && x.local.n) bits.push(plural(x.local.winners.length, 'firm') + ' with awards at ' + x.local.client + (x.local.offers ? ', about ' + x.local.offers.typical + ' submit' : ''));
    if (x.kind === 'txdot') bits.push((x.scope && x.scope.proxy ? 'similar TxDOT work: ' : '') + 'about ' + plural(x.typical, 'firm') + ' submit, ' + x.typicalWon + ' selected');
    else if (!(x.local && x.local.n) && x.awards && x.awards.firms.length) bits.push(plural(x.awards.firms.length, 'past winner') + ' at ' + x.awards.scope);
    var who = x.client && x.client.people ? plural(x.client.people, 'key contact') + (bits.length ? '' : ' at ' + x.client.client) : '';
    if (who) bits.push(who);
    return bits.join(' · ') || 'No selection or award records for this client yet';
  }

  /** x: RadarIntel.forItem() result. o: { noticeUrl, agency, clientUnknown, open } (open: the solicitation is taking responses now).
      o.program: x is RadarIntel.forClient() for a capital program, which has no notice and no race yet. */
  function html(x, o) {
    o = o || {};
    var s = x.scope || {}, parts = [];
    var head = '<div class="ihead"><span class="eyebrow">Intel room</span></div>' + clientBlock(x, o) +
      '<h3 class="irace">' + (o.program ? 'Who this client has hired' : x.kind === 'txdot' || (x.local && x.local.n) ? 'Who is in this race' : 'What the award records know') + '</h3>';
    if (x.local) parts.push(localBlock(x.local));
    if (x.local && x.kind === 'txdot') parts.push('<h4 class="isub">Teaming evidence from TxDOT</h4>');
    if (x.kind === 'txdot') {
      var span = x.from && x.to ? (x.from === x.to ? 'FY' + x.from : 'FY' + x.from + ' to FY' + x.to) : '';
      parts.push('<p class="ibasis">' + (s.proxy
        ? (x.local ? esc(x.local.client) + '\'s records do not say who else submitted or who subbed. TxDOT\'s do. Below is who goes after' : (o.clientUnknown ? '<b>BidNet does not name the client, so there is no award history to match.</b> Below is who goes after' : '<b>No award records for ' + esc(o.agency || s.client) + ' in the data yet.</b> Below is who goes after'))+ ' <b>' + esc(s.label) + '</b> work at TxDOT (' + plural(x.n, 'selection result') + ', ' + span + '). Firms that chase it there are likely to chase it here too, but this is TxDOT evidence, not this client\'s.'
        : 'Based on <b>' + plural(x.n, 'TxDOT selection result') + '</b> for <b>' + esc(s.label) + '</b>, ' + span + '.' + (s.widened ? ' Fewer than 3 results matched more closely, so the scope is wider.' : '') + (x.n < 3 ? ' That is thin evidence: treat it as a lead, not a pattern.' : '')) + '</p>');
      parts.push('<div class="istats"><div><b>' + x.typical + '</b><span>firms typically submit</span></div><div><b>' + x.typicalWon + '</b><span>typically selected</span></div><div><b>' + x.firmCount + '</b><span>different firms tried</span></div></div>');
      parts.push(fieldChart(x));
      parts.push(startHere(x));
      if (x.you) parts.push('<p class="iyou">' + (x.you.inData ? (x.you.notHere ? '<b>' + esc(short(x.you.firm)) + '</b> appears in TxDOT results, but not on these.' : '<b>' + (s.proxy ? 'Your firm in this TxDOT work' : 'Your firm here') + ':</b> tried ' + x.you.tries + ', won ' + x.you.won + (x.you.asSub ? ', on ' + plural(x.you.asSub, 'winning team') + ' as a sub' : '') + '.') : '<b>' + esc(x.you.firm) + '</b> (your firm in Settings) is not in any TxDOT selection result since FY2022.') + '</p>');
      parts.push('<h4>Likely competitors</h4><p class="hint">Firms that submitted on these procurements, most wins first.</p>' + competitors(x, x.you));
      parts.push('<h4>Teaming partners</h4>' + partners(x) + '<p class="hint">Each firm has a <b>Find contact</b> link: a web search for its Texas office. No partner contact is stored here.</p>');
    } else if (x.local && x.local.n) {
      // the client's own records are shown above; they name winners only, and nothing else is filled in
      parts.push('<p class="ibasis">' + (x.note ? esc(x.note) + ' ' : '') + (x.local.fieldN ? 'These records do not list subconsultants, so no teaming partners are suggested.' : 'These records do not list the other firms that submitted or the subconsultants, so no teaming partners are suggested. After the award, ask the client for the list of firms that responded.') + '</p>');
    } else if (x.awards && x.awards.firms.length) {
      parts.push('<p class="ibasis">' + (x.note ? esc(x.note) + ' ' : '') + 'The data has past federal awards at <b>' + esc(x.awards.scope) + '</b> (' + plural(x.awards.awards, 'award') + '), but no list of who submitted. The winners below are the firms to expect; nothing else is filled in.</p>');
    } else {
      parts.push('<p class="ibasis">' + (x.note ? esc(x.note) + ' ' : '') + (x.local ? '' : 'No selection or award records for <b>' + esc(o.clientUnknown ? 'this client' : (o.agency || s.client || 'this client')) + '</b> in the data. ') + 'Nothing is filled in. Once the client posts a shortlist or award, ask for the list of firms that responded: that is the best market research for the next one.</p>');
    }
    if (!(x.local && x.local.n) && x.awards && x.awards.firms.length) {
      parts.push('<h4>Past awardees at ' + esc(x.awards.scope) + '</h4><ul class="plist">' + x.awards.firms.map(function (f) { return '<li><div class="cname"><b>' + esc(short(f.firm)) + '</b></div><p>' + plural(f.wins, 'award') + ' in the federal records here. ' + lookup(f.firm) + '</p></li>'; }).join('') + '</ul>');
    }
    if (x.kind === 'txdot') parts.push('<details class="imore"><summary>The ' + plural(x.n, 'document') + ' behind these numbers</summary><ul class="docs">' + x.field.slice().reverse().map(function (f) {
      return '<li><a href="' + esc(f.url || '#') + '" target="_blank" rel="noopener">' + esc(f.id) + '</a> <span class="hint">' + esc(fmtDate(f.when)) + ' · ' + f.n + ' firms · ' + f.won + ' selected</span></li>';
    }).join('') + '</ul><p class="hint">Source: TxDOT "Consultants selected for negotiations", read weekly. Names are as printed; HUB/DBE marks are as printed on each result.</p></details>');
    return '<section class="intel" aria-label="Intel room">' + head + parts.join('') + '</section>';
  }

  return { html: html, summary: summary, short: short };
});
