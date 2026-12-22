#!/usr/bin/env node
// What the client contacts still need: run it before a research pass. It builds today's lists from the data files in the
// repo and prints
//   1. the clients on the lists that nobody has looked up yet (most jobs first),
//   2. the clients whose check is older than --days (default 30): people move, so these are read again,
//   3. the notes about one job whose job has left the lists (safe to delete),
//   4. anything wrong with the file itself.
// It reads nothing from the network and changes nothing. The research itself is done by a person or by Claude, from public
// pages, and written into radar/data/contacts.json by hand: see README, Client key contacts.
// Run: node scripts/contacts-todo.js [--days 30] [--today 2026-12-22]
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const M = require('../radar/model.js'), P = require('../radar/pursue.js'), NRC = require('../national/combined.js'), C = require('../radar/contacts.js');
const j = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };

/** today: YYYY-MM-DD. days: a check older than this is due again. */
function todo(today, days) {
  const comb = NRC.merge(j('national/data/pse.json'), j('national/data/national.json'), j('national/data/roadway.json'));
  const tx = j('texas/data/opportunities.json'), portals = j('national/data/portals.json');
  const board = P.board(M.build(comb.records, tx.records || [], today, tx.sources, portals.records || []), today);
  const data = j('radar/data/contacts.json'), X = C.build(data);
  const all = board.now.concat(board.soon), open = new Set(board.now);
  const miss = {}, seen = {}, live = new Set();
  let unnamed = 0, covered = 0;
  all.forEach((it) => {
    it.ids.forEach((id) => live.add(id));
    if (it.clientUnknown) { unnamed++; return; }
    const r = X.forItem(it, { today });
    if (r.known) { covered++; r.groups.forEach((g) => { seen[g.id] = (seen[g.id] || 0) + 1; }); return; }
    const m = miss[it.agency] || (miss[it.agency] = { client: it.agency, jobs: 0, open: 0, core: 0, texas: it.origin === 'texas' || (it.rec || {}).origin === 'texas', sample: it.title });
    m.jobs++; if (open.has(it)) m.open++; if (it.core) m.core++;
  });
  const dayNum = (s) => Date.parse(s + 'T00:00:00Z') / 864e5;
  const due = data.clients.filter((c) => seen[c.id] && dayNum(today) - dayNum(c.checked) > days).map((c) => ({ id: c.id, name: c.name, checked: c.checked, jobs: seen[c.id] }));
  const idle = data.clients.filter((c) => !seen[c.id]).map((c) => c.id);
  const gone = Object.keys(data.items || {}).filter((id) => !live.has(id));
  return {
    today, jobs: all.length, covered, unnamed, clients: data.clients.length,
    missing: Object.keys(miss).map((k) => miss[k]).sort((a, b) => (b.texas - a.texas) || (b.core - a.core) || (b.jobs - a.jobs)),
    due, idle, gone, problems: C.problems(data)
  };
}

if (require.main === module) {
  const t = todo(arg('today', new Date().toISOString().slice(0, 10)), +arg('days', 30));
  console.log('Client contacts on ' + t.today + ': ' + t.covered + ' of ' + (t.jobs - t.unnamed) + ' jobs with a named client have contacts (' + t.clients + ' clients on file; ' + t.unnamed + ' more jobs name no client).');
  console.log('\n1. Not looked up yet (' + t.missing.length + ' clients):');
  t.missing.forEach((m) => console.log('   ' + String(m.jobs).padStart(2) + (m.jobs === 1 ? ' job   ' : ' jobs  ') + m.client + (m.texas ? ' [Texas]' : '') + (m.open ? ', ' + m.open + ' open now' : '') + (m.core ? ', ' + m.core + ' core' : '') + '   e.g. ' + String(m.sample).slice(0, 70)));
  console.log('\n2. Check again, last read more than ' + arg('days', 30) + ' days ago (' + t.due.length + '):');
  t.due.forEach((d) => console.log('   ' + d.name + ' (' + d.id + '), checked ' + d.checked + ', ' + d.jobs + (d.jobs === 1 ? ' job' : ' jobs') + ' on the lists'));
  console.log('\n3. Job notes whose job has left the lists (' + t.gone.length + '): ' + (t.gone.join(', ') || 'none'));
  if (t.idle.length) console.log('\n   On file with no job on the lists today (kept: their jobs come back): ' + t.idle.join(', '));
  console.log('\n4. Problems in the file: ' + (t.problems.length ? '\n   ' + t.problems.join('\n   ') : 'none'));
}
module.exports = { todo };
