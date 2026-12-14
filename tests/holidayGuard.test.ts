import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HolidayRecord } from '../services/holidayFile';
import { evaluateHolidayWrite } from '../services/holidayGuard';

const rows = (count: number, prefix = 'Holiday'): HolidayRecord[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${index}`,
    name: `${prefix} ${index}`,
    date: '2026-01-01',
    type: 'public' as const,
  }));

test('a failed source does not write', () => {
  const result = evaluateHolidayWrite('nz', null, rows(20), false);
  assert.deepEqual(result, { write: false, reason: 'source-failed' });
});

test('the first New Zealand file needs 20 holidays', () => {
  assert.equal(evaluateHolidayWrite('nz', null, rows(19), true).reason, 'below-minimum');
  assert.equal(evaluateHolidayWrite('nz', null, rows(20), true).write, true);
});

test('the first Australian file needs 40 holidays', () => {
  assert.equal(evaluateHolidayWrite('au', null, rows(39), true).reason, 'below-minimum');
  assert.equal(evaluateHolidayWrite('au', null, rows(40), true).write, true);
});

test('a list under 80 percent does not write', () => {
  const existing = [
    ...rows(8),
    { ...rows(1)[0], id: 'dup-a' },
    { ...rows(1)[0], id: 'dup-b', name: 'Holiday 1' },
  ];
  assert.equal(existing.length, 10);
  assert.equal(evaluateHolidayWrite('nz', existing, rows(7), true).reason, 'shrunk');
  assert.equal(evaluateHolidayWrite('nz', existing, rows(8), true).write, true);
});

test('a missing known name does not write', () => {
  const existing = rows(10);
  const next = rows(10).map((row, index) => index === 3 ? { ...row, name: 'Other' } : row);
  assert.equal(evaluateHolidayWrite('nz', existing, next, true).reason, 'missing-name');
});
