import {
  CountryCode,
  HolidayFile,
  HolidayRecord,
  SectionInfo,
  SectionName,
  holidayToRecord,
} from '../../services/holidayFile';
import { Holiday } from '../../types';

const SCHOOL_SOURCES: Record<CountryCode, string> = {
  nz: 'https://www.education.govt.nz/school-terms-and-holidays-dates',
  au: 'https://www.australia.com/en/facts-and-planning/when-to-go/school-holidays.html',
};

function nameKey(name: string): string {
  return name.trim().toLowerCase().replace(/[‘’`]/g, "'");
}

export interface ComposeInput {
  country: CountryCode;
  /** Rows pulled from official pages (public + regional holidays). */
  pulled: HolidayRecord[];
  pulledSources: string[];
  /** School breaks pulled from an official page, when a parser exists and succeeded. */
  pulledSchool?: HolidayRecord[];
  schoolSources?: string[];
  /** The formula output for the same year. */
  fallback: Holiday[];
  existing: HolidayFile | null;
}

export interface ComposeResult {
  holidays: HolidayRecord[];
  sections: Partial<Record<SectionName, SectionInfo>>;
}

/**
 * Build the full list for one country-year:
 * 1. Pulled rows are the truth for public/regional holidays. Names are aligned to the formula's
 *    spelling ("Anzac Day" → "ANZAC Day") so descriptions and the guard's name check line up.
 * 2. AU only: a pulled national row whose name and date match a formula state-only row takes the
 *    formula's states (australia.com lists Easter Saturday as national with a footnote). The date
 *    is official but the state list is from rules, so the row gets `statesEstimated`.
 * 3. AU only: a formula regional row with no pulled row on the same date for its states is kept
 *    and marked `estimated` (NSW Bank Holiday, AFL Grand Final Friday, part-day holidays).
 * 4. School breaks, per scope (each AU state; NZ as a whole): pulled rows when given → else the
 *    file's non-estimated rows (a failed page does not downgrade good data) → else the formula.
 *    Formula rows marked `verified` (hand-checked) count as official; the rest are `estimated`.
 * 5. Descriptions: pulled school text → existing file → formula (same name) → a line naming the source.
 */
export function composeYear(input: ComposeInput): ComposeResult {
  const { country, pulled, pulledSources, pulledSchool, schoolSources, fallback, existing } = input;
  const formula = fallback.map(holidayToRecord);
  const formulaNames = new Map(formula.map((row) => [nameKey(row.name), row.name]));
  const formulaDescriptions = new Map(
    formula.filter((row) => row.description).map((row) => [nameKey(row.name), row.description!]),
  );
  const existingDescriptions = new Map(
    (existing?.holidays ?? []).filter((row) => row.description).map((row) => [nameKey(row.name), row.description!]),
  );
  const sourceHost = pulledSources[0] ? new URL(pulledSources[0]).hostname.replace(/^www\./, '') : 'the source';

  const official: HolidayRecord[] = pulled.map((row) => {
    const name = formulaNames.get(nameKey(row.name)) ?? row.name;
    const out: HolidayRecord = { ...row, name };
    delete out.estimated;
    if (country === 'au' && out.type === 'public') {
      const scoped = formula.find(
        (f) => f.type === 'regional' && f.date === out.date && nameKey(f.name) === nameKey(name),
      );
      if (scoped?.stateIds) {
        out.type = 'regional';
        out.stateIds = [...scoped.stateIds];
        out.statesEstimated = true;
      }
    }
    return out;
  });

  const carried: HolidayRecord[] = [];
  if (country === 'au') {
    const covered = (date: string, state: string) =>
      official.some((row) => row.date === date && (row.type === 'public' || row.stateIds?.includes(state)));
    for (const row of formula) {
      if (row.type !== 'regional' || !row.stateIds?.length) continue;
      const missing = row.stateIds.filter((state) => !covered(row.date, state));
      if (missing.length === 0) continue;
      carried.push({ ...row, stateIds: missing, estimated: true });
    }
  }

  // School breaks, decided per scope: each AU state on its own, NZ as one scope.
  const scopeOf = (row: HolidayRecord) => (country === 'au' ? row.stateIds?.[0] ?? 'all' : 'all');
  const formulaSchool = fallback.filter((holiday) => holiday.type === 'school');
  const existingSchool = (existing?.holidays ?? []).filter((row) => row.type === 'school' && !row.estimated);
  const existingSchoolOfficial = existing?.sections?.school?.status !== 'estimated';
  const scopes = [...new Set(formulaSchool.map((h) => scopeOf(holidayToRecord(h))))];
  const school: HolidayRecord[] = [];
  const schoolSourcesUsed = new Set<string>();
  let officialScopes = 0;
  for (const scope of scopes) {
    const fromPage = (pulledSchool ?? []).filter((row) => scopeOf(row) === scope);
    const kept = existingSchoolOfficial ? existingSchool.filter((row) => scopeOf(row) === scope) : [];
    if (fromPage.length > 0) {
      school.push(...fromPage.map((row) => { const out = { ...row }; delete out.estimated; return out; }));
      officialScopes++;
    } else if (kept.length > 0) {
      // The page failed this time; official rows from an earlier run are better than rules.
      school.push(...kept);
      for (const src of existing?.sections?.school?.sources ?? []) schoolSourcesUsed.add(src);
      officialScopes++;
    } else {
      const rows = formulaSchool
        .filter((h) => scopeOf(holidayToRecord(h)) === scope)
        .map((h) => (h.verified ? holidayToRecord(h) : { ...holidayToRecord(h), estimated: true }));
      school.push(...rows);
      if (rows.every((row) => !row.estimated)) {
        officialScopes++;
        schoolSourcesUsed.add(SCHOOL_SOURCES[country]);
      }
    }
  }
  for (const src of schoolSources ?? []) schoolSourcesUsed.add(src);
  const schoolSection: SectionInfo = {
    status: officialScopes === scopes.length ? 'official' : officialScopes === 0 ? 'estimated' : 'partial',
    sources: [...schoolSourcesUsed].sort(),
  };

  const holidays = [...official, ...carried, ...school].map((row) => {
    const key = nameKey(row.name);
    const description =
      (row.type === 'school' && !row.estimated ? row.description : undefined) ??
      existingDescriptions.get(key) ??
      formulaDescriptions.get(key) ??
      row.description ??
      `Date from ${sourceHost}.`;
    return { ...row, description };
  });

  return {
    holidays,
    sections: {
      public: { status: 'official', sources: pulledSources },
      school: schoolSection,
    },
  };
}
