#!/usr/bin/env node
// The weekly email as a designed message: the same lists scripts/digest.js builds, drawn in BonRadar's look.
// render(week) returns { subject, preheader, html, text }. Pure: no files, no network, so it is tested like any other rule.
//
// The look: a night band with the logo, one sentence that says the week, and the days of the week with one gold dot per
// deadline; then the lists on white, each bid with its date in a tile; then a night band with the one button.
// It is written for mail programs, not browsers: tables for layout, every style on the element itself, sizes in pixels,
// fonts every computer has (Georgia and the system sans). The <style> block only adds what a mail program may ignore
// without harm: the site's own fonts, wider margins on a desktop, and the night colors where the reader's mail is dark.
// The only picture is the logo, carried inside the message (cid:logo), so there is no picture to block or to fetch. The one
// thing a mail program may fetch is the site's serif font, and only the few that load fonts do (Apple Mail).
'use strict';
const P = require('../radar/pursue.js');

const C = {
  night: '#0a0f1c', onNight: '#e8edf6', dimNight: '#9aa8c0', faintNight: '#6f7d96', lineNight: '#243049', acc: '#93a3ff', accInk: '#0b1030', gold: '#f6bd4b',
  page: '#f3f5f9', paper: '#ffffff', ink: '#0d1626', mid: '#36425b', dim: '#5b6780', faint: '#8a95aa', line: '#e3e8f0', tile: '#f1f4f9', link: '#2f45c4', warm: '#b86200', hot: '#c0263b'
};
const SERIF = 'Georgia,serif', SANS = "system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const FONTS = 'https://lbonil3.github.io/radars/home/fonts/';
// A title is cut at TITLE_MAX letters. Two different bids whose titles would then read the same (Phase 3 and Phase 4 of one
// project) are cut a little after the place where they differ, at most at TITLE_TWIN, so they can be told apart.
const TITLE_MAX = 110, TITLE_TWIN = 220, TWIN_TAIL = 30;
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim();
/** A long title cut at a word, so one bid never takes half a phone screen. The link still goes to the full notice. */
function clamp(s, max) {
  s = tidy(s); if (s.length <= max) return s;
  const cut = s.slice(0, max - 1), at = cut.lastIndexOf(' ');
  return (at > max * .6 ? cut.slice(0, at) : cut).replace(/[\s,;:(\-–]+$/, '') + '…';
}
const parts = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? { y: +m[1], m: +m[2] - 1, d: +m[3], wd: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay() } : null; };
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));

/** When a bid is due or expected, in the three shapes the email needs: the date tile, a short form, and words. */
function when(it, today) {
  const p = parts(it.due || it.date), year = (parts(today) || {}).y;
  if (it.due && p) {
    if (it.days > 365) return { label: 'open all year', short: 'all year', words: 'open all year' };
    const rel = it.days === 0 ? 'today' : it.days === 1 ? 'tomorrow' : '';
    return { top: WD[p.wd], big: String(p.d), sub: MON[p.m], short: MON[p.m] + ' ' + p.d, words: 'due ' + WD[p.wd] + ', ' + MON[p.m] + ' ' + p.d, rel, tone: rel === 'today' ? 'hot' : rel === 'tomorrow' ? 'warm' : '' };
  }
  if (it.announced) return { label: 'no date yet', short: 'no date yet', words: 'announced, no date yet', soon: true };
  if (it.undated || !p) return { label: 'no date', short: 'no date', words: 'on a forecast list, no date given', soon: true };
  const q = /^(\d)(?:st|nd|rd|th) Quarter (\d{4})$/i.exec(tidy(it.dateText));
  if (q) return { big: 'Q' + q[1], sub: q[2], short: 'Q' + q[1] + ' ' + q[2], words: 'expected ' + tidy(it.dateText), soon: true };
  if (tidy(it.dateText)) return { label: tidy(it.dateText), short: tidy(it.dateText), words: 'expected ' + tidy(it.dateText), soon: true };
  if (p.d === 1) return { big: MON[p.m], sub: String(p.y), short: MON[p.m] + ' ' + p.y, words: 'expected ' + P.monthLabel(it.date), soon: true };
  const far = p.y !== year;
  return { top: WD[p.wd], big: String(p.d), sub: MON[p.m] + (far ? ' ' + p.y : ''), short: MON[p.m] + ' ' + p.d + (far ? ', ' + p.y : ''), words: 'expected ' + WD[p.wd] + ', ' + MON[p.m] + ' ' + p.d + (far ? ', ' + p.y : ''), soon: true };
}

