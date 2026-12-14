import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseNzSchoolHtml } from '../scripts/pull/nzSchool';

// Trimmed copy of the Ministry of Education page layout.
const section = (year: number, t1: string, t2: string, t3: string, summer: string) => `
<h2 id="${year}-school-holidays-1">${year} school holidays<a href="#x" class="anchorHeading">#</a></h2>
<h3 id="term-1-1">Term 1<a href="#t" class="anchorHeading">#</a></h3><p>${t1}</p><p>Public holidays: Good Friday.</p>
<h3 id="term-2-2">Term 2<a href="#t" class="anchorHeading">#</a></h3><p>${t2}</p>
<h3 id="term-3-3">Term 3<a href="#t" class="anchorHeading">#</a></h3><p>${t3}</p>
<h3 id="summer-holidays-4">Summer holidays<a href="#t" class="anchorHeading">#</a></h3><p>${summer}</p>`;

const html =
  `<ul><li><a href="#2026-school-holidays-1">2026 school holidays</a></li></ul>` +
  section(2026,
    'Friday 3 April to Sunday 19 April 2026.',
    'Saturday 4 July to Sunday 19 July 2026.',
    'Saturday 26 September to Sunday 11 October 2026.',
    "Start no later than Saturday 19 December 2026 and run for 5 or 6 weeks (from school's closing date until opening date of school the following year).") +
  `<h2 id="2027-school-terms-1">2027 school terms</h2><h3>Term 1 (up to 11 weeks)<a class="anchorHeading">#</a></h3><p>Starts between Thursday 28 January and Wednesday 3 February and ends Friday 9 April 2027.</p>` +
  section(2027,
    'Saturday 10 April to Monday 26 April 2027.',
    'Saturday 3 July to Sunday 18 July 2027.',
    'Saturday 25 September to Sunday 10 October 2027.',
    'Start no later than Saturday 18 December 2027 and run for 5 or 6 weeks.');

test('parseNzSchoolHtml reads the four breaks for a year', () => {
  const rows = parseNzSchoolHtml(html, 2026);
  assert.deepEqual(
    rows.map((r) => [r.name, r.date, r.rangeEnd]),
    [
      ['School Holidays — Term 1 Break', '2026-04-03', '2026-04-19'],
      ['School Holidays — Term 2 Break', '2026-07-04', '2026-07-19'],
      ['School Holidays — Term 3 Break', '2026-09-26', '2026-10-11'],
      ['School Holidays — Summer Break', '2026-12-19', '2026-12-31'],
    ],
  );
  assert.ok(rows.every((r) => r.type === 'school' && !r.estimated));
});

test('parseNzSchoolHtml ignores the table of contents and the terms section', () => {
  const rows = parseNzSchoolHtml(html, 2027).filter((r) => !r.name.includes('continued') && !r.isWindow);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].date, '2027-04-10');
  assert.equal(rows[3].date, '2027-12-18');
});

test('parseNzSchoolHtml adds the January summer row up to the earliest Term 1 start', () => {
  const rows = parseNzSchoolHtml(html, 2027);
  assert.equal(rows.length, 6);
  assert.equal(rows[0].name, 'School Holidays — Summer Break (continued)');
  assert.equal(rows[0].date, '2027-01-01');
  assert.equal(rows[0].rangeEnd, '2027-01-27');
  assert.equal(rows[0].isWindow, undefined);
  assert.match(rows[0].description ?? '', /28 January and Wednesday 3 February/);
  // The window: earliest opening to the day before the latest opening
  assert.equal(rows[1].name, 'School Holidays — Term 1 Start Window');
  assert.equal(rows[1].isWindow, true);
  assert.equal(rows[1].date, '2027-01-28');
  assert.equal(rows[1].rangeEnd, '2027-02-02');
  assert.match(rows[1].description ?? '', /check your school/);
  // 2026 has no terms section in this fixture: no January row, the four breaks still parse.
  assert.equal(parseNzSchoolHtml(html, 2026).length, 4);
});

test('parseNzSchoolHtml returns nothing for an unlisted year', () => {
  assert.deepEqual(parseNzSchoolHtml(html, 2029), []);
});

test('parseNzSchoolHtml rejects a weekday that does not match the date', () => {
  const bad = section(2026, 'Monday 3 April to Sunday 19 April 2026.', 'Saturday 4 July to Sunday 19 July 2026.',
    'Saturday 26 September to Sunday 11 October 2026.', 'Start no later than Saturday 19 December 2026.');
  assert.throws(() => parseNzSchoolHtml(bad, 2026), /not a Monday/);
});
