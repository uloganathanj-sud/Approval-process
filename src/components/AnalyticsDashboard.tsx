import { AlertTriangle, ArrowUpRight, CheckCircle2, Clock, Layers, RotateCcw } from 'lucide-react';
import type {
  DashboardAnalytics,
  DepartmentName,
  OverallStatus,
  TimeframeFilter,
} from '../types/plm.ts';

interface AnalyticsDashboardProps {
  analytics: DashboardAnalytics | null;
  loading: boolean;
  timeframe: TimeframeFilter;
  monthlyPlan: string;
  availableMonths: string[];
  onTimeframeChange: (tf: TimeframeFilter) => void;
  onMonthlyPlanChange: (plan: string) => void;
  onDrillDownStatus: (status: OverallStatus | 'ALL') => void;
  onDrillDownDepartment: (dept: DepartmentName) => void;
  onOpenStyle: (styleId: string) => void;
}

const TIMEFRAME_OPTIONS: { id: TimeframeFilter; label: string }[] = [
  { id: 'all', label: 'All Time' },
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
];

export function AnalyticsDashboard({
  analytics,
  loading,
  timeframe,
  monthlyPlan,
  availableMonths,
  onTimeframeChange,
  onMonthlyPlanChange,
  onDrillDownStatus,
  onDrillDownDepartment,
  onOpenStyle,
}: AnalyticsDashboardProps) {
  if (loading || !analytics) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-80 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  const kpiCards: Array<{
    label: string;
    value: number;
    subtext: string;
    statusFilter: OverallStatus | 'ALL';
    icon: typeof Layers;
    accentText: string;
  }> = [
    {
      label: 'Total Planned Styles',
      value: analytics.totalPlanned,
      subtext: 'Active seasonal intake',
      statusFilter: 'ALL',
      icon: Layers,
      accentText: 'text-slate-900',
    },
    {
      label: 'Ready for Production',
      value: analytics.readyForProduction,
      subtext: '100% 8-stage sign-off',
      statusFilter: 'Ready for Production',
      icon: CheckCircle2,
      accentText: 'text-emerald-700',
    },
    {
      label: 'Pending Approval',
      value: analytics.inProgressOrPending,
      subtext: 'In department review',
      statusFilter: 'Pending Approval',
      icon: Clock,
      accentText: 'text-amber-700',
    },
    {
      label: 'Correction Needed',
      value: analytics.correctionNeeded,
      subtext: 'Re-techpack loop',
      statusFilter: 'Correction Needed',
      icon: RotateCcw,
      accentText: 'text-red-700',
    },
    {
      label: 'Not Started',
      value: analytics.notStarted,
      subtext: 'Awaiting V1 upload',
      statusFilter: 'Not Started',
      icon: AlertTriangle,
      accentText: 'text-slate-600',
    },
  ];

  const maxBottleneck = Math.max(
    1,
    ...analytics.departmentMatrix.map((d) => d.bottleneckCount + d.correctionsRaisedCount)
  );

  return (
    <section className="space-y-6">
      {/* Analytics Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
            Production Readiness &amp; Pipeline Analytics
          </h2>
          <p className="text-sm text-slate-500">
            Click any KPI card or department bottleneck row to drill down into the Master Style Tracker.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg"
            role="group"
            aria-label="Timeframe filter"
          >
            {TIMEFRAME_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onTimeframeChange(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  timeframe === opt.id
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600">
            <span className="font-medium whitespace-nowrap">Monthly Plan</span>
            <select
              value={monthlyPlan}
              onChange={(e) => onMonthlyPlanChange(e.target.value)}
              className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="ALL">All Monthly Plans</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* 5 Pipeline KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onDrillDownStatus(card.statusFilter)}
              className="group text-left bg-white border border-slate-200 hover:border-slate-300 rounded-lg p-4 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-medium text-slate-600 truncate">{card.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${card.accentText}`} aria-hidden="true" />
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className={`text-2xl font-bold font-mono tabular-nums ${card.accentText}`}>
                  {card.value}
                </span>
                <span className="inline-flex items-center gap-0.5 text-xs font-medium text-blue-600 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                  Filter
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-1.5 text-xs text-slate-500">{card.subtext}</div>
            </button>
          );
        })}
      </div>

      {/* Department Bottleneck Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Department Bottleneck &amp; SLA Compliance Matrix
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Sequential approval pipeline load, historical corrections raised, and active SLA breaches across all approval steps.
            </p>
          </div>
          {analytics.slaBreachTotal > 0 ? (
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">{analytics.slaBreachTotal} style{analytics.slaBreachTotal === 1 ? '' : 's'} breaching target SLA or deadline</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>All active queues within SLA</span>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">Department</th>
                <th className="py-2.5 px-4">Head Approver</th>
                <th className="py-2.5 px-4 text-right">SLA Target</th>
                <th className="py-2.5 px-4 text-right">Active Bottleneck</th>
                <th className="py-2.5 px-4 text-right">Total Pending</th>
                <th className="py-2.5 px-4 text-right">Corrections Raised</th>
                <th className="py-2.5 px-4">Pipeline Load</th>
                <th className="py-2.5 px-4">SLA / Overdue Alert</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {analytics.departmentMatrix.map((row) => {
                const loadWidthPct = Math.min(
                  100,
                  Math.round(((row.bottleneckCount + row.correctionsRaisedCount) / maxBottleneck) * 100)
                );
                return (
                  <tr
                    key={row.department}
                    onClick={() => onDrillDownDepartment(row.department)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-mono text-slate-600 whitespace-nowrap">
                      {row.headEmail}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {row.slaTargetDays}d
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {row.bottleneckCount}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                      {row.pendingCount}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.correctionsRaisedCount}
                    </td>
                    <td className="py-2.5 px-4 w-36">
                      <div className="w-full h-2 bg-slate-100 rounded-sm overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            row.slaBreachCount > 0 ? 'bg-red-600' : row.bottleneckCount > 0 ? 'bg-blue-600' : 'bg-slate-300'
                          }`}
                          style={{ width: `${loadWidthPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {row.slaBreachCount > 0 ? (
                        <div className="flex items-center gap-2 text-xs text-red-700 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="tabular-nums">{row.slaBreachCount} overdue</span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <div className="flex items-center gap-1.5">
                            {row.overdueStyles.map((sid) => (
                              <button
                                key={sid}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenStyle(sid);
                                }}
                                className="font-mono underline decoration-red-300 hover:decoration-red-700 cursor-pointer"
                              >
                                {sid}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500">On track</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
