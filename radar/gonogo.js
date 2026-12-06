/* Go / no-go check: a one-tap summary of one listing (browser global RadarGoNoGo; Node module for tests).
   It reads only what the listing states, your My firm settings, your past projects and past awards in the snapshot,
   and turns them into a short checklist and a lean (Go / Worth a look / No-go / Track it). It is a checklist, not a
   prediction. The only computed dollar figure is a clearly labeled design-fee range from a stated project cost. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../shared/format.js'));
  else root.RadarGoNoGo = factory(root.RadarFormat);
})(typeof window !== 'undefined' ? window : this, function (F) {
  'use strict';
  // Rough share of construction cost that basic design services usually take (public A/E fee curves run about
  // 4 to 10 percent, lower for big simple jobs, higher for small complex ones). Shown as a range, labeled as an estimate.
  var FEE_PCT = [0.05, 0.10];

  function money(v) { return v >= 1e9 ? '$' + (v / 1e9).toFixed(1) + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e8 ? 0 : 1) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v); }

  /** The fee line: a stated fee, a labeled estimate from a stated project cost, or nothing. */
  function feeOf(r) {
    if (r.fee && r.fee.v > 0) return { kind: 'stated', v: r.fee.v, text: money(r.fee.v) + ' (' + r.fee.label.toLowerCase() + ', as the source states it)' };
    if (r.value && r.value.v > 0 && !/design-build/i.test(r.value.label)) {
      var lo = r.value.v * FEE_PCT[0], hi = r.value.v * FEE_PCT[1];
      return { kind: 'estimate', lo: lo, hi: hi, base: r.value.v,
        text: 'Estimate, not from the source: about ' + money(lo) + ' to ' + money(hi) + ' for design (5 to 10% of the stated ' + money(r.value.v) + ' ' + r.value.label.replace(/\s*\(not a fee\)/i, '').toLowerCase() + '). Check the solicitation or ask the agency.' };
    }
    if (r.value && r.value.v > 0) return { kind: 'none', text: 'Not stated. The ' + money(r.value.v) + ' design-build value includes construction, so no design fee is estimated from it.' };
    return { kind: 'none', text: 'Not stated by the source.' };
  }

  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function top5(list, wins) { return list.slice(0, 5).map(function (f) { return { firm: f.firm, wins: wins(f) }; }); }

  /** Competition, from the Intel room's evidence (o.intel = RadarIntel.forItem()) and past federal awards (o.winners).
      Strongest evidence first: the client's own award records, TxDOT's own selection results, then TxDOT results as a
      comparison for another Texas client (never scored), then federal awards. Returns the row to add and the firms to list. */
  function competition(o) {
    var x = o.intel || null, w = o.winners || null;
    var client = o.clientUnknown ? '' : (o.client || '');
    var L = x && x.local && x.local.n && x.local.winners && x.local.winners.length ? x.local : null;
    var T = x && x.kind === 'txdot' && x.n && x.bidders && x.bidders.length ? x : null;
    var field = T ? plural(T.typical, 'firm') + ' for ' + plural(T.typicalWon, 'contract') : '';
    if (L) {
      var won = L.winners.filter(function (f) { return f.awards > 0; }), na = L.newAwards || 0, lead = won[0];
      var where = L.client + (L.scope && L.scope.length ? ' (' + L.scope.join(', ') + ')' : ''), yr = String(L.from || '').slice(0, 4);
      var comp = { basis: 'local', scope: where, firms: top5(won, function (f) { return f.awards; }) };
      if (!lead || na < 3) return { tone: 'info', pts: 0, comp: lead ? comp : null, text: 'Only ' + plural(na, 'new award') + ' at ' + where + ' in the data: too few to read a pattern.' };
      if (lead.awards / na >= 0.5) return { tone: 'minus', pts: -1, comp: comp, text: lead.firm + ' won ' + lead.awards + ' of ' + na + ' awards at ' + where + (yr ? ' since ' + yr : '') + ': a likely incumbent.' };
      return { tone: 'plus', pts: 1, comp: comp, text: where + ' spread ' + na + ' awards across ' + plural(won.length, 'firm') + (yr ? ' since ' + yr : '') + ', and the top firm won ' + lead.awards + ': an open field.' };
    }
    if (T && !T.scope.proxy) {
      var tc = { basis: 'txdot', scope: 'TxDOT ' + T.scope.label, firms: top5(T.bidders, function (f) { return f.won; }) };
      if (T.n < 3) return { tone: 'info', pts: 0, comp: tc, text: 'Only ' + plural(T.n, 'TxDOT selection result') + ' for ' + T.scope.label + ': thin evidence on who competes.' };
      var odds = T.typical ? T.typicalWon / T.typical : 0, txt = 'TxDOT\'s last ' + T.n + ' selections for ' + T.scope.label + ' typically drew ' + field;
      if (odds >= 1 / 3) return { tone: 'plus', pts: 1, comp: tc, text: txt + ': good odds.' };
      if (odds <= 1 / 8) return { tone: 'minus', pts: -1, comp: tc, text: txt + ': long odds.' };
      return { tone: 'info', pts: 0, comp: tc, text: txt + '.' };
    }
    if (w && w.firms && w.firms.length) {
      var top = w.firms[0], share = w.awards ? top.wins / w.awards : 0, wc = { basis: 'awards', scope: w.scope, firms: w.firms };
      if (w.awards >= 3 && share >= 0.5) return { tone: 'minus', pts: -1, comp: wc, text: top.firm + ' won ' + top.wins + ' of ' + w.awards + ' past awards here: a likely incumbent.' };
      if (w.awards >= 3) return { tone: 'plus', pts: 1, comp: wc, text: 'Past awards here are spread across firms (' + w.awards + ' awards, top firm ' + top.wins + '): an open field.' };
      return { tone: 'info', pts: 0, comp: wc, text: 'Only ' + plural(w.awards, 'past award') + ' here in the data.' };
    }
    var none = o.clientUnknown ? 'BidNet does not name the client, so its award history cannot be checked' : 'No award history for ' + (client || 'this client') + ' in the data';
    if (T) return { tone: 'info', pts: 0, comp: { basis: 'proxy', scope: 'TxDOT ' + T.scope.label, firms: top5(T.bidders, function (f) { return f.won; }) },
      text: none + '. For comparison, TxDOT selections for ' + T.scope.label + ' typically draw ' + field + '. The Intel room lists who.' };
    if (x && x.note) return { tone: 'info', pts: 0, comp: null, text: x.note + ' Competitors are unknown.' };
    return { tone: 'info', pts: 0, comp: null, text: none + ', so competitors are unknown.' };
  }

  /** o: { today, fit: {score, reasons}, profile: {feeMin, feeMax}, winners: forAgency() result or null, related: [projects] or null (null = no list yet),
          intel: RadarIntel.forItem() result or null, core: true/false, typeLabel, client, clientUnknown } */
  function assess(r, o) {
    o = o || {};
    var pts = 0, rows = [], stop = null, track = false;
    var add = function (tone, text, p) { rows.push({ tone: tone, text: text }); pts += p || 0; };

    // stage and timing
    if (r.stage === 'awarded') stop = 'Already awarded' + (r.awardee ? ' to ' + r.awardee : '') + '. Use it to learn who wins here.';
    else if (r.stage === 'closed') stop = 'The response date has passed.';
    else if (r.stage === 'pipeline') { track = true; add('info', 'No solicitation yet: the project is in ' + (r.phase ? r.phase.toLowerCase() : 'planning') + '. A chance to meet the client early.'); }
    else if (r.stage === 'forecast') { track = true; add('plus', 'Forecast: not advertised yet, so there is time to position and team.', 1); }
    if (!stop && r.stage === 'open') {
      var cd = r.due ? F.countdown(r.due, o.today) : null;
      if (!cd) add('info', 'No response date stated. Check the source.');
      else if (cd.days < 0) stop = 'The response date has passed.';
      else if (cd.days <= 4) add('minus', 'Only ' + (cd.days === 0 ? 'today' : cd.days === 1 ? '1 day' : cd.days + ' days') + ' to respond.', -2);
      else if (cd.days <= 10) add('minus', 'Tight: ' + cd.days + ' days to respond.', -1);
      else if (cd.days > 365) add('plus', 'Open all year: no deadline pressure.', 1);
      else add('plus', cd.days + ' days to prepare a response.', 1);
    }

    // fit with My firm
    if (o.fit) {
      if (o.fit.score >= 70) add('plus', 'Strong fit for your firm (' + o.fit.score + '/100): ' + o.fit.reasons.slice(0, 2).join(', ') + '.', 2);
      else if (o.fit.score >= 45) add('plus', 'Partial fit (' + o.fit.score + '/100): ' + o.fit.reasons.slice(0, 2).join(', ') + '.', 1);
      else add('minus', 'Weak fit (' + o.fit.score + '/100): ' + o.fit.reasons.slice(0, 2).join(', ') + '.', -2);
    }

    // kind of work: this radar is set up for core civil work (drainage, water, roads, general engineering)
    if (!o.fit && !stop && o.typeLabel) {
      if (o.core) add('plus', 'Core civil work: ' + o.typeLabel.toLowerCase() + '.', 1);
      else add('info', 'Outside core civil work: ' + o.typeLabel.toLowerCase() + '.');
    }

    // fee
    var fee = feeOf(r), pr = o.profile || {};
    if (fee.kind === 'stated' && pr.feeMin) {
      if (fee.v < pr.feeMin) add('minus', 'Stated fee ' + money(fee.v) + ' is below your usual range.', -1);
      else if (pr.feeMax && fee.v > pr.feeMax) add('info', 'Stated fee ' + money(fee.v) + ' is above your usual range: likely needs a larger team.');
      else add('plus', 'Stated fee ' + money(fee.v) + ' is in your range.', 1);
    } else if (fee.kind === 'estimate') add('info', 'Fee not stated; the estimate below is a rule of thumb only.');
    else add('info', 'Fee not stated.');

    // competition: the same evidence the Intel room shows
    var c = competition(o), comp = c.comp;
    add(c.tone, c.text, c.pts);
    // your own record in that evidence (your firm's name comes from Settings)
    var you = o.intel && o.intel.kind === 'txdot' && !o.intel.scope.proxy ? o.intel.you : null;
    if (you && you.inData && !you.notHere && you.won > 0) add('plus', 'Your firm won ' + you.won + ' of the ' + you.tries + ' it went after in these TxDOT results.', 1);
    else if (you && you.inData && !you.notHere && you.tries > 0) add('info', 'Your firm went after ' + you.tries + ' of these at TxDOT and has not won one yet.');
    var here = o.intel && o.intel.local && o.intel.local.you;
    if (here && here.awards > 0) add('plus', 'Your firm has ' + plural(here.awards, 'award') + ' at ' + o.intel.local.client + ' in these records: they know you.', 1);

    // your past projects
    if (o.related === null || o.related === undefined) add('info', 'Upload your past projects to check experience.');
    else if (o.related.length) add('plus', 'You have ' + o.related.length + ' related past project' + (o.related.length === 1 ? '' : 's') + ' (' + o.related[0].p.name + (o.related[0].why.length ? ': ' + o.related[0].why[0] : '') + ').', o.related[0].why.indexOf('same client') >= 0 ? 2 : 1);
    else add('minus', 'None of your past projects match this scope.', -1);

    var verdict;
    if (stop) verdict = { id: 'nogo', label: 'No-go', line: stop };
    else if (track) verdict = { id: 'track', label: 'Track it', line: pts >= 2 ? 'Good target to position for before it is advertised.' : 'Worth watching; not a priority yet.' };
    else if (pts >= 3) verdict = { id: 'go', label: 'Lean go', line: 'Most signals point the right way.' };
    else if (pts <= -1) verdict = { id: 'nogo', label: 'Lean no-go', line: 'More signals against than for.' };
    else verdict = { id: 'maybe', label: 'Worth a look', line: 'Mixed signals: check the solicitation before deciding.' };

    var scope = [r.why, r.raw && (r.raw.work && r.raw.work !== 'Type not stated' ? r.raw.work : ''), r.phase ? 'Phase: ' + r.phase : ''].filter(Boolean).join(' · ');
    return { verdict: verdict, points: pts, rows: rows, fee: fee, competitors: comp, scope: scope || 'The listing does not describe the scope beyond its title.' };
  }

  /** The decision to store in the notes: Go, No-go, or Undecided. */
  function decisionOf(a) { return a.verdict.id === 'go' ? 'Go' : a.verdict.id === 'nogo' ? 'No-go' : 'Undecided'; }

  return { assess: assess, feeOf: feeOf, decisionOf: decisionOf, FEE_PCT: FEE_PCT };
});
