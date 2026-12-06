#!/usr/bin/env node
// Daily email: what is new since yesterday and what is due this week, on the same lists the app shows.
// It builds the board with radar/pursue.js (consultant work only, repeats merged, core civil work first), so the
// email and the app never disagree. Posted as a comment on the "Radars daily digest" issue, which GitHub emails
// to the owner (who is @-mentioned in the issue and therefore subscribed).
//   node scripts/digest.js                         print the email (dry run)
//   node scripts/digest.js --post                  also post it (needs GITHUB_TOKEN, GITHUB_REPOSITORY)
//   node scripts/digest.js --post --after-refresh  post only if both data sets were just refreshed (see digest.yml)
// One email per US Central day: a second run on the same day posts nothing, unless it was started by hand.
// "Yesterday" is the newest commit at least 20 hours old, read with git (the workflow checks out full history).
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const NRC = require('../national/combined.js');
const F = require('../shared/format.js');
const M = require('../radar/model.js'), P = require('../radar/pursue.js');
const SITE = 'https://lbonil3.github.io/radars/';
const LABEL = 'daily-digest', TITLE = 'Radars daily digest';
const MAX = 12, FRESH_HOURS = 10;

function todayCentral(now) { return new Date(now || Date.now()).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); }
function readNow(rel) { try { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')); } catch (e) { return null; } }
function readAt(rev, rel) { if (!rev) return null; try { return JSON.parse(execFileSync('git', ['show', rev + ':' + rel], { cwd: ROOT, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).toString()); } catch (e) { return null; } }
function revBefore(hours) { try { return execFileSync('git', ['rev-list', '-1', '--before=' + hours + ' hours ago', 'HEAD'], { cwd: ROOT }).toString().trim() || null; } catch (e) { return null; } }

/** The app's board from raw snapshot files. tx: texas/data/opportunities.json; nat: [pse, national, roadway];
    portals (optional): national/data/portals.json, the agency bid portals outside Texas. */
function boardOf(tx, nat, today, portals) {
  if (!tx && !(nat && nat[0])) return null;
  const comb = NRC.merge(nat[0], nat[1], nat[2]);
  return P.board(M.build(comb.records, (tx && tx.records) || [], today, (tx && tx.sources) || [], (portals && portals.records) || []), today);
}

function dayText(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : ''; }
function md(s) { return String(s || '').replace(/[[\]|]/g, ' ').replace(/\s+/g, ' ').trim(); }
/** One line per opportunity: title (linked to the notice), client, place, kind of work, date, stated money. */
function line(it, app) {
  const when = it.due ? (it.days > 365 ? 'open all year' : '**due ' + dayText(it.due) + '**' + (it.days === 0 ? ' (today)' : it.days === 1 ? ' (tomorrow)' : ''))
    : it.announced ? 'announced, no date yet' : it.undated ? 'on a forecast list, no date given' : it.date ? 'expected ' + (it.dateText || (/-01$/.test(it.date) ? P.monthLabel(it.date) : dayText(it.date))) : '';
  return '- [' + md(it.title) + '](' + ((it.links[0] || {}).url || app) + ') · ' + [md(it.agency), md(it.place), it.twin && it.num ? 'No. ' + md(it.num) : '', it.typeLabel, when,
    it.money.kind === 'stated' ? it.money.short : '', it.early ? 'sources sought' : '', it.designBuild ? 'design-build' : ''].filter(Boolean).join(' · ');
}

/** The email body. Pure, for tests. o: { today, cur: board, prev: board or null, app, stale: [text] } */
function compose(o) {
  const seen = {}; if (o.prev) o.prev.now.concat(o.prev.soon).forEach((it) => it.ids.forEach((id) => { seen[id] = 1; }));
  const isNew = (it) => !!o.prev && !it.ids.some((id) => seen[id]);
  const fresh = o.cur.now.filter(isNew), freshSoon = o.cur.soon.filter(isNew);
  const week = o.cur.now.filter((it) => it.days !== null && it.days >= 0 && it.days <= 7);
  const out = [];
  const list = (title, items, note) => {
    if (!items.length) return;
    items = items.filter(P.inTexas).concat(items.filter((it) => !P.inTexas(it)));   // Texas first, like the app; each part keeps its date order
    const core = items.filter((it) => it.core), rest = items.filter((it) => !it.core);
    out.push('### ' + title, '');
    if (note) out.push(note, '');
    core.slice(0, MAX).forEach((it) => out.push(line(it, o.app)));
    if (core.length > MAX) out.push('- …and ' + (core.length - MAX) + ' more in the app');
    if (rest.length) {
      if (core.length) out.push('');
      out.push('Other A/E work (inspection, geotech, buildings and the like):');
      rest.slice(0, MAX).forEach((it) => out.push(line(it, o.app)));
      if (rest.length > MAX) out.push('- …and ' + (rest.length - MAX) + ' more in the app');
    }
    out.push('');
  };
  const d = new Date(Date.parse(o.today + 'T12:00:00Z')).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  out.push('## ' + d, '');
  (o.stale || []).forEach((t) => out.push('> ⚠️ ' + t, ''));
  out.push('**' + fresh.length + ' new** since yesterday · **' + week.length + ' due this week** · ' + o.cur.now.length + ' open now · ' + o.cur.soon.length + ' coming up', '');
  if (!o.prev) out.push('_No earlier snapshot to compare with, so nothing is marked new today._', '');
  list('New', fresh);
  list('Due this week', week);
  list('New on Coming up', freshSoon, 'Not open yet: forecasts and early notices.');
  out.push('[Open Radar](' + o.app + ')', '', '<sub>The same lists as the app: consultant work only, each bid once. Amounts and dates are as each source states them. Every link goes to the source notice.</sub>', '');
  return { md: out.join('\n'), newCount: fresh.length + freshSoon.length, weekCount: week.length, stale: !!(o.stale && o.stale.length) };
}

function build(now) {
  const today = todayCentral(now), rev = revBefore(20);
  const natFiles = ['national/data/pse.json', 'national/data/national.json', 'national/data/roadway.json'];
  const tx = readNow('texas/data/opportunities.json'), nat = natFiles.map(readNow);
  const txPrev = readAt(rev, 'texas/data/opportunities.json'), natPrev = natFiles.map((f) => readAt(rev, f));
  const portals = readNow('national/data/portals.json'), portalsPrev = readAt(rev, 'national/data/portals.json');
  const age = (g) => { const f = F.freshness(g, now, 36); return f.stale ? f.text.replace(' ago', '') : null; };
  const stale = [];
  if (tx && age(tx.generatedAt)) stale.push('Texas listings are ' + age(tx.generatedAt) + ' old. The daily update may be failing; see any open "Refresh failing" issue.');
  if (nat[0] && age(nat[0].generatedAt)) stale.push('Listings for other states are ' + age(nat[0].generatedAt) + ' old. The daily update may be failing; see any open "Refresh failing" issue.');
  const cur = boardOf(tx, nat, today, portals) || { now: [], soon: [] };
  // yesterday's data on today's rules and today's date, so a rule change or a passed deadline is never reported as "new"
  const prev = txPrev || natPrev[0] ? boardOf(txPrev, natPrev, today, portalsPrev) : null;
  const out = compose({ today, cur, prev, app: SITE + 'radar/', stale });
  const hours = (g) => (Date.parse(g) ? ((now || Date.now()) - Date.parse(g)) / 36e5 : Infinity);
  return { md: out.md, quiet: !out.newCount && !out.weekCount && !out.stale, today,
    justRefreshed: !!tx && !!nat[0] && hours(tx.generatedAt) <= FRESH_HOURS && hours(nat[0].generatedAt) <= FRESH_HOURS };
}

async function gh(method, url, body) {
  const r = await fetch('https://api.github.com/repos/' + process.env.GITHUB_REPOSITORY + url, {
    method, headers: { authorization: 'Bearer ' + process.env.GITHUB_TOKEN, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'radars-digest' },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!r.ok) throw new Error(method + ' ' + url + ' HTTP ' + r.status);
  return r.json();
}

async function post(md, today, force) {
  const user = process.env.ALERT_USER || process.env.GITHUB_REPOSITORY.split('/')[0];
  const open = await gh('GET', '/issues?state=open&labels=' + LABEL + '&per_page=10');
  let issue = open.find((i) => i.title === TITLE);
  if (!issue) {
    issue = await gh('POST', '/issues', { title: TITLE, labels: [LABEL], body: issueBody(user) });
    console.log('opened digest issue #' + issue.number);
  } else if (/about 6 AM Central/.test(issue.body || '')) {
    await gh('PATCH', '/issues/' + issue.number, { body: issueBody(user) });   // the old text promised a time GitHub's scheduler did not keep
  }
  if (!force && await postedToday(issue.number, today)) { console.log('Today\'s digest is already posted; nothing sent.'); return; }
  await gh('POST', '/issues/' + issue.number + '/comments', { body: md });
  console.log('posted digest to #' + issue.number);
}
function issueBody(user) {
  return '@' + user + ' once a day, right after the overnight data update, a comment here lists what is new on Radar and what is due this week. It uses the same lists as the app. GitHub emails each comment to you. Unsubscribe from this issue to stop the emails; close it to stop the digest.';
}
/** Was a digest already posted on this US Central day? A digest comment starts with a "## Weekday, Month D" heading. */
function isDigestOn(comment, today) { return /^## /.test(comment.body || '') && todayCentral(Date.parse(comment.created_at)) === today; }
async function postedToday(number, today) {
  const since = new Date(Date.now() - 30 * 36e5).toISOString();
  const list = await gh('GET', '/issues/' + number + '/comments?per_page=100&since=' + encodeURIComponent(since));
  return list.some((c) => isDigestOn(c, today));
}

async function main() {
  const { md, quiet, today, justRefreshed } = build();
  console.log(md);
  if (!process.argv.includes('--post')) return;
  if (quiet) { console.log('Nothing new or due this week; no digest posted.'); return; }
  // Started by a finished data refresh: wait until both data sets are fresh, so the email is sent once, with everything in it.
  if (process.argv.includes('--after-refresh') && !justRefreshed) { console.log('Only one data set is refreshed so far; waiting for the other.'); return; }
  if (!process.env.GITHUB_TOKEN || !process.env.GITHUB_REPOSITORY) { console.log('::warning::no GITHUB_TOKEN; digest not posted'); return; }
  // a closed digest issue means "stop": do not reopen or recreate it
  const closed = await gh('GET', '/issues?state=closed&labels=' + LABEL + '&per_page=10');
  if (closed.some((i) => i.title === TITLE)) { const open = await gh('GET', '/issues?state=open&labels=' + LABEL + '&per_page=10'); if (!open.some((i) => i.title === TITLE)) { console.log('Digest issue was closed; digest is switched off.'); return; } }
  await post(md, today, process.argv.includes('--force'));
}

if (require.main === module) main().catch((e) => { console.log('::warning::digest not posted: ' + e.message); });
module.exports = { compose, line, build, boardOf, todayCentral, isDigestOn };
