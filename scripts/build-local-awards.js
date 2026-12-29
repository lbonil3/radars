#!/usr/bin/env node
/* Builds radar/data/local-awards.json: engineering-type awards approved by the councils and boards of the clients Radar reads.
     Harris County Commissioners Court (Legistar web API, Jan 2022 on) and Houston City Council (PrimeGov agendas, 2024 on), as before;
     every other client in CLIENTS below, from its own Legistar records (webapi.legistar.com, open, no key).
   A firm is recorded only when the item's own wording names it. Most records name the winner only; a few clients also publish the
   firms that competed (Phoenix lists every proposer by rank, Orange County FL the short list its board picks from, Charlotte and
   Dallas the number of responses). Nothing is inferred.
   Legistar has refused every outside reader since December 2026. A client that also posts its meetings somewhere else (CLIENTS: alt,
   and Harris County) is read there for the meetings its Legistar records do not cover: see other-records.js. Those records are
   marked (v), and the file says per client which source they came from (sources.<client>.other).
   Run in GitHub Actions (the build container cannot reach these sites; agenda documents need pdftotext). A client that fails keeps
   its previous records.
   Offline: `node scripts/build-local-awards.js --from <dir>` reads <dir>/hc/*.json, <dir>/hou3/*.html, <dir>/legistar/<api>.json and
   <dir>/legistar-texts.json instead of the web. A live run with `--save-texts <file>` writes the item texts it read in that format. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const LP = require('./local-awards-parse.js'), BP = require('./build-peps.js'), OR = require('./other-records.js');

const OUT = path.join(__dirname, '..', 'radar', 'data', 'local-awards.json');
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; radars-opportunity/1.1; daily public-data refresh; +https://lbonil3.github.io/radars/)' };
const LEGISTAR = 'https://webapi.legistar.com/v1/harriscountytx';
const PRIMEGOV = 'https://houstontx.primegov.com';
const SINCE = '2022-01-01', HOU_FROM_YEAR = 2024, REFETCH_DAYS = 21;
const WORDS = ['ngineering', 'nspection', 'urvey', 'rchitect', 'esign', 'eotechnical', 'aterials testing'];

/* Councils and boards on Legistar. c: id in the data; api: the Legistar client; srcs: the Radar feeds whose items belong to this client;
   agency: the client's name as a pattern, for items that reach the board through another feed. text: the item title names no firm, so
   the item's own text is read (one more request per item, only for new or changed items). accept: this client's label for board items
   that are never marked approved. alt: the client's other public source (a route of other-records.js), read for the meetings held
   after its newest Legistar record while Legistar refuses the reader or has gone quiet. */
