# Holiday pull implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pull NZ and AU holidays from official pages each quarter and publish a JSON file when the pull is complete.

**Architecture:** `scripts/update-holidays.ts` pulls each country-year, `services/holidayGuard.ts` accepts or skips the list, and `services/holidayLoader.ts` serves the JSON file from the static site. A missing file still uses the formula services.

**Tech Stack:** TypeScript, Vite, Node test runner, tsx, GitHub Actions.

## Global Constraints

- One JSON file per country per year: `data/holidays/{nz|au}-{year}.json`
- Dates in files are `YYYY-MM-DD` and load as local dates
- First NZ file needs at least 20 holidays; first AU file needs at least 40
- A new list under 80 percent of the current count does not write
- A missing current holiday name does not write
- A failed required source does not write that country-year
- Current year and next year are independent
- Equal holiday lists do not commit
- Quarterly cron: `0 9 1 1,4,7,10 *`
- A push does not start the update job
- `npm run verify:au` stays

---

### Task 1: File shape and guard

**Files:**
- Create: `services/holidayFile.ts`
- Create: `services/holidayGuard.ts`
- Test: `tests/holidayFile.test.ts`
- Test: `tests/holidayGuard.test.ts`

**Interfaces:**
- Produces: `HolidayRecord`, `HolidayFile`, `parseLocalDate`, `recordsToHolidays`, `holidaysFromFileOrFallback`, `mergeDescriptions`, `holidayListsEqual`, `evaluateHolidayWrite`, `MIN_HOLIDAYS`, `SHRINK_RATIO`

- [x] **Step 1:** Write failing tests for local dates, fallback, merge, equality, shrink, minimums, missing name, and source failure.
- [x] **Step 2:** Run `npx tsx --test tests/holidayFile.test.ts tests/holidayGuard.test.ts` and confirm failure.
- [x] **Step 3:** Implement the two service files.
- [x] **Step 4:** Re-run the same command and confirm pass.

### Task 2: Website loader

**Files:**
- Create: `services/holidayLoader.ts`
- Modify: `App.tsx` (both holiday lookups)

**Interfaces:**
- Consumes: `holidaysFromFileOrFallback`
- Produces: `loadHolidaysForYear(country: 'nz' | 'au', year: number): Holiday[]`

- [x] **Step 1:** Load `data/holidays/*.json` with `import.meta.glob`.
- [x] **Step 2:** Use the file when `{country}-{year}` exists.
- [x] **Step 3:** Call the NZ or AU formula when the file is absent.
- [x] **Step 4:** Point both `App.tsx` lookups at `loadHolidaysForYear`.

### Task 3: Update job

**Files:**
- Create: `scripts/update-holidays.ts`
- Create: `scripts/pull/auPublic.ts`
- Create: `.github/workflows/update-holidays.yml`
- Delete: `.github/workflows/verify-holidays.yml`
- Modify: `package.json` (`test` script)
- Modify: `README.md`

**Interfaces:**
- Consumes: `evaluateHolidayWrite`, `mergeDescriptions`, `holidayListsEqual`
- Produces: a process exit code 0 or 1, and JSON files only for accepted years

- [x] **Step 1:** Parse Fair Work HTML into `HolidayRecord` rows. Test that parser on a saved fragment.
- [x] **Step 2:** Run the four country-years. A source that returns no dates skips that year.
- [x] **Step 3:** Commit changed JSON on `main` from the workflow. Open one `data-accuracy` issue on a scheduled skip.

### Task 4: Remaining parsers

**Files:**
- Create: `scripts/pull/nzPublic.ts`
- Create: `scripts/pull/nzSchool.ts`
- Create: `scripts/pull/auSchool.ts`
- Create: `scripts/pull/auLocal.ts`
- Test: `tests/fixtures/*.html` and `tests/pull/*.test.ts`

- [ ] **Step 1:** Save one HTML fixture per source.
- [ ] **Step 2:** Parse each fixture into holiday rows with name, date, and region or state.
- [ ] **Step 3:** Wire each parser into `scripts/update-holidays.ts` as a required source.
- [ ] **Step 4:** Run `npm test`. A live pull is manual: `npx tsx scripts/update-holidays.ts`.
