/* Intel room markup for the detail sheet (browser global RadarIntelUI; Node module for tests).
   Takes RadarIntel.forItem() output and draws it: field size, likely competitors, teaming partners, who to reach,
   and the documents behind every number. Plain HTML + CSS bars; no chart library. */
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

  function contacts(x, noticeUrl) {
    var c = x.contacts || [];
    return '<ul class="who">' + c.map(function (p) {
      return '<li><span class="hint">' + esc(p.role) + '</span><b>' + esc(p.name || '') + '</b>' + (p.title ? ' <span class="hint">' + esc(p.title) + '</span>' : '') +
        (p.email ? '<br><a href="mailto:' + esc(p.email) + '">' + esc(p.email) + '</a>' : '') + (p.phone ? '<br><a href="tel:' + esc(String(p.phone).replace(/[^\d+]/g, '')) + '">' + esc(p.phone) + '</a>' : '') + '</li>';
    }).join('') +
      (c.some(function (p) { return p.email || p.phone; }) ? '' : '<li><span class="hint">Buyer contact</span>The notice names who to contact; it is not in the data feed. ' + (noticeUrl ? '<a href="' + esc(noticeUrl) + '" target="_blank" rel="noopener">Open the notice</a>' : '') + '</li>') +
      (x.kind === 'txdot' ? '<li><span class="hint">Partner firms</span>Each firm above has a <b>Find contact</b> link: a web search for its Texas office. No partner contact is stored here.</li>' : '') + '</ul>';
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

  /** A source the last refresh could not read (source.stale): say so next to its records, with the day of the last good read
      (source.readAt) and whether the site refused the reader (source.blocked) or just did not answer. Empty when it was read. */
  function frozenNote(src) {
    if (!src || !src.stale) return '';
    var day = fmtDay(src.readAt);
    return '<p class="note ifrozen"><b>Not updated' + (day ? ' since ' + esc(day) : ' at the last refresh') + '.</b> ' +
      (src.blocked ? 'The site that holds these records is refusing automated reading for now' : 'The site that holds these records did not answer at the last refresh') +
      ', so newer records are missing here.' + (src.page ? ' <a href="' + esc(src.page) + '" target="_blank" rel="noopener">See the newest at the source</a>.' : '') + '</p>';
  }
  // the client's own award records: who wins there, and the latest items with links
  function localBlock(L) {
    var span = L.from && L.to ? fmtDate(L.from) + ' to ' + fmtDate(L.to) : '', unit = L.unit || ((L.court ? L.court + ' ' : '') + 'approval');
    var srcName = (L.source && L.source.name) || L.court || L.client;
    var frozen = frozenNote(L.source), readHow = frozen ? (fmtDay(L.source.readAt) ? 'last read ' + fmtDay(L.source.readAt) : 'not read at the last refresh') : 'read weekly';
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
        return '<li><a href="' + esc(a.url) + '" target="_blank" rel="noopener">' + esc(fmtDate(a.date)) + ' · ' + esc(KIND[a.kind] || a.kind) + '</a> ' + who + (a.amount ? ' <span class="hint">' + money(a.amount) + '</span>' : '') + (a.offers ? ' <span class="hint">' + plural(a.offers, 'firm') + ' submitted</span>' : '') + others + '<br><span class="hint">' + esc(String(a.title).slice(0, 180)) + '</span></li>';
      }).join('') + '</ul><p class="hint">Source: ' + esc(srcName) + ', ' + esc(readHow) + (L.court ? ' (approved items and consent-agenda items)' : '') + '. Firm names as written in each record.</p></details>';
  }

  /** One line for the folded Intel room: what the evidence is, before you open it. */
  function summary(x) {
    var bits = [];
    if (!x) return '';
    if (x.local && x.local.n) bits.push(plural(x.local.winners.length, 'firm') + ' with awards at ' + x.local.client + (x.local.offers ? ', about ' + x.local.offers.typical + ' submit' : ''));
    if (x.kind === 'txdot') bits.push((x.scope && x.scope.proxy ? 'similar TxDOT work: ' : '') + 'about ' + plural(x.typical, 'firm') + ' submit, ' + x.typicalWon + ' selected');
    else if (!(x.local && x.local.n) && x.awards && x.awards.firms.length) bits.push(plural(x.awards.firms.length, 'past winner') + ' at ' + x.awards.scope);
    return bits.join(' · ') || 'No selection or award records for this client yet';
  }

  /** x: RadarIntel.forItem() result. o: { noticeUrl, agency, clientUnknown } */
  function html(x, o) {
    o = o || {};
    var s = x.scope || {}, parts = [];
    var head = '<div class="ihead"><span class="eyebrow">Intel room</span><h3>' + (x.kind === 'txdot' || (x.local && x.local.n) ? 'Who is in this race' : 'What the data knows') + '</h3></div>';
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
      parts.push('<h4>Teaming partners</h4>' + partners(x));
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
    parts.push('<h4>Who to reach</h4>' + contacts(x, o.noticeUrl));
    if (x.kind === 'txdot') parts.push('<details class="imore"><summary>The ' + plural(x.n, 'document') + ' behind these numbers</summary><ul class="docs">' + x.field.slice().reverse().map(function (f) {
      return '<li><a href="' + esc(f.url || '#') + '" target="_blank" rel="noopener">' + esc(f.id) + '</a> <span class="hint">' + esc(fmtDate(f.when)) + ' · ' + f.n + ' firms · ' + f.won + ' selected</span></li>';
    }).join('') + '</ul><p class="hint">Source: TxDOT "Consultants selected for negotiations", read weekly. Names are as printed; HUB/DBE marks are as printed on each result.</p></details>');
    return '<section class="intel" aria-label="Intel room">' + head + parts.join('') + '</section>';
  }

  return { html: html, summary: summary, short: short };
});
