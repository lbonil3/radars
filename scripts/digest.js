#!/usr/bin/env node
// Weekly email: what is new since last week and what is due this week, on the same lists the app shows.
// It builds the board with radar/pursue.js (consultant work only, repeats merged, core civil work first), so the
// email and the app never disagree.
// It goes out one of two ways:
//   - With a mail account in DIGEST_MAIL ("address app-password", a repository secret): as a designed email
//     (scripts/digest-email.js), sent from that account (scripts/send-mail.js) to itself, or to the addresses in DIGEST_TO.
//   - Without one, or when the mail account refuses: as a comment on the "BonRadar weekly digest" issue, which GitHub emails
//     to the owner (who is @-mentioned in the issue and therefore subscribed). GitHub's email is plain text and links only.
// Either way the issue is the switch: close it and nothing is sent.
//   node scripts/digest.js                         print the plain email (dry run)
//   node scripts/digest.js --html out.html         also write the designed email to a file, to look at it in a browser
//   node scripts/digest.js --post                  also send it (needs GITHUB_TOKEN, GITHUB_REPOSITORY)
//   node scripts/digest.js --post --after-refresh  send only if both data sets were just refreshed (see digest.yml)
// One email a week, after the weekly data refresh: a run posts nothing when a digest went out in the last 4 days,
// unless it was started by hand. "Last week" is the newest commit at least 5 days old, read with git (the workflow
// checks out full history), so a refresh started by hand in the middle of the week does not hide anything from the email.
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const NRC = require('../national/combined.js');
const F = require('../shared/format.js');
const M = require('../radar/model.js'), P = require('../radar/pursue.js');
const E = require('./digest-email.js'), MAIL = require('./send-mail.js');
const SITE = 'https://lbonil3.github.io/radars/';
// The label and the old title are kept so the issue opened when the email was daily is found, renamed and reused.
const LABEL = 'daily-digest', TITLE = 'BonRadar weekly digest', OLD_TITLES = ['Radars weekly digest', 'Radars daily digest'];
// FRESH_HOURS: both data sets count as "just refreshed" within this time. QUIET_DAYS: no second email within this time.
// PREV_DAYS: how far back "last week" is at least.
const MAX = 12, FRESH_HOURS = 36, QUIET_DAYS = 4, PREV_DAYS = 5;
// the designed email: the logo it carries, and the mail server it goes through (Gmail unless DIGEST_SMTP names another, as host:port)
const LOGO = path.join(ROOT, 'icons', 'email-logo.png'), SMTP = String(process.env.DIGEST_SMTP || 'smtp.gmail.com:465').split(':');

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

/** The email. Pure, for tests. o: { today, cur: board, prev: board or null, app, stale: [text] }
    md: the plain copy (the issue comment). week: the same lists as data, which scripts/digest-email.js draws. */
