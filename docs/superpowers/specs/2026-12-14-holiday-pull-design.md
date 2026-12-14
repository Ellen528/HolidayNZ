# Holiday pull design

The website keeps formula holidays as a fallback. A quarterly job pulls official pages and writes one JSON file per country per year. A good file replaces the formulas for that year. A bad pull leaves the current file in place.

## Confirmed choices

- The job edits holiday files and pushes them to `main`. The existing deploy workflow publishes the site.
- The pull covers public holidays, school terms, and local show days for New Zealand and Australia.
- A failed required page, or a new list under 80 percent of the current list, skips that country-year.
- One run covers the current year and the next year. A missing next-year page does not block the current year.
- The job runs on 1 January, 1 April, 1 July, and 1 October at 09:00 UTC, and from a manual start.
- Storage is a JSON file. The service formulas stay for a year that has no file.

## Files

| Path | Role |
|---|---|
| `data/holidays/nz-YYYY.json` | New Zealand holidays for one year |
| `data/holidays/au-YYYY.json` | Australian holidays for one year |
| `services/holidayFile.ts` | File shape, date parse, description merge, list compare |
| `services/holidayGuard.ts` | Write or skip decision |
| `services/holidayLoader.ts` | JSON when the file exists, otherwise the formula |
| `scripts/update-holidays.ts` | Pull, guard, write |
| `scripts/pull/` | One parser module per source group |
| `.github/workflows/update-holidays.yml` | Schedule, commit, issue |
| `.github/workflows/verify-holidays.yml` | Removed. `npm run verify:au` stays |

`App.tsx` calls `loadHolidaysForYear` for the calendar year and for the next-holiday search.

## JSON shape

```json
{
  "country": "nz",
  "year": 2026,
  "pulledAt": "2026-04-01T09:00:00.000Z",
  "sources": ["https://www.govt.nz/..."],
  "holidays": [
    {
      "id": "matariki-2026",
      "name": "Matariki",
      "date": "2026-07-10",
      "type": "public",
      "description": "..."
    }
  ]
}
```

Dates are `YYYY-MM-DD`. A school break has `rangeEnd`. A New Zealand regional holiday has `regionIds`. An Australian state holiday has `stateIds`. The loader builds each date with `new Date(year, monthIndex, day)` so the calendar day stays on that date in local time.

A matching holiday name keeps the description already in the file. The match ignores letter case and surrounding spaces. A new name gets one sentence that names the source page.

## Guard

The job writes a file only when every required source for that country and year returns dates.

| Check | Result |
|---|---|
| A required source returns no dates | Skip. Reason `source-failed`. |
| No file yet, and the New Zealand list has fewer than 20 holidays | Skip. Reason `below-minimum`. |
| No file yet, and the Australian list has fewer than 40 holidays | Skip. Reason `below-minimum`. |
| New count is under 80 percent of the current count | Skip. Reason `shrunk`. |
| A current holiday name is absent from the new list | Skip. Reason `missing-name`. |
| The holiday list matches the current file | Leave the file unchanged. This is not a failure. |

The name check ignores letter case. A name that remains on any new row counts as present. The 80 percent check is the check for a large drop of rows that share a name.

An equal list compares name, date, `rangeEnd`, `originalDate`, type, `regionIds`, and `stateIds`. It ignores `id`, `description`, and `pulledAt`.

## Sources

New Zealand, both required:

- Public holidays and anniversary days: https://www.govt.nz/browse/work/public-holidays-and-anniversary-days/public-holidays-and-anniversary-days-in-new-zealand/
- School terms: https://www.education.govt.nz/school/running-a-school/school-operations/school-terms-and-holidays/

Australia public holidays: try https://www.fairwork.gov.au/employment-conditions/public-holidays first. Use https://www.australia.com/en-nz/facts-and-planning/when-to-go/australian-public-holidays.html when Fair Work returns no page. The year fails when both return no page.

Australia school terms, all eight required:

- ACT: https://www.education.act.gov.au/public-school-life/when-to-attend/school-terms-and-holidays
- NSW: https://education.nsw.gov.au/teaching-and-learning/curriculum/school-terms
- NT: https://education.nt.gov.au/schools/school-operations/school-terms
- QLD: https://qed.qld.gov.au/about-us/calendar
- SA: https://www.education.sa.gov.au/students-and-families/learning-options/term-dates
- TAS: https://www.education.tas.gov.au/parents-carers/school-terms-dates/
- VIC: https://www.education.vic.gov.au/about/department/Pages/dateschoolterm.aspx
- WA: https://www.education.wa.edu.au/school-term-dates

Australia local holidays, all required:

- NT show days: https://nt.gov.au/employ/rights-at-work/leave/public-holidays
- TAS show days: https://worksafe.tas.gov.au/topics/laws-and-regulations/public-holidays
- NSW bank holiday: https://www.nsw.gov.au/about-nsw/public-holidays
- Royal Adelaide Show: https://www.theshow.com.au
- AFL Grand Final Friday: https://www.afl.com.au

## Failure behaviour

Each country-year is independent. A skip leaves that JSON file unchanged. The job writes the reason in the GitHub Actions summary. On a scheduled run, one open `data-accuracy` issue blocks a second issue. A manual run does not open an issue.

The job commits only changed files under `data/holidays/` to `main`. A push does not start the update job. A skipped file makes the job exit 1. A clean run exits 0.

## Tests

Tests use saved HTML. A unit test does not call a live site. The guard tests cover the 80 percent rule, both minimums, a missing name, and a failed source. The file tests cover local dates, the formula fallback, description merge, and an equal list. `npm test` runs those tests. The quarterly job is the only run that downloads live pages.

## Revision (2026-12-14, later)

Changes made after a live check of the sources:

- **Schedule** is monthly (`0 9 1 * *`). The manual run takes `country`, `year` and `dry_run` inputs.
- **NZ source** is employment.govt.nz (MBIE). govt.nz sits behind a bot wall. MBIE tables carry no year label, so the year comes from matching weekdays (80 percent must match: the 2027 table has a typo).
- **AU fallback** to australia.com is built and used when Fair Work returns nothing.
- **School terms and pages without a parser** do not skip the year. School breaks come from the existing file, otherwise from the formulas. AU state days missing from the page come from the formulas. Those rows carry `estimated: true` and the site labels them. `sections` in the file records which parts are `official` and which are `estimated`.
- **`checkedAt`** is written on every accepted pull. `pulledAt` changes only when a date changes. The site footer shows both.
- **Next year not published** gives status `waiting`, not a failure.
- **Deploy**: the update workflow calls `deploy.yml` after a commit. A push with `GITHUB_TOKEN` does not trigger other workflows.
