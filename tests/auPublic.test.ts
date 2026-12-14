import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFairworkHtml } from '../scripts/pull/auPublic';

const html = `
<h2><a name="nsw"></a>New South Wales</h2>
<ul><li>Thursday 1 January: New Year's Day</li></ul>
<h2><a name="vic"></a>Victoria</h2>
<ul><li>Friday 25 September: AFL Grand Final Friday (subject to the AFL schedule)</li></ul>
`;

test('parseFairworkHtml reads a state holiday and strips a trailing note', () => {
  const rows = parseFairworkHtml(html, 2026);
  const names = rows.map((row) => row.name).sort();
  assert.deepEqual(names, ['AFL Grand Final Friday', "New Year's Day"]);
  const grandFinal = rows.find((row) => row.name === 'AFL Grand Final Friday');
  assert.equal(grandFinal?.date, '2026-09-25');
  assert.deepEqual(grandFinal?.stateIds, ['vic']);
  assert.equal(grandFinal?.type, 'regional');
});
