import assert from 'node:assert/strict';
import { test } from 'node:test';
import { breaksFromTerms, pageText, parseActOpenData, parseTermDates } from '../scripts/pull/auSchool';

const terms = (html: string, year: number) =>
  parseTermDates(pageText(html), 2026).get(year)?.map((t) => `${t.start}>${t.end}`);

test('NSW lines: first block wins over development days and the Western division', () => {
  const html = `<h1>2027 term dates</h1>
  <p>Term 1 : Wednesday 3 February to Friday 9 April</p><p>Term 2 : Thursday 29 April to Friday 2 July</p>
  <p>Term 3 : Tuesday 20 July to Friday 24 September</p><p>Term 4 : Monday 11 October to Friday 17 December</p>
  <h2>School development days</h2><p>Term 1 : Thursday 28 January to Tuesday 2 February</p>
  <h2>Western division</h2><p>Term 1 : Wednesday 10 February to Friday 9 April</p>`;
  assert.deepEqual(terms(html, 2027), ['2027-02-03>2027-04-09', '2027-04-29>2027-07-02', '2027-07-20>2027-09-24', '2027-10-11>2027-12-17']);
});

test('VIC table: students-start note sets the start; finish column sets the end', () => {
  const html = `<h3>2027 Victorian school term dates</h3><table>
  <tr><td>Term 1</td><td>Wednesday 27 January (students start Thursday 28 January in government schools)</td><td>Thursday 25 March</td></tr>
  <tr><td>Term 2</td><td>Monday 12 April</td><td>Friday 25 June</td></tr>
  <tr><td>Term 3</td><td>Monday 12 July</td><td>Friday 17 September</td></tr>
  <tr><td>Term 4</td><td>Monday 4 October</td><td>Friday 17 December</td></tr></table>`;
  assert.deepEqual(terms(html, 2027), ['2027-01-28>2027-03-25', '2027-04-12>2027-06-25', '2027-07-12>2027-09-17', '2027-10-04>2027-12-17']);
});

test('WA table: Break rows do not leak into the term window', () => {
  const html = `<h3>2027 term dates</h3><table>
  <tr><td>Term 1</td><td>Monday 1 February to Friday 9 April</td></tr><tr><td>Break</td><td>Saturday 10 April to Sunday 25 April</td></tr>
  <tr><td>Term 2</td><td>Tuesday 27 April to Friday 2 July</td></tr><tr><td>Break</td><td>Saturday 3 July to Sunday 18 July</td></tr>
  <tr><td>Term 3</td><td>Monday 19 July to Friday 24 September</td></tr>
  <tr><td>Term 4</td><td>Monday 11 October to Thursday 16 December</td></tr></table>`;
  assert.deepEqual(terms(html, 2027)?.[0], '2027-02-01>2027-04-09');
  assert.deepEqual(terms(html, 2027)?.[3], '2027-10-11>2027-12-16');
});

test('TAS: no weekdays, the year comes from the heading; holiday rows are skipped', () => {
  const html = `<h2>2026 School term dates</h2><p>Term 1</p><p>5 February – 17 April</p><p>Term 1 Holiday</p><p>18 April – 3 May</p>
  <p>Term 2</p><p>4 May – 10 July</p><p>Term 3</p><p>27 July – 2 October</p><p>Term 4</p><p>19 October – 18 December</p>
  <p>Colleges – Colleges have their own finishing dates.</p>
  <h2>2027 School term dates</h2><p>Term 1</p><p>4 February – 9 April</p><p>Term 2</p><p>26 April – 2 July</p>
  <p>Term 3</p><p>19 July – 24 September</p><p>Term 4</p><p>11 October – 16 December</p>
  <p>Teachers in schools commence on Monday 1 February and will finish on Friday 17 December.</p>`;
  assert.deepEqual(terms(html, 2026)?.[3], '2026-10-19>2026-12-18');
  assert.deepEqual(terms(html, 2027)?.[3], '2027-10-11>2027-12-16');
});

