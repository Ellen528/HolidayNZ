import { HolidayRecord } from '../../services/holidayFile';
import { MONTHS, WEEKDAYS, fetchPage, htmlDecode, iso, weekdayOf } from './fetchPage';

/**
 * Australian state school terms. Every state publishes term start and end dates (not every
 * state publishes holidays), so one parser reads terms from all eight pages and the breaks are
 * derived the same way everywhere: from the day after a term ends to the day before the next
 * term starts. The summer break runs from the day after Term 4 to 31 December.
 */
export const ACT_OPEN_DATA =
  'https://www.data.act.gov.au/resource/4kcq-44ad.json?$select=date,term_information_holiday&$order=date&$limit=1000';

export const AU_SCHOOL_SOURCES: Record<string, (year: number) => string[]> = {
  // ACT: the page, then the ACT Government open-data feed of the same dates (the page often blocks scripts).
  act: () => ['https://www.act.gov.au/living-in-the-act/public-holidays-school-terms-and-daylight-saving', ACT_OPEN_DATA],
  nsw: (year) => [`https://education.nsw.gov.au/schooling/calendars/${year}`],
  nt: () => ['https://nt.gov.au/learning/primary-and-secondary-students/school-term-dates-in-nt'],
  qld: () => [
    'https://education.qld.gov.au/about-us/calendar/term-dates',
    'https://education.qld.gov.au/about-us/calendar/future-dates',
  ],
  sa: () => ['https://www.education.sa.gov.au/parents-and-families/term-dates-south-australian-state-schools'],
  tas: () => ['https://www.decyp.tas.gov.au/learning/term-dates/'],
  vic: () => ['https://www.vic.gov.au/school-term-dates-and-holidays-victoria'],
  wa: () => ['https://www.education.wa.edu.au/future-term-dates'],
};

const STATE_NAMES: Record<string, string> = {
  act: 'ACT', nsw: 'NSW', nt: 'NT', qld: 'Queensland', sa: 'South Australia', tas: 'Tasmania', vic: 'Victoria', wa: 'WA',
};

export interface Term { start: string; end: string }
export type TermsByYear = Map<number, Term[]>;

