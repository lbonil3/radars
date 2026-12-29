/* Other public places where a client posts what its council decided (Node module; used by build-local-awards.js and tests).
   Most councils are read from Legistar. Since December 2026 Legistar refuses every outside reader, so a client that also publishes
   its meetings somewhere else is read there for the meetings Legistar's records do not cover:
     City of Austin      the council's own meeting pages on austintexas.gov (every agenda item in full), with the city's
                         "Actions taken by Council" page of the same meeting for the outcome of each item
     City of Dallas      the "Dallas City Council Voting Record" on Dallas OpenData (one row per council member per item, with the
                         final action); the city publishes it a few weeks after each meeting
     Harris County       the agenda document of each Commissioners Court meeting, linked from the county's video archive, with the
                         County Clerk's "results" document of the same meeting (every item is approved as presented except the listed ones)
     City of Fort Worth  the agenda document of each council meeting on fortworthtexas.gov (the city left Legistar in June 2026).
                         It gives no outcome, so these records say "on the agenda"
   Each route gives back plain agenda items shaped like the Legistar API's (MatterTitle, MatterAgendaDate, MatterStatusName ...),
   so the same rules as for Legistar decide what is an engineering award and who won it (local-awards-parse.js). Nothing is inferred:
   an item whose outcome the source does not give is marked FromAgenda, and the record then says it was read from the agenda.
   A caller may pass io.seen: it is then told every item of every agenda read (its wording, day, link and outcome), whatever the
   item is about. build-signals.js uses that to find the items that come before a design contract.
   The reader says who it is (the refresh's own User-Agent) and never tries to pass as something else where a site refuses it.
   Looked at and not used: McKinney (the city's site and its agenda documents refuse the reader), Galveston County (its site refuses
   the reader), Round Rock (its meeting archive asks automated readers to stay out, in robots.txt), NTMWD (agendas name no firm, and
   the board's minutes are scanned pictures). */
'use strict';
const LP = require('./local-awards-parse.js'), BP = require('./build-peps.js');