/** What every row needs to know: the day, the app's address, and which titles need more room (see TITLE_MAX). */
function context(week) {
  const seen = {}, long = {};
  week.sections.forEach((s) => s.core.concat(s.rest).forEach((it) => { const full = tidy(it.title), cut = clamp(full, TITLE_MAX); (seen[cut] = seen[cut] || new Set()).add(full); }));
  Object.keys(seen).forEach((cut) => {
    const twins = [...seen[cut]]; if (twins.length < 2) return;
    let same = 0; while (twins.every((t) => same < t.length && t[same] === twins[0][same])) same++;
    twins.forEach((full) => { long[full] = Math.min(TITLE_TWIN, Math.max(TITLE_MAX, same + TWIN_TAIL)); });
  });
  return { today: week.today, app: week.app, long };
}
/** One bid as the email shows it. week: context(week). */
function view(it, week) {
  const client = tidy(it.agency), raw = tidy(it.place);
  // "Harris County" in "Harris County, TX" is said once
  const place = raw.toLowerCase().indexOf(client.toLowerCase() + ',') === 0 ? raw.slice(client.length + 1).trim() : raw;
  const w = when(it, week.today);
  const extra = [it.twin && it.num ? 'No. ' + tidy(it.num) : '', w.soon ? w.words : '', it.money && it.money.kind === 'stated' ? it.money.short : '', it.early ? 'sources sought' : '', it.designBuild ? 'design-build' : ''].filter(Boolean);
  const full = tidy(it.title);
  return { title: clamp(full, (week.long && week.long[full]) || TITLE_MAX), full, url: ((it.links || [])[0] || {}).url || week.app, client, place, type: it.typeLabel || '', extra, when: w, texas: P.inTexas(it) };
}

/** The sentence at the top: the week in words. */
function headline(c, hasPrev) {
  const due = c.week ? plural(c.week, 'deadline') + ' this week' : 'Nothing due this week';
  if (!hasPrev) return due + '.';
  if (c.fresh) return due + (c.week ? ' and ' : ', and ') + plural(c.fresh, 'new notice') + '.';
  if (c.freshSoon) return due + (c.week ? ' and ' : ', and ') + c.freshSoon + ' new on Coming up.';
  return due + ', nothing new.';
}
function subject(c) {
  const bits = [c.week ? c.week + ' due this week' : '', c.fresh ? c.fresh + ' new' : !c.week && c.freshSoon ? c.freshSoon + ' new on Coming up' : ''].filter(Boolean);
  return 'BonRadar: ' + (bits.length ? bits.join(', ') : 'this week');
}
const SECTION = { new: 'New since last week', week: 'Due this week', soon: 'New on Coming up' };
const REST = 'Other A/E work', REST_NOTE = 'inspection, geotech, buildings and the like';

// ---------- HTML ----------
// Gmail cuts an email off after about 102 KB of HTML, so the markup is kept small: the font is named once per cell and the
// rest inherits it, and class names are one letter. The classes only serve the <style> block (site fonts, night colors):
// s serif, i ink, m client name, d dim text, f faint, r hairline, t date tile, l link, w warm, h hot, n note.
const fz = (size, lh, weight) => 'font-size:' + size + 'px;line-height:' + lh + 'px' + (weight ? ';font-weight:' + weight : '');
const sans = 'font-family:' + SANS, serif = 'font-family:' + SERIF;
const tbl = (attrs) => '<table role="presentation" cellpadding="0" cellspacing="0" border="0"' + (attrs ? ' ' + attrs : '') + '>';
const TONE = { hot: ['h', C.hot], warm: ['w', C.warm] };

