/* Radar map: one US map, each state shaded by how many records in the current filters sit there (browser global RadarMap).
   Shading and labels only; a tap picks a state. Geometry is national/us-geo.js (US Census boundaries, generalized). */
(function (root) {
  'use strict';
  var esc = function (s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  // small north-eastern states get their count in a callout column to the right, where it can be read
  var CALL = ['VT', 'NH', 'MA', 'RI', 'CT', 'NJ', 'DE', 'MD', 'DC'];

  /** Shade steps: 0 = none, 1..5 by share of the busiest state (log scale so Texas does not wash everything else out). */
  function step(n, max) { if (!n) return 0; if (max <= 1) return 3; return Math.max(1, Math.min(5, 1 + Math.round(4 * Math.log(n) / Math.log(max)))); }

  function svg(counts, sel, geo) {
    var st = (geo || root.US_GEO || { states: {} }).states, max = 0;
    Object.keys(counts).forEach(function (k) { if (counts[k] > max) max = counts[k]; });
    var shapes = [], labels = [], calls = [], cy = 150;
    Object.keys(st).forEach(function (k) {
      var s = st[k], n = counts[k] || 0, on = sel.indexOf(k) >= 0;
      shapes.push('<path class="st s' + step(n, max) + (on ? ' on' : '') + '" d="' + s.d + '" data-state="' + k + '" tabindex="0" role="button" aria-label="' + esc(s.n + ': ' + n + ' record' + (n === 1 ? '' : 's')) + '"><title>' + esc(s.n + ': ' + n) + '</title></path>');
      if (!n) return;
      if (CALL.indexOf(k) >= 0) {
        calls.push('<g class="call" data-state="' + k + '"><line x1="' + s.cx + '" y1="' + s.cy + '" x2="925" y2="' + cy + '"/><text x="932" y="' + (cy + 4) + '">' + k + ' ' + n + '</text></g>');
        cy += 22;
      } else labels.push('<text class="lb" x="' + s.cx + '" y="' + (s.cy + 4) + '" data-state="' + k + '">' + n + '</text>');
    });
    return shapes.join('') + calls.join('') + labels.join('');
  }
  function legend(max) {
    if (!max) return '<span class="hint">No records with a state in this view.</span>';
    return '<span class="hint">Fewer</span>' + [1, 2, 3, 4, 5].map(function (i) { return '<i class="sw s' + i + '"></i>'; }).join('') + '<span class="hint">More (busiest: ' + max + ')</span>';
  }

  var api = { step: step, svg: svg, legend: legend, CALL: CALL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RadarMap = api;
})(typeof window !== 'undefined' ? window : this);
