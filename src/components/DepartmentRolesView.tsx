import { useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import {
  DEPARTMENT_LABELS,
  FINAL_DEPARTMENT,
  type DepartmentName,
  type DepartmentRoleRecord,
  type WorkspaceUser,
} from '../types/plm.ts';
import { plmApi } from '../lib/api.ts';

interface DepartmentRolesViewProps {
  roles: DepartmentRoleRecord[];
  currentUser: WorkspaceUser;
  onUpdated: (roles: DepartmentRoleRecord[]) => void;
}

export function DepartmentRolesView({ roles, currentUser, onUpdated }: DepartmentRolesViewProps) {
  const [editingDept, setEditingDept] = useState<DepartmentName | null>(null);
  const [headEmail, setHeadEmail] = useState('');
  const [membersText, setMembersText] = useState('');
  const [slaDays, setSlaDays] = useState(2);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canEdit =
    Boolean(currentUser.Is_Admin) ||
    currentUser.Role === 'Planner' ||
    (currentUser.Role === 'Department Head' && currentUser.Department === FINAL_DEPARTMENT);

  const startEdit = (r: DepartmentRoleRecord) => {
    setEditingDept(r.Department_Name);
    setHeadEmail(r.Head_Approver_Email);
    setMembersText(r.Team_Member_Emails.join(', '));
    setSlaDays(r.SLA_Target_Days);
    setError(null);
  };

  const saveEdit = async () => {
    if (!editingDept) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await plmApi.updateDepartmentRole(editingDept, {
        Head_Approver_Email: headEmail.trim(),
        Team_Member_Emails: membersText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        SLA_Target_Days: Number(slaDays),
      });
      onUpdated(updated);
      setEditingDept(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update department role.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Department Roles &amp; Notification Routing</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Exclusive Head Approver authority, team distribution emails, and SLA breach thresholds per department.
          </p>
        </div>
        {!canEdit && (
          <span className="text-xs text-slate-500">
            Editable by admins, Planners or the final approver only
          </span>
        )}
      </div>

      {error && (
        <div className="mx-5 mt-4 p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
          {error}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
              <th className="py-2.5 px-4">Order</th>
              <th className="py-2.5 px-4">Department Name</th>
              <th className="py-2.5 px-4">Head Approver Email (Locked Authority)</th>
              <th className="py-2.5 px-4">Team Member Emails</th>
              <th className="py-2.5 px-4 text-right">SLA Target (Days)</th>
              {canEdit && <th className="py-2.5 px-4 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {roles.map((r, idx) => {
              const isEditing = editingDept === r.Department_Name;
              return (
                <tr key={r.Department_Name} className="hover:bg-slate-50/60">
                  <td className="py-3 px-4 font-mono text-xs text-slate-400">0{idx + 1}</td>
                  <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                    {DEPARTMENT_LABELS[r.Department_Name]}
                  </td>
                  <td className="py-3 px-4">
                    {isEditing ? (
                      <input
                        type="email"
                        value={headEmail}
                        onChange={(e) => setHeadEmail(e.target.value)}
                        className="w-full px-2.5 py-1 text-xs font-mono border border-slate-300 rounded"
                      />
                    ) : (
                      <span className="text-xs font-mono text-slate-800">{r.Head_Approver_Email}</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    {isEditing ? (
                      <input
                        type="text"
                        value={membersText}
                        onChange={(e) => setMembersText(e.target.value)}
                        className="w-full px-2.5 py-1 text-xs font-mono border border-slate-300 rounded"
                      />
                    ) : (
                      <span className="text-xs font-mono text-slate-600">
                        {r.Team_Member_Emails.join(', ') || '—'}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {isEditing ? (
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={slaDays}
                        onChange={(e) => setSlaDays(Number(e.target.value))}
                        className="w-16 px-2 py-1 text-xs font-mono text-right border border-slate-300 rounded"
                      />
                    ) : (
                      <span className="text-xs font-mono tabular-nums text-slate-800">
                        {r.SLA_Target_Days} days
                      </span>
                    )}
                  </td>
                  {canEdit && (
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={saveEdit}
                            className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                            aria-label="Save changes"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingDept(null)}
                            className="p-1.5 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
                            aria-label="Cancel edit"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEdit(r)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          Edit
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
