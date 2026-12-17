import { useState, type FormEvent } from 'react';
import { Pencil, UserPlus, X } from 'lucide-react';
import { DEPARTMENTS, type DepartmentName, type UserRole, type WorkspaceUser } from '../types/plm.ts';
import { plmApi } from '../lib/api.ts';

const ROLES: UserRole[] = ['Planner', 'Designer', 'Department Head', 'Team Member'];

const ROLE_HELP: Record<UserRole, string> = {
  Planner: 'Adds styles and edits SLA routing',
  Designer: 'Adds their own styles, picks colors and submits techpacks',
  'Department Head': 'Approves or requests corrections for their department',
  'Team Member': 'View-only, can comment and @mention',
};

interface UsersAdminViewProps {
  users: WorkspaceUser[];
  currentUser: WorkspaceUser;
  allowedDomains: string[];
  onUpdated: (users: WorkspaceUser[]) => void;
}

const EMPTY: WorkspaceUser = { Email: '', Name: '', Role: 'Team Member', Department: null, Title: '', Is_Admin: false, Active: true };

export function UsersAdminView({ users, currentUser, allowedDomains, onUpdated }: UsersAdminViewProps) {
  const [editing, setEditing] = useState<WorkspaceUser | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!currentUser.Is_Admin) {
    return (
      <div className="bg-panel border border-slate-200 rounded-lg p-6 text-sm text-slate-600">
        Only admins can manage users.
      </div>
    );
  }

  const open = (u: WorkspaceUser | null) => {
    setEditing(u ? { ...u } : { ...EMPTY });
    setIsNew(!u);
    setError(null);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      const res = await plmApi.saveUser({
        ...editing,
        Department: editing.Role === 'Planner' ? null : editing.Department,
      });
      onUpdated(res.users);
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save user.');
    } finally {
      setSaving(false);
    }
  };

  const set = <K extends keyof WorkspaceUser>(k: K, v: WorkspaceUser[K]) => setEditing((prev) => (prev ? { ...prev, [k]: v } : prev));

  return (
    <div className="space-y-4">
      <div className="bg-panel border border-slate-200 rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Users &amp; roles</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Who can use the portal and what they can do. Department approvers are set here (role "Department Head") and in Dept Routing.
          </p>
        </div>
        <button
          type="button"
          onClick={() => open(null)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-on-brand bg-brand hover:bg-brand-strong shadow-brand rounded-lg cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
          Add user
        </button>
      </div>

      {editing && (
        <form onSubmit={save} className="bg-panel border border-blue-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">{isNew ? 'Add user' : `Edit ${editing.Name}`}</h3>
            <button type="button" onClick={() => setEditing(null)} className="p-1 text-slate-500 hover:text-slate-900" aria-label="Cancel">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Company email</span>
              <input
                required
                type="email"
                disabled={!isNew}
                value={editing.Email}
                onChange={(e) => set('Email', e.target.value)}
                placeholder={`name@${allowedDomains[0] ?? 'company.com'}`}
                className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 disabled:bg-slate-50"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Name</span>
              <input required value={editing.Name} onChange={(e) => set('Name', e.target.value)} className="w-full border border-slate-200 rounded-md px-2.5 py-1.5" />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Role</span>
              <select value={editing.Role} onChange={(e) => set('Role', e.target.value as UserRole)} className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 bg-panel">
                {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <span className="block text-[11px] text-slate-500">{ROLE_HELP[editing.Role]}</span>
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Department {editing.Role === 'Department Head' ? '(required)' : '(optional)'}</span>
              <select
                value={editing.Department ?? ''}
                disabled={editing.Role === 'Planner'}
                onChange={(e) => set('Department', (e.target.value || null) as DepartmentName | null)}
                className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 bg-panel disabled:bg-slate-50"
              >
                <option value="">—</option>
                {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <label className="space-y-1 md:col-span-2">
              <span className="font-medium text-slate-700">Job title (optional)</span>
              <input value={editing.Title} onChange={(e) => set('Title', e.target.value)} className="w-full border border-slate-200 rounded-md px-2.5 py-1.5" />
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={Boolean(editing.Is_Admin)} onChange={(e) => set('Is_Admin', e.target.checked)} />
              <span>Admin (can manage users and routing)</span>
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={editing.Active !== false} onChange={(e) => set('Active', e.target.checked)} />
              <span>Active (can sign in)</span>
            </label>
          </div>
          {error && <div role="alert" className="p-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">{error}</div>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 text-xs border border-slate-200 rounded-md cursor-pointer">Cancel</button>
            <button type="submit" disabled={saving} className="px-3.5 py-1.5 text-xs font-medium text-on-brand bg-brand hover:bg-brand-strong shadow-brand rounded-md cursor-pointer disabled:opacity-60">
              {saving ? 'Saving…' : 'Save user'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-panel border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-500 text-left">
            <tr>
              <th className="py-2.5 px-4 font-medium">Name</th>
              <th className="py-2.5 px-4 font-medium">Email</th>
              <th className="py-2.5 px-4 font-medium">Role</th>
              <th className="py-2.5 px-4 font-medium">Department</th>
              <th className="py-2.5 px-4 font-medium">Access</th>
              <th className="py-2.5 px-4" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.length === 0 && (
              <tr><td colSpan={6} className="py-8 text-center text-slate-500">No users yet. Add your planners, designers and department heads.</td></tr>
            )}
            {users.map((u) => (
              <tr key={u.Email} className={u.Active === false ? 'opacity-50' : ''}>
                <td className="py-2.5 px-4 font-medium text-slate-900">{u.Name}<div className="text-[11px] font-normal text-slate-500">{u.Title}</div></td>
                <td className="py-2.5 px-4 font-mono text-slate-700">{u.Email}</td>
                <td className="py-2.5 px-4">{u.Role}</td>
                <td className="py-2.5 px-4">{u.Department ?? '—'}</td>
                <td className="py-2.5 px-4">
                  {u.Active === false ? 'Deactivated' : u.Is_Admin ? 'Admin' : 'Active'}
                </td>
                <td className="py-2.5 px-4 text-right">
                  <button type="button" onClick={() => open(u)} className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-900 cursor-pointer">
                    <Pencil className="w-3 h-3" aria-hidden="true" /> Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
