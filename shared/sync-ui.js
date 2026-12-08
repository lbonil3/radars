/* Sync row and setup sheet for RadarSync (browser global RadarSyncUI). Shared by both radars. */
(function () {
  'use strict';
  var SY = window.RadarSync;
  var TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=BonRadar%20watchlist%20sync';
  function ago(iso) { if (!iso) return 'not yet'; var m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; }
  function row(st) {
    if (!st.on) return '<div><b>Sync across devices</b> <span class="hint">Off. Your watchlist and notes stay on this device only.</span></div><button type="button" class="btn small" data-sync="setup">Set up</button>';
    return '<div><b>Sync across devices</b> <span class="hint">' + (st.busy ? 'Syncing…' : st.error ? '<span class="syncerr">' + st.error.replace(/</g, '&lt;') + '</span>' : 'On · synced ' + ago(st.at)) + '</span></div>' +
      '<span class="syncbtns"><button type="button" class="btn small" data-sync="now">Sync now</button><button type="button" class="btn small" data-sync="off">Turn off</button></span>';
  }
  function render(st) { var el = document.getElementById('syncBar'); if (el) el.innerHTML = row(st || SY.status()); }
  function sheet() {
    var el = document.getElementById('syncSheet');
    if (!el) { el = document.createElement('div'); el.id = 'syncSheet'; el.className = 'fitsheet'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Set up sync'); document.body.appendChild(el); }
    el.innerHTML = '<div class="fitbg" data-sync="close"></div><div class="fitcard"><div class="fithead"><h2>Sync across devices</h2><button type="button" class="btn small" data-sync="close">Close</button></div>' +
      '<p class="fitlead">Your stars, capture notes and saved filters are kept in one <b>private GitHub Gist</b> in your account, and every device you set up stays in step. Removing a star on one device removes it on the others.</p>' +
      '<h3>1. Make a token (once)</h3><p class="fitlead">Open <a href="' + TOKEN_URL + '" target="_blank" rel="noopener">GitHub → new token</a>. The <b>gist</b> box is already ticked: leave everything else unticked, pick an expiry, and tap <b>Generate token</b>. A gist-only token cannot read or change your repositories.</p>' +
      '<h3>2. Paste it here, on each device</h3><input class="fitin" id="syncTok" type="password" autocomplete="off" placeholder="ghp_…" aria-label="GitHub token with gist scope">' +
      '<p class="fitlead" id="syncMsg"></p><div class="fitfoot"><span></span><button type="button" class="btn pri" data-sync="connect">Connect</button></div></div>';
    el.hidden = false;
    var t = document.getElementById('syncTok'); if (t) t.focus();
  }
  function closeSheet() { var el = document.getElementById('syncSheet'); if (el) el.hidden = true; }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-sync]'); if (!b) return;
    var k = b.getAttribute('data-sync');
    if (k === 'setup') sheet();
    else if (k === 'close') closeSheet();
    else if (k === 'now') SY.now();
    else if (k === 'off') { SY.disconnect(); render(); }
    else if (k === 'connect') {
      var v = (document.getElementById('syncTok') || {}).value || '', msg = document.getElementById('syncMsg');
      if (!/^(gh[pousr]_|github_pat_)\w{20,}/.test(v.trim())) { msg.textContent = 'That does not look like a GitHub token. It starts with ghp_ or github_pat_.'; return; }
      msg.textContent = 'Connecting…';
      SY.connect(v).then(function (st) { if (st.error) { msg.textContent = st.error; SY.disconnect(); } else { closeSheet(); render(st); } });
    }
  });
  window.RadarSyncUI = { render: render, open: sheet };
})();
