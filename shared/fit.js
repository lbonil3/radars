/* Fit score: how well a record matches "my firm" (browser global RadarFit; Node module for tests and the digest).
   0 to 100, with plain-language reasons. It ranks; it never hides a record, and it never changes a stated amount.
   The profile is editable in each app (My firm, saved on this device); DEFAULT_PROFILE is used until then and by the
   weekly digest. */
(function (root) {
  'use strict';
  var WORK = {
    drainage: { label: 'drainage / H&H', re: /\b(drain\w*|storm ?water|storm ?sewer|flood\w*|detention|retention pond|channel\w*|culvert\w*|hydraul\w*|hydrolog\w*|h&h|watershed|levee|floodplain|bayou|outfall|erosion)\b/i },
    design: { label: 'design / PS&E', re: /\b(design|ps&e|plans,? specifications|final plans|preliminary engineering|schematic|30%|60%|90%)\b/i },
    water: { label: 'water / wastewater', re: /\b(water|wastewater|sewer|utility|utilities|lift station|treatment plant)\b/i },
    roadway: { label: 'roadway', re: /\b(road\w*|highway|street|corridor|interchange|bridge|intersection|paving|freeway)\b/i },
    engineering: { label: 'engineering services', re: /\b(engineer\w*|a\/e|a-e|architect\w*-engineer\w*|professional services|surveying)\b/i }
  };
  var DEFAULT_PROFILE = {
    work: ['drainage', 'design', 'water'], // what the firm does, most important first
    states: ['TX'],                          // where it works
    agencies: [],                            // favorite clients (exact agency names as shown); empty = no preference
    feeMin: 1000000, feeMax: 50000000,       // the fee range it chases (only used when the source states a fee)
    avoid: ['construction management', 'inspection', 'janitorial', 'software']
  };

  function norm(p) {
    p = p || {};
    var d = DEFAULT_PROFILE, work = Array.isArray(p.work) ? p.work.filter(function (k) { return WORK[k]; }) : [];
    return {
      work: work.length ? work : d.work.slice(),
      states: Array.isArray(p.states) ? p.states.map(function (s) { return String(s).toUpperCase(); }) : d.states.slice(),
      agencies: Array.isArray(p.agencies) ? p.agencies.slice() : d.agencies.slice(),
      feeMin: typeof p.feeMin === 'number' ? p.feeMin : d.feeMin,
      feeMax: typeof p.feeMax === 'number' ? p.feeMax : d.feeMax,
      avoid: Array.isArray(p.avoid) ? p.avoid.filter(Boolean) : d.avoid.slice()
    };
  }

  /** Facts the score needs, from a National Radar record. */
  function nationalFacts(r) {
    var a = r.amt && r.amt.kind !== 'project' ? r.amt.v : null;
    return { text: [r.title, r.desc, r.noticeLabel, (r.sectors || []).join(' ')].filter(Boolean).join(' '), agency: r.agency || '', agencies: [r.agency, r.subagency].filter(Boolean), state: r.state || '', fee: r._ln === 'pse' && r.lens !== 'fee' ? null : a };
  }
  /** Facts from a Texas Opportunity record (all Texas; no stated fees, so fee scores neutral). */
  function texasFacts(r) {
    return { text: [r.title, r.desc, r.work, r.solType, (r.eng || []).join(' '), (r.kw || []).join(' ')].filter(Boolean).join(' '), agency: r.agency || '', agencies: [r.agency].filter(Boolean), state: 'TX', fee: null };
  }

  /** Score 0..100 with reasons. Work up to 50, place up to 25, fee up to 15, client bonus 10; avoid words subtract 30. */
  function score(f, profile) {
    var p = norm(profile), s = 0, why = [];
    // work: the best-ranked matching line of work counts most
    var hit = null;
    p.work.forEach(function (k, i) { if (!hit && WORK[k].re.test(f.text || '')) hit = { k: k, i: i }; });
    if (hit) { var w = Math.max(30, 50 - hit.i * 10); s += w; why.push('Your work: ' + WORK[hit.k].label); }
    else if (WORK.engineering.re.test(f.text || '')) { s += 15; why.push('General engineering services'); }
    // place
    var inState = !p.states.length || p.states.indexOf(String(f.state || '').toUpperCase()) >= 0;
    if (inState) { s += 25; if (p.states.length) why.push('In ' + (f.state || 'your area')); }
    else why.push('Outside your states');
    // fee (only a fee the source states)
    if (typeof f.fee === 'number' && f.fee > 0) {
      if (f.fee >= p.feeMin && f.fee <= p.feeMax) { s += 15; why.push('Fee in your range'); }
      else { why.push(f.fee < p.feeMin ? 'Fee below your range' : 'Fee above your range'); }
    } else s += 7; // unknown fee: neutral
    // favorite client
    var fav = (f.agencies || [f.agency]).some(function (a) { return p.agencies.indexOf(a) >= 0; });
    if (fav) { s += 10; why.push('Favorite client'); }
    // avoid words
    var lower = String(f.text || '').toLowerCase(), bad = p.avoid.filter(function (x) { return lower.indexOf(String(x).toLowerCase()) >= 0; });
    if (bad.length) { s -= 30; why.push('Mentions "' + bad[0] + '"'); }
    s = Math.max(0, Math.min(100, Math.round(s)));
    return { score: s, level: s >= 70 ? 'high' : s >= 45 ? 'mid' : 'low', reasons: why };
  }

  var KEY = 'radars.fit.profile';
  function load(store) { try { var v = store && store.getItem(KEY); return norm(v ? JSON.parse(v) : null); } catch (e) { return norm(null); } }
  function save(store, p) { try { if (store) store.setItem(KEY, JSON.stringify(norm(p))); } catch (e) { /* private mode */ } return norm(p); }

  var api = { WORK: WORK, DEFAULT_PROFILE: DEFAULT_PROFILE, norm: norm, score: score, nationalFacts: nationalFacts, texasFacts: texasFacts, load: load, save: save, KEY: KEY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RadarFit = api;
})(typeof window !== 'undefined' ? window : this);