/** HTML → text with one line per row/paragraph and `|` between table cells. */
export function pageText(html: string): string {
  let s = html.replace(/<(script|style|svg|nav)\b.*?<\/\1>/gis, ' ');
  s = s.replace(/<(td|th)[^>]*>/gi, ' | ').replace(/<\/tr>/gi, ' ||\n');
  s = s.replace(/<(h[1-6]|p|li|br|div)[^>]*>/gi, '\n');
  s = htmlDecode(s.replace(/<[^>]+>/g, ' '));
  return s.replace(/[​ ]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n');
}

const MONTH_NAMES = Object.keys(MONTHS).join('|');
const DATE = new RegExp(`(?:(${WEEKDAYS.join('|')}),?\\s+)?(\\d{1,2})\\s+(${MONTH_NAMES})(?:\\s+(20\\d\\d))?`, 'g');
// What ends a "Term N" window: the next term, a holiday/break row, development days, a table row end.
const WINDOW_END = /\bTerm\s*[1-4]\b|\bBreak\b|\bholiday|development|professional|\|\||\bColleges\b|\bTeachers in\b/i;

interface FoundDate { weekday?: string; day: number; month: number; year?: number; label: 'students' | 'teachers' | '' }

function datesIn(windowText: string): FoundDate[] {
  const found: FoundDate[] = [];
  let last = 0;
  for (const m of windowText.matchAll(DATE)) {
    const before = windowText.slice(last, m.index).toLowerCase();
    last = (m.index ?? 0) + m[0].length;
    found.push({
      weekday: m[1],
      day: Number(m[2]),
      month: MONTHS[m[3]],
      year: m[4] ? Number(m[4]) : undefined,
      label: /student/.test(before) ? 'students' : /teacher/.test(before) ? 'teachers' : '',
    });
  }
  return found;
}

/** The year all weekdays agree on, preferring the nearest heading year. */
function resolveYear(dates: FoundDate[], headingYear: number | null, nowYear: number): number | null {
  const explicit = dates.find((d) => d.year)?.year;
  if (explicit) return explicit;
  const withDay = dates.filter((d) => d.weekday);
  if (withDay.length === 0) return headingYear;
  const candidates: number[] = [];
  for (let y = nowYear - 3; y <= nowYear + 8; y++) {
    if (withDay.every((d) => weekdayOf(y, d.month, d.day) === d.weekday)) candidates.push(y);
  }
  if (headingYear !== null && candidates.includes(headingYear)) return headingYear;
  const near = candidates.filter((y) => y >= nowYear - 2 && y <= nowYear + 6);
  return near.length === 1 ? near[0] : null;
}

function precedingYear(text: string, index: number): number | null {
  const years = [...text.slice(Math.max(0, index - 3000), index).matchAll(/\b(20[2-4]\d)\b/g)];
  return years.length ? Number(years[years.length - 1][1]) : null;
}

/**
 * Read every "Term N … start … end" window, plus SA-style grids ("2028 | 31 January to 13 April | …").
 * The first window found for a year and term wins (later ones are development days, Western NSW, …).
 * Start = first "Students" date when rows label teacher and student days (NT, ACT, VIC), else the first date.
 * End = last unlabelled date, else the last "Students" date (NT Term 4 lists students then teachers).
 */
export function parseTermDates(text: string, nowYear = new Date().getFullYear()): TermsByYear {
  const found = new Map<number, Map<number, Term>>();
  const put = (year: number, n: number, term: Term) => {
    const terms = found.get(year) ?? new Map<number, Term>();
    if (!terms.has(n)) terms.set(n, term);
    found.set(year, terms);
  };

  for (const m of text.matchAll(/\bTerm\s*([1-4])\b(?!\s*(?:Holiday|Break))/gi)) {
    const start = (m.index ?? 0) + m[0].length;
    const rest = text.slice(start, start + 400);
    const stop = rest.search(WINDOW_END);
    const windowText = stop < 0 ? rest : rest.slice(0, stop);
    const dates = datesIn(windowText);
    if (dates.length < 2) continue;
    const year = resolveYear(dates, precedingYear(text, m.index ?? 0), nowYear);
    if (!year) continue;
    const unlabelled = dates.filter((d) => !d.label);
    const students = dates.filter((d) => d.label === 'students');
    // Breaks are for students: start on the first student day when teacher days are listed too.
    const first = students[0] ?? dates[0];
    const lastUnlabelled = unlabelled[unlabelled.length - 1];
    const endDate =
      lastUnlabelled && lastUnlabelled !== first
        ? lastUnlabelled
        : students.length > 1
          ? students[students.length - 1]
          : dates[dates.length - 1];
    put(year, Number(m[1]), { start: iso(year, first.month, first.day), end: iso(year, endDate.month, endDate.day) });
  }

  // Grid rows: "2028 | 31 January to 13 April | 1 May to 7 July | 24 July to 29 September | 16 October to 15 December"
  const cell = `(\\d{1,2})\\s+(${MONTH_NAMES})\\s+to\\s+(\\d{1,2})\\s+(${MONTH_NAMES})`;
  const grid = new RegExp(`\\b(20\\d\\d)\\s*\\|\\s*${cell}\\s*\\|\\s*${cell}\\s*\\|\\s*${cell}\\s*\\|\\s*${cell}`, 'g');
  for (const m of text.replace(/\n/g, ' ').matchAll(grid)) {
    const year = Number(m[1]);
    for (let n = 0; n < 4; n++) {
      const [sd, sm, ed, em] = m.slice(2 + n * 4, 6 + n * 4);
      put(year, n + 1, { start: iso(year, MONTHS[sm], Number(sd)), end: iso(year, MONTHS[em], Number(ed)) });
    }
  }

  const out: TermsByYear = new Map();
  for (const [year, terms] of found) {
    const list = [1, 2, 3, 4].map((n) => terms.get(n));
    if (list.some((t) => !t)) continue;
    const ordered = (list as Term[]).every((t, i, all) => t.start < t.end && (i === 0 || all[i - 1].end < t.start));
    if (ordered) out.set(year, list as Term[]);
  }
  return out;
}

/**
 * ACT open data rows: { date: "2027-04-28T00:00:00.000", term_information_holiday: "Term 2 Begins" }.
 * Needs a begin and an end for all four terms; "Continuing Students" wins over "New Students".
 */
export function parseActOpenData(rows: Array<{ date: string; term_information_holiday: string }>, year: number): Term[] | undefined {
  const begins = new Map<number, string>();
  const ends = new Map<number, string>();
  for (const row of rows) {
    const date = row.date.slice(0, 10);
    if (!date.startsWith(`${year}-`)) continue;
    const m = row.term_information_holiday.match(/^Term\s*([1-4])\s+(Begins|Ends)\b(.*)$/i);
    if (!m) continue;
    const n = Number(m[1]);
    if (/^begins$/i.test(m[2])) {
      if (!begins.has(n) || /continuing/i.test(m[3])) begins.set(n, date);
    } else {
      ends.set(n, date);
    }
  }
  const terms = [1, 2, 3, 4].map((n) => (begins.has(n) && ends.has(n) ? { start: begins.get(n)!, end: ends.get(n)! } : null));
  return terms.every(Boolean) ? (terms as Term[]) : undefined;
}

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return iso(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** The name of the January part of the summer break, shared by AU and NZ. */
export const SUMMER_CONTINUED = 'School Holidays — Summer Break (continued)';

/**
 * Five school-break rows for one state from its four terms: the January end of last year's
 * summer (1 January to the day before Term 1), the three mid-year breaks, and this year's summer.
 */
export function breaksFromTerms(state: string, year: number, terms: Term[], source: string): HolidayRecord[] {
  const names = ['Term 1 Break', 'Term 2 Break', 'Term 3 Break', 'Summer Break'];
  const host = new URL(source).hostname.replace(/^www\./, '');
  const rows: HolidayRecord[] = [];
  if (terms[0].start > iso(year, 1, 1)) {
    rows.push({
      id: `au-t0-${state}-${year}`,
      name: SUMMER_CONTINUED,
      date: iso(year, 1, 1),
      rangeEnd: addDays(terms[0].start, -1),
      type: 'school',
      stateIds: [state],
      description: `${STATE_NAMES[state]} summer school holidays continue until Term 1 starts, from the term dates on ${host}.`,
    });
  }
  names.forEach((name, i) => rows.push({
    id: `au-t${i + 1}-${state}-${year}`,
    name: `School Holidays — ${name}`,
    date: addDays(terms[i].end, 1),
    rangeEnd: i < 3 ? addDays(terms[i + 1].start, -1) : iso(year, 12, 31),
    type: 'school',
    stateIds: [state],
    description:
      i < 3
        ? `${STATE_NAMES[state]} school holidays between Term ${i + 1} and Term ${i + 2}, from the term dates on ${host}.`
        : `${STATE_NAMES[state]} summer school holidays after Term 4, from the term dates on ${host}. Continues into the next year.`,
  }));
  return rows;
}

const pageCache = new Map<string, Promise<string>>();
function cachedPage(url: string): Promise<string> {
  if (!pageCache.has(url)) pageCache.set(url, fetchPage(url, 25_000));
  return pageCache.get(url)!;
}

export interface AuSchoolResult {
  holidays: HolidayRecord[];
  sources: string[];
  /** state → reason, for states whose page failed or had no dates for the year. */
  failures: Record<string, string>;
}

/** Pull every state. A failed state is reported, not thrown: compose falls back for that state only. */
export async function pullAuSchool(year: number): Promise<AuSchoolResult> {
  const result: AuSchoolResult = { holidays: [], sources: [], failures: {} };
  await Promise.all(
    Object.entries(AU_SCHOOL_SOURCES).map(async ([state, urls]) => {
      const errors: string[] = [];
      for (const url of urls(year)) {
        try {
          const body = await cachedPage(url);
          const terms = url === ACT_OPEN_DATA
            ? parseActOpenData(JSON.parse(body), year)
            : parseTermDates(pageText(body)).get(year);
          if (terms) {
            result.holidays.push(...breaksFromTerms(state, year, terms, url));
            result.sources.push(url);
            return;
          }
          errors.push(`${url}: no ${year} terms`);
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error));
        }
      }
      result.failures[state] = errors.join('; ');
    }),
  );
  result.sources.sort();
  return result;
}