function tile(w) {
  const tone = TONE[w.tone] || ['d', C.dim], num = TONE[w.tone] || ['i', C.ink];
  const open = tbl('width="54"') + '<tr><td class="t ' + tone[0] + '" align="center" bgcolor="' + C.tile + '" style="border-radius:10px;padding:' + (w.label ? '13px 3px' : '7px 0 8px') + ';' + sans + ';' + fz(11, 14, w.tone ? 700 : 0) + ';color:' + tone[1] + '">';
  return open + (w.label ? esc(w.label) : (esc(w.top) || '&nbsp;') + '<div class="s ' + num[0] + '" style="' + serif + ';' + fz(w.big.length > 2 ? 19 : 24, 27, 400) + ';color:' + num[1] + '">' + esc(w.big) + '</div>' + esc(w.sub)) + '</td></tr></table>';
}
const client = (v) => v.client ? '<span class="m" style="color:' + C.mid + ';font-weight:600">' + esc(v.client) + '</span>' : '';
const relWord = (w) => w.rel ? '<b class="' + TONE[w.tone][0] + '" style="color:' + TONE[w.tone][1] + '">Due ' + w.rel + '</b>&nbsp;&nbsp;' : '';
const rule = (first) => first ? '' : 'border-top:1px solid ' + C.line + ';';
const link = (v, size, lh, weight) => '<a class="i" href="' + esc(v.url) + '" style="' + fz(size, lh, weight) + ';color:' + C.ink + ';text-decoration:none">' + esc(v.title) + '</a>';

/** A bid of the firm's own kind of work: date tile, title, client and place, kind of work. */
function row(v, first) {
  return '<tr><td class="r" width="54" valign="top" style="' + rule(first) + 'padding:14px 0">' + tile(v.when) + '</td>'
    + '<td class="r" valign="top" style="' + rule(first) + 'padding:13px 0 14px 14px;' + sans + '">' + link(v, 16, 22, 600)
    + (v.client || v.place ? '<div class="d" style="' + fz(14, 20) + ';color:' + C.dim + ';padding-top:3px">' + client(v) + (v.client && v.place ? '&nbsp;&nbsp;' : '') + esc(v.place) + '</div>' : '')
    + '<div class="d" style="' + fz(13, 19) + ';color:' + C.dim + ';padding-top:1px">' + relWord(v.when) + esc([v.type].concat(v.extra).filter(Boolean).join(', ')) + '</div></td></tr>';
}
/** Other A/E work, quieter: the date as a word, a smaller title, one line under it. */
function slim(v, first) {
  const tone = TONE[v.when.tone] || ['d', C.dim];
  return '<tr><td class="r ' + tone[0] + '" width="54" valign="top" style="' + rule(first) + 'padding:10px 0;' + sans + ';' + fz(12, 20, v.when.tone ? 700 : 0) + ';color:' + tone[1] + '">' + esc(v.when.short) + '</td>'
    + '<td class="r" valign="top" style="' + rule(first) + 'padding:9px 0 10px 14px;' + sans + '">' + link(v, 14, 20, 500)
    + '<div class="d" style="' + fz(12.5, 18) + ';color:' + C.dim + ';padding-top:2px">' + relWord(v.when) + client(v) + (v.client ? '&nbsp;&nbsp;' : '') + esc([v.place, v.type].concat(v.extra).filter(Boolean).join(', ')) + '</div></td></tr>';
}
const label = (text, pad) => '<tr><td colspan="2" class="d" style="' + sans + ';' + fz(12, 16, 600) + ';color:' + C.dim + ';padding:' + pad + 'px 0 2px">' + esc(text) + '</td></tr>';
const more = (n, app) => '<tr><td colspan="2" class="r" style="border-top:1px solid ' + C.line + ';padding:11px 0 2px;' + sans + ';' + fz(14, 20, 600) + '"><a class="l" href="' + esc(app) + '" style="color:' + C.link + ';text-decoration:none">and ' + n + ' more in the app</a></td></tr>';