const CLIENTS = [
  { c: 'dal', api: 'cityofdallas', client: 'City of Dallas', court: 'City Council', srcs: ['bonfire-dallascityhall'], agency: '^city of dallas\\b', alt: 'dallas' },
  { c: 'fw', api: 'fortworthgov', client: 'City of Fort Worth', court: 'City Council', srcs: ['bonfire-fortworthtexas'], agency: '^city of fort worth\\b', alt: 'fortworth' },
  { c: 'aus', api: 'austintexas', client: 'City of Austin', court: 'City Council', srcs: ['austin-active'], agency: '^city of austin\\b', alt: 'austin' },
  { c: 'mck', api: 'mckinney', client: 'City of McKinney', court: 'City Council', srcs: ['bonfire-mckinneytexas'], agency: '^city of mckinney\\b' },
  { c: 'rr', api: 'roundrock', client: 'City of Round Rock', court: 'City Council', srcs: ['bonfire-roundrocktexas'], agency: '^city of round rock\\b' },
  { c: 'gal', api: 'galvestoncountytx', client: 'Galveston County', court: 'Commissioners Court', srcs: ['bonfire-galvestoncountytx'], agency: '^galveston county\\b' },
  { c: 'ntmwd', api: 'ntmwd', client: 'North Texas Municipal Water District', court: 'Board of Directors', srcs: ['bonfire-ntmwd'], agency: '^ntmwd\\b|north texas municipal water', text: true, accept: /administrative memorandum|consent/i },
  { c: 'mwrd', api: 'mwrd', client: 'MWRD of Greater Chicago', court: 'Board of Commissioners', srcs: ['bonfire-mwrd'] },
  { c: 'mmsd', api: 'mmsd', client: 'Milwaukee Metropolitan Sewerage District', court: 'Commission', srcs: ['bonfire-mmsd'], text: true },
  { c: 'clt', api: 'charlottenc', client: 'City of Charlotte', court: 'City Council', srcs: ['bonfire-charlottenc'], text: true },
  { c: 'phx', api: 'phoenix', client: 'City of Phoenix', court: 'City Council', srcs: ['opengov-phoenix'], text: true },
  { c: 'cmh', api: 'columbus', client: 'City of Columbus', court: 'City Council', srcs: ['bonfire-columbus'] },
  { c: 'kc', api: 'kansascity', client: 'City of Kansas City', court: 'City Council', srcs: ['bonfire-kcmo'] },
  { c: 'pit', api: 'pittsburgh', client: 'City of Pittsburgh', court: 'City Council', srcs: ['opengov-pittsburghpa'] },
  { c: 'bro', api: 'broward', client: 'Broward County', court: 'County Commission', srcs: ['bonfire-broward'] },
  { c: 'pin', api: 'pinellas', client: 'Pinellas County', court: 'County Commission', srcs: ['opengov-pinellasfl'] },
  { c: 'orl', api: 'occompt', client: 'Orange County, Florida', court: 'County Commission', srcs: ['opengov-orangecountyfl'] },
  { c: 'clark', api: 'clark', client: 'Clark County, Nevada', court: 'County Commission', srcs: ['bonfire-clarkcountynv'] }
];
// Harris County is read by its own rules (harris() below); its other source is the court's agenda documents
const HC = { c: 'hc', client: 'Harris County', alt: 'harris' };
const MODIFIED_DAYS = 45;      // after the first full read, only items changed in this window are read again
const READER = 2;              // raise this when the reading rules change: the next run then reads every client's items again in full
const QUIET_DAYS = 60;         // a usual source whose newest record is older than this has gone quiet: the client's other source is read as well
const OTHER_BACK_DAYS = 7;     // the other source is read from a week before the usual source's newest record (the same award is kept once)
const OTHER_AGAIN_DAYS = 28;   // and its last four weeks are read again each run: an outcome is posted days after the meeting, a voting record weeks after
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
/** The newest date among records. */
function newestDate(recs) { return recs.map((r) => r.date).filter(Boolean).sort().pop() || null; }
/** Is the usual source up to date: read by this run, and holding a record from the last QUIET_DAYS? */
function current(ok, recs, now) { const d = newestDate(recs); return !!ok && !!d && now - Date.parse(d) <= QUIET_DAYS * 864e5; }
/** The day from which a client's other source is read. newest: the newest record of its usual source. through: the newest meeting
    the other source gave on an earlier run (null on the first). Pure, for tests. */
function otherSince(newest, through, now) {
  const start = newest ? Date.parse(newest) - OTHER_BACK_DAYS * 864e5 : now - 400 * 864e5;
  return dayOf(through ? Math.max(start, Date.parse(through) - OTHER_AGAIN_DAYS * 864e5) : start);
}
/** A client's records from both sources. main: its usual source. other: its other source (kept from earlier runs and read now).
    A record of the other source is dropped when the usual source holds the same award, and, once the usual source is up to date
    again, when it is no newer than that source's newest record: the usual source is the fuller one. Pure, for tests. */
function withOther(main, other, mainCurrent) {
  const newest = newestDate(main);
  return main.concat(other.filter((r) => !(mainCurrent && newest && (r.date || '') <= newest) && !main.some((m) => OR.sameAward(m, r))));
}
/** The day from which a client's changed items are read again. Usually MODIFIED_DAYS back. When the earlier runs could not read
    the client (its site was down, or closed to outside readers for weeks), it reaches back to two days before the last good read,
    so nothing that changed in between is lost. Null means "read every item again": runs were missed and the last good read is unknown.
    was: the client's entry in the previous file's sources. Pure, for tests. */
