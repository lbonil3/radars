// Tests for the watchlist sync merge (shared/sync.js). Run: node shared/test-sync.js
const assert = require('assert'), S = require('./sync.js');
const bk = (ids, caps, extra) => Object.assign({ app: 'radars-national', version: 2, watch: Object.fromEntries(ids.map((i) => [i, true])), capture: caps || {} }, extra || {});

// first sync on a device (no base): union of both sides
let m = S.merge3(bk(['a', 'b']), bk(['b', 'c']), []);
assert.deepStrictEqual(Object.keys(m.watch).sort(), ['a', 'b', 'c'], 'first sync unions');
// a star removed on the other device disappears here
m = S.merge3(bk(['a', 'b']), bk(['a']), ['a', 'b']);
assert.deepStrictEqual(Object.keys(m.watch), ['a'], 'removal elsewhere wins over a stale local copy');
// a star removed here is not brought back by the remote
m = S.merge3(bk(['a']), bk(['a', 'b']), ['a', 'b']);
assert.deepStrictEqual(Object.keys(m.watch), ['a'], 'removal here is kept');
// a new star on either side is kept
m = S.merge3(bk(['a', 'n1']), bk(['a', 'n2']), ['a']);
assert.deepStrictEqual(Object.keys(m.watch).sort(), ['a', 'n1', 'n2'], 'new stars on both sides are kept');
// capture files: newer "updated" wins; meta and filter sets carried
m = S.merge3(bk(['a'], { a: { notes: 'old', updated: '2026-12-01T00:00:00Z' } }, { meta: { a: { t: 'T' } }, filtersets: [{ name: 'Mine', f: {} }] }),
  bk(['a'], { a: { notes: 'new', updated: '2026-12-02T00:00:00Z' } }, { filtersets: [{ name: 'Mine', f: { x: 1 } }, { name: 'Other', f: {} }] }), ['a']);
assert.strictEqual(m.capture.a.notes, 'new', 'newer capture file wins');
assert.deepStrictEqual(m.meta.a, { t: 'T' }, 'meta carried');
assert.deepStrictEqual(m.filtersets.map((x) => x.name), ['Mine', 'Other'], 'filter sets unioned by name, this device first');
assert.deepStrictEqual(m.filtersets[0].f, {}, 'this device wins a same-named filter set');
// nothing remote yet
m = S.merge3(bk(['a']), null, []);
assert.deepStrictEqual(Object.keys(m.watch), ['a'], 'empty gist: local is pushed as is');
assert.ok(S.sameSet(bk(['a', 'b']), bk(['b', 'a'])) && !S.sameSet(bk(['a']), bk(['a'], { a: { updated: 'x' } })), 'sameSet compares stars and capture files');
console.log('sync merge tests passed');
