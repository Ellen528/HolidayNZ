import { CountryCode, HolidayRecord } from './holidayFile';

export const MIN_HOLIDAYS: Record<CountryCode, number> = { nz: 20, au: 40 };
export const SHRINK_RATIO = 0.8;

export type SkipReason = 'source-failed' | 'below-minimum' | 'shrunk' | 'missing-name';

export interface GuardResult {
  write: boolean;
  reason?: SkipReason;
}

export function evaluateHolidayWrite(
  country: CountryCode,
  existing: HolidayRecord[] | null,
  next: HolidayRecord[] | null,
  sourcesOk: boolean,
): GuardResult {
  if (!sourcesOk || !next) return { write: false, reason: 'source-failed' };
  if (!existing) {
    if (next.length < MIN_HOLIDAYS[country]) return { write: false, reason: 'below-minimum' };
    return { write: true };
  }
  if (next.length < existing.length * SHRINK_RATIO) return { write: false, reason: 'shrunk' };
  const names = new Set(next.map((row) => row.name.trim().toLowerCase()));
  for (const row of existing) {
    if (!names.has(row.name.trim().toLowerCase())) return { write: false, reason: 'missing-name' };
  }
  return { write: true };
}
