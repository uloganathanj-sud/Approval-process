import { AlertTriangle, CheckCircle2, Clock, ExternalLink, FileText, RotateCcw, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DEPARTMENTS, DEPARTMENT_LABELS, type DepartmentName, type DeptApprovalStatus, type MasterStyleRecord, type OverallStatus } from '../types/plm.ts';
import { formatShortDate } from '../lib/api.ts';

interface MasterStyleTableProps {
  styles: MasterStyleRecord[];
  loading: boolean;
  searchQuery: string;
  statusFilter: OverallStatus | 'ALL';
  deptFilter: DepartmentName | 'ALL';
  seasonFilter: string;
  onlyBreached: boolean;
  onSearchChange: (q: string) => void;
  onStatusFilterChange: (s: OverallStatus | 'ALL') => void;
  onDeptFilterChange: (d: DepartmentName | 'ALL') => void;
  onSeasonFilterChange: (season: string) => void;
  onOnlyBreachedChange: (val: boolean) => void;
  onOpenStyle: (styleId: string) => void;
  onOpenIntake?: () => void;
  canCreateIntake: boolean;
}

const DEPT_SHORT: Record<DepartmentName, string> = {
  Design: 'DSN',
  Quality: 'QA',
  Pattern: 'PAT',
  Merch: 'MER',
  Fabric: 'FAB',
  Trims: 'TRM',
  Packing: 'PCK',
  Anirudh: 'ANI',
  Final: 'FIN',
};

const PAGE = 150;

function renderOverallStatus(status: OverallStatus) {
  switch (status) {
    case 'Ready for Production':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Ready for Production
        </span>
      );
    case 'Pending Approval':
    case 'In Progress':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {status}
        </span>
      );
    case 'Correction Needed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
          <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Correction Needed
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
          <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Not Started
        </span>
      );
  }
}

function getDeptBarColor(status: DeptApprovalStatus, isCurrent: boolean): string {
  if (status === 'Approved') return 'bg-blue-600';
  if (status === 'Correction Needed') return 'bg-red-600';
  if (isCurrent) return 'bg-transparent ring-[1.5px] ring-inset ring-blue-600 step-live';
  return 'bg-slate-200';
}

