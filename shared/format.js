/* Shared display helpers for both radars (browser global RadarFormat; also a Node module for tests).
   Display only: nothing here changes a record, a filter or a stated amount. */
(function (root) {
  'use strict';
  var SMALL = /^(a|an|and|as|at|but|by|for|from|in|into|nor|of|on|or|per|the|to|vs|via|with)$/i;
  // Words that stay upper case when an ALL-CAPS title is softened.
  var KEEP = /^(A\/E|AE|A&E|PS&E|H&H|IDIQ|IDC|MATOC|SATOC|RFQ|RFP|RFI|SOQ|ITB|IFB|BPA|CMAR|CMGC|CM|GC|DB|PDB|P3|CDA|TO|DOT|TXDOT|CDOT|DOTD|WSDOT|NYC|DC|DHS|USACE|NAVFAC|USAF|USCG|NAVSEA|NAVAIR|AFCEC|HHS|DOD|DOE|DOI|FAA|FHWA|FTA|USBR|USGS|NPS|BLM|VA|GSA|EPA|FEMA|NOAA|USDA|HCFCD|HCTRA|CTRMA|NTTA|TWDB|TAMU|UT|SAWS|SARA|LCRA|DART|WSSC|US|USA|II|III|IV|VI|VII|VIII|IX|X|XI|XII|HVAC|MEP|GIS|LIDAR|SCADA|WWTP|WTP|WRF|CIP|ROW|FY\d*|[A-Z]{1,3}\d+[A-Z\d-]*|\d+[A-Z]*)$/;
  var STATE = /^(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|PR|GU)$/;

  /** Soften an ALL-CAPS title for reading. Mixed-case titles are returned unchanged. */
  function tidyTitle(s) {
    s = String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim();
    var letters = s.replace(/[^A-Za-z]/g, '');
    if (letters.length < 8) return s;
    var upper = letters.replace(/[^A-Z]/g, '').length;
    if (upper / letters.length < 0.8) return s;
    var first = true;
    return s.split(' ').map(function (w) {
      var core = w.replace(/^[("'\[]+|[)"'\],.:;!?]+$/g, '');
      var out;
      if (/[a-z]/.test(w) || KEEP.test(core) || STATE.test(core) && core.length === 2 && !first && !SMALL.test(core)) out = w;
      else if (!first && SMALL.test(core)) out = w.toLowerCase();
      else out = w.split(/([-/])/).map(function (part) {
        var c = part.replace(/^[("'\[]+|[)"'\],.:;!?]+$/g, '');
        if (part === '-' || part === '/' || KEEP.test(c) || (/[-/]/.test(w) && /^[A-Z]{1,2}$/.test(c) && !SMALL.test(c))) return part;
        return part.toLowerCase().replace(/(^|[(“"'])([a-z])/, function (m, p, ch) { return p + ch.toUpperCase(); });
      }).join('');
      first = /[:—-]$/.test(w);
      return out;
    }).join(' ');
  }

  function dayNum(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : null; }

  /** Days from today to a YYYY-MM-DD date, with a short label and an urgency tone (late, now, soon, later). */
  function countdown(iso, today) {
    var a = dayNum(iso), b = dayNum(today);
    if (a === null || b === null) return null;
    var d = Math.round(a - b);
    if (d < 0) return { days: d, text: (-d === 1 ? '1 day' : -d + ' days') + ' ago', tone: 'late' };
    if (d === 0) return { days: 0, text: 'Today', tone: 'now' };
    if (d === 1) return { days: 1, text: 'Tomorrow', tone: 'now' };
    if (d <= 7) return { days: d, text: d + ' days left', tone: 'now' };
    if (d <= 21) return { days: d, text: d + ' days left', tone: 'soon' };
    if (d <= 60) return { days: d, text: Math.round(d / 7) + ' weeks left', tone: 'later' };
    return { days: d, text: Math.round(d / 30.4) + ' months away', tone: 'later' };
  }

  function clip(s, n) { s = String(s || '').trim(); return s.length > n ? s.slice(0, n - 1).replace(/[\s,;:]+\S*$/, '') + '…' : s; }

  /** One plain sentence on why a National Radar record is on the list, from the rule lines it already carries. */
  function whyNational(r) {
    var rules = (r && r.rules) || [], scope = null, eng = null;
    rules.forEach(function (x) { if (x.k === 'scope' && !scope) scope = x.t; if (x.k === 'eng' && !eng) eng = x.t; });
    var parts = [], sectors = (r && r.sectors) || [];
    var m = scope && /^Scope:\s*(.*?)\s*wording\s*"([^"]+)"/i.exec(scope);
    if (m) {
      var word = m[2].toLowerCase(), kind = m[1].replace(/\s*\/\s*/g, '/');
      parts.push('Mentions “' + word + '” (' + kind + ' work)');
      sectors = sectors.filter(function (x) { return word.indexOf(String(x).toLowerCase()) < 0; });
    }
    if (sectors.length) parts.push(sectors.join(', ') + (sectors.length > 1 ? ' sectors' : ' sector'));
    var n = eng && /NAICS\s*(\d{6})/.exec(eng);
    if (n) parts.push('NAICS ' + n[1] + (n[1] === '541330' ? ' (engineering services)' : n[1] === '541370' ? ' (surveying and mapping)' : ''));
    return parts.length ? clip(parts.join(' · '), 150) : '';
  }

  /** One plain sentence on why a Texas Opportunity record is on the list. */
  function whyTexas(r, engLabel, kwLabel) {
    if (!r) return '';
    var bits = [];
    var q = function (xs, lab) { return xs.map(lab || String).map(function (x) { return '“' + x + '”'; }).join(', '); };
    if (r.eng && r.eng.length) bits.push('Mentions ' + q(r.eng, engLabel));
    if (r.kw && r.kw.length) bits.push('drainage terms ' + q(r.kw, kwLabel));
    if (!bits.length && r.rel === 'direct') bits.push('drainage work named by the source');
    if (!bits.length && r.rel === 'likely') bits.push('type of work is usually drainage (inferred)');
    if (!bits.length && r.svc) bits.push('consultant services solicitation');
    return clip(bits.join(' · '), 140);
  }

  /** Age of a snapshot and whether it is stale (older than maxHours, default 36). */
  // The data is refreshed once a week (Sunday night, US Central). GitHub can start that run a day late, and a refresh started by
  // hand on a weekend stands in for the weekly one, so the normal age tops out near nine days. Past ten days a refresh was missed.
  var STALE_HOURS = 10 * 24;
  function freshness(generatedAt, now, maxHours) {
    var t = Date.parse(generatedAt), n = typeof now === 'number' ? now : Date.now();
    if (isNaN(t)) return { stale: true, hours: null, text: 'unknown age' };
    var h = Math.max(0, (n - t) / 3600000), lim = maxHours || STALE_HOURS;
    var text = h < 1 ? 'less than an hour ago' : h < 36 ? Math.round(h) + ' hour' + (Math.round(h) === 1 ? '' : 's') + ' ago' : Math.round(h / 24) + ' days ago';
    return { stale: h > lim, hours: h, days: Math.floor(h / 24), text: text };
  }

  var api = { tidyTitle: tidyTitle, countdown: countdown, whyNational: whyNational, whyTexas: whyTexas, freshness: freshness, STALE_HOURS: STALE_HOURS, dayNum: dayNum, clip: clip };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RadarFormat = api;
})(typeof window !== 'undefined' ? window : this);
