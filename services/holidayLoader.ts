/// <reference types="vite/client" />
import { getAustraliaHolidaysForYear } from './australiaHolidayService';
import { HolidayFile, SectionInfo, holidaysFromFileOrFallback } from './holidayFile';
import { getHolidaysForYear } from './holidayService';
import { Country, Holiday } from '../types';

const modules = import.meta.glob('../data/holidays/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, HolidayFile>;

const files: Record<string, HolidayFile> = {};
for (const file of Object.values(modules)) {
  if (file?.country && file?.year) files[`${file.country}-${file.year}`] = file;
}

export function loadHolidaysForYear(country: Country, year: number): Holiday[] {
  const file = files[`${country}-${year}`];
  const fallback = country === 'nz' ? getHolidaysForYear(year) : getAustraliaHolidaysForYear(year);
  return holidaysFromFileOrFallback(file, fallback);
}

export interface DataStatus {
  /** False when no data file exists and the calendar uses the built-in rules. */
  hasFile: boolean;
  /** Last time the update job confirmed the list against the sources. */
  checkedAt?: Date;
  /** Last time any date in the list changed. */
  changedAt?: Date;
  sources: string[];
  publicStatus: SectionInfo['status'];
  schoolStatus: SectionInfo['status'];
}

export function getDataStatus(country: Country, year: number): DataStatus {
  const file = files[`${country}-${year}`];
  if (!file) return { hasFile: false, sources: [], publicStatus: 'estimated', schoolStatus: 'estimated' };
  const checked = file.checkedAt ?? file.pulledAt;
  return {
    hasFile: true,
    checkedAt: checked ? new Date(checked) : undefined,
    changedAt: file.pulledAt ? new Date(file.pulledAt) : undefined,
    sources: file.sources ?? [],
    publicStatus: file.sections?.public?.status ?? 'official',
    schoolStatus: file.sections?.school?.status ?? 'estimated',
  };
}
