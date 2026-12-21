#!/usr/bin/env node
// Data refresh workflows: installed, scheduled once a week + manual, long timeout, contents: write, commit-only-when-changed, never force-push.
const fs = require('fs'), path = require('path'), assert = require('assert');
const W = path.join(__dirname, '..', '.github', 'workflows');
const WEEKLY = /- cron: '\d+ \d+ \* \* [0-6]'/g;   // minute, hour, any day of the month, any month, one day of the week
for (const [f, build, data, min, stamp] of [['refresh-national.yml', 'scripts/build-national.js', 'national/data/', 45, 'national/data/pse.json'], ['refresh-opportunities.yml', 'scripts/build-opportunities.js', 'texas/data/', 15, 'texas/data/opportunities.json'], ['refresh-intel.yml', 'scripts/build-peps.js', 'radar/data/', 15, 'radar/data/state-awards.json']]) {
  const y = fs.readFileSync(path.join(W, f), 'utf8');
  // Once a week: a weekly slot and one backup slot. The backup does nothing when the first one ran, so it is still one refresh a week.
  const crons = y.match(/- cron: '[^']+'/g) || [];
  assert.ok(crons.length === 2 && (y.match(WEEKLY) || []).length === 2, f + ' has a weekly slot and one backup slot, and no daily one');
  assert.ok(y.includes('node scripts/refresh-due.js ' + stamp + ' "${{ github.event_name }}" >> "$GITHUB_OUTPUT"'), f + ' asks refresh-due.js whether this week\'s refresh already ran');
  assert.ok(/outputs:\s*\n\s*run: \$\{\{ steps\.due\.outputs\.run \}\}/.test(y) && /refresh:\s*\n\s*needs: due\s*\n\s*if: \$\{\{ !cancelled\(\) && needs\.due\.outputs\.run != 'false' \}\}/.test(y), f + ' skips the refresh only when the check says it is done');
  assert.ok(/ref: main/.test(y.slice(y.indexOf('  due:'), y.indexOf('  refresh:'))), f + ' checks the data as it is now');
  assert.ok(/refresh:[\s\S]*?concurrency:[^\n]*\n\s*group: refresh-data\s*\n\s*cancel-in-progress: false/.test(y) && !/^concurrency:/m.test(y), f + ' one refresh at a time, and a skipped backup never waits in that line');
  assert.ok(/workflow_dispatch/.test(y), f + ' manual trigger');
  assert.ok(/contents: write/.test(y), f + ' contents: write');
  assert.ok(Math.max.apply(null, y.match(/timeout-minutes: (\d+)/g).map((t) => +t.replace(/\D/g, ''))) >= min, f + ' timeout >= ' + min);
  assert.ok(y.includes('node ' + build) && y.includes('git diff --quiet -- ' + data), f + ' builds and commits only on change');
  assert.ok(!/--force|-f\b|push\s+-f|\+HEAD/.test(y.replace(/curl -fsSL/g, '')), f + ' never force-pushes');
  assert.ok(/git pull --rebase origin main/.test(y), f + ' rebases before push');
}
// The Intel room refresh runs every award reader, and re-tests the data they wrote before committing it
{
  const y = fs.readFileSync(path.join(W, 'refresh-intel.yml'), 'utf8');
  for (const b of ['build-local-awards.js', 'build-federal-awards.js', 'build-state-awards.js']) assert.ok(y.includes('node scripts/' + b), 'refresh-intel runs ' + b);
  assert.ok(y.includes('node radar/test-local.js') && y.includes('node radar/test-intel.js'), 'refresh-intel tests the new data');
  assert.ok(y.indexOf('node radar/test-local.js') < y.indexOf('git commit'), 'tests run before the commit');
  assert.ok(/ref: \$\{\{ github\.ref \}\}/.test(y.slice(y.indexOf('  refresh:'))), 'the Intel refresh reads the data as it is when the job starts, so it sees what the national refresh has just written');
}
// Failure alerts on every scheduled data workflow, and the weekly digest
for (const f of ['refresh-national.yml', 'refresh-opportunities.yml', 'refresh-intel.yml', 'digest.yml']) {
  const y = fs.readFileSync(path.join(W, f), 'utf8');
  assert.ok(/issues: write/.test(y), f + ' may open alert issues');
  assert.ok(/if: failure\(\)[\s\S]*node scripts\/alert\.js fail/.test(y), f + ' opens a failure alert');
  if (f !== 'digest.yml') assert.ok(/if: success\(\)[\s\S]*node scripts\/alert\.js ok/.test(y), f + ' closes the alert after a good run');
}
{
  const y = fs.readFileSync(path.join(W, 'digest.yml'), 'utf8');
  assert.ok(/fetch-depth: 0/.test(y) && /node scripts\/digest\.js --post/.test(y), 'digest reads last week from full history');
  // The email follows the data, not a clock: it starts when a refresh finishes. Each name must match a refresh workflow's own name.
  const names = (y.match(/workflow_run:\s*\n\s*workflows: \[([^\]]+)\]/) || [])[1] || '';
  for (const f of ['refresh-opportunities.yml', 'refresh-national.yml']) {
    const r = fs.readFileSync(path.join(W, f), 'utf8'), name = (r.match(/^name: (.+)$/m) || [])[1];
    assert.ok(name && names.includes("'" + name + "'"), 'digest starts after "' + name + '"');
  }
  assert.ok(/types: \[completed\]/.test(y) && /--after-refresh/.test(y), 'digest waits for both data sets');
  assert.ok((y.match(/- cron: '[^']+'/g) || []).length === 1 && (y.match(WEEKLY) || []).length === 1, 'digest keeps one weekly safety-net slot');
  assert.ok(y.includes("if: github.event_name != 'workflow_run' || github.event.workflow_run.event == 'schedule'"), 'a refresh started by hand sends no email');
  assert.ok(/^name: Weekly digest$/m.test(y) && y.includes('node scripts/alert.js fail "Weekly digest"'), 'the email workflow is named for what it does');
  // the designed email: the mail account reaches the script as a secret, and only the step that sends
  assert.ok(y.includes('DIGEST_MAIL: ${{ secrets.DIGEST_MAIL }}') && y.includes('DIGEST_TO: ${{ secrets.DIGEST_TO }}'), 'the digest step gets the mail account from the repository secrets');
  assert.strictEqual(y.split('secrets.DIGEST_MAIL').length - 1, 1, 'and no other step does');
  assert.ok(!/contents: write/.test(y), 'the digest workflow writes nothing to the repository');
}
{
  // The portals outside Texas ride along with the national refresh and can never fail it.
  const y = fs.readFileSync(path.join(W, 'refresh-national.yml'), 'utf8');
  assert.ok(/continue-on-error: true\s*\n\s*timeout-minutes: \d+\s*\n\s*run: node scripts\/build-opportunities\.js states/.test(y), 'the portals step cannot fail the national refresh');
  assert.ok(y.indexOf('node scripts/build-national.js') < y.indexOf('node scripts/build-opportunities.js states'), 'the portals are read after the federal data');
}
{
  // The home page numbers follow the data: they are counted again after each refresh, in a workflow of their own so that
  // they can never fail or delay a refresh. Each name must match a refresh workflow's own name.
  const y = fs.readFileSync(path.join(W, 'home-stats.yml'), 'utf8');
  const names = (y.match(/workflow_run:\s*\n\s*workflows: \[([^\]]+)\]/) || [])[1] || '';
  for (const f of ['refresh-opportunities.yml', 'refresh-national.yml', 'refresh-intel.yml']) {
    const r = fs.readFileSync(path.join(W, f), 'utf8'), name = (r.match(/^name: (.+)$/m) || [])[1];
    assert.ok(name && names.includes("'" + name + "'"), 'home numbers are counted after "' + name + '"');
    assert.ok(!r.includes('build-home-stats') && !r.includes('home/stats.json'), f + ' does not write the home page numbers itself');
  }
  assert.ok(/types: \[completed\]/.test(y) && /workflow_dispatch/.test(y) && !/schedule:/.test(y), 'home numbers: after a refresh or by hand, no clock');
  assert.ok(/ref: main/.test(y) && y.includes('node scripts/build-home-stats.js') && y.includes('git diff --quiet -- home/stats.json'), 'home numbers: counted on the newest data, committed only on change');
  assert.ok(/git add home\/stats\.json\n/.test(y) && !/git add -A/.test(y), 'home numbers: the commit holds that one file');
  assert.ok(/git pull --rebase origin main && git push origin HEAD:main/.test(y) && !/--force|push\s+-f|\+HEAD/.test(y), 'home numbers: rebase before push, never force-push');
  assert.ok(/concurrency:\s*\n\s*group: home-stats\s*\n\s*cancel-in-progress: false/.test(y) && !/group: refresh-data/.test(y), 'home numbers never wait in, or cancel, the data refresh line');
  assert.ok(/contents: write/.test(y) && /if: failure\(\)[\s\S]*node scripts\/alert\.js fail "Home page numbers"/.test(y) && /if: success\(\)[\s\S]*node scripts\/alert\.js ok "Home page numbers"/.test(y), 'home numbers: failure alert, closed after a good run');
}
const sw = fs.readFileSync(path.join(__dirname, '..', 'radar', 'sw.js'), 'utf8');
assert.ok(/e\.respondWith\(fetch\(req\)/.test(sw), 'radar sw is network-first so refreshed data reaches installed users');
console.log('check-workflows ok');
