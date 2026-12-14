import { Holiday, HolidayType, RegionId, StateId } from '../types';

export type CountryCode = 'nz' | 'au';

export interface HolidayRecord {
  id: string;
  name: string;
  date: string;
  originalDate?: string;
  rangeEnd?: string;
  type: 'public' | 'regional' | 'school';
  regionIds?: string[];
  stateIds?: string[];
  description?: string;
  /** True when the date comes from the app's rules, not from an official page. */
  estimated?: boolean;
  /** True when the date is official but the list of states comes from the app's rules. */
  statesEstimated?: boolean;
  /** A window, not a firm break: e.g. NZ schools each open on their own day within these dates. */
  isWindow?: boolean;
}

export type SectionName = 'public' | 'school';

export interface SectionInfo {
  /** `official`: from the listed pages. `partial`: some scopes (states) from rules. `estimated`: all from rules. */
  status: 'official' | 'partial' | 'estimated';
  sources: string[];
}

export interface HolidayFile {
  country: CountryCode;
  year: number;
  /** When the holiday list last changed. */
  pulledAt: string;
  /** When the update job last confirmed the list against the sources (changed or not). */
  checkedAt?: string;
  sources: string[];
  sections?: Partial<Record<SectionName, SectionInfo>>;
  holidays: HolidayRecord[];
}

export function parseLocalDate(iso: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) throw new Error(`Bad holiday date: ${iso}`);
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function recordsToHolidays(records: HolidayRecord[]): Holiday[] {
  return records.map((record) => ({
    id: record.id,
    name: record.name,
    date: parseLocalDate(record.date),
    originalDate: record.originalDate ? parseLocalDate(record.originalDate) : undefined,
    rangeEnd: record.rangeEnd ? parseLocalDate(record.rangeEnd) : undefined,
    type: record.type as HolidayType,
    regionIds: record.regionIds as RegionId[] | undefined,
    stateIds: record.stateIds as StateId[] | undefined,
    description: record.description,
    estimated: record.estimated || undefined,
    statesEstimated: record.statesEstimated || undefined,
    isWindow: record.isWindow || undefined,
  }));
}

export function holidaysFromFileOrFallback(
  file: HolidayFile | undefined,
  fallback: Holiday[],
): Holiday[] {
  if (!file) return fallback;
  return recordsToHolidays(file.holidays);
}

function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

export function mergeDescriptions(
  existing: HolidayRecord[] | null,
  next: HolidayRecord[],
): HolidayRecord[] {
  if (!existing) return next;
  const descriptions = new Map<string, string>();
  for (const row of existing) {
    if (row.description) descriptions.set(nameKey(row.name), row.description);
  }
  return next.map((row) => {
    const kept = descriptions.get(nameKey(row.name));
    return kept ? { ...row, description: kept } : row;
  });
}

function rowKey(row: HolidayRecord): string {
  const regions = [...(row.regionIds ?? [])].sort().join(',');
  const states = [...(row.stateIds ?? [])].sort().join(',');
  return [
    nameKey(row.name),
    row.date,
    row.rangeEnd ?? '',
    row.originalDate ?? '',
    row.type,
    regions,
    states,
    row.estimated ? 'estimated' : '',
    row.statesEstimated ? 'statesEstimated' : '',
    row.isWindow ? 'window' : '',
  ].join('|');
}

export function holidayListsEqual(left: HolidayRecord[], right: HolidayRecord[]): boolean {
  const a = left.map(rowKey).sort();
  const b = right.map(rowKey).sort();
  if (a.length !== b.length) return false;
  return a.every((value, index) => value === b[index]);
}

function localIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Convert a formula `Holiday` into a file row, keeping the local calendar day. */
export function holidayToRecord(holiday: Holiday): HolidayRecord {
  const record: HolidayRecord = {
    id: holiday.id,
    name: holiday.name,
    date: localIso(holiday.date),
    type: holiday.type as HolidayRecord['type'],
  };
  if (holiday.originalDate && localIso(holiday.originalDate) !== record.date) {
    record.originalDate = localIso(holiday.originalDate);
  }
  if (holiday.rangeEnd) record.rangeEnd = localIso(holiday.rangeEnd);
  if (holiday.regionIds?.length) record.regionIds = [...holiday.regionIds];
  if (holiday.stateIds?.length) record.stateIds = [...holiday.stateIds];
  if (holiday.description) record.description = holiday.description;
  if (holiday.isWindow) record.isWindow = true;
  return record;
}
