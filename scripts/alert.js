#!/usr/bin/env node
// Failure alerts for the scheduled workflows, as GitHub issues (GitHub emails the owner, who is @-mentioned).
//   node scripts/alert.js fail "<what>"   open an issue "Refresh failing: <what>", or comment on the open one
//   node scripts/alert.js ok "<what>"     comment "Recovered" and close that issue, if one is open
// Env: GITHUB_TOKEN, GITHUB_REPOSITORY (owner/name), RUN_URL (link to the run), ALERT_USER (default: repo owner).
// Never fails the job: an alert that cannot be sent is logged as a warning.
'use strict';
const LABEL = 'refresh-failure';

function titleFor(what) { return 'Refresh failing: ' + what; }

/** Decide what to do, given the open alert issues. Pure, for tests. */
function plan(mode, what, openIssues, ctx) {
  const title = titleFor(what), hit = (openIssues || []).find((i) => i.title === title);
  const user = ctx.user ? '@' + ctx.user + ' ' : '';
  if (mode === 'fail') {
    if (hit) return { action: 'comment', number: hit.number, body: 'Failed again on ' + ctx.date + '. Run: ' + ctx.runUrl };
    return {
      action: 'create', title, labels: [LABEL],
      body: user + 'the scheduled **' + what + '** failed on ' + ctx.date + ', so the live data is not being updated.\n\n' +
        'Run log: ' + ctx.runUrl + '\n\nThe app keeps showing the last good snapshot and shows a red "data is old" banner once the data is more than ten days old. ' +
        'This issue gets a comment on each further failure and closes itself after the next successful run.'
    };
  }
  if (mode === 'ok' && hit) return { action: 'close', number: hit.number, body: 'Recovered: the run on ' + ctx.date + ' succeeded. Run: ' + ctx.runUrl };
  return { action: 'none' };
}

async function gh(method, url, body) {
  const r = await fetch('https://api.github.com/repos/' + process.env.GITHUB_REPOSITORY + url, {
    method, headers: { authorization: 'Bearer ' + process.env.GITHUB_TOKEN, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'radars-alert' },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!r.ok) throw new Error(method + ' ' + url + ' HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return r.status === 204 ? null : r.json();
}

async function main() {
  const [mode, what] = process.argv.slice(2);
  if (!/^(fail|ok)$/.test(mode || '') || !what) { console.error('usage: alert.js fail|ok "<what>"'); process.exit(2); }
  if (!process.env.GITHUB_TOKEN || !process.env.GITHUB_REPOSITORY) { console.log('::warning::no GITHUB_TOKEN; alert not sent'); return; }
  const open = await gh('GET', '/issues?state=open&labels=' + LABEL + '&per_page=100');
  const p = plan(mode, what, open, { date: new Date().toISOString().slice(0, 10), runUrl: process.env.RUN_URL || '(run link not available)', user: process.env.ALERT_USER || process.env.GITHUB_REPOSITORY.split('/')[0] });
  if (p.action === 'create') { const i = await gh('POST', '/issues', { title: p.title, body: p.body, labels: p.labels }); console.log('opened alert issue #' + i.number); }
  else if (p.action === 'comment') { await gh('POST', '/issues/' + p.number + '/comments', { body: p.body }); console.log('commented on alert issue #' + p.number); }
  else if (p.action === 'close') { await gh('POST', '/issues/' + p.number + '/comments', { body: p.body }); await gh('PATCH', '/issues/' + p.number, { state: 'closed', state_reason: 'completed' }); console.log('closed alert issue #' + p.number); }
  else console.log('no alert change');
}

if (require.main === module) main().catch((e) => { console.log('::warning::alert not sent: ' + e.message); });
module.exports = { plan, titleFor, LABEL };