const WORDS = ['ngineering', 'nspection', 'urvey', 'rchitect', 'esign', 'eotechnical', 'aterials testing'];
const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const norm = (s) => String(s || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
const key = (s) => norm(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const pad = (n) => (n < 10 ? '0' : '') + n;

// ---- City of Austin: www.austintexas.gov/council/<year>/<yyyymmdd>-reg
const AUSTIN = 'https://www.austintexas.gov';
/** The council's voting meetings on a year's index page (regular and special called; work sessions and committees decide nothing). */
function austinMeetings(html) {
  const out = [], seen = {}, re = /href="([^"]*?\/(\d{4})\/(\d{4})(\d{2})(\d{2})-(reg|spec)(?:\.html?)?)"/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    if (m[2] !== m[3]) continue;
    const date = m[3] + '-' + m[4] + '-' + m[5], k = date + m[6];
    if (seen[k]) continue; seen[k] = 1;
    out.push({ date, kind: m[6], key: m[3] + m[4] + m[5] + m[6], url: new URL(m[1].replace(/&amp;/g, '&'), AUSTIN + '/').href });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
/** One meeting page -> its numbered items, each with the full wording, and the address of the meeting's "Actions taken" page.
    The page gives each item a heading "Item 13 - December 3, 2026", the item's wording, then its backup documents. */
function austinItems(html) {
  const raw = String(html || ''), t = LP.htmlText(raw), items = [], seen = {};
  const head = /^[ \t]*Item[ \t]+(\d{1,3})[ \t]*[-–][ \t]*([A-Z][a-z]+)[ \t]+(\d{1,2}),[ \t]*(\d{4})[ \t]*$/gm, marks = [];
  let m;
  while ((m = head.exec(t))) marks.push({ n: +m[1], at: m.index, end: head.lastIndex, date: MONTHS[m[2].toLowerCase()] ? m[4] + '-' + pad(MONTHS[m[2].toLowerCase()]) + '-' + pad(+m[3]) : null });
  marks.forEach((k, i) => {
    let body = t.slice(k.end, i + 1 < marks.length ? marks[i + 1].at : t.length);
    const stop = body.search(/\n[ \t]*(?:Work Papers and Other Backup Documentation|Return to top|Executed (?:Resolution|Ordinance)|There are no (?:documents|work papers))/i);
    if (stop >= 0) body = body.slice(0, stop);
    const text = norm(body);
    if (!text || seen[k.n]) return; seen[k.n] = 1;
    items.push({ n: k.n, text, date: k.date });
  });
  const a = /https?:\/\/[^"'\s<>]*action_notes\.cfm\?mid=\d+/i.exec(raw.replace(/&amp;/g, '&'));
  return { items, actions: a ? a[0].replace(/^http:/, 'https:') : null };
}
/** The "Actions taken by Council" page of one meeting: the action written under each item, found by the item's own wording
    ("13. Authorize an amendment to ..." and, on the next line, "Approved on Consent"). The city calls the page tentative. */
const ACTION = /^(?:approved|adopted|passed|postponed|withdrawn|denied|failed|not approved|no action|discussed|conducted|closed|received|referred|tabled|continued)\b/i;
function austinActions(html, items) {
  const lines = LP.htmlText(html).split('\n').map(norm).filter(Boolean), out = {};
  const keys = lines.map((l) => key(l.replace(/^\d{1,3}\.\s*/, '')));
  (items || []).forEach((it) => {
    const want = key(it.text).slice(0, 60); if (want.length < 20) return;
    for (let i = 0; i < lines.length; i++) {
      if (keys[i].slice(0, want.length) !== want) continue;
      const num = /^(\d{1,3})\.\s/.exec(lines[i]); if (num && +num[1] !== it.n) continue;
      // the action sits on the line after the wording; on a page that keeps both on one line, at its end
      const tail = /\s((?:Approved|Adopted|Postponed|Withdrawn|Denied)\b[^.]{0,80})$/.exec(lines[i]);
      if (tail && keys[i].length >= key(it.text).length + 8) { out[it.n] = tail[1]; break; }
      for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) { if (/^\d{1,3}\.\s/.test(lines[j])) break; if (ACTION.test(lines[j])) { out[it.n] = lines[j].slice(0, 120); break; } }
      break;
    }
  });
  return out;
}
/** An action's wording -> was the item approved? null when the wording says neither. */
function decided(action) {
  const a = String(action || '');
  if (!a) return null;
  if (/^(?:approved|adopted|passed)\b/i.test(a) && !/\bnot\b/i.test(a)) return true;
  if (/postponed|withdrawn|denied|failed|not approved|no action|tabled|continued|deferred|deleted|remanded|held/i.test(a)) return false;
  return null;
}
async function austin(since, today, io) {
  const items = [], read = [];
  for (let y = +since.slice(0, 4); y <= +today.slice(0, 4); y++) {
    const list = austinMeetings(await io.text(AUSTIN + '/council/' + y + '/' + y + '_master_index')).filter((mt) => mt.date >= since && mt.date < today);
    for (const mt of list) {
      const page = austinItems(await io.text(mt.url));
      let acts = null;
      if (page.actions) { try { acts = austinActions(await io.text(page.actions), page.items); } catch (e) { acts = null; } }
      read.push({ key: mt.key, date: mt.date, items: page.items.length, outcome: !!(acts && Object.keys(acts).length) });
      page.items.forEach((it) => {
        const act = acts ? acts[it.n] : undefined, ok = decided(act);
        if (io.seen) io.seen({ route: 'austin', date: mt.date, n: it.n, text: it.text, url: mt.url + '#' + ('00' + it.n).slice(-3), ok: ok === true ? true : ok === false || (act && ok === null) ? false : null, meeting: mt.key });
        if (!worth(it.text)) return;
        // postponed, withdrawn or denied: not an award. Some other action (a hearing held, a briefing): not an approval either.
        if (ok === false || (act && ok === null)) return;
        // approved: a record like any other. No action read for the item (the page is not posted yet): the item as put on the agenda.
        items.push({ MatterId: mt.key + '-' + it.n, MatterTitle: it.text, MatterAgendaDate: mt.date, MatterPassedDate: ok ? mt.date : null, MatterStatusName: ok ? act : 'On the agenda', MatterTypeName: 'Agenda item', FromAgenda: !ok, url: mt.url + '#' + ('00' + it.n).slice(-3), meeting: mt.key });
      });
    }
  }
  return { items, meetings: read };
}

// ---- City of Dallas: the council's voting record on Dallas OpenData (Socrata dataset ts5d-gdq6)
const DALLAS = 'https://www.dallasopendata.com/resource/ts5d-gdq6.json', DALLAS_PAGE = 'https://www.dallasopendata.com/d/ts5d-gdq6';
function dallasUrl(since, words) {
  const cols = 'date,agenda_item_number,item_type,final_action_taken,agenda_item_description,agenda_id';
  const where = "date >= '" + since + "T00:00:00' AND (" + (words || WORDS).map((w) => "agenda_item_description like '%" + w + "%'").join(' OR ') + ')';
  return DALLAS + '?$select=' + encodeURIComponent(cols) + '&$group=' + encodeURIComponent(cols) + '&$where=' + encodeURIComponent(where) + '&$order=' + encodeURIComponent('date DESC') + '&$limit=5000';
}
/** Rows of the voting record (one per item after grouping; one per council member when not grouped) -> one item per agenda item. */
function dallasItems(rows, today) {
  const out = [], seen = {};
  (Array.isArray(rows) ? rows : []).forEach((r) => {
    const date = String(r.date || '').slice(0, 10), text = norm(r.agenda_item_description), act = norm(r.final_action_taken);
    const id = norm(r.agenda_id) || (date.replace(/-/g, '') + '_' + norm(r.item_type) + '_' + norm(r.agenda_item_number));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !text || seen[id] || (today && date >= today)) return; seen[id] = 1;
    const ok = decided(act);
    out.push({ MatterId: id, MatterTitle: text, MatterAgendaDate: date, MatterPassedDate: ok ? date : null, MatterStatusName: act || 'No action recorded', MatterTypeName: norm(r.item_type) || 'AGENDA', url: DALLAS_PAGE, meeting: date.replace(/-/g, '') });
  });
  return out;
}
async function dallas(since, today, io) {
  const items = dallasItems(await io.json(dallasUrl(since)), today), days = {};
  items.forEach((i) => { days[i.MatterAgendaDate] = (days[i.MatterAgendaDate] || 0) + 1; });
  return { items: items.filter((i) => worth(i.MatterTitle)), meetings: Object.keys(days).sort().map((d) => ({ key: d.replace(/-/g, ''), date: d, items: days[d], outcome: true })) };
}

