#!/usr/bin/env node
/* Builds radar/data/council-signals.json: the items on council and court agendas that come before a design contract
   (a bond election, a capital plan, a grant, a cost-sharing agreement, a request to advertise for qualifications, a study accepted).
   Read from the same public pages as the award records (other-records.js and Houston's agendas), with the rules of council-signals.js:
     City of Houston     the council's agendas (houstontx.primegov.com), meetings held and meetings posted ahead
     Harris County       the Commissioners Court agendas, with the County Clerk's results
     City of Fort Worth  the council's agenda documents (posted before the meeting; they give no outcome)
     City of Austin      the council's meeting pages, with the "Actions taken" page
     City of Dallas      the council's voting record on Dallas OpenData (a few weeks behind)
   First run: the last FIRST_DAYS. Later runs: only what is new, and the last AGAIN_DAYS of the sources that publish an outcome later.
   When the rules change (council-signals.js RULES_VERSION), each source is read once more as on a first run.
   Signals are kept for council-signals.js KEEP_DAYS. A source that fails keeps what it gave before, and says so; the run itself never
   fails, so one closed site cannot stop the weekly refresh.
   Run in GitHub Actions (the build container cannot reach these sites; agenda documents need pdftotext). */
'use strict';
const fs = require('fs'), path = require('path');
const OR = require('./other-records.js'), CS = require('./council-signals.js'), LA = require('./build-local-awards.js');

