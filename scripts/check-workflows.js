#!/usr/bin/env node
// Data refresh workflows: installed, scheduled + manual, long timeout, contents: write, commit-only-when-changed, never force-push.
const fs = require('fs'), path = require('path'), assert = require('assert');
const W = path.join(__dirname, '..', '.github', 'workflows');
for (const [f, build, data, min] of [['refresh-national.yml', 'scripts/build-national.js', 'national/data/', 45], ['refresh-opportunities.yml', 'scripts/build-opportunities.js', 'texas/data/', 15], ['refresh-intel.yml', 'scripts/build-peps.js', 'radar/data/', 15]]) {
  const y = fs.readFileSync(path.join(W, f), 'utf8');
  assert.ok(/schedule:\s*\n\s*- cron: '\d+ \d+ \* \* \*'/.test(y), f + ' daily cron');
  assert.ok(/workflow_dispatch/.test(y), f + ' manual trigger');
  assert.ok(/contents: write/.test(y), f + ' contents: write');
  assert.ok(+y.match(/timeout-minutes: (\d+)/)[1] >= min, f + ' timeout >= ' + min);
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
}
// Failure alerts on every scheduled data workflow, and the daily digest
for (const f of ['refresh-national.yml', 'refresh-opportunities.yml', 'refresh-intel.yml', 'digest.yml']) {
  const y = fs.readFileSync(path.join(W, f), 'utf8');
  assert.ok(/issues: write/.test(y), f + ' may open alert issues');
  assert.ok(/if: failure\(\)[\s\S]*node scripts\/alert\.js fail/.test(y), f + ' opens a failure alert');
  if (f !== 'digest.yml') assert.ok(/if: success\(\)[\s\S]*node scripts\/alert\.js ok/.test(y), f + ' closes the alert after a good run');
}
{
  const y = fs.readFileSync(path.join(W, 'digest.yml'), 'utf8');
  assert.ok(/fetch-depth: 0/.test(y) && /node scripts\/digest\.js --post/.test(y), 'digest reads yesterday from full history');
  // The email follows the data, not a clock: it starts when a refresh finishes. Each name must match a refresh workflow's own name.
  const names = (y.match(/workflow_run:\s*\n\s*workflows: \[([^\]]+)\]/) || [])[1] || '';
  for (const f of ['refresh-opportunities.yml', 'refresh-national.yml']) {
    const r = fs.readFileSync(path.join(W, f), 'utf8'), name = (r.match(/^name: (.+)$/m) || [])[1];
    assert.ok(name && names.includes("'" + name + "'"), 'digest starts after "' + name + '"');
    assert.ok((r.match(/- cron: '\d+ \d+ \* \* \*'/g) || []).length >= 2, f + ' has two daily slots, so one lands overnight when GitHub starts runs late');
  }
  assert.ok(/types: \[completed\]/.test(y) && /--after-refresh/.test(y) && /schedule:\s*\n\s*- cron: '\d+ \d+ \* \* \*'/.test(y), 'digest waits for both data sets and keeps a scheduled safety net');
}
{
  // The portals outside Texas ride along with the national refresh and can never fail it.
  const y = fs.readFileSync(path.join(W, 'refresh-national.yml'), 'utf8');
  assert.ok(/continue-on-error: true\s*\n\s*timeout-minutes: \d+\s*\n\s*run: node scripts\/build-opportunities\.js states/.test(y), 'the portals step cannot fail the national refresh');
  assert.ok(y.indexOf('node scripts/build-national.js') < y.indexOf('node scripts/build-opportunities.js states'), 'the portals are read after the federal data');
}
const sw = fs.readFileSync(path.join(__dirname, '..', 'radar', 'sw.js'), 'utf8');
assert.ok(/e\.respondWith\(fetch\(req\)/.test(sw), 'radar sw is network-first so refreshed data reaches installed users');
console.log('check-workflows ok');
