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
  function gonogoHtml(r, o) {
    var a = G.assess(r, Object.assign({ related: related(r) }, o));
    var comp = a.competitors;
    return '<section class="gng gng-' + a.verdict.id + '" aria-label="Go / no-go check">' +
      '<div class="gnghead"><div><span class="gngk">Go / no-go check</span><b class="gngv">' + esc(a.verdict.label) + '</b><span class="gngl">' + esc(a.verdict.line) + '</span></div>' +
      '<button type="button" class="btn small" data-gng-save="' + esc(r.id) + '" data-gng-dec="' + G.decisionOf(a) + '">Use as my decision</button></div>' +
      '<ul class="gngrows">' + a.rows.map(function (x) { return '<li class="t-' + x.tone + '"><i aria-hidden="true">' + ICON[x.tone] + '</i>' + esc(x.text) + '</li>'; }).join('') + '</ul>' +
      '<dl class="facts gngfacts"><dt>Scope</dt><dd>' + esc(a.scope) + '</dd>' +
      '<dt>Fee</dt><dd' + (a.fee.kind === 'estimate' ? ' class="est"' : '') + '>' + esc(a.fee.text) + '</dd>' +
      '<dt>Likely competitors</dt><dd>' + (comp ? esc(comp.firms.map(function (f) { return f.firm + ' (' + f.wins + ')'; }).join(', ')) + ' <span class="hint">past winners at ' + esc(comp.scope) + '</span>' : 'Unknown: no award history for this agency in the data.') + '</dd></dl>' +
      '<p class="hint">A checklist built from the listing, your My firm settings, your past projects and past awards. Not a prediction.</p></section>';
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

  // ---------- proposal starter ----------
  var current = null;
  function openLetter(r, today) {
    current = { r: r, today: today };
    var d = FM.draftLetter(r, firm, today);
    var el = frame('letterSheet', 'Qualifications letter: first draft',
      '<p class="fitlead">A starting point for a cover letter or statement of qualifications. Everything about your firm comes from <b>Your firm and past projects</b>; anything missing is left in <b>[brackets]</b> for you to fill in. Check the solicitation for the required format.</p>' +
      (d.used.length ? '<p class="fitlead">Picked ' + d.used.length + ' of your past projects: ' + d.used.map(function (x) { return '<b>' + esc(x.p.name) + '</b> <span class="hint">(' + esc(x.why.join('; ')) + ')</span>'; }).join(', ') + '.</p>' : '<p class="fitlead"><b>No past projects matched yet.</b> <button type="button" class="linkbtn" data-firm-open>Add your past projects</button> and the letter will pick the closest ones.</p>') +
      '<textarea class="fitin letter" id="letterText" rows="18" aria-label="Letter draft">' + esc(d.text) + '</textarea>' +
      '<p class="hint" id="letterMsg">' + d.placeholders + ' placeholder' + (d.placeholders === 1 ? '' : 's') + ' to fill in.</p>' +
      '<div class="fitfoot"><button type="button" class="btn small" data-firm-open>Your firm and past projects</button><span class="syncbtns"><button type="button" class="btn small" data-letter="dl">Download .txt</button><button type="button" class="btn pri" data-letter="copy">Copy</button></span></div>');
    el.querySelector('#letterText').focus();
  }

  // ---------- firm and past projects editor ----------
  function projRow(p, i) {
    return '<li class="projrow" data-proj="' + i + '"><div><b>' + esc(p.name) + '</b><span class="hint">' + esc([p.client, p.year, p.work, p.fee].filter(Boolean).join(' · ')) + '</span>' + (p.desc ? '<span class="pdesc">' + esc(p.desc) + '</span>' : '') + '</div>' +
      '<span class="syncbtns"><button type="button" class="btn small" data-proj-edit="' + i + '">Edit</button><button type="button" class="btn small" data-proj-del="' + i + '" aria-label="Delete ' + esc(p.name) + '">Delete</button></span></li>';
  }
  function projForm(p, i) {
    p = p || {};
    var f = function (k, label, ph, wide) { return '<label class="' + (wide ? 'full' : '') + '">' + label + '<input name="' + k + '" value="' + esc(p[k] || '') + '" placeholder="' + esc(ph) + '"></label>'; };
    return '<div class="capgrid projform" data-proj-form="' + (i === undefined ? 'new' : i) + '">' +
      f('name', 'Project name', 'Brays Bayou channel improvements', true) + f('client', 'Client', 'Harris County Flood Control District') + f('year', 'Year', '2024') +
      f('work', 'Type of work', 'Drainage design, H&H') + f('fee', 'Our fee (optional)', '$1.2M') +
      '<label class="full">One-line description<textarea name="desc" rows="2" placeholder="What you did and the result">' + esc(p.desc || '') + '</textarea></label>' +
      '<div class="caprow full"><span></span><span class="syncbtns"><button type="button" class="btn small" data-proj-cancel>Cancel</button><button type="button" class="btn small pri" data-proj-save>Save project</button></span></div></div>';
  }
  function firmBody(msg) {
    var f = firm, inp = function (k, label, ph) { return '<label>' + label + '<input name="' + k + '" value="' + esc(f[k]) + '" placeholder="' + esc(ph) + '"></label>'; };
    return '<p class="fitlead">Used by the qualifications letter and the go / no-go check. Saved on this device only.</p>' +
      '<h3>Your firm</h3><div class="capgrid firmform">' + inp('firm', 'Firm name', 'Your Firm, Inc.') + inp('office', 'Office', 'Houston, TX') + inp('contact', 'Contact person', 'Name') + inp('title', 'Their title', 'Principal') + inp('email', 'Email', 'name@firm.com') + inp('phone', 'Phone', '713-555-0100') +
      '<label class="full">Short introduction<textarea name="intro" rows="3" placeholder="Who you are: size, offices, licensed disciplines, years in business.">' + esc(f.intro) + '</textarea></label></div>' +
      '<div class="caprow"><span class="hint">' + esc(msg || '') + '</span><button type="button" class="btn small pri" data-firm-save>Save firm details</button></div>' +
      '<h3>Past projects <span class="hint">' + f.projects.length + '</span></h3>' +
      '<div id="projEdit"></div>' +
      (f.projects.length ? '<ul class="projlist">' + f.projects.map(projRow).join('') + '</ul>' : '<p class="fitlead">No projects yet. Add them one by one, or paste rows from Excel or Google Sheets below.</p>') +
      '<p><button type="button" class="btn small" data-proj-add>+ Add a project</button></p>' +
      '<h3>Paste from a spreadsheet</h3><p class="fitlead">Copy rows with columns in this order: <b>project name, client, year, type of work, fee, description</b>. A header row with those names works too, in any order.</p>' +
      '<textarea class="fitin" id="projPaste" rows="4" placeholder="Brays Bayou channel improvements&#9;HCFCD&#9;2024&#9;Drainage design&#9;$1.2M&#9;60% to final PS&amp;E"></textarea>' +
      '<div class="caprow"><span class="hint" id="pasteMsg"></span><button type="button" class="btn small" data-proj-paste>Add pasted rows</button></div>';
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
    if (t.closest('[data-proj-add]')) { document.getElementById('projEdit').innerHTML = projForm(null); document.querySelector('#projEdit input').focus(); return; }
    if ((b = t.closest('[data-proj-edit]'))) { var i = +b.getAttribute('data-proj-edit'); document.getElementById('projEdit').innerHTML = projForm(firm.projects[i], i); document.querySelector('#projEdit input').focus(); return; }
    if (t.closest('[data-proj-cancel]')) { document.getElementById('projEdit').innerHTML = ''; return; }
    if (t.closest('[data-proj-save]')) {
      var form = document.querySelector('[data-proj-form]'), p = {}; FM.FIELDS.forEach(function (k) { var x = form.querySelector('[name="' + k + '"]'); p[k] = x ? x.value : ''; });
      p = FM.cleanProject(p); if (!p.name) { form.querySelector('[name="name"]').focus(); return; }
      var at = form.getAttribute('data-proj-form'); if (at === 'new') firm.projects.unshift(p); else firm.projects[+at] = p;
      persist('Project saved.'); return;
    }
    if ((b = t.closest('[data-proj-del]'))) { firm.projects.splice(+b.getAttribute('data-proj-del'), 1); persist('Project deleted.'); return; }
    if (t.closest('[data-proj-paste]')) {
      var res = FM.parsePaste(document.getElementById('projPaste').value);
      if (!res.projects.length) { document.getElementById('pasteMsg').textContent = 'No rows with a project name found.'; return; }
      firm.projects = res.projects.concat(firm.projects); persist('Added ' + res.projects.length + ' project' + (res.projects.length === 1 ? '' : 's') + (res.skipped ? '; skipped ' + res.skipped + ' row' + (res.skipped === 1 ? '' : 's') + ' without a name' : '') + '.');
    }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && (document.getElementById('letterSheet') || document.getElementById('firmSheet'))) { var open = ['letterSheet', 'firmSheet'].some(function (id) { var el = document.getElementById(id); return el && !el.hidden; }); if (open) { e.stopImmediatePropagation(); closeAll(); } } }, true);

  window.RadarTools = { get: get, hasProjects: hasProjects, related: related, gonogoHtml: gonogoHtml, openLetter: openLetter, openFirm: openFirm, onChange: function (fn) { listeners.push(fn); }, close: closeAll };
})();
