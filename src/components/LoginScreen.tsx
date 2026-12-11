import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { WorkspaceUser } from '../types/plm.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface LoginScreenProps {
  allowedDomains: string[];
  devLogin: boolean;
  demoUsers: WorkspaceUser[];
  loading: boolean;
  error: string | null;
  onGoogleSignIn: () => void;
  onDevSignIn: (email: string) => void;
}

export function LoginScreen({ allowedDomains, devLogin, demoUsers, loading, error, onGoogleSignIn, onDevSignIn }: LoginScreenProps) {
  const [devEmail, setDevEmail] = useState(demoUsers[0]?.Email ?? '');
  const domains = allowedDomains.map((d) => '@' + d).join(', ');

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-8 space-y-6 shadow-xs">
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 font-display">Approval Process</h1>
          <p className="text-sm text-slate-500">Techpack &amp; multi-department production approval portal.</p>
        </div>

        <div className="space-y-3">
          <GoogleSignInButton onClick={onGoogleSignIn} loading={loading} label="Sign in with Google" />
          {domains && (
            <p className="flex items-start gap-1.5 text-xs text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
              Use your company Google account ({domains}).
            </p>
          )}
          {error && (
            <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
              {error}
            </div>
          )}
        </div>

        {devLogin && (
          <div className="pt-4 border-t border-dashed border-amber-300 space-y-2">
            <p className="text-[11px] font-semibold text-amber-700 uppercase tracking-wide">Developer login (local only)</p>
            <select
              value={devEmail}
              onChange={(e) => setDevEmail(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs"
              aria-label="Developer login user"
            >
              {demoUsers.map((u) => (
                <option key={u.Email} value={u.Email}>
                  {u.Role}{u.Department ? ` (${u.Department})` : ''} — {u.Name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!devEmail || loading}
              onClick={() => onDevSignIn(devEmail)}
              className="w-full px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-md cursor-pointer disabled:opacity-60"
            >
              Sign in as this user
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
