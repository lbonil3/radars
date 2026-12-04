/* Parse TxDOT PEPS "Selection Results" documents (text from pdftotext -layout, or docx XML text) into records.
   A selection result names every responsive firm, the selected teams in rank order with their subproviders,
   and HUB / DBE marks where the document gives them. Nothing is inferred here: fields the document omits stay null. */
'use strict';

function num(s) { var m = /\$?\s*([\d,]+(?:\.\d+)?)/.exec(s || ''); return m ? +m[1].replace(/,/g, '') : null; }
function mdy(s) { var m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s || ''); if (!m) return null; var y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return y + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2); }
function field(t, re) { var m = re.exec(t); return m ? m[1].trim() : null; }
// "NAME   HUB   DBE   12" -> { n, hub, dbe, rank }
function firm(s) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  var rank = null, m = /\s(\d{1,3})$/.exec(s); if (m) { rank = +m[1]; s = s.slice(0, m.index).trim(); }
  var hub = false, dbe = false;
  for (;;) {
    var k = /\s(HUB|DBE)$/.exec(s); if (!k) break;
    if (k[1] === 'HUB') hub = true; else dbe = true; s = s.slice(0, k.index).trim();
  }
  if (rank === null && (m = /\s(\d{1,3})$/.exec(s))) { rank = +m[1]; s = s.slice(0, m.index).trim(); }
  s = s.replace(/\s*\((HUB|DBE)(\s*(,|\/)?\s*(HUB|DBE))?\)\s*$/i, function (x) { if (/hub/i.test(x)) hub = true; if (/dbe/i.test(x)) dbe = true; return ''; }).trim();
  return { n: s, hub: hub, dbe: dbe, rank: rank };
}

