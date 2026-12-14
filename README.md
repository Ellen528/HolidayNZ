# HolidayViz — NZ & AU Public Holiday Calendar

An interactive calendar for New Zealand and Australian public holidays and school terms. Switch between countries, filter by region or state, and see upcoming holidays at a glance.

**Live app:** https://ellen528.github.io/HolidayNZ/

---

## Features

- **NZ & AU** — toggle between countries with region/state selectors
- **All-states default view** — all Australian state holidays are visible without selecting a state; the state selector focuses on school term dates
- **Holiday detail panel** — statutory date, observed date, description, and region/state chips
- **Next public holiday countdown** — updates dynamically based on your selected country/state
- **SVG maps** — click a NZ region or AU state to filter school holidays

---

## Run locally

**Prerequisites:** Node.js 18+

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build → dist/
npm run preview    # preview the production build
```

---

## How the calendar data works

The page reads `data/holidays/{country}-{year}.json` when that file exists. A year with no file uses the formula services and the footer says "estimated from holiday rules". The page itself never calls a holiday website.

The **Update holiday data** workflow runs on the 1st of every month (09:00 UTC) and on demand. For each country and year (this year and next) it:

1. Pulls the official pages: [employment.govt.nz](https://www.employment.govt.nz/leave-and-holidays/public-holidays/public-holidays-and-anniversary-dates) for NZ public and anniversary days; [education.govt.nz](https://www.education.govt.nz/school-terms-and-holidays-dates) for NZ school holidays; [fairwork.gov.au](https://www.fairwork.gov.au/employment-conditions/public-holidays), with [australia.com](https://www.australia.com/en-nz/facts-and-planning/when-to-go/australian-public-holidays.html) as fallback, for AU public holidays.
2. Pulls AU school terms from each state's education page (see below). Fills gaps from the formulas and **red-flags** them (🚩). AU state days the page does not list (NSW Bank Holiday, AFL Grand Final Friday, Royal Adelaide Show, part-day holidays) and state lists the page does not give (australia.com's Easter Saturday) come from the formulas. If the NZ school page fails, official rows already in the file are kept; only without them do the formulas fill in.
3. Runs the guard. A failed page, a list under 80 percent of the current list, or a missing known holiday name leaves the file unchanged.
4. Writes `checkedAt` on every accepted pull, even when no date changed. `pulledAt` changes only when a date changes.
5. Commits the changed files to `main` and **deploys the site in the same run**. A push made by the workflow token does not start `deploy.yml` by itself.

The website footer shows the last-checked time, the source, and whether school dates are estimated. The dot turns amber when the last check is more than 45 days old.

### Run an update manually

| Where | How |
|---|---|
| GitHub (easiest) | [Actions → Update holiday data → Run workflow](https://github.com/Ellen528/HolidayNZ/actions/workflows/update-holidays.yml). Choose a country, a year (`auto`, `2027` or `2026,2027`) and optionally a dry run. The site's footer link "Refresh data (maintainers)" opens this page. |
| Terminal, on GitHub | `npm run update:remote` (needs the `gh` CLI) |
| Terminal, local | `npm run update:holidays`, `npm run update:holidays:dry`, or `npx tsx scripts/update-holidays.ts --country au --year 2027` |

Each run reports one line per country-year:

| Status | Meaning |
|---|---|
| `wrote` | Dates changed; file updated |
| `checked` | No date changed; `checkedAt` refreshed |
| `waiting` | Next year not published yet (not a failure) |
| `skipped` | Source or guard failed; file unchanged. The job fails, and a scheduled run opens one `data-accuracy` issue |

### Red flags

A row is a red flag when its date (`estimated`) or its state list (`statesEstimated`) comes from the app's rules instead of an official page. The calendar shows 🚩 on the pill and the detail panel explains why. Every update run ends with a red-flag list, which also appears in the Actions summary. Print it any time with:

```bash
npm run audit:holidays
```

At the latest run (14 Dec 2026), NZ 2026 and NZ 2027 had no red flags. AU had 41: school terms for NT (2026, 2027), QLD (2026) and ACT (2027), plus NSW Bank Holiday, Royal Adelaide Show, AFL Grand Final Friday, part-day Christmas Eve/New Year's Eve, the 2026 TAS and NT show days, Melbourne Cup Day (TAS), and the state lists for Easter Saturday, Easter Sunday and Boxing Day 2027.

Run the unit tests with `npm test`.

| What | File | How |
|---|---|---|
| Data files | `data/holidays/*.json` | Written by `scripts/update-holidays.ts` |
| Parsers | `scripts/pull/nzPublic.ts`, `scripts/pull/nzSchool.ts`, `scripts/pull/auPublic.ts`, `scripts/pull/auSchool.ts` | One per source (AU school: one parser for all 8 states) |
| Red-flag audit | `scripts/pull/audit.ts`, `scripts/audit-holidays.ts` | Lists rows from rules |
| Merge rules | `scripts/pull/compose.ts` | Pulled rows + estimated school and state rows |
| NZ fallback | `services/holidayService.ts` | Algorithmic rules (Easter, mondayisation, regional anniversaries) |
| AU fallback | `services/australiaHolidayService.ts` | Algorithmic rules per state + exact 2026 dates |

## Data sources

### New Zealand

| Data | Source |
|---|---|
| Public holidays | [employment.govt.nz — Public holidays and anniversary dates](https://www.employment.govt.nz/leave-and-holidays/public-holidays/public-holidays-and-anniversary-dates) (MBIE). govt.nz blocks automated requests. |
| School terms | [education.govt.nz — School terms and holiday dates](https://www.education.govt.nz/school-terms-and-holidays-dates) (pulled automatically; lists this year and the next two) |

### Australia — public holidays

The app's holiday rules were authored and verified against these sources:

| Role | Source | Notes |
|---|---|---|
| **Authoritative** | [fairwork.gov.au — Public holidays](https://www.fairwork.gov.au/employment-conditions/public-holidays) | Fair Work Ombudsman; legal basis under the Fair Work Act 2009. Lists every state's holidays with substitution rules. |
| **Cross-check** | [australia.com — Australian public holidays](https://www.australia.com/en-nz/facts-and-planning/when-to-go/australian-public-holidays.html) | Tourism Australia (federal government body); covers current and next year. |

### Australia — school terms (official state sources)

Each page is pulled automatically (`scripts/pull/auSchool.ts`). Breaks run from the day after a term ends to the day before the next term starts; summer runs to 31 December.

| State | URL | Status (14 Dec 2026) |
|---|---|---|
| ACT | https://www.act.gov.au/living-in-the-act/public-holidays-school-terms-and-daylight-saving, then the [ACT open-data feed](https://www.data.act.gov.au/resource/4kcq-44ad.json) | Page blocks scripts (403). Open data covers 2026; its 2027 list lacks "Term 1 Ends", so ACT 2027 is 🚩 |
| NSW | https://education.nsw.gov.au/schooling/calendars/{year} | ✅ |
| NT  | https://nt.gov.au/learning/primary-and-secondary-students/school-term-dates-in-nt | Blocks scripts (403): 🚩 |
| QLD | https://education.qld.gov.au/about-us/calendar/term-dates and /future-dates | ✅ 2027+; 2026 no longer published: 🚩 |
| SA  | https://www.education.sa.gov.au/parents-and-families/term-dates-south-australian-state-schools | ✅ |
| TAS | https://www.decyp.tas.gov.au/learning/term-dates/ | ✅ |
| VIC | https://www.vic.gov.au/school-term-dates-and-holidays-victoria | ✅ |
| WA  | https://www.education.wa.edu.au/future-term-dates | ✅ |

A failed state falls back on its own: official rows from an earlier run first, the rules last (🚩). The file's `sections.school.status` is `partial` when some states are from rules.

---|---|
| ACT | https://www.education.act.gov.au/public-school-life/when-to-attend/school-terms-and-holidays |
| NSW | https://education.nsw.gov.au/teaching-and-learning/curriculum/school-terms |
| NT  | https://education.nt.gov.au/schools/school-operations/school-terms |
| QLD | https://qed.qld.gov.au/about-us/calendar |
| SA  | https://www.education.sa.gov.au/students-and-families/learning-options/term-dates |
| TAS | https://www.education.tas.gov.au/parents-carers/school-terms-dates/ |
| VIC | https://www.education.vic.gov.au/about/department/Pages/dateschoolterm.aspx |
| WA  | https://www.education.wa.edu.au/school-term-dates |

---

## Automated holiday verification

`npm run verify:au` compares the app's computed AU public holidays against an external source and flags any drift. It is a local tool; the scheduled job is the update workflow above.

### Source priority

The verification script tries sources in order and uses the first one that succeeds:

| Priority | Source | When used | Coverage |
|---|---|---|---|
| 1 | **fairwork.gov.au** | Always attempted first (with browser User-Agent) | 33 entries — most comprehensive |
| 2 | **australia.com** | Automatic fallback if fairwork times out | 24 entries — covers all standard public holidays |
| 3 | `AU_HOLIDAYS_CSV_URL` env var | Manual override (any CSV in data.gov.au format) | Custom |

> **Why two sources?** fairwork.gov.au is the authoritative source but its CDN blocks known cloud provider IP ranges (Azure, AWS), causing timeouts in GitHub Actions. australia.com allows automated access from any IP and is used as the automatic fallback. Running the script **locally** will always use fairwork (the better source); CI falls back to australia.com.

The output header always tells you which source was actually used:
```
Comparison source    : fairwork.gov.au (Fair Work Ombudsman)
  — or —
Comparison source    : australia.com (Tourism Australia) [fairwork.gov.au was unreachable]
```

### What the script checks

1. Fetches the comparison source for the requested year
2. Compares against `getAustraliaHolidaysForYear()` output (school holidays excluded)
3. Reports:
   - ✅ **Matched** — holiday in both sources (state-level notes shown where they differ)
   - ❌ **Missing from app** — comparison source has it, app does not → update the service file
   - ⚠️ **App-only** — app has it, comparison source does not → may be a sub-state holiday not listed by that source
   - 🔍 **Manual check** — city/show-day holidays whose dates are set annually by local bodies (AFL Grand Final, NT show days, TAS show days, etc.)
4. Exits with code `1` if mismatches are found

### Run manually

```bash
npm run verify:au           # current year
npm run verify:au 2026      # specific year
```

Override the comparison source with any CSV in data.gov.au format:
```bash
AU_HOLIDAYS_CSV_URL=https://... npm run verify:au 2026
```

### Manually verify school terms

The verification script prints the official education department URL for each state. School term dates are hardcoded for 2026 and should be updated each year from those sources. Sub-state and city-specific holidays (show days, AFL Grand Final Friday, etc.) also require annual manual verification — the script lists their reference URLs in its output.

### Workflow file

`.github/workflows/update-holidays.yml` pulls holiday pages, commits changed data files, and deploys the site. See "How the calendar data works" above. `npm run verify:au` remains a local comparison.

---

## Deployment

Deployed to GitHub Pages via `.github/workflows/deploy.yml` on every push to `main`, at the end of each update run that commits data, and from a manual run. The workflow runs `npm ci → npm run build → uploads dist/`. No manual steps required.

---

## Adding a new year

1. Update hardcoded school term dates in `services/australiaHolidayService.ts` (the `AU_SCHOOL_2026` block) and `NZ_SCHOOL_BREAKS` in `services/holidayService.ts` (NZ school breaks: from the day after a term ends to the day before the next starts; summer starts the Saturday after Term 4's "no later than" Friday) using the official state education department URLs above
2. Check event-specific holidays (AFL Grand Final Friday, NT Show Days, TAS show days) against their annual sources — the verification script lists them
3. Run `npm run verify:au <year>` locally and resolve any ❌ mismatches
4. Run `npm run build` and push
