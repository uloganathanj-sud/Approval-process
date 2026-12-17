import { useEffect, useMemo, useState } from 'react';
import { Palette } from 'lucide-react';
import type { ColorOption, WorkspaceUser } from '../types/plm.ts';
import { plmApi } from '../lib/api.ts';
import { parseColorLines } from '../lib/colors.ts';

interface ColorListViewProps {
  colors: ColorOption[];
  currentUser: WorkspaceUser;
  onUpdated: (colors: ColorOption[]) => void;
}

const toText = (colors: ColorOption[]) => colors.map((c) => (c.Hex ? `${c.Name}, ${c.Hex}` : c.Name)).join('\n');

/** Admins paste the company color list here; everyone picks from it when entering colorways. */
export function ColorListView({ colors, currentUser, onUpdated }: ColorListViewProps) {
  const [text, setText] = useState(toText(colors));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setText(toText(colors)), [colors]);
  const parsed = useMemo(() => parseColorLines(text), [text]);
  const isAdmin = Boolean(currentUser.Is_Admin);

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const saved = await plmApi.saveColors(parsed.colors);
      onUpdated(saved);
      setMessage({ ok: true, text: `Saved ${saved.length} colors.` });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Could not save the color list.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-panel border border-slate-200 rounded-lg">
      <div className="px-5 py-4 border-b border-slate-100">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <Palette className="w-4 h-4" /> Color List <span className="text-xs font-normal text-slate-400">({colors.length})</span>
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          When someone types a color while adding a style or submitting a techpack, these colors come up in the dropdown.
        </p>
      </div>
      <div className="grid gap-5 p-5 lg:grid-cols-2">
        {isAdmin && (
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              One color per line. Add the color code after a comma if you have it, e.g. <span className="font-mono">NAVY BLUE, #1F2A44</span>.
              You can paste two columns straight from Excel.
            </label>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={18}
              spellCheck={false}
              placeholder={'BLACK, #000000\nWHITE, #FFFFFF\nNAVY BLUE, #1F2A44\nMELANGE GREY'}
              className="w-full px-3 py-2 text-sm font-mono bg-panel border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            {parsed.errors.length > 0 && (
              <div className="p-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded">{parsed.errors.slice(0, 5).join(' · ')}</div>
            )}
            {message && (
              <div className={`p-2.5 text-xs rounded border ${message.ok ? 'text-emerald-800 bg-emerald-50 border-emerald-200' : 'text-red-700 bg-red-50 border-red-200'}`}>{message.text}</div>
            )}
            <button
              type="button"
              onClick={save}
              disabled={saving || parsed.errors.length > 0}
              className="px-4 py-2 text-xs font-medium text-on-brand bg-brand hover:bg-brand-strong shadow-brand disabled:opacity-50 rounded-md cursor-pointer"
            >
              {saving ? 'Saving…' : `Save ${parsed.colors.length} colors`}
            </button>
          </div>
        )}
        <div className={isAdmin ? '' : 'lg:col-span-2'}>
          <div className="text-xs font-medium text-slate-700 mb-2">{isAdmin ? 'Preview' : 'Colors'}</div>
          {(isAdmin ? parsed.colors : colors).length === 0 ? (
            <p className="text-xs text-slate-500">No colors yet.{isAdmin ? '' : ' An admin adds them here.'}</p>
          ) : (
            <ul className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-[28rem] overflow-auto">
              {(isAdmin ? parsed.colors : colors).map((c) => (
                <li key={c.Name} className="flex items-center gap-2 px-2 py-1 text-xs text-slate-700 border border-slate-100 rounded">
                  <span className="w-4 h-4 rounded border border-slate-300 shrink-0" style={{ background: c.Hex || 'transparent' }} />
                  <span className="truncate">{c.Name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
