import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Holiday } from '../types';
import {
  holidayListsEqual,
  holidaysFromFileOrFallback,
  HolidayRecord,
  mergeDescriptions,
  parseLocalDate,
} from '../services/holidayFile';

const row = (name: string, date: string, extra: Partial<HolidayRecord> = {}): HolidayRecord => ({
  id: name,
  name,
  date,
  type: 'public',
  ...extra,
});

test('parseLocalDate keeps the calendar day', () => {
  const date = parseLocalDate('2026-07-10');
  assert.equal(date.getFullYear(), 2026);
  assert.equal(date.getMonth(), 6);
  assert.equal(date.getDate(), 10);
});

test('a missing file returns the formula list', () => {
  const fallback = [{ id: 'x', name: 'Waitangi Day', date: new Date(2026, 1, 6) } as Holiday];
  assert.equal(holidaysFromFileOrFallback(undefined, fallback), fallback);
});

test('a file date becomes a local Date', () => {
  const holidays = holidaysFromFileOrFallback({
    country: 'nz',
    year: 2026,
    pulledAt: '2026-04-01T09:00:00.000Z',
    sources: [],
    holidays: [row('Matariki', '2026-07-10')],
  }, []);
  assert.equal(holidays[0].date.getDate(), 10);
  assert.equal(holidays[0].date.getMonth(), 6);
});

test('a matching name keeps the current description', () => {
  const merged = mergeDescriptions(
    [row('Matariki', '2026-07-10', { description: 'Kept text' })],
    [row('matariki', '2026-07-10', { description: 'New text' })],
  );
  assert.equal(merged[0].description, 'Kept text');
});

test('an equal list ignores description and id', () => {
  const left = [row('Matariki', '2026-07-10', { id: 'a', description: 'one' })];
  const right = [row('Matariki', '2026-07-10', { id: 'b', description: 'two' })];
  assert.equal(holidayListsEqual(left, right), true);
  assert.equal(holidayListsEqual(left, [row('Matariki', '2026-07-11')]), false);
});
