/* BonRadar home page: today's numbers (home/stats.json) and the scroll scenes. Vanilla, no dependencies.
   The page is complete without this file: the numbers in the HTML are the count of the day it was last edited,
   and every part reads as plain content. This file brings the numbers up to today and adds the motion:
     1. the hero field: public websites as clusters of dots, swept by the radar
     2. the statement that lights up word by word
     3. the filter: every record of the week as a dot, set aside group by group as the page scrolls
     4. the tour: on wide screens one phone stays in place while the text scrolls, and the part being described is outlined
   Reduced motion (html.rm): none of the scenes run. */
(function () {
  'use strict';
  var doc = document, root = doc.documentElement, win = window;
  var RM = /(^|\s)rm(\s|$)/.test(root.className);
  var $ = function (s, r) { return (r || doc).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || doc).querySelectorAll(s)); };
  var fmt = function (n) { return Number(n).toLocaleString('en-US'); };
  var clamp = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
  var lerp = function (a, b, k) { return a + (b - a) * k; };
  var smooth = function (x) { return x * x * (3 - 2 * x); };
  var easeOut = function (x) { return 1 - Math.pow(1 - x, 3); };
  var easeIO = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  function rng(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var Stats = win.RadarHomeStats; // home/stats.js: the counting, shared with the tests
  // Type colors: the app's four core kinds of work, a little brighter so a single dot reads on the dark page
  var TYPE_COLOR = { civil: '#8676f0', road: '#e8973f', drain: '#3d8bf0', water: '#17b3c2' };
  var TYPE_ORDER = Stats ? Stats.TYPE_ORDER : ['civil', 'road', 'drain', 'water'];

  /** Write today's numbers into the page: every [data-n], the bars, the plain list, the note on sources that did not answer. */
  function fill(D) {
    $$('[data-n]').forEach(function (el) {
      var v = D[el.getAttribute('data-n')];
      if (v === undefined || v === '') return;
      el.textContent = typeof v === 'number' ? fmt(v) : v;
    });
    var top = Math.max(D.intelCouncils, D.intelFederal, D.intelState, D.intelTxdot, 1);
    $$('[data-bar]').forEach(function (el) { el.style.setProperty('--w', Math.max(2, 100 * (D[el.getAttribute('data-bar')] || 0) / top).toFixed(1) + '%'); });
    var plain = $('#fltPlainList');
    if (plain) plain.innerHTML = D.groups.map(function (g) { return '<li><b>' + fmt(g.n) + '</b> ' + esc(g.plain) + '</li>'; }).join('');
    var note = $('#srcNote');
    if (note) {
      var parts = [], names = function (a) { return a.length > 6 ? '' : ' (' + a.map(esc).join(', ') + ')'; };
      if (D.blocked.length) parts.push(D.blocked.length + (D.blocked.length === 1 ? ' site does' : ' sites do') + ' not let BonRadar read ' + (D.blocked.length === 1 ? 'it' : 'them') + names(D.blocked));
      if (D.quiet.length) parts.push(D.quiet.length + ' did not answer' + names(D.quiet));
      note.innerHTML = parts.length ? 'This week, ' + parts.join(' and ') + '.' : 'This week, every source answered.';
    }
    clusters();
  }

  // ---------- the sources: one dot per source, in a sunflower spiral (as in the video)
  function clusters() {
    $$('svg[data-cluster]').forEach(function (sv) {
      var numEl = $('.num', sv.parentNode), n = Math.min(400, parseInt(String(numEl ? numEl.textContent : '0').replace(/\D/g, ''), 10) || 0);
      if (+sv.getAttribute('data-count') === n) return;
      sv.setAttribute('data-count', n);
      var k = Math.min(10.9, 80 / Math.sqrt(n + 1)), r = Math.max(1.6, k * 0.477), html = '';
      for (var j = 0; j < n; j++) {
        var rad = k * Math.sqrt(j + 0.5), a = j * 2.39996;
        html += '<circle cx="' + (rad * Math.cos(a)).toFixed(2) + '" cy="' + (rad * Math.sin(a)).toFixed(2) + '" r="' + r.toFixed(2) + '" style="transition-delay:' + Math.round(j * (700 / Math.max(n, 1))) + 'ms"/>';
      }
      sv.innerHTML = html;
    });
  }

  // ---------- parts that settle into place once, when they come into view
  function initReveal() {
    var els = $$('[data-reveal]');
    if (RM || !('IntersectionObserver' in win)) { els.forEach(function (e) { e.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (list) {
      list.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { threshold: 0.2, rootMargin: '0px 0px -6% 0px' });
    els.forEach(function (e) { io.observe(e); });
  }

  // ---------- 2. the statement: words light up as the paragraph crosses the screen
  function initSay() {
    var p = $('#sayText'); if (!p || RM) return null;
    var words = [];
    (function wrap(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (ch) {
        if (ch.nodeType === 3) {
          var frag = doc.createDocumentFragment();
          ch.nodeValue.split(/(\s+)/).forEach(function (tok) {
            if (!tok) return;
            if (/^\s+$/.test(tok)) { frag.appendChild(doc.createTextNode(' ')); return; }
            var sp = doc.createElement('span'); sp.className = 'w'; sp.textContent = tok; frag.appendChild(sp); words.push(sp);
          });
          node.replaceChild(frag, ch);
        } else if (ch.nodeType === 1) wrap(ch);
      });
    })(p);
    var lit = -1;
    return function (vh) {
      var r = p.getBoundingClientRect();
      var k = clamp((vh * 0.82 - r.top) / (r.height + vh * 0.34)), n = Math.round(k * words.length * 1.04);
      if (n === lit) return; lit = n;
      for (var i = 0; i < words.length; i++) words[i].classList.toggle('on', i < n);
    };
  }

  // ---------- 1. the hero field
  function initHero() {
    var cv = $('#heroField'); if (!cv || !cv.getContext) return;
    var ctx = cv.getContext('2d'), W = 0, H = 0, dpr = 1, dots = [], cx = 0, cy = 0, R = 0, raf = 0, seen = true, t0 = 0;
    var kinds = TYPE_ORDER.map(function (k) { return TYPE_COLOR[k]; });
    function build() {
      W = cv.clientWidth; H = cv.clientHeight; if (!W || !H) return;
      dpr = Math.min(2, win.devicePixelRatio || 1);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cx = W / 2; cy = H * 0.46; R = W < 700 ? Math.min(W * 0.62, H * 0.4) : Math.max(Math.min(W * 0.36, H * 0.47), Math.min(W, H) * 0.44);
      var rand = rng(7), cell = W < 700 ? 88 : 124, cols = Math.ceil(W / cell) + 1, rows = Math.ceil(H / cell) + 1;
      dots = [];
      for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
        if (rand() < 0.12) continue;
        var x0 = (c + (rand() - 0.5) * 0.72) * cell + ((r % 2) ? cell / 2 : 0), y0 = (r + (rand() - 0.5) * 0.72) * cell;
        var n = 5 + Math.floor(rand() * rand() * 30), sp = (W < 700 ? 2.9 : 3.4) + rand() * 0.9, rot = rand() * 6.28;
        for (var j = 0; j < n; j++) {
          var rad = sp * Math.sqrt(j + 0.5), a = j * 2.39996 + rot, x = x0 + rad * Math.cos(a), y = y0 + rad * Math.sin(a);
          var dx = x - cx, dy = y - cy, keep = rand() < 0.034;
          dots.push({ x: x, y: y, a: Math.atan2(dy, dx), d: Math.sqrt(dx * dx + dy * dy), col: keep ? kinds[Math.floor(rand() * kinds.length)] : null, lit: RM ? 1 : 0 });
        }
      }
    }
    function frame(now) {
      raf = 0;
      if (!t0) t0 = now;
      // one quick first turn, so the page opens with the few already found, then a slow steady sweep
      var TAU = 2 * Math.PI, sec = (now - t0) / 1000, i, d;
      var hand = -Math.PI / 2 + (sec < 3.4 ? easeIO(sec / 3.4) * TAU : TAU + (sec - 3.4) / 11 * TAU);
      if (RM) hand = -0.62;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      // the trailing glow of the hand
      if (ctx.createConicGradient) {
        var g = ctx.createConicGradient(hand, cx, cy);
        g.addColorStop(0, 'rgba(147,163,255,0)'); g.addColorStop(0.78, 'rgba(147,163,255,0)'); g.addColorStop(0.93, 'rgba(147,163,255,.045)'); g.addColorStop(1, 'rgba(147,163,255,.2)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
      }
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(147,163,255,.3)'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(147,163,255,.2)'; ctx.beginPath(); ctx.arc(cx, cy, R * 0.607, 0, TAU); ctx.stroke();
      ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(197,204,255,.75)';
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + R * Math.cos(hand), cy + R * Math.sin(hand)); ctx.stroke();
      // the dots: dim until the hand passes; the few worth keeping stay lit
      var rr = W < 700 ? 1.4 : 1.75;
      ctx.fillStyle = '#9aa8c0';
      for (i = 0; i < dots.length; i++) {
        d = dots[i]; if (d.col) continue;
        var glow = 0;
        if (d.d <= R) { var del = (hand - d.a) % TAU; if (del < 0) del += TAU; glow = Math.exp(-del * 1.9); }
        ctx.globalAlpha = 0.27 + 0.5 * glow;
        ctx.fillRect(d.x - rr, d.y - rr, rr * 2, rr * 2);
      }
      for (i = 0; i < dots.length; i++) {
        d = dots[i]; if (!d.col) continue;
        var de = (hand - d.a) % TAU; if (de < 0) de += TAU;
        var pulse = d.d <= R ? Math.exp(-de * 2.4) : 0;
        if (de < 0.2 && sec > 0.25) d.lit = 1; // the hand has pointed at it
        ctx.fillStyle = d.col;
        if (d.lit) { ctx.globalAlpha = 0.16 + 0.3 * pulse; ctx.beginPath(); ctx.arc(d.x, d.y, 7 + 5 * pulse, 0, TAU); ctx.fill(); }
        ctx.globalAlpha = d.lit ? 1 : 0.34;
        ctx.beginPath(); ctx.arc(d.x, d.y, d.lit ? 3.1 : 2.1, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.fillStyle = '#93a3ff'; ctx.beginPath(); ctx.arc(cx, cy, 5, 0, TAU); ctx.fill();
      if (!RM && seen && !doc.hidden) raf = requestAnimationFrame(frame);
    }
    function kick() { if (!raf && W && H) raf = requestAnimationFrame(frame); }
    build(); kick();
    var rt = 0;
    win.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { var w = cv.clientWidth, h = cv.clientHeight; if (w !== W || Math.abs(h - H) > 120) { build(); kick(); } }, 150); });
    doc.addEventListener('visibilitychange', kick);
    if ('IntersectionObserver' in win) new IntersectionObserver(function (l) { seen = l[0].isIntersecting; if (seen) kick(); }).observe(cv);
  }

  // ---------- 3. the filter
  var PH = { a: 0.07, b: 0.15, c: 0.69, d: 0.79, e: 0.9 }; // where each part of the scene ends, as a share of the scroll
  function initFilter(D) {
    var sec = $('#filter'), cv = $('#fltDots'); if (!sec || !cv || !cv.getContext) return null;
    var ctx = cv.getContext('2d'), box = cv.parentNode;
    var numEl = $('#fltNum'), numLab = $('#fltNumLabel'), sideA = $('#fltA'), gone = $('#fltGone'), legend = $('#fltLegend'), cap = $('#fltCap'), labA = $('#glabA'), labB = $('#glabB');
    var N = D.read, K = D.kept.length, G = D.groups.length, nNow = D.openNow, nSoon = D.comingUp, nCore = nNow + nSoon, nOther = D.other;
    var rand = rng(11), dots = [], i, gi;
    // Sorted order: what stays comes first (top rows), then the groups, the first one to be set aside last (bottom rows).
    for (i = 0; i < K; i++) dots.push({ g: -1, k: D.kept[i], j: rand() });
    for (gi = G - 1; gi >= 0; gi--) for (i = 0; i < D.groups[gi].n; i++) dots.push({ g: gi, k: null, j: rand() });
    var perm = dots.map(function (_, n) { return n; });
    for (i = perm.length - 1; i > 0; i--) { var s = Math.floor(rand() * (i + 1)), tmp = perm[i]; perm[i] = perm[s]; perm[s] = tmp; }
    dots.forEach(function (d, n) { d.rs = perm[n]; });
    // Where each kept dot sits in the two closing pictures: all core work by type, then open now and coming up by type.
    var coreSorted = D.kept.filter(function (k) { return k.core; }).slice().sort(function (a, b) { return TYPE_ORDER.indexOf(a.t) - TYPE_ORDER.indexOf(b.t); });
    coreSorted.forEach(function (k, n) { k.e = n; });
    var cn = 0, cs = 0, co = 0;
    D.kept.forEach(function (k) { if (!k.core) k.f = co++; else if (k.list === 0) k.f = cn++; else k.f = cs++; });
    var before = [], acc = 0; D.groups.forEach(function (g) { before.push(acc); acc += g.n; });
    gone.innerHTML = D.groups.map(function (g) { return '<li><b>' + fmt(g.n) + '</b><span>' + esc(g.label) + '</span></li>'; }).join('');
    var goneLis = $$('li', gone);
    var caps = ['Each dot is one public record from this week’s reading.', 'BonRadar sorts them by <em>what they are</em>.']
      .concat(D.groups.map(function (g) { return g.why; }))
      .concat(['<b>' + fmt(K) + '</b> left: consultant work you can still go after.', 'The core civil work comes first. The rest is <em>one tap away</em>.', 'Some can be answered today. Others are still on the way.']);

    var W = 0, H = 0, dpr = 1, cols = 1, pitch = 1, gx = 0, gy = 0, r0 = 1, B = {}, last = -1, state = {};
    /** A block of dots: count dots in rows of c, pt apart, centered on (bx, by). */
    function block(count, c, pt, bx, by) {
      count = Math.max(1, count); c = Math.max(1, Math.min(c, count));
      var rws = Math.ceil(count / c);
      return { c: c, pt: pt, rows: rws, x0: bx - c * pt / 2, y0: by - rws * pt / 2, cx: bx, top: by - rws * pt / 2 };
    }
    function at(b, n) { return [b.x0 + (n % b.c + 0.5) * b.pt, b.y0 + (Math.floor(n / b.c) + 0.5) * b.pt]; }
    /** The largest spacing (up to max) at which count dots in rows of c fit a box. */
    function fit(count, c, maxW, maxH, max) { return Math.min(max, maxW / c, maxH / Math.ceil(Math.max(1, count) / c)); }
    function layout() {
      W = box.clientWidth; H = box.clientHeight; if (!W || !H) return;
      dpr = Math.min(2, win.devicePixelRatio || 1);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cols = Math.max(8, Math.ceil(Math.sqrt(N * W / H)));
      var rows = Math.ceil(N / cols);
      pitch = Math.min(W / cols, H / rows); gx = (W - cols * pitch) / 2; gy = (H - rows * pitch) / 2; r0 = Math.max(0.8, pitch * 0.33);
      var labelRoom = W > 620 ? 96 : 84, room = H - labelRoom - 8, mid = labelRoom + room / 2;
      var cAll = Math.ceil(Math.sqrt(K * 2.4));
      B.all = block(K, cAll, fit(K, cAll, W * 0.84, H * 0.6, 30), W / 2, H / 2);
      var cCore = Math.ceil(Math.sqrt(nCore * 1.5)), cOther = Math.ceil(Math.sqrt(nOther * 0.9));
      var pt2 = Math.min(fit(nCore, cCore, W * 0.5, room, 30), fit(nOther, cOther, W * 0.3, room, 30));
      B.core = block(nCore, cCore, pt2, W * 0.31, mid); B.other = block(nOther, cOther, pt2, W * 0.8, mid);
      B.other.top = B.core.top = Math.min(B.core.top, B.other.top);
      var cNow = Math.ceil(Math.sqrt(nNow * 1.2)), cSoon = Math.ceil(Math.sqrt(nSoon * 1.2));
      var pt3 = Math.min(fit(nNow, cNow, W * 0.4, room, 34), fit(nSoon, cSoon, W * 0.4, room, 34));
      B.now = block(nNow, cNow, pt3, W * 0.27, mid); B.soon = block(nSoon, cSoon, pt3, W * 0.73, mid);
      B.now.top = B.soon.top = Math.min(B.now.top, B.soon.top);
      last = -1;
    }
    var mixCache = {};
    function mix(k) { // from the neutral dot color to the red of "set aside", in a few steps
      var q = Math.round(k * 8); if (mixCache[q]) return mixCache[q];
      var t = q / 8; return (mixCache[q] = 'rgb(' + Math.round(lerp(196, 255, t)) + ',' + Math.round(lerp(204, 122, t)) + ',' + Math.round(lerp(230, 133, t)) + ')');
    }
    function set(key, val, fn) { if (state[key] !== val) { state[key] = val; fn(val); } }
    function label(el, on, x, top, html) {
      set(el.id + 'h', html, function (v) { el.innerHTML = v; });
      el.style.left = x + 'px'; el.style.top = top + 'px';
      set(el.id + 'o', on, function (v) { el.classList.toggle('on', v); });
    }
    function draw(p) {
      if (!W || !H) return;
      p = clamp(p); if (Math.abs(p - last) < 0.0004) return; last = p;
      var pA = clamp(p / PH.a), pB = clamp((p - PH.a) / (PH.b - PH.a)), slice = (p - PH.b) / (PH.c - PH.b) * G;
      var pD = clamp((p - PH.c) / (PH.d - PH.c)), pE = clamp((p - PH.d) / (PH.e - PH.d)), pF = clamp((p - PH.e) / (1 - PH.e));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      var key = null, TAU = 6.2832, small = r0 < 1.7;
      function put(x, y, r, color, alpha) {
        if (alpha <= 0.01) return;
        var k2 = color + (alpha * 24 | 0);
        if (k2 !== key) { if (key !== null) ctx.fill(); ctx.beginPath(); ctx.fillStyle = color; ctx.globalAlpha = alpha; key = k2; }
        if (small && r < 1.7) ctx.rect(x - r, y - r, r * 2, r * 2); else { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
      }
      for (var n = 0; n < dots.length; n++) {
        var d = dots[n], q = d.g >= 0 ? slice - d.g : -1;
        if (d.g >= 0 && (p >= PH.c || q >= 1)) continue;
        var show = smooth(clamp((pA * 1.9 - d.j * 0.9)));
        if (show <= 0) continue;
        var tB = easeIO(clamp(pB * 1.3 - d.j * 0.3));
        var x = gx + (lerp(d.rs % cols, n % cols, tB) + 0.5) * pitch, y = gy + (lerp(Math.floor(d.rs / cols), Math.floor(n / cols), tB) + 0.5) * pitch;
        if (d.g >= 0) {
          var color = mix(0), alpha = 0.78 * show;
          if (q > 0) { var fall = smooth(clamp((q - 0.46 - d.j * 0.12) / 0.4)); color = mix(clamp(q / 0.24)); alpha *= 1 - fall; y += fall * pitch * 5; }
          put(x, y, r0, color, alpha);
          continue;
        }
        var k = d.k, r = r0, col = mix(0), al = 0.78 * show;
        if (pD > 0) {
          var tD = easeIO(clamp(pD * 1.45 - d.j * 0.3)), a1 = at(B.all, n);
          x = lerp(x, a1[0], tD); y = lerp(y, a1[1], tD); r = lerp(r0, B.all.pt * 0.34, tD); col = tD > 0.5 ? '#93a3ff' : mix(0); al = lerp(0.78, 1, tD);
        }
        if (pE > 0) {
          var tE = easeIO(clamp(pE * 1.45 - d.j * 0.3)), a2 = k.core ? at(B.core, k.e) : at(B.other, k.f);
          x = lerp(x, a2[0], tE); y = lerp(y, a2[1], tE); r = lerp(r, B.core.pt * 0.34, tE);
          if (tE > 0.45) col = k.core ? (TYPE_COLOR[k.t] || '#93a3ff') : '#7a869e';
          if (!k.core) al = lerp(1, 0.5, tE);
        }
        if (pF > 0) {
          var tF = easeIO(clamp(pF * 1.45 - d.j * 0.3));
          if (k.core) { var a3 = at(k.list === 0 ? B.now : B.soon, k.f); x = lerp(x, a3[0], tF); y = lerp(y, a3[1], tF); r = lerp(r, B.now.pt * 0.34, tF); }
          else al = 0.5 * (1 - tF);
        }
        put(x, y, r, col, al);
      }
      if (key !== null) ctx.fill();
      ctx.globalAlpha = 1;

      // the counter, the list of what was set aside, the caption and the group labels
      var count, gNow = Math.max(0, Math.min(G - 1, Math.floor(slice))), qNow = slice - gNow;
      if (p < PH.a) count = Math.round(N * easeOut(pA));
      else if (p < PH.b || !G) count = p < PH.c ? N : K;
      else if (p < PH.c) count = N - before[gNow] - Math.round(D.groups[gNow].n * smooth(clamp((qNow - 0.3) / 0.5)));
      else count = K;
      set('num', count, function (v) { numEl.textContent = fmt(v); });
      set('lab', p >= PH.c ? 2 : (p >= PH.b && count < N ? 1 : 0), function (v) { numLab.textContent = v === 2 ? 'left on the list' : v === 1 ? 'records left' : 'public records read this week'; });
      set('acc', p >= PH.c, function (v) { numEl.classList.toggle('acc', v); });
      set('side', p >= PH.d + 0.012, function (v) { sideA.classList.toggle('off', v); legend.classList.toggle('on', v); });
      for (var g2 = 0; g2 < G; g2++) set('g' + g2, p >= PH.b && slice - g2 > 0.12, (function (li) { return function (v) { li.classList.toggle('on', v); }; })(goneLis[g2]));
      var ci = p < PH.a * 0.92 ? 0 : p < PH.b ? 1 : p < PH.c ? 2 + gNow : p < PH.d ? 2 + G : p < PH.e ? 3 + G : 4 + G;
      set('cap', ci, function (v) { cap.innerHTML = caps[v]; cap.classList.remove('swap'); void cap.offsetWidth; cap.classList.add('swap'); });
      var inE = p >= PH.d + 0.03 && p < PH.e - 0.004, inF = p >= PH.e + 0.035;
      if (inF) {
        label(labA, nNow > 0, B.now.cx, B.now.top, '<span class="num acc">' + fmt(nNow) + '</span>open now<small>answer them today</small>');
        label(labB, nSoon > 0, B.soon.cx, B.soon.top, '<span class="num warm">' + fmt(nSoon) + '</span>coming up<small>forecasts, not advertised yet</small>');
      } else if (inE) {
        label(labA, nCore > 0, B.core.cx, B.core.top, '<span class="num acc">' + fmt(nCore) + '</span>core civil work<small>drainage, water, roads, general engineering</small>');
        label(labB, nOther > 0, B.other.cx, B.other.top, '<span class="num dim">' + fmt(nOther) + '</span><span class="dim">other A/E work</span><small>buildings, inspection, testing</small>');
      } else { set('glabAo', false, function () { labA.classList.remove('on'); }); set('glabBo', false, function () { labB.classList.remove('on'); }); }
    }
    layout();
    var rt = 0;
    win.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { layout(); update(); }, 120); });
    return function (vh) {
      var r = sec.getBoundingClientRect();
      if (r.bottom < -vh * 0.2 || r.top > vh * 1.2) return;
      if (!W || !H) layout();
      draw((-r.top) / Math.max(1, r.height - vh));
    };
  }

  // ---------- 4. the tour
  function initTour() {
    var tour = $('.tour'), screen = $('#stageScreen'); if (!tour || !screen || RM || !win.matchMedia) return null;
    var mq = win.matchMedia('(min-width: 960px)'), steps = $$('.step', tour), imgs = {}, names = [], cur = { li: null, shot: null }, loaded = false;
    function add(n) { if (n && names.indexOf(n) < 0) names.push(n); }
    steps.forEach(function (st) { add(st.getAttribute('data-shot')); $$('li[data-shot]', st).forEach(function (li) { add(li.getAttribute('data-shot')); }); });
    names.forEach(function (n) { var im = doc.createElement('img'); im.alt = ''; im.decoding = 'async'; im.width = 720; im.height = 1403; screen.appendChild(im); imgs[n] = im; });
    var hl = doc.createElement('div'); hl.className = 'hl'; screen.appendChild(hl);
    function load() { if (loaded || !mq.matches) return; loaded = true; names.forEach(function (n) { imgs[n].src = 'home/shots/' + n + '.webp'; }); }
    if ('IntersectionObserver' in win) new IntersectionObserver(function (l) { if (l[0].isIntersecting) load(); }, { rootMargin: '120% 0px' }).observe(tour); else load();
    if (mq.addEventListener) mq.addEventListener('change', function () { cur.li = null; load(); update(); });
    return function (vh) {
      if (!mq.matches) return;
      var tr = tour.getBoundingClientRect(); if (tr.bottom < 0 || tr.top > vh) return;
      load();
      var step = steps[0], i;
      for (i = 0; i < steps.length; i++) if (steps[i].getBoundingClientRect().top <= vh * 0.6) step = steps[i];
      var lis = $$('.calls li', step), li = lis[0];
      for (i = 0; i < lis.length; i++) if (lis[i].getBoundingClientRect().top <= vh * 0.6) li = lis[i];
      if (!li || li === cur.li) return;
      if (cur.li) cur.li.classList.remove('on');
      li.classList.add('on'); cur.li = li;
      var own = li.getAttribute('data-shot'), shot = own || step.getAttribute('data-shot'), y0 = +((own ? li.getAttribute('data-y0') : step.getAttribute('data-y0')) || 0);
      if (shot !== cur.shot) { if (imgs[cur.shot]) imgs[cur.shot].classList.remove('on'); if (imgs[shot]) imgs[shot].classList.add('on'); cur.shot = shot; }
      var m = /^([\d.]+),([\d.]+),([\d.]+),([\d.]+)$/.exec(li.getAttribute('data-hl') || '');
      if (!m) { hl.classList.remove('on'); return; }
      var pad = 4, x = +m[1] - pad, y = +m[2] - y0 - pad, w = +m[3] + 2 * pad, h = +m[4] + 2 * pad;
      if (y + h < 0 || y > 760) { hl.classList.remove('on'); return; }
      hl.style.left = (x / 390 * 100) + '%'; hl.style.top = (y / 760 * 100) + '%'; hl.style.width = (w / 390 * 100) + '%'; hl.style.height = (h / 760 * 100) + '%';
      hl.setAttribute('data-tone', li.getAttribute('data-tone') || '');
      hl.classList.add('on');
    };
  }

  // ---------- one scroll loop for every scene
  var scenes = [], queued = false;
  function update() { queued = false; var vh = win.innerHeight; for (var i = 0; i < scenes.length; i++) scenes[i](vh); }
  function onScroll() { if (!queued) { queued = true; requestAnimationFrame(update); } }
  function addScene(fn) { if (fn) scenes.push(fn); }

  clusters();
  initReveal();
  initHero();
  addScene(initSay());
  addScene(initTour());
  win.addEventListener('scroll', onScroll, { passive: true });
  win.addEventListener('resize', onScroll);
  update();

  // Today's numbers. The filter scene needs them, so it is switched on only once they are here; if they never arrive, the plain list stays.
  if (win.fetch && Stats) {
    fetch('home/stats.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (s) {
      if (!Stats.valid(s)) throw new Error('shape');
      var D = Stats.derive(s, Stats.todayCentral());
      fill(D);
      if (!RM && D.kept.length && D.groups.length) { root.classList.add('flt'); addScene(initFilter(D)); }
      update();
    }).catch(function () { root.classList.remove('flt'); });
  }
})();
