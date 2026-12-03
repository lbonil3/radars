#!/usr/bin/env node
// Daily digest: what is new since yesterday's snapshot and what closes in the next 7 days, in both radars.
// Posted as a comment on the "Radars daily digest" issue, so GitHub emails it to the owner (who is @-mentioned
// in the issue and therefore subscribed). Run by .github/workflows/digest.yml after the morning refreshes.
//   node scripts/digest.js            print the digest (dry run)
//   node scripts/digest.js --post     also post it (needs GITHUB_TOKEN, GITHUB_REPOSITORY)
// "Yesterday" is the newest commit at least 20 hours old, read with git (the workflow checks out full history).
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const NRC = require('../national/combined.js');
const F = require('../shared/format.js');
let FIT = null; try { FIT = require('../shared/fit.js'); } catch (e) { FIT = null; }
const SITE = 'https://lbonil3.github.io/radars/';
const LABEL = 'daily-digest', TITLE = 'Radars daily digest';
const MAX = 10;

function todayCentral(now) { return new Date(now || Date.now()).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); }
function readNow(rel) { try { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')); } catch (e) { return null; } }
function readAt(rev, rel) { if (!rev) return null; try { return JSON.parse(execFileSync('git', ['show', rev + ':' + rel], { cwd: ROOT, maxBuffer: 1 << 28 }).toString()); } catch (e) { return null; } }
function revBefore(hours) { try { return execFileSync('git', ['rev-list', '-1', '--before=' + hours + ' hours ago', 'HEAD'], { cwd: ROOT }).toString().trim() || null; } catch (e) { return null; } }

function texasSet(d) { return ((d && d.records) || []).filter((r) => r.svc && r.kind === 'solicitation'); }
function nationalSet(dp, dw, dr) { const m = NRC.merge(dp, dw, dr); return m.records.filter((r) => { const s = NRC.stageOf(r); return s === 'open' || s === 'forecast' || s === 'upcoming'; }); }
function natDue(r) { const d = r.dates || {}; return d.due || d.responseDue || null; }

/** Build one radar's section from the current and previous record sets. Pure, for tests. */
function section(o) {
  const had = {}; (o.prev || []).forEach((r) => { had[r.id] = 1; });
  const fit = (r) => (o.fit ? o.fit(r) : 0);
  const byFit = (a, b) => fit(b) - fit(a);
  const fresh = o.prev ? o.cur.filter((r) => !had[r.id]).sort(byFit) : [];
  const closing = o.cur.map((r) => ({ r, cd: o.due(r) ? F.countdown(o.due(r), o.today) : null }))
    .filter((x) => x.cd && x.cd.days >= 0 && x.cd.days <= 7).sort((a, b) => a.cd.days - b.cd.days || byFit(a.r, b.r));
  const line = (r, cd) => '- [' + F.tidyTitle(r.title).replace(/[[\]]/g, '') + '](' + (r.url || o.app) + ') · ' + [F.tidyTitle(r.agency || ''), o.where(r)].filter(Boolean).join(' · ') +
    (cd ? ' · **' + cd.text + '**' : '') + (o.fit && fit(r) >= 60 ? ' · fit ' + fit(r) : '');
  const out = ['### ' + o.name, ''];
  if (o.stale) out.push('> ⚠️ This data is ' + o.stale + ' old. The daily refresh may be failing; see any open "Refresh failing" issue.', '');
  if (!o.prev) out.push('_No earlier snapshot to compare with, so nothing is marked new today._', '');
  out.push('**' + fresh.length + ' new** since yesterday · **' + closing.length + '** closing in the next 7 days', '');
  if (fresh.length) { out.push('**New**'); fresh.slice(0, MAX).forEach((r) => { const d = o.due(r); out.push(line(r, d ? F.countdown(d, o.today) : null)); }); if (fresh.length > MAX) out.push('- …and ' + (fresh.length - MAX) + ' more in the app'); out.push(''); }
  if (closing.length) { out.push('**Closing this week**'); closing.slice(0, MAX).forEach((x) => out.push(line(x.r, x.cd))); if (closing.length > MAX) out.push('- …and ' + (closing.length - MAX) + ' more in the app'); out.push(''); }
  out.push('[Open ' + o.name + '](' + o.app + ')', '');
  return { md: out.join('\n'), newCount: fresh.length, closingCount: closing.length, stale: !!o.stale };
}

function build(now) {
  const today = todayCentral(now), rev = revBefore(20);
  const tx = readNow('texas/data/opportunities.json'), txPrev = readAt(rev, 'texas/data/opportunities.json');
  const nat = ['national/data/pse.json', 'national/data/national.json', 'national/data/roadway.json'];
  const np = nat.map(readNow), npPrev = nat.map((f) => readAt(rev, f));
  const staleOf = (g) => { const f = F.freshness(g, now); return f.stale ? f.text.replace(' ago', '') : null; };
  const prof = FIT ? FIT.DEFAULT_PROFILE : null;
  const s1 = section({ name: 'Radar: Texas local', app: SITE + 'radar/', today, cur: texasSet(tx), prev: txPrev ? texasSet(txPrev) : null, due: (r) => r.date, where: (r) => (r.county ? r.county + ' County' : ''), stale: tx && staleOf(tx.generatedAt), fit: FIT ? (r) => FIT.score(FIT.texasFacts(r), prof).score : null });
  const s2 = section({ name: 'Radar: Nationwide', app: SITE + 'radar/', today, cur: nationalSet(np[0], np[1], np[2]), prev: npPrev[0] ? nationalSet(npPrev[0], npPrev[1], npPrev[2]) : null, due: natDue, where: (r) => r.state || '', stale: np[0] && staleOf(np[0].generatedAt), fit: FIT ? (r) => FIT.score(FIT.nationalFacts(r), prof).score : null });
  const d = new Date(Date.parse(today + 'T12:00:00Z')).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const md = '## ' + d + '\n\n' + s1.md + '\n' + s2.md + '\n<sub>Amounts and dates are as each source states them. Every link goes to the source notice.</sub>\n';
  const quiet = !s1.newCount && !s2.newCount && !s1.closingCount && !s2.closingCount && !s1.stale && !s2.stale;
  return { md, quiet };
}

async function gh(method, url, body) {
  const r = await fetch('https://api.github.com/repos/' + process.env.GITHUB_REPOSITORY + url, {
    method, headers: { authorization: 'Bearer ' + process.env.GITHUB_TOKEN, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'radars-digest' },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!r.ok) throw new Error(method + ' ' + url + ' HTTP ' + r.status);
  return r.json();
}

async function post(md) {
  const user = process.env.ALERT_USER || process.env.GITHUB_REPOSITORY.split('/')[0];
  const open = await gh('GET', '/issues?state=open&labels=' + LABEL + '&per_page=10');
  let issue = open.find((i) => i.title === TITLE);
  if (!issue) {
    issue = await gh('POST', '/issues', { title: TITLE, labels: [LABEL], body: '@' + user + ' each morning (about 6 AM Central) a comment here lists what is new in both radars and what closes in the next 7 days. GitHub emails each comment to you. Unsubscribe from this issue to stop the emails; close it to stop the digest.' });
    console.log('opened digest issue #' + issue.number);
  }
  await gh('POST', '/issues/' + issue.number + '/comments', { body: md });
  console.log('posted digest to #' + issue.number);
}

async function main() {
  const { md, quiet } = build();
  console.log(md);
  if (!process.argv.includes('--post')) return;
  if (quiet) { console.log('Nothing new or closing; no digest posted.'); return; }
  if (!process.env.GITHUB_TOKEN || !process.env.GITHUB_REPOSITORY) { console.log('::warning::no GITHUB_TOKEN; digest not posted'); return; }
  // a closed digest issue means "stop": do not reopen or recreate it
  const closed = await gh('GET', '/issues?state=closed&labels=' + LABEL + '&per_page=10');
  if (closed.some((i) => i.title === TITLE)) { const open = await gh('GET', '/issues?state=open&labels=' + LABEL + '&per_page=10'); if (!open.some((i) => i.title === TITLE)) { console.log('Digest issue was closed; digest is switched off.'); return; } }
  await post(md);
}

if (require.main === module) main().catch((e) => { console.log('::warning::digest not posted: ' + e.message); });
module.exports = { section, build, texasSet, nationalSet, todayCentral };
