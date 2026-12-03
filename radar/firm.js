/* Your firm and its past projects, and the proposal starter (browser global RadarFirm; Node module for tests).
   Everything a letter says about the firm comes from what you typed or pasted here. Anything missing is left as a
   [bracketed placeholder] for you to fill in; nothing is made up. Saved on this device (radar.firm). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../shared/fit.js'));
  else root.RadarFirm = factory(root.RadarFit);
})(typeof window !== 'undefined' ? window : this, function (FIT) {
  'use strict';
  var KEY = 'radar.firm';
  var FIELDS = ['name', 'client', 'year', 'work', 'fee', 'desc'];
  var LIMIT = { name: 200, client: 160, year: 10, work: 160, fee: 40, desc: 1200 };
  var FIRM_FIELDS = { firm: 160, office: 160, contact: 120, title: 120, email: 160, phone: 60, intro: 1500 };

  function str(v, n) { return v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, n); }
  function cleanProject(p) {
    var o = {}; p = p && typeof p === 'object' ? p : {};
    FIELDS.forEach(function (k) { o[k] = str(p[k], LIMIT[k]); });
    o.desc = p.desc === undefined || p.desc === null ? '' : String(p.desc).trim().slice(0, LIMIT.desc);
    return o;
  }
  function clean(f) {
    var o = {}; f = f && typeof f === 'object' ? f : {};
    Object.keys(FIRM_FIELDS).forEach(function (k) { o[k] = k === 'intro' ? String(f[k] || '').trim().slice(0, FIRM_FIELDS[k]) : str(f[k], FIRM_FIELDS[k]); });
    o.projects = (Array.isArray(f.projects) ? f.projects : []).map(cleanProject).filter(function (p) { return p.name; }).slice(0, 200);
    return o;
  }
  function load(store) { try { return clean(JSON.parse((store && store.getItem(KEY)) || 'null')); } catch (e) { return clean(null); } }
  function save(store, f) { var c = clean(f); try { if (store) store.setItem(KEY, JSON.stringify(c)); } catch (e) { return null; } return c; }

  // ---- paste from a spreadsheet: tab-separated (Excel / Google Sheets copy) or CSV, with or without a header row
  var HEAD = { name: /^(project|project name|name|title)$/, client: /^(client|owner|agency|customer)$/, year: /^(year|date|completed|completion|end)$/, work: /^(type|work|service|services|discipline|category)$/, fee: /^(fee|our fee|value|contract value|amount)$/, desc: /^(description|scope|summary|notes|details)$/ };
  function splitLine(line, sep) {
    if (sep === '\t') return line.split('\t');
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur); return out;
  }
  /** Rows of pasted text -> projects. Returns { projects, skipped, header }. Without a header the columns are read as
      name, client, year, type of work, fee, description. */
  function parsePaste(text) {
    var lines = String(text || '').replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); });
    if (!lines.length) return { projects: [], skipped: 0, header: false };
    var sep = lines[0].indexOf('\t') >= 0 ? '\t' : ',';
    var first = splitLine(lines[0], sep).map(function (c) { return c.trim().toLowerCase(); }), map = null;
    var hits = first.map(function (c) { for (var k in HEAD) if (HEAD[k].test(c)) return k; return null; });
    if (hits.filter(Boolean).length >= 2) { map = hits; lines = lines.slice(1); }
    var projects = [], skipped = 0;
    lines.forEach(function (l) {
      var cells = splitLine(l, sep), p = {};
      (map || FIELDS).forEach(function (k, i) { if (k && cells[i] !== undefined && !p[k]) p[k] = cells[i]; });
      p = cleanProject(p);
      if (p.name) projects.push(p); else skipped++;
    });
    return { projects: projects, skipped: skipped, header: !!map };
  }

  // ---- which past projects fit a listing: same client, same kind of work, shared words. Counts only what you typed.
  var STOP = /^(the|and|for|of|to|in|on|at|a|an|with|by|services?|project|projects|city|county|department|dept|phase|rfq|rfp|ifb|no|from|or|as|is|be|this|that|request|qualifications?|proposals?|professional)$/;
  function words(s) { var o = {}; String(s || '').toLowerCase().replace(/[^a-z0-9&]+/g, ' ').split(' ').forEach(function (w) { if (w.length > 2 && !STOP.test(w)) o[w] = 1; }); return o; }
  function workKinds(s) { return Object.keys(FIT.WORK).filter(function (k) { return k !== 'engineering' && FIT.WORK[k].re.test(String(s || '')); }); }
  function relevant(rec, projects, n) {
    var rt = [rec.title, rec.why, rec.raw && (rec.raw.desc || rec.raw.work)].filter(Boolean).join(' ');
    var rw = words(rt), rk = workKinds(rt), ag = String(rec.agency || '').toLowerCase();
    return (projects || []).map(function (p) {
      var pt = [p.name, p.work, p.desc].join(' '), why = [], s = 0;
      var cl = String(p.client || '').toLowerCase();
      if (cl && ag && (cl === ag || ag.indexOf(cl) >= 0 || cl.indexOf(ag) >= 0)) { s += 5; why.push('same client'); }
      var kinds = workKinds(pt).filter(function (k) { return rk.indexOf(k) >= 0; });
      if (kinds.length) { s += 3 * kinds.length; why.push(kinds.map(function (k) { return FIT.WORK[k].label; }).join(', ')); }
      var pw = words(pt), shared = Object.keys(pw).filter(function (w) { return rw[w]; });
      if (shared.length) { s += Math.min(4, shared.length); why.push('shares “' + shared.slice(0, 3).join('”, “') + '”'); }
      return { p: p, score: s, why: why };
    }).filter(function (x) { return x.score > 0; }).sort(function (a, b) { return b.score - a.score || String(b.p.year).localeCompare(String(a.p.year)); }).slice(0, n || 3);
  }

  // ---- the letter
  function longDate(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); if (!m) return '[Date]'; return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); }
  function or(v, ph) { return v ? v : '[' + ph + ']'; }
  function solNumber(rec) {
    var raw = rec.raw || {};
    if (raw.solNum) return raw.solNum;
    var ex = (raw.extra || []).filter(function (x) { return /solicitation (number|no)/i.test(x[0]) && x[1] && !/not listed/i.test(x[1]); })[0];
    return ex ? ex[1] : '';
  }
  /** A first-pass statement of qualifications cover letter. Returns { text, used, placeholders }. */
  function draftLetter(rec, firm, today) {
    firm = clean(firm);
    var rel = relevant(rec, firm.projects, 3), sol = solNumber(rec);
    var kinds = workKinds([rec.title, rec.why].join(' ')).map(function (k) { return FIT.WORK[k].label; });
    var L = [];
    L.push(longDate(today), '');
    L.push('Selection Committee', rec.agency || '[Agency]'); if (rec.sub) L.push(rec.sub); L.push('[Agency mailing address]', '');
    L.push('Re: ' + rec.title + (sol ? ' (Solicitation ' + sol + ')' : ''), '');
    L.push('Dear Selection Committee:', '');
    L.push(or(firm.firm, 'Firm name') + ' is pleased to submit our qualifications for ' + rec.title + '. ' +
      (firm.intro ? firm.intro : '[One or two sentences on who the firm is: size, offices, licensed disciplines.]'));
    L.push('');
    L.push('Understanding of the work. ' + (kinds.length ? 'We read this as ' + kinds.join(' and ') + ' work' : 'We read the scope as') +
      (rec.place || rec.state ? ' in ' + [rec.place, rec.state].filter(Boolean).join(', ') : '') + '. ' +
      '[Two or three sentences on the agency’s goals, known site issues and how your approach addresses them. Check the solicitation for the required format and page limits.]');
    L.push('');
    if (rel.length) {
      L.push('Relevant experience. Recent projects that match this scope:');
      rel.forEach(function (x) {
        var p = x.p, bits = [p.client, p.year].filter(Boolean).join(', ');
        L.push('  • ' + p.name + (bits ? ' (' + bits + ')' : '') + (p.desc ? ': ' + p.desc.replace(/\s+/g, ' ').replace(/\.?$/, '.') : '') + (p.fee ? ' Fee: ' + p.fee + '.' : ''));
      });
    } else {
      L.push('Relevant experience. [Add two or three similar projects: name, client, year and one line on the result. Upload them once under Your firm and past projects, and the letter will pick the closest ones for each listing.]');
    }
    L.push('');
    L.push('Team. ' + '[Project manager name, license and years of experience]; [key staff and roles]; [subconsultants and any HUB / DBE participation the solicitation asks for].');
    L.push('');
    L.push('We would welcome the opportunity to discuss our qualifications. Please contact ' + or(firm.contact, 'Contact name') + (firm.title ? ', ' + firm.title : '') +
      ', at ' + or(firm.email, 'email') + ' or ' + or(firm.phone, 'phone') + '.');
    L.push('', 'Sincerely,', '', '', or(firm.contact, 'Name'), firm.title || '[Title]', or(firm.firm, 'Firm name') + (firm.office ? ', ' + firm.office : ''));
    var text = L.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    var ph = (text.match(/\[[^\]]+\]/g) || []).length;
    return { text: text, used: rel, placeholders: ph };
  }

  return { KEY: KEY, FIELDS: FIELDS, clean: clean, cleanProject: cleanProject, load: load, save: save, parsePaste: parsePaste, relevant: relevant, draftLetter: draftLetter, solNumber: solNumber };
});
