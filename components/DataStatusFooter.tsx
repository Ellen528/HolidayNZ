import React from 'react';
import { Country } from '../types';
import { DataStatus } from '../services/holidayLoader';

const UPDATE_WORKFLOW_URL = 'https://github.com/Ellen528/HolidayNZ/actions/workflows/update-holidays.yml';

/** Days after which the last check is shown as stale (the job runs monthly). */
const STALE_DAYS = 45;

const SCHOOL_SOURCE: Record<Country, string> = {
  nz: 'https://www.education.govt.nz/school-terms-and-holidays-dates',
  au: 'https://www.australia.com/en/facts-and-planning/when-to-go/school-holidays.html',
};

function formatWhen(date: Date): string {
  return date.toLocaleString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  });
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

interface Props {
  country: Country;
  year: number;
  status: DataStatus;
}

const DataStatusFooter: React.FC<Props> = ({ country, year, status }) => {
  const label = country === 'nz' ? 'NZ' : 'AU';
  const ageDays = status.checkedAt ? (Date.now() - status.checkedAt.getTime()) / 86_400_000 : Infinity;
  const stale = status.hasFile && ageDays > STALE_DAYS;

  const dot = !status.hasFile ? 'bg-slate-400' : stale ? 'bg-amber-500' : 'bg-emerald-500';

  return (
    <footer className="border-t border-slate-200 bg-white" data-testid="data-status">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-start gap-2">
          <span className={`mt-1 inline-block w-2 h-2 rounded-full flex-shrink-0 ${dot}`} aria-hidden />
          <div className="space-y-0.5">
            {status.hasFile && status.checkedAt ? (
              <p>
                <span className="font-semibold text-slate-700">
                  {label} {year} data last checked: {formatWhen(status.checkedAt)}
                </span>
                {stale && <span className="text-amber-600"> · over {STALE_DAYS} days ago</span>}
                {status.sources.length > 0 && (
                  <>
                    {' '}· Source:{' '}
                    {status.sources.map((src, i) => (
                      <React.Fragment key={src}>
                        {i > 0 && ', '}
                        <a href={src} target="_blank" rel="noopener noreferrer" className="text-indigo-500 hover:underline">
                          {hostOf(src)}
                        </a>
                      </React.Fragment>
                    ))}
                  </>
                )}
                {status.changedAt && <> · Dates last changed: {status.changedAt.toLocaleDateString()}</>}
              </p>
            ) : (
              <p>
                <span className="font-semibold text-slate-700">{label} {year}: estimated from holiday rules</span>
                {' '}— not yet checked against an official source.
              </p>
            )}
            {status.schoolStatus !== 'official' && (
              <p>
                {status.schoolStatus === 'partial'
                  ? 'Some school holiday dates are estimated (marked 🚩).'
                  : 'School holiday dates are estimated.'}{' '}
                <a href={SCHOOL_SOURCE[country]} target="_blank" rel="noopener noreferrer" className="text-indigo-500 hover:underline">
                  Check official term dates →
                </a>
              </p>
            )}
          </div>
        </div>
        <a
          href={UPDATE_WORKFLOW_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-slate-400 hover:text-indigo-500 whitespace-nowrap"
          title="Maintainers: open the workflow and click “Run workflow” to refresh the data now"
        >
          Refresh data (maintainers) ↗
        </a>
      </div>
    </footer>
  );
};

export default DataStatusFooter;