/** One group of rows. Texas comes first, as in the app; the two parts are named only when the list holds both. */
function rows(items, draw, week) {
  const vs = items.map((it) => view(it, week)), mixed = vs.some((v) => v.texas) && vs.some((v) => !v.texas);
  let out = '', part = null;
  vs.forEach((v) => {
    const first = mixed && v.texas !== part;
    if (first) { out += label(v.texas ? 'Texas' : 'Other states', part === null ? 6 : 16); part = v.texas; }
    out += draw(v, first || (!mixed && !out));
  });
  return out;
}
function section(s, week, first) {
  let body = rows(s.core, row, week);
  if (s.coreMore) body += more(s.coreMore, week.app);
  if (s.rest.length) {
    body += '<tr><td colspan="2" class="d" style="padding:' + (s.core.length ? 24 : 4) + 'px 0 4px;' + sans + ';' + fz(14, 20) + ';color:' + C.dim + '"><b class="i" style="color:' + C.ink + '">' + REST + '</b>&nbsp; ' + REST_NOTE + '</td></tr>';
    body += rows(s.rest, slim, week);
    if (s.restMore) body += more(s.restMore, week.app);
  }
  return '<tr><td class="p" style="padding:' + (first ? 30 : 38) + 'px 28px 0">'
    + tbl('width="100%"') + '<tr><td class="s i" style="' + serif + ';' + fz(25, 30, 400) + ';color:' + C.ink + '">' + esc(SECTION[s.id] || s.title) + '</td>'
    + '<td class="s f" align="right" valign="bottom" style="' + serif + ';' + fz(25, 30, 400) + ';color:' + C.faint + '">' + s.count + '</td></tr></table>'
    + (s.note ? '<div class="d" style="' + sans + ';' + fz(14, 20) + ';color:' + C.dim + ';padding-top:4px">' + esc(s.note) + '</div>' : '')
    + tbl('width="100%" style="margin-top:8px"') + body + '</table></td></tr>';
}
/** The days of the week, one gold dot per deadline. */
function strip(days) {
  const dots = (n) => { if (!n) return '&nbsp;'; const k = Math.min(n, 9), r = []; for (let i = 0; i < k; i += 3) r.push('●'.repeat(Math.min(3, k - i))); return r.join('<br>') + (n > k ? '<br><span style="font-size:10px;letter-spacing:0">+' + (n - k) + '</span>' : ''); };
  return tbl('width="100%" style="margin-top:24px"') + '<tr>' + days.map((d) => { const p = parts(d.iso); return '<td width="12.5%" align="center" valign="top" style="' + sans + ';' + fz(11, 14) + ';color:' + C.dimNight + '">' + WD[p.wd]
    + '<div class="s" style="' + serif + ';' + fz(24, 30) + ';color:' + (d.n ? C.onNight : C.faintNight) + '">' + p.d + '</div>'
    + '<div style="font-family:Arial,sans-serif;font-size:11px;line-height:14px;letter-spacing:2px;color:' + C.gold + ';padding:3px 0 0 2px">' + dots(d.n) + '</div></td>'; }).join('') + '</tr></table>';
}

const STYLE = '@media screen{'
  + '@font-face{font-family:Newsreader;font-style:normal;font-weight:400 600;src:url(' + FONTS + 'newsreader-latin-wght-normal.woff2) format("woff2")}'
  + '.s{font-family:Newsreader,' + SERIF + '!important}}'
  + 'a{text-decoration:none}'
  + '@media (min-width:641px){.o{padding:28px 16px!important}.hero{border-radius:18px 18px 0 0}.foot{border-radius:0 0 18px 18px}.say{font-size:36px!important;line-height:42px!important}}'
  + '@media (max-width:480px){.p{padding-left:20px!important;padding-right:20px!important}}'
  + '@media (prefers-color-scheme:dark){.page{background:#05070d!important}.paper{background:#111827!important}.i{color:#e8edf6!important}.m{color:#c5cee2!important}'
  + '.d{color:#9aa8c0!important}.f{color:#6f7d96!important}.t{background:#1a2438!important}.r{border-color:#243049!important}.l{color:#93a3ff!important}'
  + '.w{color:#f6bd4b!important}.h{color:#ff7a85!important}.n{background:#2a1a1f!important}}';