/** An agenda document in which no item is found is left out and named (skipped). When that is every document of the read, the
    client has most likely changed its layout: the read fails, so the Intel room says the source was not read instead of going quiet. */
function unread(got) {
  if (got.skipped.length && !got.meetings.length) throw new Error('no agenda could be read (' + got.skipped.map((k) => k.date + ': ' + k.why).slice(0, 3).join('; ') + ')');
  return got;
}

// ---- Harris County: the Commissioners Court agenda (a PDF linked from the county's video archive) and the County Clerk's results
const HC_VIDEO = 'https://harriscountytx.new.swagit.com', HC_ARCHIVE = HC_VIDEO + '/views/54', HC_CLERK = 'https://www.cclerk.hctx.net';
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** The court's meetings on the archive page: one table row each, "Commissioners Court | Dec 17, 2026 | ... Agenda". Oldest first. */
function harrisMeetings(html) {
  const out = [], seen = {};
  String(html || '').split(/<tr[\s>]/i).slice(1).forEach((row) => {
    const v = /href="\/videos\/(\d+)"[^>]*>\s*([^<]*?)\s*</i.exec(row), d = /<td[^>]*>\s*([A-Z][a-z]{2})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})\s*</.exec(row), a = /href="(\/videos\/(\d+)\/agenda)"/i.exec(row);
    if (!v || !d || !a || a[2] !== v[1] || seen[v[1]] || !/commissioners court/i.test(v[2]) || MON.indexOf(d[1].toLowerCase()) < 0) return;
    seen[v[1]] = 1;
    out.push({ key: v[1], date: d[3] + '-' + pad(MON.indexOf(d[1].toLowerCase()) + 1) + '-' + pad(+d[2]), name: norm(v[2]), url: HC_VIDEO + a[1] });
  });
  return out.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
}
/** One agenda (pdftotext -layout) -> { date, items: [{ n, text, dept, file }] }. A department's name stands alone at the left edge;
    an item is "   12.  Request for approval ...      26-7298" (its file number at the right), with its other lines indented under it. */
