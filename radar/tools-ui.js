/* Screens for the go / no-go check, the proposal starter and the past-projects editor (browser global RadarTools).
   Logic lives in gonogo.js and firm.js; this file only draws and wires the sheets. */
(function () {
  'use strict';
  var G = window.RadarGoNoGo, FM = window.RadarFirm;
  var esc = function (s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var store = null; try { store = window.localStorage; } catch (e) { store = null; }
  var firm = FM.load(store), listeners = [];
  function get() { return firm; }
  function hasProjects() { return firm.projects.length > 0; }
  function related(r) { return hasProjects() ? FM.relevant(r, firm.projects, 3) : null; }
  function changed() { listeners.forEach(function (fn) { fn(firm); }); }

  // ---------- go / no-go panel (inside the detail sheet) ----------
  var ICON = { plus: '✓', minus: '✕', info: '•' };
  // what the number after each firm counts, by where the evidence comes from
  var COMP_BASIS = {
    local: function (sc) { return 'awards at ' + sc; },
    txdot: function (sc) { return 'wins in ' + sc + ' selections'; },
    proxy: function (sc) { return 'wins in ' + sc + ' selections, not this client\'s records'; },
    awards: function (sc) { return 'past winners at ' + sc; }
  };
  /** The check for one record: the panel markup, plus the verdict and the count of signals for and against (for the folded summary line). */
  function gonogo(r, o) {
    var a = G.assess(r, Object.assign({ related: related(r) }, o));
    var n = function (tone) { return a.rows.filter(function (x) { return x.tone === tone; }).length; };
    return { html: panel(r, a), verdict: a.verdict, plus: n('plus'), minus: n('minus') };
  }
  function gonogoHtml(r, o) { return gonogo(r, o).html; }
  function panel(r, a) {
    var comp = a.competitors;
    return '<section class="gng gng-' + a.verdict.id + '" aria-label="Go / no-go check">' +
      '<div class="gnghead"><div><span class="gngk">Go / no-go check</span><b class="gngv">' + esc(a.verdict.label) + '</b><span class="gngl">' + esc(a.verdict.line) + '</span></div>' +
      '<button type="button" class="btn small" data-gng-save="' + esc(r.id) + '" data-gng-dec="' + G.decisionOf(a) + '">Use as my decision</button></div>' +
      '<ul class="gngrows">' + a.rows.map(function (x) { return '<li class="t-' + x.tone + '"><i aria-hidden="true">' + ICON[x.tone] + '</i>' + esc(x.text) + '</li>'; }).join('') + '</ul>' +
      '<dl class="facts gngfacts"><dt>Scope</dt><dd>' + esc(a.scope) + '</dd>' +
      '<dt>Fee</dt><dd' + (a.fee.kind === 'estimate' ? ' class="est"' : '') + '>' + esc(a.fee.text) + '</dd>' +
      '<dt>Likely competitors</dt><dd>' + (comp ? esc(comp.firms.map(function (f) { return f.firm + ' (' + f.wins + ')'; }).join(', ')) + ' <span class="hint">' + esc((COMP_BASIS[comp.basis] || COMP_BASIS.awards)(comp.scope)) + '</span>' : 'Unknown: no award history for this client in the data.') + '</dd></dl>' +
      '<p class="hint">A checklist built from the listing, the Intel room\'s selection and award records, your firm settings and your past projects. Not a prediction.</p></section>';
  }

  // ---------- shared sheet frame (styled by shared/design.css .fitsheet) ----------
  function frame(id, title, body) {
    var el = document.getElementById(id);
    if (!el) { el = document.createElement('div'); el.id = id; el.className = 'fitsheet toolsheet'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); document.body.appendChild(el); }
    el.setAttribute('aria-label', title);
    el.innerHTML = '<div class="fitbg" data-tool-close></div><div class="fitcard"><div class="fithead"><h2>' + esc(title) + '</h2><button type="button" class="btn small" data-tool-close>Close</button></div>' + body + '</div>';
    el.hidden = false; document.body.classList.add('fit-open');
    return el;
  }
  function closeAll() { ['letterSheet', 'firmSheet'].forEach(function (id) { var el = document.getElementById(id); if (el) el.hidden = true; }); document.body.classList.remove('fit-open'); }
  function isOpen() { return ['letterSheet', 'firmSheet'].some(function (id) { var el = document.getElementById(id); return !!el && !el.hidden; }); }

  // ---------- proposal starter ----------
  var current = null;
  function openLetter(r, today) {
    current = { r: r, today: today };
    var d = FM.draftLetter(r, firm, today);
    var el = frame('letterSheet', 'Qualifications letter: first draft',
      '<p class="fitlead">A starting point for a cover letter or statement of qualifications. Everything about your firm comes from <b>Your firm and past projects</b>; anything missing is left in <b>[brackets]</b> for you to fill in. Check the solicitation for the required format.</p>' +
      (d.used.length ? '<p class="fitlead">Picked ' + d.used.length + ' of your past projects: ' + d.used.map(function (x) { return '<b>' + esc(x.p.name) + '</b> <span class="hint">(' + esc(x.why.join('; ')) + ')</span>'; }).join(', ') + '.</p>' : '<p class="fitlead"><b>No past projects matched yet.</b> <button type="button" class="linkbtn" data-firm-open>Upload your past projects</button> and the letter will pick the closest ones.</p>') +
      '<textarea class="fitin letter" id="letterText" rows="18" aria-label="Letter draft">' + esc(d.text) + '</textarea>' +
      '<p class="hint" id="letterMsg">' + d.placeholders + ' placeholder' + (d.placeholders === 1 ? '' : 's') + ' to fill in.</p>' +
      '<div class="fitfoot"><button type="button" class="btn small" data-firm-open>Your firm and past projects</button><span class="syncbtns"><button type="button" class="btn small" data-letter="dl">Download .txt</button><button type="button" class="btn pri" data-letter="copy">Copy</button></span></div>');
    el.querySelector('#letterText').focus();
  }

  // ---------- firm and past projects editor ----------
  function projRow(p) {
    return '<li class="projrow"><div><b>' + esc(p.name) + '</b><span class="hint">' + esc([p.client, p.year, p.work, p.fee].filter(Boolean).join(' · ')) + '</span>' + (p.desc ? '<span class="pdesc">' + esc(p.desc) + '</span>' : '') + '</div></li>';
  }
  var TEMPLATE = 'Project name,Client,Year,Type of work,Fee,Description\r\n"Example: Brays Bayou channel improvements","Harris County Flood Control District",2024,"Drainage design, H&H","$1.2M","60% to final PS&E; replace these example rows with your own"\r\n';
  function firmBody(msg) {
    var f = firm, inp = function (k, label, ph) { return '<label>' + label + '<input name="' + k + '" value="' + esc(f[k]) + '" placeholder="' + esc(ph) + '"></label>'; };
    return '<p class="fitlead">Used by the qualifications letter and the go / no-go check. Saved on this device only.</p>' +
      '<h3>Your firm</h3><div class="capgrid firmform">' + inp('firm', 'Firm name', 'Your Firm, Inc.') + inp('office', 'Office', 'Houston, TX') + inp('contact', 'Contact person', 'Name') + inp('title', 'Their title', 'Principal') + inp('email', 'Email', 'name@firm.com') + inp('phone', 'Phone', '713-555-0100') +
      '<label class="full">Short introduction<textarea name="intro" rows="3" placeholder="Who you are: size, offices, licensed disciplines, years in business.">' + esc(f.intro) + '</textarea></label></div>' +
      '<div class="caprow"><span class="hint">' + esc(msg || '') + '</span><button type="button" class="btn small pri" data-firm-save>Save firm details</button></div>' +
      '<h3>Past projects <span class="hint">' + f.projects.length + '</span></h3>' +
      '<p class="fitlead">Keep your project list in a spreadsheet and upload it here as a <b>CSV file</b> (in Excel or Google Sheets: File → Save as / Download → CSV). Columns: <b>Project name, Client, Year, Type of work, Fee, Description</b>; a header row with those names can be in any order. To change the list, edit your spreadsheet and upload it again: the new file replaces the old list.</p>' +
      '<div class="caprow"><button type="button" class="btn small" data-proj-template>Download a template</button><label class="btn small pri">Upload spreadsheet (CSV)<input type="file" id="projFile" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden></label></div>' +
      '<p class="hint" id="pasteMsg">' + esc(msg && /project/i.test(msg) ? msg : '') + '</p>' +
      (f.projects.length ? '<ul class="projlist">' + f.projects.map(projRow).join('') + '</ul><p><button type="button" class="linkbtn" data-proj-clear>Remove all projects</button></p>' : '<p class="fitlead">No projects loaded yet.</p>');
  }
  function openFirm(msg) { frame('firmSheet', 'Your firm and past projects', firmBody(msg)); }
  function persist(msg) { var s = FM.save(store, firm); if (!s) { msg = 'Could not save on this device (storage is blocked).'; } else firm = s; changed(); openFirm(msg); }

  document.addEventListener('click', function (e) {
    var t = e.target, b;
    if (t.closest('[data-tool-close]')) { closeAll(); return; }
    if (t.closest('[data-firm-open]')) { openFirm(); return; }
    if ((b = t.closest('[data-letter]'))) {
      var txt = document.getElementById('letterText').value, k = b.getAttribute('data-letter'), m = document.getElementById('letterMsg');
      if (k === 'copy') { (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { m.textContent = 'Copied. Paste it into Word or your proposal template.'; }, function () { document.getElementById('letterText').select(); m.textContent = 'Select all and copy (your browser blocked automatic copy).'; }); }
      else { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' })); a.download = 'qualifications-letter-' + String(current && current.r.title || 'draft').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50) + '.txt'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); m.textContent = 'Saved to your downloads.'; }
      return;
    }
    if (t.closest('[data-firm-save]')) {
      var box = document.querySelector('#firmSheet .firmform'); ['firm', 'office', 'contact', 'title', 'email', 'phone', 'intro'].forEach(function (k) { var i = box.querySelector('[name="' + k + '"]'); if (i) firm[k] = i.value; });
      persist('Saved.'); return;
    }
    if (t.closest('[data-proj-template]')) { var tl = document.createElement('a'); tl.href = URL.createObjectURL(new Blob(['\ufeff' + TEMPLATE], { type: 'text/csv;charset=utf-8' })); tl.download = 'past-projects-template.csv'; document.body.appendChild(tl); tl.click(); setTimeout(function () { URL.revokeObjectURL(tl.href); tl.remove(); }, 1500); return; }
    if (t.closest('[data-proj-clear]')) { firm.projects = []; persist('All projects removed.'); }
  });
  document.addEventListener('change', function (e) {
    if (e.target.id !== 'projFile') return;
    var file = e.target.files && e.target.files[0]; if (!file) return;
    if (/\.xlsx?$/i.test(file.name)) { document.getElementById('pasteMsg').textContent = 'That is an Excel file. Save it as CSV first (File → Save As → CSV), then upload the CSV.'; return; }
    var rd = new FileReader();
    rd.onload = function () {
      var res = FM.parsePaste(String(rd.result).replace(/^\ufeff/, ''));
      if (!res.projects.length) { document.getElementById('pasteMsg').textContent = 'No rows with a project name were found in ' + file.name + '.'; return; }
      firm.projects = res.projects; persist('Loaded ' + res.projects.length + ' project' + (res.projects.length === 1 ? '' : 's') + ' from ' + file.name + (res.skipped ? '; skipped ' + res.skipped + ' row' + (res.skipped === 1 ? '' : 's') + ' without a project name' : '') + '.');
    };
    rd.readAsText(file);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOpen()) { e.stopImmediatePropagation(); closeAll(); } }, true);

  window.RadarTools = { get: get, hasProjects: hasProjects, related: related, gonogo: gonogo, gonogoHtml: gonogoHtml, isOpen: isOpen, openLetter: openLetter, openFirm: openFirm, onChange: function (fn) { listeners.push(fn); }, close: closeAll };
})();
