import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMbieHtml } from '../scripts/pull/nzPublic';

// Trimmed copy of the MBIE page layout: holiday table then province table, no year labels.
// The 2027 Anzac row keeps the page's real typo ("Saturday 25 April" is a Sunday in 2027).
const html = `
<table><tbody>
<tr><th>Holiday</th><th>Actual Date</th><th>Observed date</th></tr>
<tr><td>New Year's Day</td><td>1 January</td><td>Thursday 1 January</td></tr>
<tr><td>Waitangi Day</td><td>6 February</td><td>Friday 6 February</td></tr>
<tr><td>Anzac Day</td><td>25 April</td><td>Saturday 25 April or Monday 27 April</td></tr>
<tr><td>Matariki</td><td>Varies</td><td>Friday 10 July</td></tr>
<tr><td>Boxing Day</td><td>26 December</td><td>Saturday 26 December or Monday 28 December</td></tr>
</tbody></table>
<table><tbody>
<tr><th>Province</th><th>Actual date</th><th>Observed date</th></tr>
<tr><td>Auckland</td><td><p>29 January</p></td><td>Monday 26 January</td></tr>
<tr><td>Canterbury</td><td>16 December</td><td>Friday 13 November</td></tr>
<tr><td>Westland</td><td>1 December</td><td>Monday 30 November</td></tr>
</tbody></table>
<table><tbody>
<tr><th>Holiday</th><th>Actual Date</th><th>Observed date</th></tr>
<tr><td>New Year's Day</td><td>1 January</td><td>Friday 1 January</td></tr>
<tr><td>Good Friday</td><td>Varies</td><td>Friday 26 March</td></tr>
<tr><td>ANZAC Day</td><td>25 April</td><td>Saturday 25 April or Monday 26 April</td></tr>
<tr><td>Labour Day</td><td>4th Monday in October</td><td>Monday 25 October</td></tr>
<tr><td>Christmas Day</td><td>25 December</td><td>Saturday 25 December or Monday 27 December</td></tr>
</tbody></table>
<table><tbody>
<tr><th>Province</th><th>Actual date</th><th>Observed date</th></tr>
<tr><td>Auckland</td><td>29 January</td><td>Monday 1 February</td></tr>
</tbody></table>`;

test('parseMbieHtml picks the year from weekdays and reads observed dates', () => {
  const rows = parseMbieHtml(html, 2026);
  const anzac = rows.find((r) => r.name === 'Anzac Day');
  assert.equal(anzac?.date, '2026-04-27');
  assert.equal(anzac?.originalDate, '2026-04-25');
  assert.equal(rows.find((r) => r.name === 'Matariki')?.date, '2026-07-10');
  assert.equal(rows.filter((r) => r.type === 'public').length, 5);
});

test('parseMbieHtml maps provinces to app names and regions', () => {
  const rows = parseMbieHtml(html, 2026);
  const auckland = rows.find((r) => r.name === 'Auckland Anniversary');
  assert.deepEqual(auckland?.regionIds, ['auckland', 'northland']);
  assert.equal(auckland?.date, '2026-01-26');
  assert.equal(auckland?.type, 'regional');
  // Canterbury Show Day is weeks from its 16 December anchor: no "Mondayised" original date.
  assert.equal(rows.find((r) => r.name === 'Canterbury Anniversary')?.originalDate, undefined);
  assert.deepEqual(rows.find((r) => r.name === 'West Coast Anniversary')?.regionIds, ['west_coast']);
});

test('parseMbieHtml tolerates one wrong weekday in a table', () => {
  const rows = parseMbieHtml(html, 2027);
  assert.equal(rows.find((r) => r.name === 'ANZAC Day')?.date, '2027-04-26');
  assert.equal(rows.find((r) => r.name === 'Auckland Anniversary')?.date, '2027-02-01');
  assert.equal(rows.length, 6);
});

test('parseMbieHtml returns nothing for a year the page does not list', () => {
  assert.deepEqual(parseMbieHtml(html, 2028), []);
});
