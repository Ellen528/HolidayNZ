/**
 * Pull holiday pages and write data/holidays/{country}-{year}.json when the guard accepts the list.
 *
 * Usage:
 *   npx tsx scripts/update-holidays.ts                     # nz + au, this year and next
 *   npx tsx scripts/update-holidays.ts --country nz --year 2027
 *   npx tsx scripts/update-holidays.ts --dry-run           # pull and report, write nothing
 *
 * Every accepted pull refreshes `checkedAt`, even when the holiday list is unchanged, so the
 * website can show when the data was last confirmed.
 *
 * Exit 0 when every country-year is written, checked, or waiting for next year's dates.
 * Exit 1 when any country-year is skipped.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAustraliaHolidaysForYear } from '../services/australiaHolidayService';
import { evaluateHolidayWrite } from '../services/holidayGuard';
import { CountryCode, HolidayFile, holidayListsEqual } from '../services/holidayFile';
import { getHolidaysForYear } from '../services/holidayService';
import { pullAuPublic } from './pull/auPublic';
import { pullAuSchool } from './pull/auSchool';
import { composeYear } from './pull/compose';
import { pullNzPublic } from './pull/nzPublic';
import { pullNzSchool } from './pull/nzSchool';
import { formatRedFlags, redFlags } from './pull/audit';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data', 'holidays');

interface YearResult {
  label: string;
  status: 'wrote' | 'checked' | 'waiting' | 'skipped';
  detail: string;
  flags?: string;
}

interface Options {
  countries: CountryCode[];
  years: number[];
  dryRun: boolean;
}

function parseArgs(argv: string[]): Options {
  const now = new Date().getFullYear();
  const options: Options = { countries: ['nz', 'au'], years: [now, now + 1], dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = argv[i + 1];
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--country' && value) {
      i++;
      if (value !== 'all') options.countries = value.split(',').map((c) => c.trim().toLowerCase() as CountryCode);
    } else if (arg === '--year' && value) {
      i++;
      if (value !== 'auto') options.years = value.split(',').map((y) => Number(y.trim()));
    }
  }
  for (const c of options.countries) if (c !== 'nz' && c !== 'au') throw new Error(`Unknown country: ${c}`);
  for (const y of options.years) if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new Error(`Bad year: ${y}`);
  return options;
}

function readExisting(country: CountryCode, year: number): HolidayFile | null {
  const filePath = path.join(dataDir, `${country}-${year}.json`);
  if (!existsSync(filePath)) return null;
  return JSON.parse(readFileSync(filePath, 'utf8')) as HolidayFile;
}

async function runYear(country: CountryCode, year: number, dryRun: boolean): Promise<YearResult> {
  const label = `${country}-${year}`;
  const existing = readExisting(country, year);
  try {
    const pulled = country === 'nz' ? await pullNzPublic(year) : await pullAuPublic(year);
    const fallback = country === 'nz' ? getHolidaysForYear(year) : getAustraliaHolidaysForYear(year);
    // School terms: NZ has a parser. A failed page falls back (and shows up as red flags).
    let school: { holidays: HolidayFile['holidays']; sources: string[] } | null = null;
    let schoolNote: string;
    if (country === 'nz') {
      try {
        school = await pullNzSchool(year);
        schoolNote = 'school: official';
      } catch (error) {
        schoolNote = `school: page failed (${error instanceof Error ? error.message : error})`;
      }
    } else {
      const au = await pullAuSchool(year);
      school = au;
      const failed = Object.entries(au.failures);
      schoolNote = failed.length === 0
        ? 'school: official (8 states)'
        : `school: ${8 - failed.length}/8 states official; failed: ${failed.map(([s, why]) => `${s} (${why})`).join(', ')}`;
    }
    const composed = composeYear({
      country,
      pulled: pulled.holidays,
      pulledSources: pulled.sources,
      pulledSchool: school?.holidays,
      schoolSources: school?.sources,
      fallback,
      existing,
    });
    const decision = evaluateHolidayWrite(country, existing?.holidays ?? null, composed.holidays, true);
    if (!decision.write) return { label, status: 'skipped', detail: decision.reason ?? 'skipped' };

    const now = new Date().toISOString();
    const unchanged = existing !== null && holidayListsEqual(existing.holidays, composed.holidays);
    const official = composed.holidays.filter((row) => !row.estimated).length;
    const file: HolidayFile = {
      country,
      year,
      pulledAt: unchanged ? existing!.pulledAt : now,
      checkedAt: now,
      sources: [...pulled.sources, ...(school?.sources ?? [])],
      sections: composed.sections,
      holidays: unchanged ? existing!.holidays : composed.holidays,
    };
    if (!dryRun) {
      mkdirSync(dataDir, { recursive: true });
      writeFileSync(path.join(dataDir, `${label}.json`), `${JSON.stringify(file, null, 2)}\n`);
    }
    const counts = `${composed.holidays.length} rows (${official} official, ${composed.holidays.length - official} estimated); ${schoolNote}`;
    const flags = formatRedFlags(label, redFlags(file));
    return unchanged
      ? { label, status: 'checked', detail: `no date changes; ${counts}`, flags }
      : { label, status: 'wrote', detail: counts, flags };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Next year's dates often appear late in the year. That is not a failure.
    if (year > new Date().getFullYear() && /not published yet/.test(message)) {
      return { label, status: 'waiting', detail: message };
    }
    return { label, status: 'skipped', detail: `source-failed: ${message}` };
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const results: YearResult[] = [];
  for (const year of options.years) {
    for (const country of options.countries) {
      results.push(await runYear(country, year, options.dryRun));
    }
  }

  console.log(`Holiday update${options.dryRun ? ' (dry run, nothing written)' : ''} — ${new Date().toISOString()}`);
  for (const result of results) {
    console.log(`${result.status.padEnd(8)} ${result.label}  ${result.detail}`);
  }
  console.log('\nRed flags (date or scope from rules, not an official page)');
  for (const result of results) if (result.flags) console.log(result.flags);
  if (results.some((result) => result.status === 'skipped')) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