function sinceFor(was, now) {
  const usual = now - MODIFIED_DAYS * 864e5, day = (t) => new Date(t).toISOString().slice(0, 10);
  if (!was || !was.stale) return day(usual);
  const t = Date.parse(was.readAt);
  return isNaN(t) ? null : day(Math.min(usual, t - 2 * 864e5));
}
/** When a source was last read in full: now when this run read it, else what the previous file says. */
function lastRead(ok, was, prevGeneratedAt, nowIso) { return ok ? nowIso : (was && (was.readAt || (!was.stale && prevGeneratedAt))) || null; }
/** The site refused the reader (HTTP 401 or 403), as opposed to being down or slow. */
function refused(message) { return /^HTTP 40[13]\b/.test(message || ''); }
/** One request, tried up to three times: a dropped connection or a busy server (5xx) is usually gone a few seconds later. */
async function ask(url, as) {
  let last = null;
  for (let i = 0; i < 3; i++) {
    if (i) await sleep(2500 * i);
    try {
      const r = await fetch(url, { headers: UA });
      if (r.ok) return as === 'text' ? await r.text() : as === 'bytes' ? Buffer.from(await r.arrayBuffer()) : await r.json();
      last = new Error('HTTP ' + r.status + ' ' + url.slice(0, 100));
      if (r.status < 500) break;
    } catch (e) { last = e; }
  }
  throw last;
}
const json = (url) => ask(url, 'json'), text = (url) => ask(url, 'text');
/** A PDF document's text, laid out as on the page (pdftotext -layout). An address that answers with something else is "not a PDF". */
async function pdf(url) {
  const buf = await ask(url, 'bytes');
  if (buf.slice(0, 5).toString() !== '%PDF-') throw new Error('not a PDF ' + url.slice(0, 100));
  const tmp = path.join(os.tmpdir(), 'local-awards-' + process.pid + '.pdf');
  fs.writeFileSync(tmp, buf);
  try { return cp.execFileSync('pdftotext', ['-layout', tmp, '-'], { maxBuffer: 64 * 1024 * 1024 }).toString(); } finally { try { fs.unlinkSync(tmp); } catch (e) { /* nothing to remove */ } }
}

