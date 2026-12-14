import { HolidayRecord } from '../../services/holidayFile';
import { MONTHS, fetchPage, htmlDecode, iso, slug, textOf } from './fetchPage';

const DAYS = 'Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday';
const MONTH_NAMES = Object.keys(MONTHS).join('|');

const STATE_ANCHORS = ['act', 'nsw', 'nt', 'qld', 'sa', 'tas', 'vic', 'wa'];

const STATE_NAMES: Record<string, string> = {
  'australian capital territory': 'act',
  'new south wales': 'nsw',
  'northern territory': 'nt',
  'queensland': 'qld',
  'south australia': 'sa',
  'tasmania': 'tas',
  'victoria': 'vic',
  'western australia': 'wa',
};

export const FAIRWORK_BASE = 'https://www.fairwork.gov.au/employment-conditions/public-holidays';
export const AUSTRALIA_COM = 'https://www.australia.com/en-nz/facts-and-planning/when-to-go/australian-public-holidays.html';

/** Parse Fair Work state sections. A holiday in all eight states is national. */
export function parseFairworkHtml(html: string, year: number): HolidayRecord[] {
  const byKey = new Map<string, { name: string; date: string; states: Set<string> }>();
  const sections = html.split(/<h2[^>]*>/i);
  for (const section of sections) {
    const anchor = section.match(/<a\s+name="([a-z]+)"\s*>/i);
    if (!anchor) continue;
    const state = anchor[1].toLowerCase();
    if (!STATE_ANCHORS.includes(state)) continue;
    const items = [...section.matchAll(/<li[^>]*>(.*?)<\/li>/gs)].map((match) =>
      htmlDecode(match[1].replace(/<[^>]+>/g, '')).trim(),
    );
    const pattern = new RegExp(`^(?:${DAYS})\\s+(\\d+)\\s+(${MONTH_NAMES}):\\s+(.+)$`);
    for (const item of items) {
      const found = item.match(pattern);
      if (!found) continue;
      const day = Number(found[1]);
      const month = MONTHS[found[2]];
      const name = found[3].replace(/\s*\([^)]*\)\s*$/, '').trim();
      if (!name) continue;
      const date = iso(year, month, day);
      const key = `${date}|${name.toLowerCase()}`;
      const row = byKey.get(key) ?? { name, date, states: new Set<string>() };
      row.states.add(state);
      byKey.set(key, row);
    }
  }

  return [...byKey.values()].map((row) => {
    const national = STATE_ANCHORS.every((state) => row.states.has(state));
    const record: HolidayRecord = {
      id: `au-${slug(row.name)}-${row.date}`,
      name: row.name,
      date: row.date,
      type: national ? 'public' : 'regional',
      description: `Date from fairwork.gov.au for ${year}.`,
    };
    if (!national) record.stateIds = [...row.states].sort();
    return record;
  });
}

/**
 * Parse the australia.com page. Each year has an `<h2>` "Australian public holidays YYYY",
 * a national block, then one bold-headed paragraph per state. Lines look like
 * "Monday, 26 April*: Anzac Day observed". "Date to be confirmed" lines are skipped.
 */
export function parseAustraliaComHtml(html: string, year: number): HolidayRecord[] {
  const start = html.search(new RegExp(`<h2[^>]*>(?:<[^>]+>)*\\s*Australian public holidays ${year}`, 'i'));
  if (start < 0) return [];
  const rest = html.slice(start + 4);
  const end = rest.search(/<h2[^>]*>/i);
  const block = end < 0 ? rest : rest.slice(0, end);

  const linePattern = new RegExp(
    `^(?:${DAYS}),\\s+(\\d{1,2})(\\**)\\s+(${MONTH_NAMES})(\\**):\\s+(.+)$`,
  );
  const byKey = new Map<string, { name: string; date: string; states: Set<string> }>();
  let scope: 'national' | string | null = null;

  const paragraphs = [...block.matchAll(/<p[^>]*>(.*?)<\/p>/gs)].map((m) => m[1]);
  // First pass: national footnotes such as "*Excluding Victoria, ..."
  const excluded: Record<string, string[]> = {};
  for (const para of paragraphs) {
    for (const line of para.split(/<br\s*\/?>/i).map(textOf)) {
      const note = line.match(/^(\*+)\s*Excluding ([A-Za-z ]+?)(?:,| where|\.|$)/);
      if (note) {
        const state = STATE_NAMES[note[2].trim().toLowerCase()];
        if (state) excluded[note[1]] = [...(excluded[note[1]] ?? []), state];
      }
    }
  }

  for (const para of paragraphs) {
    const lines = para.split(/<br\s*\/?>/i);
    const heading = textOf((lines[0].match(/<b>(.*?)<\/b>/s) ?? ['', ''])[1]).replace(/:$/, '').toLowerCase();
    if (heading.startsWith('national public holidays')) scope = 'national';
    else if (STATE_NAMES[heading]) scope = STATE_NAMES[heading];
    else if (heading) scope = null; // "Other public holidays…", "External Territories"
    if (!scope) continue;

    for (const raw of lines) {
      const line = textOf(raw);
      const found = line.match(linePattern);
      if (!found) continue;
      const day = Number(found[1]);
      const marker = found[2] || found[4];
      const month = MONTHS[found[3]];
      const name = found[5].replace(/\*+$/, '').trim();
      const date = iso(year, month, day);
      let states: string[];
      if (scope === 'national') {
        const skip = marker ? excluded[marker] ?? [] : [];
        states = STATE_ANCHORS.filter((s) => !skip.includes(s));
      } else {
        states = [scope];
      }
      const key = `${date}|${name.toLowerCase()}`;
      const row = byKey.get(key) ?? { name, date, states: new Set<string>() };
      for (const s of states) row.states.add(s);
      byKey.set(key, row);
    }
  }

  return [...byKey.values()].map((row) => {
    const national = STATE_ANCHORS.every((state) => row.states.has(state));
    const record: HolidayRecord = {
      id: `au-${slug(row.name)}-${row.date}`,
      name: row.name,
      date: row.date,
      type: national ? 'public' : 'regional',
    };
    if (!national) record.stateIds = [...row.states].sort();
    return record;
  });
}

/** Try Fair Work first (authoritative), then australia.com (Fair Work blocks most cloud runners). */
export async function pullAuPublic(year: number): Promise<{ holidays: HolidayRecord[]; sources: string[] }> {
  const fairworkUrl = `${FAIRWORK_BASE}/${year}-public-holidays`;
  let fairworkError = '';
  try {
    const holidays = parseFairworkHtml(await fetchPage(fairworkUrl, 15_000), year);
    if (holidays.length > 0) return { holidays, sources: [fairworkUrl] };
    fairworkError = 'no dated holidays';
  } catch (error) {
    fairworkError = error instanceof Error ? error.message : String(error);
  }
  try {
    const holidays = parseAustraliaComHtml(await fetchPage(AUSTRALIA_COM), year);
    if (holidays.length === 0) throw new Error(`${year} dates not published yet`);
    console.error(`[au-${year}] Fair Work unavailable (${fairworkError}); used australia.com`);
    return { holidays, sources: [AUSTRALIA_COM] };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Australian public holidays failed. Fair Work: ${fairworkError}. australia.com: ${reason}`);
  }
}
