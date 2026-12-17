import { AlertTriangle, ArrowUpRight, CheckCircle2, Clock, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { DashboardAnalytics, DepartmentName, MasterStyleRecord, OverallStatus } from '../types/plm.ts';
import { MONTH_SHORT } from '../lib/period.ts';
import { LoaderOverlay, LogoLoader } from './LogoLoader.tsx';

interface AnalyticsDashboardProps {
  analytics: DashboardAnalytics | null;
  /** Styles in the chosen period (for waiting time and designer load). */
  styles: MasterStyleRecord[];
  /** First load: nothing to show yet. */
  loading: boolean;
  /** A new period is being fetched: keep the old numbers under the loader. */
  refreshing: boolean;
  /** Styles per month (Jan–Dec) for the chosen year. */
  monthCounts: number[];
  /** Months currently picked (null = none). */
  pickedMonths: number[] | null;
  sparkLabel: string;
  onPickMonth: (month: number) => void;
  onDrillDownStatus: (status: OverallStatus | 'ALL') => void;
  onDrillDownDepartment: (dept: DepartmentName) => void;
  onOpenStyle: (styleId: string) => void;
}

const fmt = (n: number) => n.toLocaleString();
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export function AnalyticsDashboard({
  analytics,
  styles,
  loading,
  refreshing,
  monthCounts,
  pickedMonths,
  sparkLabel,
  onPickMonth,
  onDrillDownStatus,
  onDrillDownDepartment,
  onOpenStyle,
}: AnalyticsDashboardProps) {
  if (loading || !analytics) {
    return (
      <div className="bg-panel border border-slate-200 rounded-xl h-72 grid place-items-center">
        <LogoLoader label="Loading the dashboard…" />
      </div>
    );
  }

  const total = analytics.totalPlanned;
  const readyPct = pct(analytics.readyForProduction, total);
  const ringR = 47;
  const ringC = 2 * Math.PI * ringR;

  const kpis: Array<{
    label: string;
    value: number;
    sub: string;
    status: OverallStatus;
    color: string;
    bar: string;
    icon: typeof Clock;
  }> = [
    {
      label: 'Ready for production',
      value: analytics.readyForProduction,
      sub: `all ${analytics.departmentMatrix.length} steps cleared`,
      status: 'Ready for Production',
      color: 'text-emerald-700',
      bar: 'bg-emerald-600',
      icon: CheckCircle2,
    },
    {
      label: 'In approval',
      value: analytics.inProgressOrPending,
      sub: `${fmt(analytics.slaBreachTotal)} past SLA`,
      status: 'Pending Approval',
      color: 'text-blue-700',
      bar: 'bg-blue-600',
      icon: Clock,
    },
    {
      label: 'Correction needed',
      value: analytics.correctionNeeded,
      sub: 'back with designers',
      status: 'Correction Needed',
      color: 'text-red-700',
      bar: 'bg-red-600',
      icon: RotateCcw,
    },
  ];

  // Status donut
  const mix = [
    { label: 'Ready', value: analytics.readyForProduction, color: 'var(--t-g600)', status: 'Ready for Production' as OverallStatus },
    { label: 'In approval', value: analytics.inProgressOrPending, color: 'var(--t-o600)', status: 'Pending Approval' as OverallStatus },
    { label: 'Correction', value: analytics.correctionNeeded, color: 'var(--t-r600)', status: 'Correction Needed' as OverallStatus },
    { label: 'Not started', value: analytics.notStarted, color: 'var(--t-s400)', status: 'Not Started' as OverallStatus },
  ];
  const donutR = 56;
  const donutC = 2 * Math.PI * donutR;
  let offset = 0;

  const maxHold = Math.max(1, ...analytics.departmentMatrix.map((r) => r.bottleneckCount));
  const maxMonth = Math.max(1, ...monthCounts);

  return (
    <div className="relative space-y-5">
      <LoaderOverlay show={refreshing} label="Filtering…" />

      {/* KPI row */}
      <section className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-4" aria-label="Key numbers">
        <button
          type="button"
          onClick={() => onDrillDownStatus('ALL')}
          className="bg-panel border border-slate-200 rounded-xl p-4 card-edge flex items-center gap-4 text-left hover:border-blue-500 transition-colors cursor-pointer"
        >
          <div className="relative shrink-0" style={{ width: 104, height: 104 }}>
            <svg width="104" height="104" viewBox="0 0 112 112" aria-hidden="true">
              <defs>
                <linearGradient id="ap-ring" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="var(--t-violet)" />
                  <stop offset="100%" stopColor="var(--t-brand)" />
                </linearGradient>
              </defs>
              <circle cx="56" cy="56" r={ringR} fill="none" stroke="var(--t-s200)" strokeWidth="10" />
              <circle
                cx="56"
                cy="56"
                r={ringR}
                fill="none"
                stroke="url(#ap-ring)"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={`${(readyPct / 100) * ringC} ${ringC}`}
                transform="rotate(-90 56 56)"
                style={{ transition: 'stroke-dasharray .6s ease', filter: 'drop-shadow(0 0 6px color-mix(in srgb, var(--t-brand) 45%, transparent))' }}
              />
            </svg>
            <div className="absolute inset-0 grid place-items-center text-center">
              <div>
                <div className="font-display text-xl font-bold text-slate-900 tabular-nums">{readyPct}%</div>
                <div className="text-[9px] font-semibold tracking-widest text-slate-500">READY</div>
              </div>
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total styles</div>
            <div className="font-display text-3xl font-bold text-slate-900 tabular-nums glow-text">{fmt(total)}</div>
            <div className="text-xs text-slate-500">{fmt(analytics.notStarted)} not started yet</div>
          </div>
        </button>

        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <button
              key={k.label}
              type="button"
              onClick={() => onDrillDownStatus(k.status)}
              className="bg-panel border border-slate-200 rounded-xl p-4 card-edge text-left hover:border-blue-500 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{k.label}</span>
                <Icon className={`w-4 h-4 ${k.color}`} aria-hidden="true" />
              </div>
              <div className={`mt-1 font-display text-3xl font-bold tabular-nums ${k.color}`}>{fmt(k.value)}</div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{k.sub}</span>
                <span className="inline-flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity text-blue-700">
                  Open <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-3 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div className={`h-full rounded-full ${k.bar}`} style={{ width: `${pct(k.value, total)}%` }} />
              </div>
            </button>
          );
        })}
      </section>

      <section className="grid grid-cols-1 2xl:grid-cols-[1.6fr_1fr] gap-4">
        {/* 9-step pipeline */}
        <div className="bg-panel border border-slate-200 rounded-xl p-4">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="text-base font-bold text-slate-900">{analytics.departmentMatrix.length}-Step Pipeline</h2>
            <span className="text-[11px] text-slate-500">who is holding what · click a step</span>
          </div>
          <div className="space-y-1">
            {analytics.departmentMatrix.map((row, i) => {
              const hot = row.bottleneckCount === maxHold && maxHold > 5;
              return (
                <div key={row.department}>
                  <button
                    type="button"
                    onClick={() => onDrillDownDepartment(row.department)}
                    className="w-full grid grid-cols-[34px_minmax(0,1.3fr)_minmax(0,1.4fr)_64px_56px] items-center gap-3 px-2 py-2 rounded-lg hover:bg-slate-50 text-left cursor-pointer"
                  >
                    <span
                      className={`grid place-items-center w-8 h-8 rounded-lg font-mono text-xs font-semibold border ${
                        row.bottleneckCount
                          ? 'border-blue-600 text-blue-700 bg-blue-50'
                          : 'border-slate-200 text-slate-500'
                      }`}
                    >
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-slate-900 truncate">{row.label}</span>
                      <span className="block text-[11px] text-slate-500 font-mono truncate">
                        {row.headEmail || 'no head set'} · SLA {row.slaTargetDays}d
                      </span>
                    </span>
                    <span className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <span
                        className={`block h-full rounded-full ${hot ? 'bg-grad-hot' : 'bg-grad'}`}
                        style={{
                          width: `${row.bottleneckCount ? Math.max(3, Math.sqrt(row.bottleneckCount / maxHold) * 100) : 0}%`,
                        }}
                      />
                    </span>
                    <span className="text-right">
                      <span className="block font-mono text-sm font-semibold tabular-nums text-slate-900">
                        {fmt(row.bottleneckCount)}
                      </span>
                      <span className="block text-[9px] tracking-widest text-slate-500">HOLDING</span>
                    </span>
                    <span className="text-right">
                      <span
                        className={`block font-mono text-sm font-semibold tabular-nums ${
                          row.slaBreachCount ? 'text-red-700' : 'text-slate-400'
                        }`}
                      >
                        {fmt(row.slaBreachCount)}
                      </span>
                      <span className="block text-[9px] tracking-widest text-slate-500">SLA</span>
                    </span>
                  </button>
                  {row.overdueStyles.length > 0 && (
                    <div className="pl-[54px] pb-1 flex flex-wrap gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 text-red-700 mt-0.5" aria-hidden="true" />
                      {row.overdueStyles.slice(0, 8).map((sid) => (
                        <button
                          key={sid}
                          type="button"
                          onClick={() => onOpenStyle(sid)}
                          className="px-1.5 py-0.5 rounded border border-red-200 bg-red-50 text-red-700 font-mono text-[10px] hover:border-red-300 cursor-pointer"
                        >
                          {sid}
                        </button>
                      ))}
                      {row.overdueStyles.length > 8 && (
                        <span className="text-[10px] text-slate-500 self-center">+{row.overdueStyles.length - 8} more</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-4">
        <WaitAndLoad styles={styles} />

        {/* Status mix + month sparks */}
        <div className="bg-panel border border-slate-200 rounded-xl p-4 flex flex-col flex-1">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="text-base font-bold text-slate-900">Status Mix</h2>
            <span className="text-[11px] text-slate-500">{fmt(total)} styles</span>
          </div>
          <div className="flex items-center gap-5">
            <svg width="150" height="150" viewBox="0 0 150 150" className="shrink-0" role="img" aria-label="Status mix">
              <circle cx="75" cy="75" r={donutR} fill="none" stroke="var(--t-s100)" strokeWidth="18" />
              {total > 0 &&
                mix.map((m) => {
                  const len = (m.value / total) * donutC;
                  const el = (
                    <circle
                      key={m.label}
                      cx="75"
                      cy="75"
                      r={donutR}
                      fill="none"
                      stroke={m.color}
                      strokeWidth="18"
                      strokeDasharray={`${len} ${donutC - len}`}
                      strokeDashoffset={-offset}
                      transform="rotate(-90 75 75)"
                    />
                  );
                  offset += len;
                  return el;
                })}
              <text x="75" y="72" textAnchor="middle" fontSize="22" fontWeight="700" fill="var(--t-s900)" style={{ fontFamily: 'var(--font-display)' }}>
                {fmt(total)}
              </text>
              <text x="75" y="92" textAnchor="middle" fontSize="9" letterSpacing="2" fill="var(--t-s500)">
                STYLES
              </text>
            </svg>
            <ul className="space-y-2 min-w-0 flex-1">
              {mix.map((m) => (
                <li key={m.label}>
                  <button
                    type="button"
                    onClick={() => onDrillDownStatus(m.status)}
                    className="w-full flex items-center justify-between gap-2 text-xs hover:text-blue-700 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-slate-700">
                      <span className="w-2.5 h-2.5 rounded-sm" style={{ background: m.color }} aria-hidden="true" />
                      {m.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-900">
                      {fmt(m.value)} <span className="text-slate-400">· {pct(m.value, total)}%</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-auto pt-5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Styles per month · {sparkLabel}
            </div>
            <div className="flex items-end gap-1.5 h-20" role="group" aria-label="Styles per month">
              {monthCounts.map((n, m) => {
                const on = pickedMonths?.includes(m) ?? false;
                return (
                  <button
                    key={m}
                    type="button"
                    title={`${MONTH_SHORT[m]}: ${fmt(n)}`}
                    aria-label={`${MONTH_SHORT[m]}: ${fmt(n)} styles`}
                    onClick={() => onPickMonth(m)}
                    className={`flex-1 rounded-t-md transition-colors cursor-pointer ${
                      on ? 'bg-blue-600 shadow-brand' : 'bg-slate-300 hover:bg-blue-500'
                    }`}
                    style={{ height: `${n ? Math.max(6, (n / maxMonth) * 100) : 3}%` }}
                  />
                );
              })}
            </div>
            <div className="flex gap-1.5 mt-1">
              {MONTH_SHORT.map((m, i) => (
                <span key={i} className="flex-1 text-center text-[9px] text-slate-500">
                  {m[0]}
                </span>
              ))}
            </div>
          </div>
        </div>
        </div>
      </section>
    </div>
  );
}

const AGE_BUCKETS: Array<{ label: string; min: number; max: number; color: string }> = [
  { label: '0–2 days', min: 0, max: 2, color: 'var(--t-g600)' },
  { label: '3–7 days', min: 3, max: 7, color: 'var(--t-brand)' },
  { label: '8–15 days', min: 8, max: 15, color: 'var(--t-violet)' },
  { label: '16–30 days', min: 16, max: 30, color: '#f59e0b' },
  { label: 'Over 30 days', min: 31, max: Infinity, color: 'var(--t-r600)' },
];

/** Two simple views the pipeline does not show: how long open styles have waited, and which designers have work to do. */
function WaitAndLoad({ styles }: { styles: MasterStyleRecord[] }) {
  const [tab, setTab] = useState<'age' | 'designers'>('age');
  const open = styles.filter((s) => s.Overall_Status === 'Pending Approval' || s.Overall_Status === 'Correction Needed');
  const ages = AGE_BUCKETS.map((b) => ({
    ...b,
    count: open.filter((s) => {
      const d = s.Days_Since_Update ?? 0;
      return d >= b.min && d <= b.max;
    }).length,
  }));
  const maxAge = Math.max(1, ...ages.map((a) => a.count));

  const byDesigner = new Map<string, { fix: number; review: number }>();
  for (const s of styles) {
    if (s.Overall_Status !== 'Correction Needed' && s.Overall_Status !== 'Not Started' && s.Overall_Status !== 'Pending Approval') continue;
    const name = s.Designer_Name || s.Assigned_Designer.split('@')[0] || 'Not assigned';
    const row = byDesigner.get(name) ?? { fix: 0, review: 0 };
    if (s.Overall_Status === 'Pending Approval') row.review += 1;
    else row.fix += 1;
    byDesigner.set(name, row);
  }
  const designers = Array.from(byDesigner.entries())
    .sort((a, b) => b[1].fix - a[1].fix || b[1].review - a[1].review)
    .slice(0, 7);
  const maxD = Math.max(1, ...designers.map(([, r]) => r.fix + r.review));

  const tabBtn = (id: 'age' | 'designers', label: string) => (
    <button
      type="button"
      aria-pressed={tab === id}
      onClick={() => setTab(id)}
      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
        tab === id ? 'bg-brand text-on-brand' : 'text-slate-600 hover:text-slate-900'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="bg-panel border border-slate-200 rounded-xl p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-slate-900">{tab === 'age' ? 'How long styles wait' : 'Designer to-do'}</h2>
        <div className="inline-flex gap-1 p-0.5 rounded-lg bg-slate-100" role="group" aria-label="Chart">
          {tabBtn('age', 'Waiting time')}
          {tabBtn('designers', 'Designers')}
        </div>
      </div>

      {tab === 'age' ? (
        <>
          <p className="text-xs text-slate-500 mt-1 mb-3">
            {fmt(open.length)} open style{open.length === 1 ? '' : 's'} (in approval or correction), by days since the last action.
          </p>
          <div className="space-y-2.5">
            {ages.map((a) => (
              <div
                key={a.label}
                className="w-full grid grid-cols-[88px_1fr_44px] items-center gap-3 group"
                title={`${a.count} styles waiting ${a.label}`}
              >
                <span className="text-xs text-slate-600">{a.label}</span>
                <span className="h-3 rounded-full bg-slate-100 overflow-hidden">
                  <span
                    className="block h-full rounded-full "
                    style={{ width: `${a.count ? Math.max(3, (a.count / maxAge) * 100) : 0}%`, background: a.color }}
                  />
                </span>
                <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 text-right">{fmt(a.count)}</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-slate-500 mt-1 mb-3">Styles each designer still has: to fix or start, and waiting for approval.</p>
          {designers.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No open styles in this period.</p>
          ) : (
            <div className="space-y-2.5">
              {designers.map(([name, r]) => (
                <div key={name} className="grid grid-cols-[96px_1fr_56px] items-center gap-3" title={`${name}: ${r.fix} to fix or start, ${r.review} in approval`}>
                  <span className="text-xs text-slate-700 truncate">{name}</span>
                  <span className="h-3 rounded-full bg-slate-100 overflow-hidden flex">
                    <span className="h-full bg-red-600" style={{ width: `${(r.fix / maxD) * 100}%` }} />
                    <span className="h-full bg-grad" style={{ width: `${(r.review / maxD) * 100}%` }} />
                  </span>
                  <span className="font-mono text-xs tabular-nums text-right">
                    <span className="text-red-700 font-semibold">{r.fix}</span>
                    <span className="text-slate-400"> / </span>
                    <span className="text-slate-700">{r.review}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-center gap-5 text-xs text-slate-600 mt-3">
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-red-600" aria-hidden="true" />To fix / start</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-grad" aria-hidden="true" />In approval</span>
          </div>
        </>
      )}
    </div>
  );
}