/** week: what scripts/digest.js compose() returns as .week. opts.logo: the address of the logo picture (cid:logo in the email). opts.issue: where to stop the email. */
function html(week, opts) {
  opts = opts || {};
  const c = week.counts, head = headline(c, week.hasPrev), ctx = context(week);
  const logo = '<img src="' + esc(opts.logo || 'cid:logo') + '" width="131" height="36" alt="BonRadar" style="display:block;border:0;outline:0;' + serif + ';' + fz(22, 36) + ';font-style:italic;color:' + C.onNight + '">';
  const stale = (week.stale || []).map((t) => '<tr><td class="p" style="padding:22px 28px 0">' + tbl('width="100%"') + '<tr><td class="n i" bgcolor="#fdf1f2" style="border-left:3px solid ' + C.hot + ';padding:12px 14px;' + sans + ';' + fz(14, 20) + ';color:' + C.ink + '">' + esc(t) + '</td></tr></table></td></tr>').join('');
  const say = (t, pad) => '<tr><td class="p d" style="padding:' + pad + 'px 28px 0;' + sans + ';' + fz(14, 20) + ';color:' + C.dim + '">' + t + '</td></tr>';
  const noPrev = week.hasPrev ? '' : say('No earlier snapshot to compare with, so nothing is marked new this week.', 22);
  const empty = week.sections.length ? '' : say('Nothing new and nothing due this week.', 30);
  return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">'
    + '<title>' + esc(subject(c)) + '</title><style>' + STYLE + '</style></head>'
    + '<body class="page" style="margin:0;padding:0;background:' + C.page + ';-webkit-text-size-adjust:100%">'
    + '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">' + esc(preheader(week)) + '</div>'
    + tbl('width="100%" class="page" bgcolor="' + C.page + '"') + '<tr><td class="o" align="center" style="padding:0">'
    + '<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->'
    + tbl('width="100%" style="max-width:600px;margin:0 auto"')
    // the night band: logo, the week in a sentence, the days
    + '<tr><td class="hero p" bgcolor="' + C.night + '" style="background:' + C.night + ';background-image:radial-gradient(120% 130% at 18% 0%,#18213d 0,#0c1222 58%,#0a0f1c 100%);padding:26px 28px 24px;' + sans + '">'
    + tbl('width="100%"') + '<tr><td>' + logo + '</td><td align="right" style="' + sans + ';' + fz(13, 18) + ';color:' + C.dimNight + '">' + esc(week.dateLong) + '</td></tr></table>'
    + '<div class="s say" style="' + serif + ';' + fz(30, 36) + ';color:' + C.onNight + ';padding-top:30px;letter-spacing:-.2px">' + esc(head) + '</div>'
    + strip(week.days)
    + '<div style="' + fz(13, 19) + ';color:' + C.dimNight + ';padding-top:16px;border-top:1px solid ' + C.lineNight + ';margin-top:18px">' + c.open + ' open now, ' + c.soon + ' coming up</div>'
    + '</td></tr>'
    // the lists
    + '<tr><td class="paper" bgcolor="' + C.paper + '" style="padding:0 0 34px">' + tbl('width="100%"')
    + stale + noPrev + empty + week.sections.map((s, i) => section(s, ctx, i === 0)).join('') + '</table></td></tr>'
    // the night band at the foot: the one button, and what the lists are
    + '<tr><td class="foot p" bgcolor="' + C.night + '" style="background:' + C.night + ';padding:28px 28px 30px;' + sans + '">'
    + tbl() + '<tr><td bgcolor="' + C.acc + '" style="border-radius:999px"><a href="' + esc(week.app) + '" style="display:inline-block;padding:13px 26px;' + sans + ';' + fz(15, 20, 700) + ';color:' + C.accInk + ';text-decoration:none">Open BonRadar</a></td></tr></table>'
    + '<div style="' + fz(12.5, 19) + ';color:' + C.dimNight + ';padding-top:20px">The same lists as the app: consultant work only, each bid once. Amounts and dates are as each source states them. Every title opens the source notice.</div>'
    + '<div style="' + fz(12.5, 19) + ';color:' + C.faintNight + ';padding-top:10px">Sent once a week, after the Sunday data update.' + (opts.issue ? ' To stop it, close <a href="' + esc(opts.issue) + '" style="color:' + C.dimNight + ';text-decoration:underline">the weekly digest issue</a> on GitHub.' : '') + '</div>'
    + '</td></tr></table>'
    + '<!--[if mso]></td></tr></table><![endif]-->'
    + '</td></tr></table></body></html>\n';
}

