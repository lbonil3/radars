/* Other public places where a client posts what its council decided (Node module; used by build-local-awards.js and tests).
   Most councils are read from Legistar. Since December 2026 Legistar refuses every outside reader, so a client that also publishes
   its meetings somewhere else is read there for the meetings Legistar's records do not cover:
     City of Austin   the council's own meeting pages on austintexas.gov (every agenda item in full), with the city's
                      "Actions taken by Council" page of the same meeting for the outcome of each item
     City of Dallas   the "Dallas City Council Voting Record" on Dallas OpenData (one row per council member per item, with the
                      final action); the city publishes it a few weeks after each meeting
   Each route gives back plain agenda items shaped like the Legistar API's (MatterTitle, MatterAgendaDate, MatterStatusName ...),
   so the same rules as for Legistar decide what is an engineering award and who won it (local-awards-parse.js). Nothing is inferred:
   an item whose outcome the source does not give is marked FromAgenda, and the record then says it was read from the agenda.
   The reader says who it is (the refresh's own User-Agent) and never tries to pass as something else where a site refuses it. */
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
        if (!worth(it.text)) return;
        const act = acts ? acts[it.n] : undefined, ok = decided(act);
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
function dallasUrl(since) {
  const cols = 'date,agenda_item_number,item_type,final_action_taken,agenda_item_description,agenda_id';
  const where = "date >= '" + since + "T00:00:00' AND (" + WORDS.map((w) => "agenda_item_description like '%" + w + "%'").join(' OR ') + ')';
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

/** Could this wording be an engineering-type contract at all? A first sieve, so that the long rules run on few items. */
function worth(text) { const t = String(text || ''); return WORDS.some((w) => t.indexOf(w) >= 0) || /\bA\/E\b|\bA&E\b/.test(t); }

/* The routes. name: how the Intel room names the source. page: where a person can see it. outcome: the source gives the result
   of each item (false: it is the agenda only, so a record says "on the agenda"). lag: what to tell the reader about its timing. */
const ROUTES = {
  austin: { name: 'the council\'s meeting pages on austintexas.gov', page: AUSTIN + '/department/city-council/council-meetings', outcome: true, read: austin },
  dallas: { name: 'the council\'s voting record on Dallas OpenData', page: DALLAS_PAGE, outcome: true, lag: 'The city adds a meeting there a few weeks after it is held.', read: dallas }
};

/** Read one client's other source: the agenda items of the meetings held from `since` up to yesterday, as award records.
    cl: the client (c, client, alt). io: { text(url), json(url) }. Records carry via: the route, and open: true when the outcome was not read. */
async function read(cl, since, today, io) {
  const route = ROUTES[cl.alt]; if (!route) throw new Error('no other source named ' + cl.alt);
  const got = await route.read(since, today, io), cfg = { c: cl.c, client: cl.client, site: '', dept: false, today };
  const recs = [];
  got.items.forEach((m) => {
    const rec = LP.legistarMatter(m, cfg); if (!rec) return;
    rec.url = m.url; rec.id = cl.c + ':o:' + m.MatterId; delete rec.guid;
    rec.via = cl.alt; if (m.FromAgenda) rec.open = true;
    recs.push(rec);
  });
  return { awards: recs, meetings: got.meetings, items: got.items.length };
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

module.exports = { ROUTES, read, sameAward, decided, worth, austinMeetings, austinItems, austinActions, dallasUrl, dallasItems, WORDS };