async function harris(from) {
  const byId = {};
  if (from) {
    fs.readdirSync(path.join(from, 'hc')).filter((f) => /^eng/.test(f)).forEach((f) => JSON.parse(fs.readFileSync(path.join(from, 'hc', f), 'utf8')).forEach((m) => { byId[m.MatterId] = m; }));
  } else {
    for (const w of WORDS) {
      for (let skip = 0; skip < 20000; skip += 1000) {
        const q = "$filter=substringof('" + w + "',MatterTitle) and MatterIntroDate ge datetime'" + SINCE + "'&$top=1000&$skip=" + skip;
        const page = await json(LEGISTAR + '/matters?' + encodeURI(q).replace(/'/g, '%27'));
        page.forEach((m) => { byId[m.MatterId] = m; });
        await sleep(400);
        if (page.length < 1000) break;
      }
    }
  }
  const all = Object.keys(byId).map((k) => byId[k]);
  return { matters: all.length, awards: all.map(LP.harrisMatter).filter(Boolean) };
}

/** One Legistar client. First read: every engineering-type item since SINCE. Later reads: items changed in the last MODIFIED_DAYS,
    merged over the previous records by item id (an item that no longer qualifies is dropped). */
async function legistar(cl, from, prev, keep) {
  const base = 'https://webapi.legistar.com/v1/' + cl.api, cfg = { c: cl.c, client: cl.client, site: cl.api + '.legistar.com', dept: false, accept: cl.accept, today: new Date().toISOString().slice(0, 10) };
  const old = !from && prev && prev.reader === READER && prev.sources && prev.sources[cl.c] && prev.sources[cl.c].full ? unpack(prev, cl.c).filter((r) => !r.via) : null;
  const byId = {};
  let texts = {}, since = null;
  if (from) {
    const f = path.join(from, 'legistar', cl.api + '.json'); if (!fs.existsSync(f)) throw new Error('no dump for ' + cl.api);
    JSON.parse(fs.readFileSync(f, 'utf8')).forEach((m) => { byId[m.MatterId] = m; });
    const tf = path.join(from, 'legistar-texts.json');
    if (cl.text && fs.existsSync(tf)) (JSON.parse(fs.readFileSync(tf, 'utf8'))[cl.api] || []).forEach((x) => { texts[x.id] = x.plain; });
  } else {
    since = old ? sinceFor(prev.sources[cl.c], Date.now()) : null;
    for (const w of WORDS) {
      for (let skip = 0; skip < 30000; skip += 1000) {
        const q = "$filter=substringof('" + w + "',MatterTitle) and MatterIntroDate ge datetime'" + SINCE + "'" + (since ? " and MatterLastModifiedUtc ge datetime'" + since + "'" : '') + '&$top=1000&$skip=' + skip;
        const page = await json(base + '/matters?' + encodeURI(q).replace(/'/g, '%27'));
        page.forEach((m) => { byId[m.MatterId] = m; });
        await sleep(300);
        if (page.length < 1000) break;
      }
    }
  }
  const all = Object.keys(byId).map((k) => byId[k]), fresh = [], reread = {};
  let asked = 0;
  for (const m of all) {
    reread[cl.c + ':' + m.MatterId] = 1;
    let rec = LP.legistarMatter(m, cfg);
    if (!rec && cl.text && LP.approved(m, cfg) && LP.textWorthReading(m.MatterTitle)) {
      let plain = texts[m.MatterId];
      if (plain === undefined && !from) {
        try {
          const vs = await json(base + '/matters/' + m.MatterId + '/versions'); await sleep(120);
          const v = Array.isArray(vs) && vs.length ? vs[vs.length - 1] : null;
          const tx = v ? await json(base + '/matters/' + m.MatterId + '/texts/' + v.Key) : null; await sleep(120);
          plain = tx && tx.MatterTextPlain || ''; asked++;
          if (keep) (keep[cl.api] = keep[cl.api] || []).push({ id: m.MatterId, plain });
        } catch (e) { plain = ''; }
      }
      rec = plain ? LP.legistarText(m, plain, cfg) : null;
    }
    if (rec) fresh.push(rec);
  }
  const kept = (old || []).filter((r) => !reread[r.id]);
  return { matters: all.length, texts: asked, awards: LP.tidyLegistar(kept.concat(fresh)), full: !from, changedOnly: !!old && !!since };
}

async function houston(from, prev) {
  const recs = [], done = {}, meetings = [];
  if (from) {
    fs.readdirSync(path.join(from, 'hou3')).filter((f) => /^\d{4}-\d{2}-\d{2}-\d+\.html$/.test(f)).forEach((f) => {
      const s = fs.readFileSync(path.join(from, 'hou3', f), 'utf8'), id = f.split('-')[3].replace('.html', '');
      meetings.push(id); recs.push.apply(recs, LP.houstonAgenda(s, { date: f.slice(0, 10), url: s.split('\n')[0], docId: id }));
    });
    return { meetings: meetings.length, awards: LP.tidyHouston(recs), docs: meetings };
  }
  const today = new Date().toISOString().slice(0, 10);
  (prev && prev.houstonDocs || []).forEach((d) => { done[d.id] = d; });
  unpack(prev, 'hou').forEach((a) => recs.push(a));
  for (let y = HOU_FROM_YEAR; y <= +today.slice(0, 4); y++) {
    const list = await json(PRIMEGOV + '/api/v2/PublicPortal/ListArchivedMeetings?year=' + y);
    for (const mt of list) {
      if (mt.committeeId !== 1 && !/city council/i.test(mt.title || '')) continue;
      const doc = (mt.documentList || []).find((d) => d.templateName === 'HTML Agenda'); if (!doc) continue;
      const date = String(mt.dateTime || '').slice(0, 10), old = done[doc.id];
      if (old && (Date.parse(today) - Date.parse(date)) / 864e5 > REFETCH_DAYS) { meetings.push(old); continue; }
      const url = PRIMEGOV + '/Portal/Meeting?compiledMeetingDocumentFileId=' + doc.id;
      try {
        const got = LP.houstonAgenda(await text(url), { date, url, docId: doc.id });
        for (let i = recs.length - 1; i >= 0; i--) if (recs[i] && String(recs[i].id).indexOf('hou:' + doc.id + ':') === 0) recs.splice(i, 1);
        recs.push.apply(recs, got); meetings.push({ id: doc.id, date });
      } catch (e) { console.warn('houston', url, e.message); if (old) meetings.push(old); }
      await sleep(500);
    }
  }
  return { meetings: meetings.length, awards: LP.tidyHouston(recs.filter(Boolean)), docs: meetings };
}

const NAMES = { hc: 'Harris County', hou: 'City of Houston' };
// firm names that are initials: a source that writes "Wgi, Inc." or "GEI CONSULTANTS INC" still shows WGI and GEI
const ACRONYM = /\b(?:gei|hntb|wsp|stv|aecom|hdr|cdm|gft|kci|trc|swca|erm|hga|dlr|ssoe|ecs|psi|nv5|cha|aei|brph|lja|dowl|kpff|hks|som|crb|imeg|wgi|gai|rs&h|rk&k|emh&t|jmt|vhb|seh|ksa|bge|rjn|mwh|ghd|atcs|amt|ntb|ecm|usa|jv|llc|llp|pllc)\b/gi;
function unpack(prev, c) {
  if (!prev) return [];
  const client = NAMES[c] || (prev.sources && prev.sources[c] && prev.sources[c].client) || c;
  return prev.awards.filter((a) => a.c === c).map((a) => ({ c, client, dept: a.d, date: a.t, firms: a.f.map((i) => prev.firms[i]), also: a.b ? a.b.map((i) => prev.firms[i]) : undefined, kind: a.k, amount: a.a, fam: a.w, offers: a.o, sol: a.s, title: a.x, url: a.u, id: a.id, guid: a.g, via: a.v ? true : undefined, open: a.p ? true : undefined }));
}

/** Pack: one firm table (grouped by legal name, like the TxDOT data) and compact awards.
    Award: c client, d department or office, t date, f winners, b other firms that competed, k kind, a amount, w kind of work, o firms that answered,
    s solicitation, x title, u link, id. v: read from the client's other source. p: read from an agenda, the outcome was not published yet. */
function pack(list) {
  const byKey = {}, firms = [];
  function idx(n) {
    const k = BP.firmKey(String(n).replace(/\./g, '')); if (!k) return -1;
    let e = byKey[k]; if (!e) { e = byKey[k] = { i: firms.length, names: {} }; firms.push(e); }
    e.names[n] = (e.names[n] || 0) + 1; return e.i;
  }
  const awards = list.map((r) => {
    const f = r.firms.map(idx).filter((i) => i >= 0), b = (r.also || []).map(idx).filter((i) => i >= 0 && f.indexOf(i) < 0);
    const c = r.c || (r.client === 'Harris County' ? 'hc' : 'hou'), own = c === 'hc' || c === 'hou';
    const a = { c, d: r.dept || null, t: r.date, f, k: r.kind, a: r.amount || null, w: r.fam, x: String(r.title || '').slice(0, own ? 180 : 150) };
    // a Legistar item's link is rebuilt from the client's site, the item id and this GUID
    if (r.guid && !own) a.g = r.guid; else a.u = r.url;
    if (b.length) a.b = b;
    if (r.offers > 0) a.o = r.offers;
    if (r.sol) a.s = r.sol;
    if (r.asked) a.q = 1;
    if (r.via) a.v = 1;
    if (r.open) a.p = 1;
    if (a.c !== 'hc' && r.id) a.id = r.id;
    return a;
  }).filter((a) => a.f.length || (a.b && a.b.length));
  const names = firms.map((e) => {
    const best = Object.keys(e.names).sort((a, b) => (/[a-z]/.test(b) - /[a-z]/.test(a)) || e.names[b] - e.names[a] || a.length - b.length)[0];
    return BP.nice(best.replace(/\s*,?\s*(?:d\/b\/a|dba)\b.*$/i, '').replace(/,\s*$/, '')).replace(ACRONYM, (w) => w.toUpperCase());
  });
  return { firms: names, awards };
}
/** from / to / count of one client's packed awards. */
function span(awards, c) { const d = awards.filter((a) => a.c === c).map((a) => a.t).filter(Boolean).sort(); return { awards: awards.filter((a) => a.c === c).length, from: d[0] || null, to: d[d.length - 1] || null }; }

async function main() {
  const from = process.argv.indexOf('--from') > 0 ? process.argv[process.argv.indexOf('--from') + 1] : null;
  const only = process.argv.indexOf('--only') > 0 ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
  const saveTexts = process.argv.indexOf('--save-texts') > 0 ? process.argv[process.argv.indexOf('--save-texts') + 1] : null, keep = saveTexts ? {} : null;
  const prev = fs.existsSync(OUT) && (!from || only) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : null;
  const problems = [], why = {}, want = (c) => !only || only.indexOf(c) >= 0;
  let hc = null, hou = null, list = [];
  if (want('hc')) { try { hc = await harris(from && fs.existsSync(path.join(from, 'hc')) ? from : null); hc.awards.forEach((a) => { a.c = 'hc'; }); } catch (e) { why.hc = e.message; problems.push('Harris County: ' + e.message); } }
  if (want('hou')) { try { hou = await houston(from && fs.existsSync(path.join(from, 'hou3')) ? from : null, prev); hou.awards.forEach((a) => { a.c = 'hou'; }); } catch (e) { why.hou = e.message; problems.push('Houston: ' + e.message); } }
  // the other sources are asked slowly: a page every second at most
  const slow = (f) => async (url) => { await sleep(1000); return f(url); };
  const got = {}, other = {}, io = { text: slow(text), json: slow(json), pdf: slow(pdf) }, now = Date.now(), today = dayOf(now);
  /** A client's records: from its usual source (read by this run, else as kept), and from its other source for the meetings the
      usual one does not cover. The other source is read when the usual one was not read, or has gone quiet; earlier meetings keep
      what was read before. */
  async function both(cl, mainRead, mainRecs) {
    const before = unpack(prev, cl.c), main = mainRead ? mainRecs : before.filter((r) => !r.via);
    let alt = before.filter((r) => r.via);
    const isCurrent = current(mainRead, main, now), was = (prev && prev.sources && prev.sources[cl.c] && prev.sources[cl.c].other) || null;
    if (cl.alt && !from && want(cl.c) && !isCurrent) {
      const since = otherSince(newestDate(main), was && was.through, now);
      try {
        const o = other[cl.c] = await OR.read(cl, since, today, io);
        alt = alt.filter((r) => (r.date || '') < since).concat(o.awards);
        o.through = o.meetings.map((m) => m.date).concat(was && was.through ? [was.through] : []).sort().pop() || null;
        if (o.skipped.length) problems.push(cl.client + ' (other source): ' + o.skipped.length + ' agenda' + (o.skipped.length === 1 ? '' : 's') + ' not read: ' + o.skipped.map((k) => k.date + ' (' + k.why + ')').join(', '));
      } catch (e) { why[cl.c + ':other'] = e.message; problems.push(cl.client + ' (other source): ' + e.message); }
    }
    return withOther(main, alt, isCurrent);
  }
  // a source that fails keeps its previous records
  list = (await both(HC, !!hc, hc ? hc.awards : [])).concat(hou ? hou.awards : unpack(prev, 'hou'));
  for (const cl of CLIENTS) {
    if (want(cl.c)) { try { got[cl.c] = await legistar(cl, from, prev, keep); } catch (e) { why[cl.c] = e.message; problems.push(cl.client + ': ' + e.message); } }
    list = list.concat(await both(cl, !!got[cl.c], got[cl.c] ? got[cl.c].awards : []));
  }
  if (!list.length) throw new Error('No local awards read: ' + problems.join('; '));
  const packed = pack(list);
  // readAt: when the source was last read in full. blocked: this run was refused by the site (the app says so next to the records).
  const nowIso = new Date().toISOString(), wasSrc = (c) => (prev && prev.sources && prev.sources[c]) || null;
  const state = (c, ok) => ({ stale: !ok, readAt: lastRead(ok, wasSrc(c), prev && prev.generatedAt, nowIso), blocked: !ok && refused(why[c]) ? true : undefined });
  /** The records that came from a client's other source, and how that source did on this run. */
  function otherState(cl) {
    const was = wasSrc(cl.c), viaOther = packed.awards.filter((a) => a.c === cl.c && a.v), route = cl.alt && OR.ROUTES[cl.alt], wasO = (was && was.other) || null, o = other[cl.c];
    const tried = !!o || !!why[cl.c + ':other'], days = viaOther.map((a) => a.t).filter(Boolean).sort();
    if (!route || !(tried || viaOther.length)) return undefined;
    return { route: cl.alt, name: route.name, page: route.page, outcome: route.outcome, lag: route.lag || undefined, why: route.why || undefined,
      stale: tried ? !o : !!(wasO && wasO.stale), blocked: tried && !o && refused(why[cl.c + ':other']) ? true : undefined, readAt: o ? nowIso : (wasO && wasO.readAt) || null,
      through: o ? o.through : (wasO && wasO.through) || null, meetings: o ? o.meetings.length : undefined, awards: viaOther.length, from: days[0] || null, to: days[days.length - 1] || null };
  }
  const sources = {
    hc: Object.assign({ name: 'Harris County Commissioners Court', page: 'https://harriscountytx.legistar.com/Legislation.aspx', api: LEGISTAR, read: hc ? hc.matters : null, other: otherState(HC) }, state('hc', !!hc), span(packed.awards, 'hc')),
    hou: Object.assign({ name: 'Houston City Council agendas', page: PRIMEGOV + '/public/portal', read: hou ? hou.meetings : null }, state('hou', !!hou), span(packed.awards, 'hou'))
  };
  CLIENTS.forEach((cl) => {
    const g = got[cl.c], was = wasSrc(cl.c);
    sources[cl.c] = Object.assign({ name: cl.client + ' ' + cl.court, client: cl.client, court: cl.court, srcs: cl.srcs, agency: cl.agency || undefined,
      site: cl.api + '.legistar.com', page: 'https://' + cl.api + '.legistar.com/Legislation.aspx', api: 'https://webapi.legistar.com/v1/' + cl.api, read: g ? g.matters : null, full: g ? g.full : !!(was && was.full && prev.reader === READER), other: otherState(cl) }, state(cl.c, !!g), span(packed.awards, cl.c));
  });
  const out = {
    generatedAt: nowIso, reader: READER,
    sources,
    note: 'Approved engineering-type contracts, amendments and selections, read from the items\' own wording. Most name the winner only; where a record lists the firms that competed, they are kept as written. No record lists subconsultants.',
    problems, firms: packed.firms, awards: packed.awards, houstonDocs: hou ? hou.docs.filter((d) => d && d.id) : (prev && prev.houstonDocs) || []
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  if (saveTexts) fs.writeFileSync(saveTexts, JSON.stringify(keep));
  console.log('local awards:', Object.keys(sources).map((c) => c + ' ' + sources[c].awards + (sources[c].stale ? (sources[c].blocked ? ' (kept, refused by the site)' : ' (kept)') : got[c] && got[c].changedOnly ? ' (' + got[c].matters + ' changed items read)' : '') + (sources[c].other ? ' [other source: ' + sources[c].other.awards + (sources[c].other.stale ? ', not read' : other[c] ? ', ' + other[c].meetings.length + ' meetings read' : '') + ']' : '')).join(', '), problems.length ? '\n  ' + problems.join('\n  ') : '');
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { ask, pdf, PRIMEGOV, pack, unpack, span, sinceFor, lastRead, refused, otherSince, withOther, current, newestDate, MODIFIED_DAYS, QUIET_DAYS, CLIENTS, HC, ACRONYM };
