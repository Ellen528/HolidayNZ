import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseAustraliaComHtml } from '../scripts/pull/auPublic';

const html = `
<h2><span class="highlight">Australian public holidays 2027</span></h2>
<p class='ta-article-text'><b>National Public Holidays:</b></p>
<p class='ta-article-text'>Friday, 1 January: New Year's Day<br>
Saturday, 27 March: Easter Saturday&nbsp;<br>
Sunday, 25 April: Anzac Day<br>
Monday, 26 April*: Anzac Day observed<br>
Tuesday, 28** December: Boxing Day observed</p>
<p class='ta-article-text'><i>*Excluding Victoria, where ANZAC Day is only commemorated on 25 April.<br>
 **Known as Proclamation Day in South Australia.</i></p>
<p class='ta-article-text'><b>Other public holidays declared by the state and territory governments:</b></p>
<p class='ta-article-text'><b>Australian Capital Territory</b><br>
Monday, 8 March: Canberra Day<br>
Monday, 14 June: King\uFFFDs Birthday</p>
<p class='ta-article-text'><b>Northern Territory</b><br>
Monday, 14 June: King's Birthday<br>
Date to be confirmed: Darwin Show Day&nbsp;</p>
<p class='ta-article-text'><b>Tasmania</b><br>
Friday, 7 May*: AGFEST</p>
<p class='ta-article-text'><b>External Territories</b><br>
Monday, 8 February on Christmas Island: Chinese New Year Day 1</p>
<h2><span class="highlight">Australian public holidays 2028</span></h2>
<p class='ta-article-text'><b>National Public Holidays:</b></p>
<p class='ta-article-text'>Saturday, 1 January: New Year's Day</p>`;

test('parseAustraliaComHtml reads national and state rows for one year', () => {
  const rows = parseAustraliaComHtml(html, 2027);
  assert.equal(rows.find((r) => r.name === "New Year's Day")?.type, 'public');
  assert.equal(rows.find((r) => r.name === 'AGFEST')?.date, '2027-05-07');
  assert.deepEqual(rows.find((r) => r.name === 'AGFEST')?.stateIds, ['tas']);
  assert.equal(rows.find((r) => r.name === 'Boxing Day observed')?.date, '2027-12-28');
});

test('parseAustraliaComHtml applies an "Excluding" footnote', () => {
  const rows = parseAustraliaComHtml(html, 2027);
  const observed = rows.find((r) => r.name === 'Anzac Day observed');
  assert.equal(observed?.type, 'regional');
  assert.deepEqual(observed?.stateIds, ['act', 'nsw', 'nt', 'qld', 'sa', 'tas', 'wa']);
});

test('parseAustraliaComHtml merges states, fixes apostrophes, skips TBC and territories', () => {
  const rows = parseAustraliaComHtml(html, 2027);
  assert.deepEqual(rows.find((r) => r.name === "King's Birthday")?.stateIds, ['act', 'nt']);
  assert.equal(rows.some((r) => r.name.includes('Darwin')), false);
  assert.equal(rows.some((r) => r.name.includes('Chinese')), false);
  assert.equal(parseAustraliaComHtml(html, 2028).length, 1);
  assert.deepEqual(parseAustraliaComHtml(html, 2029), []);
});
