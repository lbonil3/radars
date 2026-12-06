#!/usr/bin/env node
// Weekly refresh gate. The data refreshes run once a week. Each refresh workflow still has two scheduled slots (Sunday night and
// a backup eight hours later), because GitHub starts scheduled runs many hours late on this repository and sometimes skips one
// (see refresh-opportunities.yml). The backup must not turn "weekly" into "twice a week", so a scheduled start does nothing when
// the data was already refreshed in the last two days. A run started by hand always refreshes.
//   node scripts/refresh-due.js <data file with generatedAt> <event name>
// Prints run=true or run=false (the workflow appends it to $GITHUB_OUTPUT) and the reason on stderr, for the run log.
// Any trouble reading the file means run=true: this gate must never be the reason a refresh did not happen.
'use strict';
const fs = require('fs'), path = require('path');
const FRESH_DAYS = 2;

/** Pure, for tests. generatedAt: when the data was last refreshed (ISO); event: github.event_name; now: ms. */
function due(generatedAt, event, now) {
  if (event !== 'schedule') return { run: true, why: 'started by hand, so it always refreshes' };
  const t = Date.parse(generatedAt);
  if (isNaN(t)) return { run: true, why: 'the time of the last refresh is not known' };
  const days = (now - t) / 864e5;
  if (days >= 0 && days < FRESH_DAYS) return { run: false, why: 'the data was refreshed ' + days.toFixed(1) + ' days ago, so this week\'s refresh is already done' };
  return { run: true, why: 'the data is ' + days.toFixed(1) + ' days old' };
}

if (require.main === module) {
  const [file, event] = process.argv.slice(2);
  let d;
  try { d = due(JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')).generatedAt, event, Date.now()); }
  catch (e) { d = { run: true, why: 'could not read ' + file + ' (' + e.message + ')' }; }
  console.error((d.run ? 'Refreshing: ' : 'Nothing to do: ') + d.why + '.');
  console.log('run=' + d.run);
}
module.exports = { due, FRESH_DAYS };
