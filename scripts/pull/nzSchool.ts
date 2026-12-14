import { HolidayRecord } from '../../services/holidayFile';
import { MONTHS, fetchPage, iso, textOf, weekdayOf } from './fetchPage';

/** Ministry of Education term and holiday dates. Lists the current year and the next one or two. */
export const NZ_SCHOOL_URL = 'https://www.education.govt.nz/school-terms-and-holidays-dates';

const DAY = '(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\\s+(\\d{1,2})\\s+([A-Z][a-z]+)';
// "Friday 3 April to Sunday 19 April 2026."
const RANGE = new RegExp(`^${DAY}(?:\\s+(\\d{4}))?\\s+to\\s+${DAY}\\s+(\\d{4})`);
// "Start no later than Saturday 19 December 2026 and run for 5 or 6 weeks…"
const SUMMER = new RegExp(`no later than\\s+${DAY}\\s+(\\d{4})`);

// "Starts between Thursday 28 January and Wednesday 3 February and ends Friday 9 April 2027"
const TERM1_WINDOW = new RegExp(`Starts between\\s+${DAY}\\s+and\\s+${DAY}`);

const BREAK_NAMES: Record<string, { id: string; name: string }> = {
  'term 1': { id: 't1', name: 'School Holidays — Term 1 Break' },
  'term 2': { id: 't2', name: 'School Holidays — Term 2 Break' },
  'term 3': { id: 't3', name: 'School Holidays — Term 3 Break' },
  'summer holidays': { id: 't4', name: 'School Holidays — Summer Break' },
};

function checkedDate(weekday: string, day: string, monthName: string, year: number): string {
  const month = MONTHS[monthName];
  if (!month) throw new Error(`Unknown month "${monthName}"`);
  const d = Number(day);
  if (weekdayOf(year, month, d) !== weekday) {
    throw new Error(`${weekday} ${d} ${monthName} ${year} is not a ${weekday}`);
  }
  return iso(year, month, d);
}

/**
 * Parse the "YYYY school holidays" section into four school-break rows.
 * The summer break runs from its latest start date to 31 December, because each calendar year
 * is stored separately. Throws when a weekday does not match its date.
 */
export function parseNzSchoolHtml(html: string, year: number): HolidayRecord[] {
  const start = html.search(new RegExp(`<h2[^>]*>\\s*${year} school holidays`, 'i'));
  if (start < 0) return [];
  const rest = html.slice(start + 3);
  const end = rest.search(/<h2[^>]*>/i);
  const section = end < 0 ? rest : rest.slice(0, end);

  const rows: HolidayRecord[] = [];
  const parts = section.split(/<h3[^>]*>/i).slice(1);
  for (const part of parts) {
    const heading = textOf(part.split(/<\/h3>/i)[0]).replace(/#$/, '').trim().toLowerCase();
    const label = BREAK_NAMES[heading];
    if (!label) continue;
    const firstPara = textOf((part.match(/<p[^>]*>(.*?)<\/p>/s) ?? ['', ''])[1]);
    let from: string;
    let to: string;
    const range = firstPara.match(RANGE);
    const summer = firstPara.match(SUMMER);
    if (range) {
      const endYear = Number(range[8]);
      const startYear = range[4] ? Number(range[4]) : endYear;
      from = checkedDate(range[1], range[2], range[3], startYear);
      to = checkedDate(range[5], range[6], range[7], endYear);
    } else if (summer) {
      from = checkedDate(summer[1], summer[2], summer[3], Number(summer[4]));
      to = iso(year, 12, 31);
    } else {
      throw new Error(`Cannot read dates for "${heading}" ${year}: "${firstPara.slice(0, 80)}"`);
    }
    if (!from.startsWith(String(year))) throw new Error(`${heading} ${year} starts in another year: ${from}`);
    rows.push({
      id: `school-${label.id}-${year}`,
      name: label.name,
      date: from,
      rangeEnd: to,
      type: 'school',
      description:
        label.id === 't4'
          ? `Summer school holidays start no later than this date and run 5–6 weeks into the next year (each school sets its own closing day). Source: Ministry of Education.`
          : `School holidays after ${heading.replace('term', 'Term')}, from the Ministry of Education term dates.`,
    });
  }
  return [...januaryRows(html, year), ...rows];
}

function dayBefore(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d - 1);
  return iso(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/**
 * The January end of last year's summer, from the "YYYY school terms" section. Term 1 starts
 * within a window (each school picks its day), so this returns two rows:
 * - the firm break: 1 January to the day before the earliest start;
 * - the window: earliest start to the day before the latest start, marked `isWindow`
 *   (some schools have started, others are still on holiday).
 */
function januaryRows(html: string, year: number): HolidayRecord[] {
  const start = html.search(new RegExp(`<h2[^>]*>\\s*${year} school terms`, 'i'));
  if (start < 0) return [];
  const rest = html.slice(start + 3);
  const end = rest.search(/<h2[^>]*>/i);
  const section = end < 0 ? rest : rest.slice(0, end);
  const term1 = section.split(/<h3[^>]*>/i).find((part) => /^\s*Term 1\b/i.test(textOf(part.split(/<\/h3>/i)[0])));
  if (!term1) return [];
  const m = textOf((term1.match(/<p[^>]*>(.*?)<\/p>/s) ?? ['', ''])[1]).match(TERM1_WINDOW);
  if (!m) return [];
  const earliest = checkedDate(m[1], m[2], m[3], year);
  const latest = checkedDate(m[4], m[5], m[6], year);
  const windowText = `${m[1]} ${m[2]} ${m[3]} and ${m[4]} ${m[5]} ${m[6]}`;
  const rows: HolidayRecord[] = [{
    id: `school-t0-${year}`,
    name: 'School Holidays — Summer Break (continued)',
    date: iso(year, 1, 1),
    rangeEnd: dayBefore(earliest),
    type: 'school',
    description: `Summer school holidays continue into ${year} for every school until Term 1 opens. Schools open between ${windowText}. Source: Ministry of Education.`,
  }];
  if (latest > earliest) {
    rows.push({
      id: `school-t1-window-${year}`,
      name: 'School Holidays — Term 1 Start Window',
      date: earliest,
      rangeEnd: dayBefore(latest),
      type: 'school',
      isWindow: true,
      description: `Each school chooses its own Term 1 opening day between ${windowText}. During these days some schools have started and others are still on holiday — check your school's dates. Source: Ministry of Education.`,
    });
  }
  return rows;
}

export async function pullNzSchool(year: number): Promise<{ holidays: HolidayRecord[]; sources: string[] }> {
  const html = await fetchPage(NZ_SCHOOL_URL);
  const holidays = parseNzSchoolHtml(html, year);
  if (holidays.length === 0) throw new Error(`Ministry of Education page: ${year} school dates not published yet`);
  const breaks = holidays.filter((row) => row.id !== `school-t0-${year}` && !row.isWindow);
  if (breaks.length !== 4) {
    throw new Error(`Ministry of Education page: expected 4 school breaks for ${year}, found ${breaks.length}`);
  }
  return { holidays, sources: [NZ_SCHOOL_URL] };
}