export function MasterStyleTable({
  styles,
  loading,
  searchQuery,
  statusFilter,
  deptFilter,
  seasonFilter,
  onlyBreached,
  onSearchChange,
  onStatusFilterChange,
  onDeptFilterChange,
  onSeasonFilterChange,
  onOnlyBreachedChange,
  onOpenStyle,
  onOpenIntake,
  canCreateIntake,
}: MasterStyleTableProps) {
  const seasons = Array.from(new Set(styles.map((s) => (s.Season || '').trim()).filter(Boolean))).sort();

  const filtered = styles.filter((s) => {
    if (statusFilter !== 'ALL' && s.Overall_Status !== statusFilter) return false;
    if (deptFilter !== 'ALL') {
      const matchesBottleneck =
        s.Current_Bottleneck === deptFilter || s.Current_Bottleneck === `Designer (Fix ${deptFilter})`;
      if (!matchesBottleneck) return false;
    }
    if (seasonFilter !== 'ALL' && s.Season !== seasonFilter) return false;
    if (onlyBreached && !s.SLA_Breached) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hay = `${s.Style_ID} ${s.Sample_No ?? ''} ${s.Style_Description ?? ''} ${s.Designer_Name ?? ''} ${s.Lot_No} ${s.Assigned_Designer} ${s.Colorways} ${s.Current_Bottleneck}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Long lists (a full year is ~1,500 styles) render in pages to keep the screen fast.
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [statusFilter, deptFilter, seasonFilter, onlyBreached, searchQuery]);

  const hasActiveFilters =
    statusFilter !== 'ALL' || deptFilter !== 'ALL' || seasonFilter !== 'ALL' || onlyBreached || searchQuery.trim() !== '';

  return (
    <section className="bg-panel border border-slate-200 rounded-lg overflow-hidden">
      {/* Header & Filter Bar */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900">Master Style Tracker</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              ({filtered.length} of {styles.length})
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Live multi-department pipeline status, version history, and target release deadlines.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search style, lot, designer..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md w-56 focus:bg-panel focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as OverallStatus | 'ALL')}
            aria-label="Filter by overall status"
            className="text-xs bg-panel border border-slate-200 rounded-md px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          >
            <option value="ALL">All Statuses</option>
            <option value="Not Started">Not Started</option>
            <option value="Pending Approval">Pending Approval</option>
            <option value="Correction Needed">Correction Needed</option>
            <option value="Ready for Production">Ready for Production</option>
          </select>

          <select
            value={deptFilter}
            onChange={(e) => onDeptFilterChange(e.target.value as DepartmentName | 'ALL')}
            aria-label="Filter by department bottleneck"
            className="text-xs bg-panel border border-slate-200 rounded-md px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          >
            <option value="ALL">All Bottlenecks</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                Bottleneck: {d}
              </option>
            ))}
          </select>

          {(seasons.length > 0 || seasonFilter !== 'ALL') && (
          <select
            value={seasonFilter}
            onChange={(e) => onSeasonFilterChange(e.target.value)}
            aria-label="Filter by season"
            className="text-xs bg-panel border border-slate-200 rounded-md px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          >
            <option value="ALL">All Seasons</option>
            {seasons.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          )}

          <button
            type="button"
            onClick={() => onOnlyBreachedChange(!onlyBreached)}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              onlyBreached
                ? 'bg-red-50 border-red-300 text-red-700'
                : 'bg-panel border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
          >
            SLA Breached Only
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onStatusFilterChange('ALL');
                onDeptFilterChange('ALL');
                onSeasonFilterChange('ALL');
                onOnlyBreachedChange(false);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="p-6 space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-14 px-6 text-center">
          <p className="text-sm font-medium text-slate-900">No styles match the current filters.</p>
          <p className="text-xs text-slate-500 mt-1">
            Change the year / month / season, status, or bottleneck filter, or log a new seasonal style intake.
          </p>
          {canCreateIntake && onOpenIntake && (
            <button
              type="button"
              onClick={onOpenIntake}
              className="mt-4 px-4 py-2 text-xs font-medium text-white bg-brand hover:bg-brand-strong shadow-brand rounded-md transition-colors cursor-pointer"
            >
              Create New Style Intake
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">Style ID</th>
                <th className="py-2.5 px-4">Description · Sample · Plan</th>
                <th className="py-2.5 px-4">Target Deadline</th>
                <th className="py-2.5 px-4">Assigned Designer</th>
                <th className="py-2.5 px-4">Ver</th>
                <th className="py-2.5 px-4">Overall Status</th>
                <th className="py-2.5 px-4">Current Bottleneck</th>
                <th className="py-2.5 px-4">{DEPARTMENTS.length}-Step Pipeline</th>
                <th className="py-2.5 px-4 text-right">Workspace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.slice(0, shown).map((style) => (
                <tr
                  key={style.Style_ID}
                  onClick={() => onOpenStyle(style.Style_ID)}
                  className="hover:bg-slate-50/90 transition-colors cursor-pointer group"
                >
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {style.Style_ID}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                    <span className="text-slate-800">{style.Style_Description || style.Lot_No}</span>
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                    <span className="font-mono">{style.Sample_No || style.Season}</span>
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                    <span>{style.Monthly_Plan}</span>
                  </td>
                  <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span className={`font-mono tabular-nums ${style.Is_Overdue ? 'text-red-700 font-semibold' : 'text-slate-700'}`}>
                        {style.Target_Deadline ? formatShortDate(style.Target_Deadline) : '—'}
                      </span>
                      {style.SLA_Breached && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700" title="Overdue or SLA Target Breached">
                          <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                          SLA
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                    {style.Designer_Name || style.Assigned_Designer.split('@')[0] || '—'}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-xs font-medium text-slate-800 whitespace-nowrap">
                    {style.Techpack_Version}
                    {style.Bar ? <span className="text-slate-400"> · {style.Bar}</span> : null}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    {renderOverallStatus(style.Overall_Status)}
                  </td>
                  <td className="py-2.5 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                    {style.Current_Bottleneck}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1" title={DEPARTMENTS.map((d) => DEPARTMENT_LABELS[d]).join(' · ')}>
                      {DEPARTMENTS.map((dept) => {
                        const statusVal = style[`${dept}_Status` as keyof MasterStyleRecord] as DeptApprovalStatus;
                        const isCurrent = style.Current_Bottleneck === dept;
                        return (
                          <div key={dept} className="flex flex-col items-center gap-0.5">
                            <span
                              className={`w-4 h-1.5 rounded-[1px] ${getDeptBarColor(statusVal, isCurrent)}`}
                              title={`${DEPARTMENT_LABELS[dept]}: ${statusVal}`}
                            />
                            <span className="text-[9px] font-mono text-slate-400 leading-none">
                              {DEPT_SHORT[dept]}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 group-hover:text-blue-800">
                      Open
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > shown && (
            <div className="p-3 border-t border-slate-100 text-center">
              <button
                type="button"
                onClick={() => setShown((n) => n + PAGE * 2)}
                className="text-xs font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
              >
                Showing {shown} of {filtered.length} · Show more
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