function harrisItems(txt) {
  const t = String(txt || '').replace(/\r/g, ''), items = [];
  const dm = /(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day,\s+([A-Z][a-z]+)\s+(\d{1,2}),\s+(\d{4})/.exec(t);
  const date = dm && MONTHS[dm[1].toLowerCase()] ? dm[3] + '-' + pad(MONTHS[dm[1].toLowerCase()]) + '-' + pad(+dm[2]) : null;
  const FILE = /\s{2,}(\d{2}-\d{3,5})\s*$/;
  let cur = null, dept = null, last = 0;
  t.split(/\n|\f/).forEach((raw) => {
    if (!raw.trim() || /^\s*Page \d+ of \d+\s*$/.test(raw) || /^\s*Commissioners Court\s{2,}Agenda\s{2,}/.test(raw)) return;
    // items are numbered in order: a number that does not follow the last one is part of an item's own list
    const m = /^\s{1,12}(\d{1,4})\.\s+(\S.*)$/.exec(raw);
    if (m && +m[1] > last && +m[1] <= last + 3) {
      const f = FILE.exec(m[2]);
      cur = { n: +m[1], text: (f ? m[2].slice(0, f.index) : m[2]).trim(), dept, file: f ? f[1] : null }; last = cur.n; items.push(cur); return;
    }
    if (/^\S/.test(raw)) { const h = raw.trim(); if (h.length <= 70 && /^[A-Z][A-Za-z0-9&,.' \/-]+$/.test(h) && !/[.;:,]$/.test(h)) { dept = h; cur = null; } return; }
    if (cur) { const f = FILE.exec(raw); if (f && !cur.file) cur.file = f[1]; cur.text += ' ' + (f ? raw.slice(0, f.index) : raw).trim(); }
  });
  items.forEach((it) => { it.text = norm(it.text); });
  return { date, items };
}
/** The County Clerk's results of one meeting (pdftotext -layout): "All agenda items approved as presented with the following
    exceptions", then a table Page | Item | Department | Exception. Returns { n: exception } for each listed item ("132-143" is a range),
    or null when the text is not that document. */
function harrisResults(txt) {
  const t = String(txt || '');
  if (!/Results of the Commissioners Court Meeting|approved as presented with the following exceptions/i.test(t)) return null;
  const out = {};
  t.split(/\n|\f/).forEach((raw) => {
    const m = /^\s*\d{1,3}(?:\s*-\s*\d{1,3})?\s+(\d{1,4})(?:\s*-\s*(\d{1,4}))?\s{2,}\S.*?\s{2,}(\S.*)$/.exec(raw); if (!m) return;
    const a = +m[1], b = m[2] ? +m[2] : a; if (b < a || b - a > 400) return;
    for (let n = a; n <= b; n++) if (!out[n]) out[n] = norm(m[3]);
  });
  return out;
}
/** Does an exception leave the item approved? "No Action", "Deferred", "Withdrawn": no. A changed wording, "Accepted", a motion's text: yes. */
function harrisStands(exception) { return !/^(?:no action|no motion|deferred?|withdrawn|pulled|held\b|hold\b|referred|removed|postponed|tabled|failed|denied|rejected|not approved|passed over|struck|deleted$)/i.test(String(exception || '').trim()); }
function harrisResultsUrl(date) { const p = date.split('-'); return HC_CLERK + '/commctagenda/' + p[0] + '/' + p[1] + '-' + p[2] + '-' + p[0] + '/Exceptions/' + p[1] + '-' + p[2] + '-' + p[0].slice(2) + '%20exceptions.pdf'; }
/** The department names of the court's Legistar records, so that records of both sources group together. */
function harrisDept(d) { return /^Flood Control/i.test(d || '') ? 'Flood Control' : d || null; }
async function harris(since, today, io) {
  const items = [], read = [], skipped = [];
  const list = harrisMeetings(await io.text(HC_ARCHIVE)).filter((mt) => mt.date >= since && mt.date < today);
  for (const mt of list) {
    const page = harrisItems(await io.pdf(mt.url));
    if (!page.items.length || (page.date && page.date !== mt.date)) { skipped.push({ key: mt.key, date: mt.date, why: page.items.length ? 'the document is dated ' + page.date : 'no items found' }); continue; }
    // the Clerk posts the results some days after the meeting; until then the address answers "not found"
    let res = null;
    try { res = harrisResults(await io.pdf(harrisResultsUrl(mt.date))); } catch (e) { if (!/^HTTP 404\b|not a PDF/.test(e.message)) throw e; }
    read.push({ key: mt.key, date: mt.date, items: page.items.length, outcome: !!res });
    page.items.forEach((it) => {
      if (io.seen) io.seen({ route: 'harris', date: mt.date, n: it.n, text: it.text, url: mt.url, ok: res ? !(res[it.n] && !harrisStands(res[it.n])) : null, meeting: mt.key, dept: harrisDept(it.dept) });
      if (!worth(it.text) || (res && res[it.n] && !harrisStands(res[it.n]))) return;
      items.push({ MatterId: mt.date.replace(/-/g, '') + '-' + it.n, MatterTitle: it.text, MatterAgendaDate: mt.date, MatterPassedDate: res ? mt.date : null, MatterStatusName: res ? 'Approved' : '',
        MatterRequester: harrisDept(it.dept), MatterFile: it.file, AgendaDocument: true, FromAgenda: !res, url: mt.url, meeting: mt.key });
    });
  }
  return unread({ items, meetings: read, skipped });
}

// ---- City of Fort Worth: the council's agenda documents on fortworthtexas.gov (one page of links per year and kind of meeting)
const FW = 'https://www.fortworthtexas.gov', FW_EVENTS = FW + '/departments/citysecretary/events/', FW_PAGES = ['City-Council-Evening-Meetings', 'City-Council-Day-meetings'];
/** The agenda documents a meetings page links to: the date is in the file's name ("11-10-2026-council-meeting.pdf",
    "01-13-26-city-council-agenda.pdf"). The same agenda "with links" is a second copy and is left out. Oldest first. */
function fortWorthAgendas(html) {
  const byDate = {}, re = /href="([^"]*\/city-council\/[^"]*\.pdf)"/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const href = m[1].replace(/&amp;/g, '&'), file = href.split('/').pop().toLowerCase();
    const d = /^(\d{1,2})-(\d{1,2})-(\d{4}|\d{2})(?!\d)/.exec(file), w = /([a-z]+)-(\d{1,2})-(\d{4})/.exec(file);
    let date = null;
    if (d && +d[1] >= 1 && +d[1] <= 12 && +d[2] >= 1 && +d[2] <= 31) date = (d[3].length === 2 ? '20' + d[3] : d[3]) + '-' + pad(+d[1]) + '-' + pad(+d[2]);
    else if (w && MONTHS[w[1]]) date = w[3] + '-' + pad(MONTHS[w[1]]) + '-' + pad(+w[2]);
    if (!date) continue;
    const copy = /with-links|w-links/.test(href);
    if (!byDate[date] || (byDate[date].copy && !copy)) byDate[date] = { date, key: date.replace(/-/g, ''), url: new URL(href, FW + '/').href, copy };
  }
  return Object.keys(byDate).sort().map((k) => ({ date: byDate[k].date, key: byDate[k].key, url: byDate[k].url }));
}
/** One agenda (pdftotext -layout) -> { date, items: [{ n, mc, name, text }] }. An item is "7.1.3  (M&C 26-1169) short name", then its
    wording, which opens with the council districts: "(CD 9) Authorize Execution of an Engineering Agreement with ...". */
function fortWorthItems(txt) {
  const t = String(txt || '').replace(/\r/g, ''), items = [];
  const dm = /TO BE HELD AT[^\n]*?\b([A-Z][a-z]+)\s+(\d{1,2}),\s*(\d{4})/.exec(t);
  const date = dm && MONTHS[dm[1].toLowerCase()] ? dm[3] + '-' + pad(MONTHS[dm[1].toLowerCase()]) + '-' + pad(+dm[2]) : null;
  let cur = null, inName = false;
  t.split(/\n|\f/).forEach((raw) => {
    const l = raw.trim();
    if (/^\d+ of \d+$/.test(l)) return;
    const m = /^(\d{1,2}(?:\.\d{1,3}){1,2})\s+\(M&C\s+([\w-]+)\)\s*(.*)$/.exec(l);
    if (m) { cur = { n: m[1], mc: m[2], name: m[3], text: '' }; items.push(cur); inName = true; return; }
    // any other numbered line ends the item: a section's heading, a zoning case
    if (/^\d{1,2}(?:\.\d{1,3}){0,2}\s{2,}\S/.test(l)) { cur = null; return; }
    if (!cur) return;
    if (!l) { if (cur.name) inName = false; return; }
    if (inName && !/^\(/.test(l)) { cur.name += ' ' + l; return; }
    inName = false;
    if (/^(?:Speaker\/Comment Card|Council Action:)/i.test(l)) { cur = null; return; }
    cur.text += (cur.text ? ' ' : '') + l;
  });
  items.forEach((it) => { it.name = norm(it.name); it.text = norm(it.text); });
  return { date, items: items.filter((it) => it.text) };
}
async function fortWorth(since, today, io) {
  const items = [], read = [], skipped = [];
  let pages = 0, lastError = null;
  for (let y = +since.slice(0, 4); y <= +today.slice(0, 4); y++) {
    for (const p of FW_PAGES) {
      // a year's page appears when the city sets it up: one that is not there yet is not a failure
      let html = null;
      try { html = await io.text(FW_EVENTS + y + '-' + p); pages++; } catch (e) { lastError = e; if (!/^HTTP 404\b/.test(e.message)) throw e; }
      for (const ag of html ? fortWorthAgendas(html).filter((a) => a.date >= since && a.date < today) : []) {
        const page = fortWorthItems(await io.pdf(ag.url));
        if (!page.items.length || (page.date && page.date !== ag.date)) { skipped.push({ key: ag.key, date: ag.date, why: page.items.length ? 'the document is dated ' + page.date : 'no items found' }); continue; }
        read.push({ key: ag.key, date: ag.date, items: page.items.length, outcome: false });
        page.items.forEach((it) => {
          if (io.seen) io.seen({ route: 'fortworth', date: ag.date, n: it.mc, text: it.text, url: ag.url, ok: null, meeting: ag.key });
          if (!worth(it.text)) return;
          items.push({ MatterId: ag.key + '-' + it.mc, MatterTitle: it.text, MatterAgendaDate: ag.date, MatterPassedDate: null, MatterStatusName: 'On the agenda', MatterTypeName: 'Agenda item', FromAgenda: true, url: ag.url, meeting: ag.key });
        });
      }
    }
  }
  if (!pages) throw lastError || new Error('no Fort Worth meetings page answered');
  return unread({ items, meetings: read.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)), skipped });
}

/** Could this wording be an engineering-type contract at all? A first sieve, so that the long rules run on few items. */
function worth(text) { const t = String(text || ''); return WORDS.some((w) => t.indexOf(w) >= 0) || /\bA\/E\b|\bA&E\b/.test(t); }

/* The routes. name: how the Intel room names the source. page: where a person can see it. outcome: the source gives the result
   of each item (false: it is the agenda only, so a record says "on the agenda"). lag: what to tell the reader about its timing.
   why: why the client's usual source holds nothing newer, when that is not Legistar's refusal. make: the rule that turns an item
   into a record, when it is not the general one. */
const ROUTES = {
  austin: { name: 'the council\'s meeting pages on austintexas.gov', page: AUSTIN + '/department/city-council/council-meetings', outcome: true, read: austin },
  dallas: { name: 'the council\'s voting record on Dallas OpenData', page: DALLAS_PAGE, outcome: true, lag: 'The city adds a meeting there a few weeks after it is held.', read: dallas },
  harris: { name: 'the court\'s agendas and the County Clerk\'s results', page: HC_ARCHIVE, outcome: true, lag: 'The Clerk posts a meeting\'s results some days after it; until then its items say "on the agenda".', read: harris, make: (m) => LP.harrisMatter(m) },
  fortworth: { name: 'the council\'s agendas on fortworthtexas.gov', page: FW + '/calendar/city-council', outcome: false, why: 'The city stopped posting its council items to that site in June 2026.', lag: 'An agenda does not say how the council voted, so these records say "on the agenda".', read: fortWorth }
};

/** Read one client's other source: the agenda items of the meetings held from `since` up to yesterday, as award records.
    cl: the client (c, client, alt). io: { text(url), json(url), pdf(url) -> the document's text, laid out as on the page }.
    Records carry via: the route, and open: true when the outcome was not read. */
async function read(cl, since, today, io) {
  const route = ROUTES[cl.alt]; if (!route) throw new Error('no other source named ' + cl.alt);
  const got = await route.read(since, today, io), cfg = { c: cl.c, client: cl.client, site: '', dept: false, today };
  const recs = [];
  got.items.forEach((m) => {
    const rec = route.make ? route.make(m, cfg) : LP.legistarMatter(m, cfg); if (!rec) return;
    rec.c = cl.c;
    rec.url = m.url; rec.id = cl.c + ':o:' + m.MatterId; delete rec.guid;
    rec.via = cl.alt; if (m.FromAgenda) rec.open = true;
    recs.push(rec);
  });
  return { awards: recs, meetings: got.meetings, items: got.items.length, skipped: got.skipped || [] };
}

/** Two records of one award: a firm in common, days apart at most, and the same amount or the same opening words.
    Firms are compared the way the firm table groups them, so "Freese & Nichols, Inc." and "Freese and Nichols Inc" are one firm. */
function sameAward(a, b) {
  const firms = (r) => (r.firms || []).concat(r.also || []).map((n) => BP.firmKey(String(n).replace(/\./g, ''))).filter(Boolean);
  const fa = firms(a), fb = firms(b);
  if (!fa.some((f) => fb.indexOf(f) >= 0) || !a.date || !b.date || Math.abs(Date.parse(a.date) - Date.parse(b.date)) > 10 * 864e5) return false;
  if (a.amount && b.amount) return a.amount === b.amount;
  return key(a.title).slice(0, 60) === key(b.title).slice(0, 60);
}

module.exports = { ROUTES, read, sameAward, decided, worth, austinMeetings, austinItems, austinActions, dallasUrl, dallasItems,
  harrisMeetings, harrisItems, harrisResults, harrisStands, harrisResultsUrl, fortWorthAgendas, fortWorthItems, WORDS };