const OUT = path.join(__dirname, '..', 'radar', 'data', 'council-signals.json');
const FIRST_DAYS = 120, AGAIN_DAYS = 35, AHEAD_DAYS = 21, DALLAS_DAYS = 90;
const DALLAS_WORDS = ['ond election', 'ond program', 'ond proposition', 'aster plan', 'apital improvement', 'nterlocal', 'grant', 'Grant', 'unding agreement', 'Funding Agreement', 'articipation agreement', 'ualifications', 'easibility', 'ngineering report', 'of obligation', 'of Obligation'];
const SOURCES = [
  { c: 'hou', client: 'City of Houston', court: 'City Council', state: 'TX', name: 'the council\'s agendas', page: LA.PRIMEGOV + '/public/portal', outcome: false },
  { c: 'hc', client: 'Harris County', court: 'Commissioners Court', state: 'TX', route: 'harris', again: true },
  { c: 'fw', client: 'City of Fort Worth', court: 'City Council', state: 'TX', route: 'fortworth' },
  { c: 'aus', client: 'City of Austin', court: 'City Council', state: 'TX', route: 'austin', again: true },
  { c: 'dal', client: 'City of Dallas', court: 'City Council', state: 'TX', route: 'dallas' }
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
const plus = (day, n) => dayOf(Date.parse(day) + n * 864e5);

/** Houston: the meetings of the council that have an agenda, from the city's list of past meetings and its list of posted ones. */
function houstonMeetings(lists) {
  const out = [], seen = {};
  (lists || []).forEach((list) => (Array.isArray(list) ? list : []).forEach((mt) => {
    if (!mt || (mt.committeeId !== 1 && !/city council/i.test(mt.title || ''))) return;
    const doc = (mt.documentList || []).find((d) => d.templateName === 'HTML Agenda'), date = String(mt.dateTime || '').slice(0, 10);
    if (!doc || !/^\d{4}-\d{2}-\d{2}$/.test(date) || seen[doc.id]) return; seen[doc.id] = 1;
    out.push({ key: String(doc.id), date, url: LA.PRIMEGOV + '/Portal/Meeting?compiledMeetingDocumentFileId=' + doc.id });
  }));
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
async function houston(since, ahead, io, done, seen) {
  const lists = [], read = [];
  for (let y = +since.slice(0, 4); y <= +ahead.slice(0, 4); y++) { try { lists.push(await io.json(LA.PRIMEGOV + '/api/v2/PublicPortal/ListArchivedMeetings?year=' + y)); } catch (e) { if (!lists.length && y === +ahead.slice(0, 4)) throw e; } }
  // agendas the city has posted for meetings still ahead: the earliest look. A city that does not offer the list is not a failure.
  try { lists.push(await io.json(LA.PRIMEGOV + '/api/v2/PublicPortal/ListUpcomingMeetings')); } catch (e) { /* past meetings only */ }
  for (const mt of houstonMeetings(lists)) {
    if (mt.date < since || mt.date > ahead || done[mt.key]) continue;
    const items = CS.houstonItems(await io.text(mt.url));
    if (!items.length) continue;
    read.push({ key: mt.key, date: mt.date, items: items.length, outcome: false });
    items.forEach((it) => seen({ date: mt.date, n: it.n, text: it.text, url: mt.url, ok: null, meeting: mt.key }));
  }
  return { meetings: read };
}

/** One run. prev: the file as it is (or null). io: { text, json, pdf }. now: ms. Gives the new file. Pure but for io, for tests. */
async function run(prev, io, now) {
  const today = dayOf(now), ahead = plus(today, AHEAD_DAYS), nowIso = new Date(now).toISOString();
  const was = (prev && prev.sources) || {}, sources = {}, fresh = [], reread = {}, log = [];
  for (const src of SOURCES) {
    const w = was[src.c] || {}, route = src.route ? OR.ROUTES[src.route] : null, first = plus(today, -FIRST_DAYS);
    // from where to read: everything in the first window; then from the day after the newest meeting read (sources that add an
    // outcome later are read again for their last weeks)
    // read under other rules (council-signals.js RULES_VERSION): the whole window again, so what the old rules kept wrongly goes
    const renew = w.rules !== CS.RULES_VERSION;
    let since = first;
    if (w.through && !renew) since = src.again ? plus(w.through < today ? w.through : today, -AGAIN_DAYS) : src.c === 'dal' ? plus(today, -DALLAS_DAYS) : plus(w.through, 1);
    if (since < first) since = first;
    const got = [], done = {}; if (!renew) (w.done || []).forEach((k) => { done[k] = 1; });
    const seen = (it) => { const s = CS.make(Object.assign({ c: src.c }, it), today); if (s) got.push(s); return s; };
    const state = { client: src.client, court: src.court, state: src.state, name: route ? route.name : src.name, page: route ? route.page : src.page, outcome: route ? !!route.outcome : !!src.outcome, lag: (route && route.lag) || undefined };
    try {
      let meetings = [];
      if (src.c === 'hou') meetings = (await houston(since, ahead, io, done, seen)).meetings;
      else if (src.c === 'dal') {
        const items = OR.dallasItems(await io.json(OR.dallasUrl(since, DALLAS_WORDS)), ahead), days = {};
        items.forEach((i) => { days[i.MatterAgendaDate] = 1; const ok = OR.decided(i.MatterStatusName); seen({ date: i.MatterAgendaDate, n: i.MatterId, text: i.MatterTitle, url: i.url, ok: ok === null ? false : ok, meeting: i.meeting }); });
        meetings = Object.keys(days).sort().map((d) => ({ key: d.replace(/-/g, ''), date: d }));
      } else meetings = (await route.read(since, ahead, Object.assign({}, io, { seen }))).meetings;
      reread[src.c] = {}; meetings.forEach((m) => { reread[src.c][String(m.key)] = 1; });
      got.forEach((s) => fresh.push(s));
      const through = meetings.map((m) => m.date).concat(w.through ? [w.through] : []).sort().pop() || null;
      // a meeting read once is not asked again where the source never adds an outcome (Houston, Fort Worth)
      const keep = src.c === 'hou' ? Object.keys(done).concat(meetings.map((m) => String(m.key))).slice(-200) : undefined;
      sources[src.c] = Object.assign(state, { ok: true, rules: CS.RULES_VERSION, readAt: nowIso, through, meetings: meetings.length, done: keep });
      log.push(src.c + ' ' + got.length + ' from ' + meetings.length + ' meeting' + (meetings.length === 1 ? '' : 's'));
    } catch (e) {
      sources[src.c] = Object.assign(state, { ok: false, rules: w.rules, readAt: w.readAt || null, through: w.through || null, done: w.done, error: String(e && e.message || e).slice(0, 160), blocked: LA.refused(e && e.message) ? true : undefined, failedAt: nowIso });
      log.push(src.c + ' not read (' + sources[src.c].error + ')');
    }
  }
  const signals = CS.merge((prev && prev.signals) || [], fresh, reread, today);
  return { file: { generatedAt: nowIso,
    note: 'Agenda items that come before a design contract, read from their own wording: bond elections, capital plans, grants, cost-sharing agreements between public bodies, requests to advertise for qualifications, studies accepted. p: read from the agenda, no outcome published. up: the meeting was still ahead when it was read.',
    sources, signals }, log };
}

async function main() {
  const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : null;
  // asked slowly: a page every second at most
  const slow = (f) => async (url) => { await sleep(1000); return f(url); };
  const text = slow((u) => LA.ask(u, 'text')), nextYear = String(new Date().getUTCFullYear() + 1);
  const io = { json: slow((u) => LA.ask(u, 'json')), pdf: slow(LA.pdf),
    // Austin sets up a year's index when the year begins: until then next year's page is simply not there
    text: async (u) => { try { return await text(u); } catch (e) { if (/^HTTP 404\b/.test(e.message) && u.indexOf('/' + nextYear + '_master_index') > 0) return ''; throw e; } } };
  const out = await run(prev, io, Date.now());
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out.file));
  console.log('council signals: ' + out.file.signals.length + ' kept; ' + out.log.join(', '));
}

// a failure here must not stop the refresh that runs it: the file is left as it was
if (require.main === module) main().catch((e) => { console.error('council signals: not built:', e && e.message || e); });
module.exports = { run, houstonMeetings, SOURCES, FIRST_DAYS, AGAIN_DAYS, AHEAD_DAYS };
