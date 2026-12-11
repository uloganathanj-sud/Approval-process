import { useState } from 'react';
import { Search } from 'lucide-react';
import type { AuditHistoryEntry } from '../types/plm.ts';
import { formatShortDateTime } from '../lib/api.ts';

interface AuditLogViewProps {
  logs: AuditHistoryEntry[];
  loading: boolean;
  onOpenStyle: (styleId: string) => void;
}

export function AuditLogView({ logs, loading, onOpenStyle }: AuditLogViewProps) {
  const [query, setQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');

  const actions = Array.from(new Set(logs.map((l) => l.Action_Taken))).sort();

  const filtered = logs.filter((l) => {
    if (actionFilter !== 'ALL' && l.Action_Taken !== actionFilter) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      const hay = `${l.Style_ID} ${l.Lot_No} ${l.Department} ${l.Action_Taken} ${l.Remarks} ${l.Updated_By}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Immutable Audit History Log</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Append-only chronological record of every intake, Techpack upload, approval, and correction across all styles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search style, user, remarks..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md w-56 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            aria-label="Filter by audit action"
            className="text-xs bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-slate-700"
          >
            <option value="ALL">All Actions</option>
            {actions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="p-6 space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-9 bg-slate-100 rounded animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">Log ID</th>
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-4">Style ID</th>
                <th className="py-2.5 px-4">Department</th>
                <th className="py-2.5 px-4">Action Taken</th>
                <th className="py-2.5 px-4">Ver</th>
                <th className="py-2.5 px-4">Remarks</th>
                <th className="py-2.5 px-4">Updated By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.map((entry) => (
                <tr
                  key={entry.Log_ID}
                  onClick={() => onOpenStyle(entry.Style_ID)}
                  className="hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-400">#{entry.Log_ID.slice(-6)}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {formatShortDateTime(entry.Timestamp)}
                  </td>
                  <td className="py-2.5 px-4 font-mono font-semibold text-blue-700 whitespace-nowrap">
                    {entry.Style_ID}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-800 whitespace-nowrap">{entry.Department}</td>
                  <td
                    className={`py-2.5 px-4 font-semibold whitespace-nowrap ${
                      entry.Action_Taken === 'Correction Needed'
                        ? 'text-red-700'
                        : entry.Action_Taken === 'Approved'
                          ? 'text-emerald-700'
                          : 'text-slate-800'
                    }`}
                  >
                    {entry.Action_Taken}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-700">{entry.Techpack_Version}</td>
                  <td className="py-2.5 px-4 text-slate-700 max-w-md">{entry.Remarks}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">{entry.Updated_By}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