/** The line a mail program shows after the subject. */
function preheader(week) {
  const first = (week.sections.find((s) => s.id === 'week') || { core: [], rest: [] }), it = first.core[0] || first.rest[0];
  const c = week.counts;
  return (it ? 'Next: ' + when(it, week.today).words.replace(/^due /, '') + ', ' + clamp(it.title, 70) + '. ' : '') + c.open + ' open now, ' + c.soon + ' coming up.';
}

// ---------- plain text, for mail programs that show no HTML ----------
function text(week, opts) {
  opts = opts || {};
  const c = week.counts, out = ['BonRadar, ' + week.dateLong, '', headline(c, week.hasPrev), c.open + ' open now, ' + c.soon + ' coming up', ''];
  (week.stale || []).forEach((t) => out.push('! ' + t, ''));
  const ctx = context(week);
  const one = (it) => { const v = view(it, ctx); out.push('* ' + v.title, '  ' + [v.when.soon ? '' : v.when.words + (v.when.rel ? ' (' + v.when.rel + ')' : ''), v.client, v.place, v.type].concat(v.extra).filter(Boolean).join(', '), '  ' + v.url, ''); };
  week.sections.forEach((s) => {
    out.push((SECTION[s.id] || s.title).toUpperCase() + ' (' + s.count + ')', '');
    if (s.note) out.push(s.note, '');
    s.core.forEach(one);
    if (s.coreMore) out.push('and ' + s.coreMore + ' more in the app', '');
    if (s.rest.length) { out.push(REST + ' (' + REST_NOTE + ')', ''); s.rest.forEach(one); if (s.restMore) out.push('and ' + s.restMore + ' more in the app', ''); }
  });
  out.push('Open BonRadar: ' + week.app, '', 'The same lists as the app: consultant work only, each bid once. Amounts and dates are as each source states them.');
  if (opts.issue) out.push('To stop this email, close the weekly digest issue: ' + opts.issue);
  return out.join('\n') + '\n';
}

// Gmail shows only the first 102 KB or so of an email's HTML and hides the rest behind a link. An ordinary week is about
// 60 KB. A week with every list full and long addresses could pass the limit, so such a week shows fewer rows per list
// and counts the others in its "and N more in the app" line.
const BUDGET = 96000, ROWS = [Infinity, 9, 7, 5, 4, 3];
function trim(week, max) {
  if (max === Infinity) return week;
  const cut = (s) => Object.assign({}, s, { core: s.core.slice(0, max), coreMore: s.coreMore + Math.max(0, s.core.length - max), rest: s.rest.slice(0, max), restMore: s.restMore + Math.max(0, s.rest.length - max) });
  return Object.assign({}, week, { sections: week.sections.map(cut) });
}
/** The email: { subject, preheader, html, text }. opts: see html(). */
function render(week, opts) {
  let fit = week, page = '';
  for (const max of ROWS) { fit = trim(week, max); page = html(fit, opts); if (Buffer.byteLength(page) <= BUDGET) break; }
  return { subject: subject(week.counts), preheader: preheader(week), html: page, text: text(fit, opts) };
}
module.exports = { render, html, text, subject, headline, preheader, context, view, when, clamp, TITLE_MAX, BUDGET };
