import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { ColorOption, MasterStyleRecord, WorkspaceUser } from '../types/plm.ts';
import { plmApi } from '../lib/api.ts';
import { previewSrc } from '../lib/platform.ts';
import { ColorwayPicker } from './ColorwayPicker.tsx';

interface StyleIntakeModalProps {
  open: boolean;
  users: WorkspaceUser[];
  currentUser: WorkspaceUser;
  colors: ColorOption[];
  onClose: () => void;
  onCreated: (style: MasterStyleRecord) => void;
}

const SILHOUETTE_TEMPLATES = [
  {
    label: 'Performance Zip Hoodie',
    path: '/src/assets/images/techpack_hoodie_cad_1796880318728.jpg',
  },
  {
    label: 'Utility Overshirt Jacket',
    path: '/src/assets/images/techpack_overshirt_cad_1796880319024.jpg',
  },
  {
    label: 'Training Tee & Shorts Set',
    path: '/src/assets/images/techpack_activewear_cad_1796880320702.jpg',
  },
];

export function StyleIntakeModal({ open, users, currentUser, colors, onClose, onCreated }: StyleIntakeModalProps) {
  // A designer adds styles for themselves; admins and Planners pick the designer.
  const selfDesigner = currentUser.Role === 'Designer';
  const designers = selfDesigner ? [currentUser] : users.filter((u) => u.Role === 'Designer' && u.Active !== false);
  const [styleId, setStyleId] = useState('');
  const [sampleNo, setSampleNo] = useState('');
  const [description, setDescription] = useState('');
  const [productionType, setProductionType] = useState('');
  const [season, setSeason] = useState('');
  const monthOptions = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth() - 1 + i, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
  });
  const [monthlyPlan, setMonthlyPlan] = useState(monthOptions[1]);
  const [targetDeadline, setTargetDeadline] = useState('');
  const [assignedDesigner, setAssignedDesigner] = useState(designers[0]?.Email || '');
  // The user list can arrive after this form is created: default to the first real designer.
  useEffect(() => {
    if (!designers.some((d) => d.Email === assignedDesigner)) setAssignedDesigner(designers[0]?.Email || '');
  }, [designers, assignedDesigner]);
  const [colorways, setColorways] = useState('');
  const [previewImage, setPreviewImage] = useState(SILHOUETTE_TEMPLATES[0].path);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const created = await plmApi.createStyle({
        Style_ID: styleId.trim().toUpperCase(),
        Sample_No: sampleNo.trim().toUpperCase(),
        Style_Description: description.trim().toUpperCase(),
        Production_Type: productionType,
        Lot_No: '',
        Season: season.trim().toUpperCase(),
        Monthly_Plan: monthlyPlan.trim(),
        Target_Deadline: targetDeadline,
        Assigned_Designer: assignedDesigner,
        Colorways: colorways.trim(),
        Preview_Image: previewImage,
      });
      setStyleId('');
      setSampleNo('');
      setDescription('');
      setColorways('');
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create style intake.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="intake-modal-title"
    >
      <div className="bg-panel border border-slate-200 rounded-lg w-full max-w-xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="intake-modal-title" className="text-base font-semibold text-slate-900">
              New Style Intake &amp; Task Creation
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Adds style to Master Tracker as V0 (Not Started) and notifies the Assigned Designer.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Style No <span className="text-red-600">*</span>
              </label>
              <input
                type="text" required
                value={styleId}
                onChange={(e) => setStyleId(e.target.value)}
                placeholder="e.g., OR51/137"
                className="w-full px-3 py-2 text-sm font-mono bg-panel border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Sample No
              </label>
              <input
                type="text"
                value={sampleNo}
                onChange={(e) => setSampleNo(e.target.value)}
                placeholder="e.g., SAM381 (leave empty for NILL)"
                className="w-full px-3 py-2 text-sm font-mono bg-panel border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Style Description <span className="text-red-600">*</span>
              </label>
              <input
                type="text" required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g., MENS COLLAR H/S"
                className="w-full px-3 py-2 text-sm bg-panel border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Designer <span className="text-red-600">*</span>
              </label>
              <select
                value={assignedDesigner}
                disabled={selfDesigner}
                onChange={(e) => setAssignedDesigner(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-panel border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {designers.length === 0 && <option value="">Add designers on the Users page first</option>}
                {designers.map((d) => (
                  <option key={d.Email} value={d.Email}>
                    {d.Name} ({d.Email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Inhouse / FOB
              </label>
              <select
                value={productionType}
                onChange={(e) => setProductionType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-panel border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="">Not decided</option>
                <option value="INHOUSE">INHOUSE</option>
                <option value="FOB">FOB</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Monthly Plan <span className="text-red-600">*</span>
              </label>
              <select
                value={monthlyPlan}
                onChange={(e) => setMonthlyPlan(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-panel border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {monthOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Target Techpack Deadline (optional)
              </label>
              <input
                type="date"
                value={targetDeadline}
                onChange={(e) => setTargetDeadline(e.target.value)}
                placeholder=""
                className="w-full px-3 py-2 text-sm font-mono bg-panel border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Season (optional)
              </label>
              <input
                type="text"
                value={season}
                onChange={(e) => setSeason(e.target.value)}
                placeholder="e.g., SS27"
                className="w-full px-3 py-2 text-sm bg-panel border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Colors (type to pick from the color list)
            </label>
            <ColorwayPicker value={colorways} onChange={setColorways} colors={colors} placeholder="e.g., Navy, Black…" />
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-2">
              Garment Silhouette Template
            </span>
            <div className="grid grid-cols-3 gap-3">
              {SILHOUETTE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.path}
                  type="button"
                  onClick={() => setPreviewImage(tpl.path)}
                  className={`p-2 text-left border rounded-md transition-colors cursor-pointer ${
                    previewImage === tpl.path
                      ? 'border-blue-600 bg-blue-50/40'
                      : 'border-slate-200 hover:border-slate-300 bg-panel'
                  }`}
                >
                  <div className="aspect-[4/3] bg-slate-50 rounded overflow-hidden mb-1.5 border border-slate-100">
                    <img
                      src={previewSrc(tpl.path)}
                      alt={tpl.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="text-[11px] font-medium text-slate-800 truncate">{tpl.label}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-panel border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-on-brand bg-brand hover:bg-brand-strong shadow-brand disabled:opacity-50 rounded-md cursor-pointer"
            >
              {submitting ? 'Creating Intake...' : 'Create Style Intake'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
