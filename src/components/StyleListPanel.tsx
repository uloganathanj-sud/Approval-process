import { ArrowUpRight, Hourglass, RotateCcw } from 'lucide-react';
import type { MasterStyleRecord } from '../types/plm.ts';

type Kind = 'not-started' | 'correction';

interface StyleListPanelProps {
  kind: Kind;
  /** Oldest first. */
  styles: MasterStyleRecord[];
  /** True for a designer: the list holds only their own styles. */
  mineOnly: boolean;
  onOpenStyle: (styleId: string) => void;
  onShowAll: () => void;
}

const SHOW = 6;

function daysSince(iso: string): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : Math.max(0, Math.floor((Date.now() - t) / 86400000));
}

const TEXT: Record<Kind, { title: string; mine: string; all: string; empty: string }> = {
  'not-started': {
    title: 'Not started yet',
    mine: 'Your styles waiting for techpack V1. Approval teams see a style only after you submit it.',
    all: 'Added, but techpack V1 not submitted. Approval teams do not see these yet.',
    empty: 'Every style in this period has been started.',
  },
  correction: {
    title: 'Correction needed',
    mine: 'Sent back to you. Fix and re-submit the techpack.',
    all: 'Sent back to the designer by a department.',
    empty: 'No style is waiting for a correction.',
  },
};

/** Who sent it back: "Designer (Fix Quality)" → "Quality". */
function rejectedBy(s: MasterStyleRecord): string {
  const m = String(s.Current_Bottleneck || '').match(/\(Fix (.+)\)/);
  return m ? m[1] : '';
}

/** A compact list for the overview's right rail: Not Started styles, or styles sent back for correction. */
export function StyleListPanel({ kind, styles, mineOnly, onOpenStyle, onShowAll }: StyleListPanelProps) {
  const text = TEXT[kind];
  const isFix = kind === 'correction';
  const titleId = isFix ? 'correction-title' : 'not-started-title';
  const Icon = isFix ? RotateCcw : Hourglass;
  const tone = isFix ? 'text-red-700' : 'text-amber-700';
  return (
    <section className="bg-panel border border-slate-200 rounded-xl overflow-hidden card-edge" aria-labelledby={titleId}>
      <div className="px-4 py-3 border-b border-slate-200">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`grid place-items-center w-7 h-7 rounded-lg shrink-0 ${isFix ? 'bg-red-50' : 'bg-amber-50'} ${tone}`} aria-hidden="true">
              <Icon className="w-3.5 h-3.5" />
            </span>
            <h2 id={titleId} className="text-sm font-bold text-slate-900 truncate">
              {text.title} <span className={`font-mono ${tone}`}>({styles.length.toLocaleString()})</span>
            </h2>
          </div>
          {styles.length > 0 && (
            <button
              type="button"
              onClick={onShowAll}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-700 hover:text-blue-900 cursor-pointer shrink-0"
            >
              {styles.length > SHOW ? 'Show all' : 'Open list'} <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        <p className="text-[11px] text-slate-500 mt-1">{mineOnly ? text.mine : text.all}</p>
      </div>

      {styles.length === 0 ? (
        <p className="px-4 py-3 text-xs text-slate-500">{text.empty}</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {styles.slice(0, SHOW).map((s) => {
            const days = daysSince(isFix ? s.Last_Updated : s.Created_Date);
            const designer = s.Designer_Name || s.Assigned_Designer.split('@')[0] || 'No designer';
            const by = isFix ? rejectedBy(s) : '';
            return (
              <li key={s.Style_ID}>
                <button
                  type="button"
                  onClick={() => onOpenStyle(s.Style_ID)}
                  className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-slate-50 cursor-pointer"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-sm font-semibold text-slate-900 truncate">{s.Style_ID}</span>
                    <span className="block text-[11px] text-slate-500 truncate">
                      {designer}
                      {by ? ` · by ${by}` : s.Monthly_Plan ? ` · ${s.Monthly_Plan}` : ''}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 font-mono text-[11px] ${days > 7 ? 'text-red-700 font-semibold' : days > 2 ? 'text-amber-700' : 'text-slate-500'}`}
                  >
                    {days === 0 ? 'today' : `${days}d`}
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
