import { ArrowUpRight, Hourglass } from 'lucide-react';
import type { MasterStyleRecord } from '../types/plm.ts';

interface NotStartedPanelProps {
  /** Not Started styles, oldest first. */
  styles: MasterStyleRecord[];
  /** True for a designer: the list holds only their own styles. */
  mineOnly: boolean;
  onOpenStyle: (styleId: string) => void;
  onShowAll: () => void;
}

const SHOW = 8;

function daysSince(iso: string): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : Math.max(0, Math.floor((Date.now() - t) / 86400000));
}

/** Styles added to the portal whose designer has not submitted techpack V1 yet. */
export function NotStartedPanel({ styles, mineOnly, onOpenStyle, onShowAll }: NotStartedPanelProps) {
  return (
    <section className="bg-panel border border-slate-200 rounded-xl overflow-hidden card-edge" aria-labelledby="not-started-title">
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <span className="grid place-items-center w-8 h-8 rounded-lg bg-amber-50 text-amber-700" aria-hidden="true">
            <Hourglass className="w-4 h-4" />
          </span>
          <div>
            <h2 id="not-started-title" className="text-base font-bold text-slate-900">
              Not started yet <span className="font-mono text-amber-700">({styles.length.toLocaleString()})</span>
            </h2>
            <p className="text-xs text-slate-500">
              {mineOnly
                ? 'Your styles waiting for techpack V1. The approval teams see a style only after you submit it.'
                : 'Added, but the designer has not submitted techpack V1. Approval teams do not see these yet.'}
            </p>
          </div>
        </div>
        {styles.length > SHOW && (
          <button
            type="button"
            onClick={onShowAll}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
          >
            Show all {styles.length.toLocaleString()} <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {styles.length === 0 ? (
        <p className="px-4 py-4 text-xs text-slate-500">
          Every style in this period has been started. New styles show here until the designer submits techpack V1.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {styles.slice(0, SHOW).map((s) => {
            const days = daysSince(s.Created_Date);
            const designer = s.Designer_Name || s.Assigned_Designer.split('@')[0] || 'No designer';
            return (
              <li key={s.Style_ID}>
                <button
                  type="button"
                  onClick={() => onOpenStyle(s.Style_ID)}
                  className="w-full grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,0.9fr)_90px] items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
                >
                  <span className="min-w-0">
                    <span className="block font-mono text-sm font-semibold text-slate-900 truncate">{s.Style_ID}</span>
                    <span className="block text-[11px] text-slate-500 truncate">{s.Style_Description || s.Lot_No}</span>
                  </span>
                  <span className="text-xs text-slate-700 truncate">{designer}</span>
                  <span className="text-xs text-slate-500 truncate">{s.Monthly_Plan}</span>
                  <span className={`text-right font-mono text-xs ${days > 7 ? 'text-red-700 font-semibold' : days > 2 ? 'text-amber-700' : 'text-slate-500'}`}>
                    {days === 0 ? 'added today' : `${days}d waiting`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
