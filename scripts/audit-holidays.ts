/**
 * List every holiday or school break that does not come from an official page.
 * Usage: npx tsx scripts/audit-holidays.ts [--year 2026,2027]
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HolidayFile } from '../services/holidayFile';
import { formatRedFlags, redFlags } from './pull/audit';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const now = new Date().getFullYear();
const yearArg = process.argv.indexOf('--year');
const years = yearArg > 0 ? process.argv[yearArg + 1].split(',').map(Number) : [now, now + 1];

let total = 0;
for (const year of years) {
  for (const country of ['nz', 'au'] as const) {
    const label = `${country}-${year}`;
    const file = path.join(root, 'data', 'holidays', `${label}.json`);
    if (!existsSync(file)) {
      console.log(`${label}: 🚩 no data file; the whole year comes from rules`);
      total++;
      continue;
    }
    const flags = redFlags(JSON.parse(readFileSync(file, 'utf8')) as HolidayFile);
    total += flags.length;
    console.log(formatRedFlags(label, flags));
  }
}
console.log(`\nTotal red flags: ${total}`);
