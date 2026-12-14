import { HolidayRecord } from '../../services/holidayFile';
import { MONTHS, fetchPage, iso, slug, textOf, weekdayOf } from './fetchPage';

/** MBIE (Employment New Zealand) public holiday and anniversary dates. Lists the current and next year. */
export const MBIE_URL = 'https://www.employment.govt.nz/leave-and-holidays/public-holidays/public-holidays-and-anniversary-dates';

/** Province label on the MBIE page → app name and region ids. */
const PROVINCES: Record<string, { name: string; regionIds: string[] }> = {
  'auckland': { name: 'Auckland Anniversary', regionIds: ['auckland', 'northland'] },
  'taranaki': { name: 'Taranaki Anniversary', regionIds: ['taranaki'] },
  "hawke's bay": { name: "Hawke's Bay Anniversary", regionIds: ['hawkes_bay'] },
  'wellington': { name: 'Wellington Anniversary', regionIds: ['wellington', 'manawatu'] },
  'marlborough': { name: 'Marlborough Anniversary', regionIds: ['marlborough'] },
  'nelson': { name: 'Nelson Anniversary', regionIds: ['nelson', 'tasman'] },
  'canterbury': { name: 'Canterbury Anniversary', regionIds: ['canterbury'] },
  'canterbury (south)': { name: 'South Canterbury Anniversary', regionIds: ['canterbury'] },
  'westland': { name: 'West Coast Anniversary', regionIds: ['west_coast'] },
  'otago': { name: 'Otago Anniversary', regionIds: ['otago'] },
  'southland': { name: 'Southland Anniversary', regionIds: ['southland'] },
  'chatham islands': { name: 'Chatham Islands Anniversary', regionIds: ['chatham'] },
};

const DATE_WITH_DAY = /(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+(\d{1,2})\s+([A-Z][a-z]+)/g;
const DAY_MONTH = /^(\d{1,2})\s+([A-Z][a-z]+)$/;

interface DatedCell { weekday: string; day: number; month: number }

function datedCells(text: string): DatedCell[] {
  return [...text.matchAll(DATE_WITH_DAY)]
    .filter((m) => MONTHS[m[3]])
    .map((m) => ({ weekday: m[1], day: Number(m[2]), month: MONTHS[m[3]] }));
}

interface Row { label: string; actual: string; observed: string }

function tableRows(table: string): Row[] {
  const rows: Row[] = [];
  for (const tr of table.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)) {
    const cells = [...tr[1].matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map((c) => textOf(c[1]));
    if (cells.length >= 3) rows.push({ label: cells[0], actual: cells[1], observed: cells[2] });
  }
  return rows;
}

/**
 * The year whose calendar matches the "Weekday D Month" cells in the table. MBIE tables carry
 * no year label. At least 80% must match: the page has had typos (2027 listed "Saturday 25 April").
 */
function yearForRows(rows: Row[], candidates: number[]): number | null {
  const cells = rows.flatMap((row) => datedCells(row.observed));
  if (cells.length === 0) return null;
  let best: { year: number; score: number } | null = null;
  for (const year of candidates) {
    const score = cells.filter((cell) => weekdayOf(year, cell.month, cell.day) === cell.weekday).length / cells.length;
    if (!best || score > best.score) best = { year, score };
  }
  return best && best.score >= 0.8 ? best.year : null;
}

function diffDays(a: string, b: string): number {
  return Math.abs((Date.parse(a) - Date.parse(b)) / 86_400_000);
}

function toRecord(
  year: number,
  name: string,
  row: Row,
  type: HolidayRecord['type'],
  regionIds?: string[],
): HolidayRecord | null {
  const cells = datedCells(row.observed);
  if (cells.length === 0) return null;
  // "Saturday 25 April or Monday 27 April": the later date is the Mondayised one.
  const observed = cells[cells.length - 1];
  const date = iso(year, observed.month, observed.day);
  const record: HolidayRecord = { id: `nz-${slug(name)}-${date}`, name, date, type };
  const anchor = DAY_MONTH.exec(row.actual.trim());
  if (anchor && MONTHS[anchor[2]]) {
    const original = iso(year, MONTHS[anchor[2]], Number(anchor[1]));
    if (original !== date && diffDays(original, date) <= 7) record.originalDate = original;
  }
  if (regionIds) record.regionIds = regionIds;
  return record;
}

/** Parse every holiday and province table on the MBIE page into rows for `year`. */
export function parseMbieHtml(html: string, year: number): HolidayRecord[] {
  const candidates = [year - 1, year, year + 1, year + 2];
  const out: HolidayRecord[] = [];
  let lastYear: number | null = null;
  for (const match of html.matchAll(/<table.*?<\/table>/gs)) {
    const table = match[0];
    const header = textOf((table.match(/<th[^>]*>(.*?)<\/th>/s) ?? ['', ''])[1]).toLowerCase();
    const rows = tableRows(table);
    const tableYear = yearForRows(rows, candidates) ?? (header === 'province' ? lastYear : null);
    if (header === 'holiday') lastYear = tableYear;
    if (tableYear !== year) continue;
    for (const row of rows) {
      if (header === 'holiday') {
        const record = toRecord(year, row.label, row, 'public');
        if (record) out.push(record);
      } else if (header === 'province') {
        const province = PROVINCES[row.label.trim().toLowerCase()];
        if (!province) continue;
        const record = toRecord(year, province.name, row, 'regional', province.regionIds);
        if (record) out.push(record);
      }
    }
  }
  return out;
}

export async function pullNzPublic(year: number): Promise<{ holidays: HolidayRecord[]; sources: string[] }> {
  const html = await fetchPage(MBIE_URL);
  const holidays = parseMbieHtml(html, year);
  if (holidays.length === 0) throw new Error(`MBIE page: ${year} dates not published yet`);
  return { holidays, sources: [MBIE_URL] };
}
