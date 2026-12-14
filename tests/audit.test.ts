import assert from 'node:assert/strict';
import { test } from 'node:test';
import { redFlags } from '../scripts/pull/audit';

test('redFlags lists estimated dates and rule-based state lists only', () => {
  const flags = redFlags({
    country: 'au', year: 2027, pulledAt: '', sources: [],
    holidays: [
      { id: 'a', name: 'Australia Day', date: '2027-01-26', type: 'public' },
      { id: 'b', name: 'Bank Holiday', date: '2027-08-02', type: 'regional', stateIds: ['nsw'], estimated: true },
      { id: 'c', name: 'Easter Saturday', date: '2027-03-27', type: 'regional', stateIds: ['nsw'], statesEstimated: true },
    ],
  });
  assert.deepEqual(flags.map((f) => [f.name, f.reason]), [
    ['Easter Saturday', 'states from rules'],
    ['Bank Holiday', 'date from rules'],
  ]);
});