function compose(o) {
  const seen = {}; if (o.prev) o.prev.now.concat(o.prev.soon).forEach((it) => it.ids.forEach((id) => { seen[id] = 1; }));
  const isNew = (it) => !!o.prev && !it.ids.some((id) => seen[id]);
  const fresh = o.cur.now.filter(isNew), freshSoon = o.cur.soon.filter(isNew);
  const week = o.cur.now.filter((it) => it.days !== null && it.days >= 0 && it.days <= 7);
  const out = [], sections = [];
  const list = (id, title, items, note) => {
    if (!items.length) return;
    items = items.filter(P.inTexas).concat(items.filter((it) => !P.inTexas(it)));   // Texas first, like the app; each part keeps its date order
    const core = items.filter((it) => it.core), rest = items.filter((it) => !it.core);
    sections.push({ id, title, note: note || '', count: items.length, core: core.slice(0, MAX), coreMore: Math.max(0, core.length - MAX), rest: rest.slice(0, MAX), restMore: Math.max(0, rest.length - MAX) });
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
  out.push('**' + fresh.length + ' new** since last week · **' + week.length + ' due this week** · ' + o.cur.now.length + ' open now · ' + o.cur.soon.length + ' coming up', '');
  if (!o.prev) out.push('_No earlier snapshot to compare with, so nothing is marked new this week._', '');
  list('new', 'New', fresh);
  list('week', 'Due this week', week);
  list('soon', 'New on Coming up', freshSoon, 'Not open yet: forecasts and early notices.');
  out.push('[Open BonRadar](' + o.app + ')', '', '<sub>The same lists as the app: consultant work only, each bid once. Amounts and dates are as each source states them. Every link goes to the source notice.</sub>', '');
  // the eight days "due this week" covers, today first, with how many bids are due on each
  const days = []; for (let i = 0; i <= 7; i++) days.push({ iso: new Date(Date.parse(o.today + 'T12:00:00Z') + i * 864e5).toISOString().slice(0, 10), n: week.filter((it) => it.days === i).length });
  const model = { today: o.today, dateLong: d, app: o.app, hasPrev: !!o.prev, stale: o.stale || [], days, sections,
    counts: { fresh: fresh.length, freshSoon: freshSoon.length, week: week.length, open: o.cur.now.length, soon: o.cur.soon.length } };
  return { md: out.join('\n'), week: model, newCount: fresh.length + freshSoon.length, weekCount: week.length, stale: !!(o.stale && o.stale.length) };
}

function build(now) {
  const today = todayCentral(now), rev = revBefore(PREV_DAYS * 24);
  const natFiles = ['national/data/pse.json', 'national/data/national.json', 'national/data/roadway.json'];
  const tx = readNow('texas/data/opportunities.json'), nat = natFiles.map(readNow);
  const txPrev = readAt(rev, 'texas/data/opportunities.json'), natPrev = natFiles.map((f) => readAt(rev, f));
  const portals = readNow('national/data/portals.json'), portalsPrev = readAt(rev, 'national/data/portals.json');
  const age = (g) => { const f = F.freshness(g, now); return f.stale ? f.text.replace(' ago', '') : null; };
  const stale = [];
  if (tx && age(tx.generatedAt)) stale.push('Texas listings are ' + age(tx.generatedAt) + ' old. The weekly update may be failing; see any open "Refresh failing" issue.');
  if (nat[0] && age(nat[0].generatedAt)) stale.push('Listings for other states are ' + age(nat[0].generatedAt) + ' old. The weekly update may be failing; see any open "Refresh failing" issue.');
  const cur = boardOf(tx, nat, today, portals) || { now: [], soon: [] };
  // last week's data on today's rules and today's date, so a rule change or a passed deadline is never reported as "new"
  const prev = txPrev || natPrev[0] ? boardOf(txPrev, natPrev, today, portalsPrev) : null;
  const out = compose({ today, cur, prev, app: SITE + 'radar/', stale });
  const hours = (g) => (Date.parse(g) ? ((now || Date.now()) - Date.parse(g)) / 36e5 : Infinity);
  return { md: out.md, week: out.week, quiet: !out.newCount && !out.weekCount && !out.stale, today,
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

/** Sends this week's digest once: the designed email when a mail account is set, the issue comment otherwise.
    out: build()'s result. mail: { account, to } or null. */
async function post(out, force, mail) {
  const user = process.env.ALERT_USER || process.env.GITHUB_REPOSITORY.split('/')[0];
  const open = await gh('GET', '/issues?state=open&labels=' + LABEL + '&per_page=10');
  let issue = open.find(isDigestIssue);
  if (!issue) {
    issue = await gh('POST', '/issues', { title: TITLE, labels: [LABEL], body: issueBody(user) });
    console.log('opened digest issue #' + issue.number);
  } else if (issue.title !== TITLE || !/once a week/.test(issue.body || '')) {
    await gh('PATCH', '/issues/' + issue.number, { title: TITLE, body: issueBody(user) });   // the issue under an earlier name (Radars, or the daily email): same issue, new name and text
  }
  if (!force && (sentLately(issue.body, Date.now()) || await postedLately(issue.number))) { console.log('This week\'s digest is already sent; nothing sent.'); return; }
  let md = out.md;
  if (mail) {
    let sent = false;
    try {
      const page = E.render(out.week, { issue: issue.html_url });
      await MAIL.send({ host: SMTP[0], port: +SMTP[1] || 465, user: mail.account.user, pass: mail.account.pass },
        { from: mail.account.user, name: 'BonRadar', to: mail.to, subject: page.subject, text: page.text, html: page.html, images: [{ cid: 'logo', type: 'image/png', name: 'bonradar.png', data: fs.readFileSync(LOGO) }] });
      sent = true;
      console.log('emailed the digest to ' + mail.to.length + ' address' + (mail.to.length === 1 ? '' : 'es'));
    } catch (e) {
      // never lose the week: the plain copy goes out through GitHub, and says why
      console.log('::warning::designed email not sent: ' + e.message);
      md = md.replace('\n\n', '\n\n> ⚠️ The designed email could not be sent: ' + e.message + '. This is the plain copy. Check the DIGEST_MAIL secret of the repository (your Gmail address, a space, an app password).\n\n');
    }
    if (sent) {
      // the issue keeps the day of the last email: no comment is posted, so GitHub sends no second, plain copy
      try { await gh('PATCH', '/issues/' + issue.number, { body: issueBody(user, new Date()) }); }
      catch (e) { console.log('::warning::the email went out, but the issue could not record it (' + e.message + '); a second run this week may send it again'); }
      return;
    }
  }
  await gh('POST', '/issues/' + issue.number + '/comments', { body: md });
  console.log('posted digest to #' + issue.number);
}
/** The issue's text. sent: the time of the last designed email, kept in the text so the next run knows this week's email went out. */
function issueBody(user, sent) {
  if (!sent) return '@' + user + ' once a week, right after the weekly data update (Sunday night, US Central), a comment here lists what is new on BonRadar since last week and what is due this week. It uses the same lists as the app. GitHub emails each comment to you. Unsubscribe from this issue to stop the emails; close it to stop the digest.';
  return '@' + user + ' once a week, right after the weekly data update (Sunday night, US Central), BonRadar emails you what is new since last week and what is due this week, on the same lists as the app. Close this issue to stop the email.\n\n'
    + 'Last sent: ' + sent.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Chicago' }) + '.\n<!-- digest-sent: ' + sent.toISOString() + ' -->';
}
function isDigestIssue(i) { return i.title === TITLE || OLD_TITLES.indexOf(i.title) >= 0; }
/** Is this comment a digest posted in the last `days` days? A digest comment starts with a "## Weekday, Month D" heading. */
function isRecentDigest(comment, now, days) { const t = Date.parse(comment.created_at); return /^## /.test(comment.body || '') && now - t < days * 864e5; }
/** Did a designed email go out in the last QUIET_DAYS days? Read from the issue's text (see issueBody). */
function sentLately(body, now) { const m = /<!-- digest-sent: (\S+) -->/.exec(body || ''), t = m ? Date.parse(m[1]) : NaN; return t <= now && now - t < QUIET_DAYS * 864e5; }
async function postedLately(number) {
  const now = Date.now(), since = new Date(now - QUIET_DAYS * 864e5).toISOString();
  const list = await gh('GET', '/issues/' + number + '/comments?per_page=100&since=' + encodeURIComponent(since));
  return list.some((c) => isRecentDigest(c, now, QUIET_DAYS));
}
/** The mail account and who the email goes to, from the environment; null when no usable account is set (then the issue comment is used). */
function mailFrom(env) {
  if (!String(env.DIGEST_MAIL || '').trim()) return null;
  const account = MAIL.account(env.DIGEST_MAIL);
  if (!account) { console.log('::warning::the DIGEST_MAIL secret is not "address app-password"; the plain digest is used'); return null; }
  const to = MAIL.recipients(env.DIGEST_TO);
  return { account, to: to.length ? to : [account.user] };
}

async function main() {
  const out = build(), argv = process.argv;
  console.log(out.md);
  const file = argv.indexOf('--html') >= 0 && argv[argv.indexOf('--html') + 1];
  // the designed email as a page, to look at in a browser: the logo is read from the file instead of from inside the message
  if (file) { fs.writeFileSync(file, E.render(out.week, { logo: 'data:image/png;base64,' + fs.readFileSync(LOGO).toString('base64'), issue: SITE }).html); console.log('wrote ' + file); }
  if (!argv.includes('--post')) return;
  if (out.quiet) { console.log('Nothing new or due this week; no digest posted.'); return; }
  // Started by a finished data refresh: wait until both data sets are fresh, so the email is sent once, with everything in it.
  if (argv.includes('--after-refresh') && !out.justRefreshed) { console.log('Only one data set is refreshed so far; waiting for the other.'); return; }
  if (!process.env.GITHUB_TOKEN || !process.env.GITHUB_REPOSITORY) { console.log('::warning::no GITHUB_TOKEN; digest not posted'); return; }
  const mail = mailFrom(process.env);
  // the log of a run is public: keep every address out of it, whatever a later line prints
  if (mail && process.env.GITHUB_ACTIONS) [mail.account.user].concat(mail.to).forEach((a) => console.log('::add-mask::' + a));
  // a closed digest issue means "stop": do not reopen or recreate it
  const closed = await gh('GET', '/issues?state=closed&labels=' + LABEL + '&per_page=10');
  if (closed.some(isDigestIssue)) { const open = await gh('GET', '/issues?state=open&labels=' + LABEL + '&per_page=10'); if (!open.some(isDigestIssue)) { console.log('Digest issue was closed; digest is switched off.'); return; } }
  await post(out, argv.includes('--force'), mail);
}

if (require.main === module) main().catch((e) => { console.log('::warning::digest not posted: ' + e.message); });
module.exports = { compose, line, build, boardOf, todayCentral, isRecentDigest, isDigestIssue, issueBody, sentLately, mailFrom, post, QUIET_DAYS, PREV_DAYS, FRESH_HOURS };