function parse(text) {
  var t = String(text || '').replace(/\r/g, '');
  var id = (field(t, /RF[PQ] Number:?\s*\n?\s*(\d{3}CT\d+)/i) || field(t, /Selection Results for RFP\s*(\d{3}CT\d+)/i) || field(t, /(\d{3}CT\d{10})/i) || '').toUpperCase();
  var out = {
    id: id || null, cancelled: /has been cancell?ed|Cancellation Notification/i.test(t),
    selected: mdy(field(t, /Selection Date:\s*([\d\/]+)/i)), closed: mdy(field(t, /Solicitation Close Date:\s*([\d\/]+)/i)),
    process: field(t, /Process Type:\s*([^\n]+?)(?:\s{3,}|\n)/i), total: null, totalText: field(t, /Total Value of all Contracts:\s*([^\n]+?)(?:\s{3,}|\n)/i),
    contracts: +(field(t, /Number of Contracts:\s*(\d+)/i) || 0) || null, responsive: +(field(t, /Number of Responsive Firms:\s*(\d+)/i) || 0) || null,
    received: +(field(t, /Number of Responses Received:\s*(\d+)/i) || 0) || null, teams: [], others: []
  };
  if (out.totalText && /\$/.test(out.totalText)) out.total = num(out.totalText);
  if (out.process) out.process = out.process.replace(/\s{2,}.*$/, '');
  var lines = t.split('\n').map(function (l) {
    return l.replace(/\t/g, ' ').replace(/^[•·\-\u2022]\s*/, '').replace(/^\d{6,}[\d-]*(?=[A-Z(])/, '').trim();
  }).filter(function (l) { return l && !/Page \d+ of \d+|^Selection Results\b|^https?:/i.test(l) && !/^\d*\s*Rank\s*Name$/i.test(l); });
  var team = null, mode = '', pendingRank = null;
  function addOther(f, short) { if (f.n && !/^(rank|name)$/i.test(f.n)) out.others.push({ n: f.n, hub: f.hub, dbe: f.dbe, rank: f.rank, short: short }); }
  lines.forEach(function (l) {
    var m;
    if (/^Selected Firm Information/i.test(l) || /^Contract( Nbr| Number)?:|^Contract\s+\d{10,}/i.test(l)) { mode = 'team'; if (/^Contract/i.test(l)) team = null; return; }
    if (/^Revised\b|^Number of |^Legacy\b/i.test(l)) return;
    if (/^Short Listed Firms/i.test(l)) { mode = 'short'; team = null; return; }
    if (/^Responsive Firms/i.test(l)) { mode = 'resp'; team = null; return; }
    if (/^(Rank|Name)$/i.test(l)) return;
    if ((m = /^(?:Prime(?: Firm Name)?|Firm Name):\s*(.+)$/i.exec(l))) { mode = 'team'; m[2] = m[1];
      var p = firm(m[2]); team = { rank: p.rank || out.teams.length + 1, prime: { n: p.n, hub: p.hub, dbe: p.dbe }, subs: [] }; out.teams.push(team); return;
    }
    if (/^Subproviders?:?$/i.test(l) || /^Rank$|^Name$/i.test(l)) return;
    if ((m = /^Sub:\s*(.+)$/i.exec(l)) && team) { var s = firm(m[1]); team.subs.push({ n: s.n, hub: s.hub, dbe: s.dbe }); return; }
    if (mode === 'team' && team && !/:/.test(l.slice(0, 25)) && !/^Rank\b/i.test(l)) { var s2 = firm(l); if (s2.n) team.subs.push({ n: s2.n, hub: s2.hub, dbe: s2.dbe }); return; }
    if (mode === 'short' || mode === 'resp') {
      if ((m = /^Prime\s+(.+)$/i.exec(l))) { addOther(firm(m[1]), mode === 'short'); return; }
      if (/^\d{1,3}$/.test(l)) { pendingRank = +l; return; }
      if ((m = /^(\d{1,3})\s+(\D.*)$/.exec(l))) { var g = firm(m[2]); g.rank = +m[1]; addOther(g, mode === 'short'); return; }
      var f = firm(l); if (pendingRank && !f.rank) f.rank = pendingRank; pendingRank = null; addOther(f, mode === 'short');
    }
  });
  out.teams.forEach(function (x) { if (!x.rank) x.rank = null; });
  return out;
}

/** Some documents put two firm names on one line. Split a name only into names seen whole elsewhere. */
function splitMerged(recs) {
  var known = {};
  function each(fn) { recs.forEach(function (r) { r.teams.forEach(function (t) { fn(t.subs, true); }); fn(r.others, false); }); }
  recs.forEach(function (r) { r.teams.forEach(function (t) { known[t.prime.n.toUpperCase()] = 1; t.subs.forEach(function (x) { known[x.n.toUpperCase()] = 1; }); }); r.others.forEach(function (x) { known[x.n.toUpperCase()] = 1; }); });
  var SUFFIX = /(,?\s(?:LLC|L\.L\.C\.|INC\.?|INCORPORATED|LLP|L\.L\.P\.|PLLC|LTD\.?|P\.C\.|CO\.|COMPANY|CORPORATION))\s+(?!DBA\b|\(DBA|\(|D\/B\/A)(?=\S)/gi;
  function split(n) {
    if (known[n.toUpperCase()]) return [n];
    var bits = n.replace(SUFFIX, '$1\u0001').split('\u0001').map(function (b) { return b.trim(); });
    // a split is kept only when every piece reads as a whole company name (two words or more, ending in a legal suffix)
    var whole = /\s\S/.test.bind(/\s\S/), END = /(LLC|L\.L\.C\.|INC\.?|INCORPORATED|LLP|PLLC|LTD\.?|P\.C\.|CO\.|COMPANY|CORPORATION)$/i;
    if (bits.length > 1 && bits.every(function (b) { return whole(b) && END.test(b) && !/^(LLC|L\.L\.C|INC|GMBH|DBA)\b/i.test(b); })) return bits.reduce(function (a, b) { return a.concat(split1(b)); }, []);
    return split1(n);
  }
  function split1(n) {
    if (known[n.toUpperCase()]) return [n];
    for (var i = n.indexOf(' '); i > 0; i = n.indexOf(' ', i + 1)) {
      var a = n.slice(0, i), rest = split1(n.slice(i + 1));
      if (known[a.toUpperCase()] && known[rest[0].toUpperCase()]) return [a].concat(rest);
    }
    return [n];
  }
  // count names that appear more than once, so a merged line (seen once) is not itself trusted as known
  var cnt = {}; recs.forEach(function (r) { r.teams.forEach(function (t) { [t.prime].concat(t.subs).forEach(function (x) { cnt[x.n.toUpperCase()] = (cnt[x.n.toUpperCase()] || 0) + 1; }); }); r.others.forEach(function (x) { cnt[x.n.toUpperCase()] = (cnt[x.n.toUpperCase()] || 0) + 1; }); });
  known = {}; Object.keys(cnt).forEach(function (k) { if (cnt[k] > 1) known[k] = 2; });
  each(function (list) {
    for (var i = list.length - 1; i >= 0; i--) {
      var parts = split(list[i].n); if (parts.length < 2) continue;
      var f = list[i]; list.splice.apply(list, [i, 1].concat(parts.map(function (p, j) { return { n: p, hub: false, dbe: false, rank: j ? null : f.rank, short: f.short }; })));
    }
  });
  // pdftotext cuts long names at the column edge: restore a cut name when exactly one longer known name starts with it
  var after = {}; recs.forEach(function (r) { r.teams.forEach(function (t) { [t.prime].concat(t.subs).forEach(function (x) { after[x.n.toUpperCase()] = (after[x.n.toUpperCase()] || 0) + 1; }); }); r.others.forEach(function (x) { after[x.n.toUpperCase()] = (after[x.n.toUpperCase()] || 0) + 1; }); });
  var full = Object.keys(after).filter(function (k) { return after[k] > 1; });
  function restore(x) {
    var U = x.n.toUpperCase(); if (U.length < 25 || after[U] > 1 || /(LLC|INC\.?|LLP|PLLC|LTD\.?|CORPORATION|COMPANY)$/.test(U)) return;
    var c = full.filter(function (k) { return k.length > U.length && k.indexOf(U) === 0; });
    if (c.length === 1) x.n = c[0];
  }
  recs.forEach(function (r) { r.teams.forEach(function (t) { restore(t.prime); t.subs.forEach(restore); }); r.others.forEach(restore); });
  return recs;
}

module.exports = { parse: parse, splitMerged: splitMerged, firm: firm, mdy: mdy };
