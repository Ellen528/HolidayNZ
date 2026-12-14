import { HolidayFile, HolidayRecord } from '../../services/holidayFile';

export interface RedFlag {
  date: string;
  name: string;
  scope: string;
  reason: string;
}

function scopeOf(row: HolidayRecord): string {
  const ids = row.stateIds ?? row.regionIds;
  return ids?.length ? ids.join(',') : 'national';
}

/** Every row whose date or scope comes from the app's rules instead of an official page. */
export function redFlags(file: HolidayFile): RedFlag[] {
  const flags: RedFlag[] = [];
  for (const row of file.holidays) {
    const date = row.rangeEnd ? `${row.date}..${row.rangeEnd}` : row.date;
    if (row.estimated) {
      flags.push({ date, name: row.name, scope: scopeOf(row), reason: 'date from rules' });
    } else if (row.statesEstimated) {
      flags.push({ date, name: row.name, scope: scopeOf(row), reason: 'states from rules' });
    }
  }
  return flags.sort((a, b) => a.date.localeCompare(b.date));
}

export function formatRedFlags(label: string, flags: RedFlag[]): string {
  if (flags.length === 0) return `${label}: no red flags (every row from an official page)`;
  const lines = flags.map(
    (f) => `  🚩 ${f.date.padEnd(22)} ${f.name.padEnd(36)} ${f.scope.padEnd(24)} ${f.reason}`,
  );
  return [`${label}: ${flags.length} red flag(s)`, ...lines].join('\n');
}
