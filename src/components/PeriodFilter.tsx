import { CalendarRange, X } from 'lucide-react';
import {
  MONTH_SHORT,
  SEASONS,
  describePeriod,
  isFiltered,
  monthCounts,
  type PeriodState,
} from '../lib/period.ts';

interface PeriodFilterProps {
  period: PeriodState;
  years: string[];
  /** Monthly_Plan of every style (used for the counts on the buttons). */
  plans: string[];
  /** Styles in the current selection. */
  shownCount: number;
  onChange: (next: PeriodState) => void;
}

const segBase = 'px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap';
const segOn = 'bg-brand text-on-brand shadow-brand';
const segOff = 'text-slate-600 hover:text-slate-900 hover:bg-slate-100';

export function PeriodFilter({ period, years, plans, shownCount, onChange }: PeriodFilterProps) {
  const counts = monthCounts(plans, period.year);
  const maxCount = Math.max(1, ...counts);
  const set = (patch: Partial<PeriodState>) => onChange({ ...period, ...patch });

  const monthButton = (m: number, compact = false) => {
    const n = counts[m];
    const on = period.month === m;
    return (
      <button
        key={m}
        type="button"
        aria-pressed={on}
        onClick={() => set({ month: on ? null : m })}
        className={`relative overflow-hidden rounded-lg border text-left transition-all cursor-pointer ${
          compact ? 'px-3 py-1.5 min-w-[74px]' : 'px-2.5 py-2'
        } ${
          on
            ? 'border-blue-600 bg-blue-50 text-blue-700 shadow-brand'
            : n
              ? 'border-slate-200 bg-panel text-slate-800 hover:border-blue-500'
              : 'border-slate-200 bg-panel text-slate-400'
        }`}
      >
        <span className="block text-xs font-bold font-display">{MONTH_SHORT[m]}</span>
        <span className="block font-mono text-[10px] tabular-nums text-slate-500">{n ? n.toLocaleString() : '—'}</span>
        <span
          aria-hidden="true"
          className="absolute left-0 bottom-0 h-[3px] bg-blue-600/70"
          style={{ width: `${n ? Math.max(6, (n / maxCount) * 100) : 0}%` }}
        />
      </button>
    );
  };

  return (
    <section aria-label="Filter by period" className="bg-panel border border-slate-200 rounded-xl p-4 card-edge space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <CalendarRange className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
          Year
        </span>
        <div className="inline-flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100" role="group" aria-label="Year">
          {[...years, 'ALL'].map((y) => (
            <button
              key={y}
              type="button"
              aria-pressed={period.year === y}
              onClick={() => set({ year: y })}
              className={`${segBase} ${period.year === y ? segOn : segOff}`}
            >
              {y === 'ALL' ? 'All years' : y}
            </button>
          ))}
        </div>

        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">View by</span>
        <div className="inline-flex gap-1 p-1 rounded-lg bg-slate-100" role="group" aria-label="View by">
          {(['months', 'seasons'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={period.view === v}
              onClick={() => set({ view: v, month: null, season: null })}
              className={`${segBase} ${period.view === v ? segOn : segOff}`}
            >
              {v === 'months' ? 'Months' : 'Seasons'}
            </button>
          ))}
        </div>

        {(period.month !== null || period.season !== null) && (
          <button
            type="button"
            onClick={() => set({ month: null, season: null })}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            Clear month / season
          </button>
        )}
      </div>

      {period.view === 'months' ? (
        <div className="grid grid-cols-4 sm:grid-cols-6 xl:grid-cols-12 gap-2" role="group" aria-label="Month">
          {MONTH_SHORT.map((_, m) => monthButton(m))}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2" role="group" aria-label="Season">
            {SEASONS.map((s, i) => {
              const n = s.months.reduce((sum, m) => sum + counts[m], 0);
              const on = period.season === i;
              return (
                <button
                  key={s.name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ season: on ? null : i, month: null })}
                  className={`text-left rounded-xl border px-4 py-3 transition-all cursor-pointer ${
                    on
                      ? 'border-blue-600 bg-blue-50 shadow-brand'
                      : 'border-slate-200 bg-panel hover:border-blue-500'
                  }`}
                >
                  <span className={`block text-sm font-bold font-display ${on ? 'text-blue-700' : 'text-slate-900'}`}>
                    {s.name}
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    {s.months.map((m) => MONTH_SHORT[m]).join(' · ')}
                  </span>
                  <span className="block mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                    {n.toLocaleString()}
                    <span className="ml-1 text-[10px] font-sans font-medium text-slate-500">styles</span>
                  </span>
                </button>
              );
            })}
          </div>
          {period.season !== null && (
            <div className="flex flex-wrap items-center gap-2 pt-1" role="group" aria-label="Month in season">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mr-1">
                {SEASONS[period.season].name} months
              </span>
              <button
                type="button"
                aria-pressed={period.month === null}
                onClick={() => set({ month: null })}
                className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                  period.month === null
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-panel text-slate-700 hover:border-blue-500'
                }`}
              >
                All {SEASONS[period.season].months.length}
              </button>
              {SEASONS[period.season].months.map((m) => monthButton(m, true))}
            </div>
          )}
        </div>
      )}

      <p className="text-xs text-slate-500">
        Showing <strong className="text-slate-900">{shownCount.toLocaleString()}</strong> style
        {shownCount === 1 ? '' : 's'} · <span className="text-blue-700 font-medium">{describePeriod(period)}</span>
        {!isFiltered(period) && ' · pick a year, month or season to narrow down'}
      </p>
    </section>
  );
}
