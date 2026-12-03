// Tests for "who usually wins" (shared/compete.js). Run: node shared/test-compete.js
const assert = require('assert'), K = require('./compete.js');
const aw = [
  { agency: 'DEPT OF DEFENSE', sub: 'DEPT OF THE ARMY', firm: 'AECOM TECHNICAL SERVICES, INC.', value: 5e6, date: '2026-01-01' },
  { agency: 'Department of Defense', sub: 'Department of the Army', firm: 'Aecom Technical Services Inc', value: 3e6, date: '2026-06-01' },
  { agency: 'Department of Defense', sub: 'Department of the Army', firm: 'HDR ENGINEERING INC', value: 9e6, date: '2025-01-01' },
  { agency: 'Department of Defense', sub: 'Department of the Navy', firm: 'Jacobs', value: 1e6, date: '2025-02-01' },
  { agency: 'NYC Environmental Protection', firm: 'Hazen and Sawyer', value: 0, date: '2024-01-01' }
];
const ix = K.build(aw);
let w = ix.forAgency('Department of Defense', 'Department of the Army');
assert.strictEqual(w.scope, 'Department of the Army', 'sub-agency used when it has 3+ awards');
assert.strictEqual(w.firms[0].wins, 2, 'same firm under different spellings is merged');
assert.strictEqual(w.firms[0].total, 8e6); assert.strictEqual(w.firms[0].last, '2026-06-01');
w = ix.forAgency('DEPT OF DEFENSE', 'Department of the Navy');
assert.strictEqual(w.scope, 'DEPT OF DEFENSE', 'thin sub-agency history falls back to the agency');
assert.strictEqual(w.awards, 4);
assert.strictEqual(ix.forAgency('Unknown agency').firms.length, 0);
assert.strictEqual(ix.top(1)[0].wins, 2);
assert.strictEqual(K.firmKey('Hazen & Sawyer, P.C.'), K.firmKey('HAZEN AND SAWYER'));
assert.strictEqual(K.nationalAwards([{ awardee: 'X', agency: 'A', amt: { v: 5, kind: 'award' }, dates: { award: '2026-01-01' } }, { agency: 'B' }]).length, 1, 'only records that name a winner');
console.log('compete tests passed');