test('NT and ACT: student days win over teacher days', () => {
  const html = `<h2>2026</h2><table>
  <tr><td>Term 1</td><td>Teachers - Tuesday 27 January<br>Students - Thursday 29 January</td><td>Thursday 2 April</td></tr>
  <tr><td>Term 2</td><td>Teachers - Monday 13 April<br>Students - Tuesday 14 April</td><td>Friday 19 June</td></tr>
  <tr><td>Term 3</td><td>Teachers - Monday 13 July<br>Students - Tuesday 14 July</td><td>Friday 18 September</td></tr>
  <tr><td>Term 4</td><td>Teachers - Monday 5 October<br>Students - Tuesday 6 October</td><td>Students - Thursday 10 December<br>Teachers - Friday 11 December</td></tr></table>`;
  assert.deepEqual(terms(html, 2026), ['2026-01-29>2026-04-02', '2026-04-14>2026-06-19', '2026-07-14>2026-09-18', '2026-10-06>2026-12-10']);
});

test('SA grid rows without weekdays', () => {
  const html = `<table><tr><th></th><th>Term 1</th><th>Term 2</th><th>Term 3</th><th>Term 4</th></tr>
  <tr><td>2026</td><td>27 January to<br>10 April</td><td>27 April to<br>3 July</td><td>20 July to<br>25 September</td><td>12 October to<br>11 December</td></tr></table>`;
  assert.deepEqual(terms(html, 2026), ['2026-01-27>2026-04-10', '2026-04-27>2026-07-03', '2026-07-20>2026-09-25', '2026-10-12>2026-12-11']);
});

test('an incomplete or out-of-order year is dropped', () => {
  const html = `<p>Term 1 : Wednesday 27 January to Thursday 25 March</p><p>Term 2: Monday 12 April to Friday 25 June</p>`;
  assert.equal(terms(html, 2027), undefined);
});

test('breaksFromTerms runs from the day after a term to the day before the next', () => {
  const rows = breaksFromTerms('qld', 2027, [
    { start: '2027-01-27', end: '2027-03-25' }, { start: '2027-04-12', end: '2027-06-25' },
    { start: '2027-07-12', end: '2027-09-17' }, { start: '2027-10-05', end: '2027-12-10' },
  ], 'https://education.qld.gov.au/x');
  assert.deepEqual(rows.map((r) => `${r.date}>${r.rangeEnd}`), [
    '2027-01-01>2027-01-26', '2027-03-26>2027-04-11', '2027-06-26>2027-07-11', '2027-09-18>2027-10-04', '2027-12-11>2027-12-31',
  ]);
  assert.deepEqual(rows[0].stateIds, ['qld']);
  assert.equal(rows[0].name, 'School Holidays — Summer Break (continued)');
  assert.equal(rows[4].name, 'School Holidays — Summer Break');
});

test('parseActOpenData reads begin/end rows and needs all eight', () => {
  const rows = [
    ['2026-01-30', 'Term 1 Begins New Students'], ['2026-02-02', 'Term 1 Begins Continuing Students'], ['2026-04-02', 'Term 1 Ends'],
    ['2026-04-21', 'Term 2 Begins'], ['2026-07-03', 'Term 2 Ends'], ['2026-07-21', 'Term 3 Begins'], ['2026-09-25', 'Term 3 Ends'],
    ['2026-10-13', 'Term 4 Begins'], ['2026-12-18', 'Term 4 Ends'],
    ['2027-02-02', 'Term 1 Begins Continuing Students'], ['2027-04-28', 'Term 2 Begins'],
  ].map(([d, n]) => ({ date: `${d}T00:00:00.000`, term_information_holiday: n }));
  const terms = parseActOpenData(rows, 2026);
  assert.equal(terms[0].start, '2026-02-02');
  assert.equal(terms[3].end, '2026-12-18');
  assert.equal(parseActOpenData(rows, 2027), undefined);
});
