import { useEffect, useState, type ChangeEvent, type ClipboardEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  AtSign,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileUp,
  History,
  ImagePlus,
  Lock,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  DEPARTMENTS,
  DEPARTMENT_LABELS,
  type AuditHistoryEntry,
  type DepartmentName,
  type DepartmentRoleRecord,
  type DeptApprovalStatus,
  type MasterStyleRecord,
  type StyleComment,
  type WorkspaceUser,
} from '../types/plm.ts';
import { formatShortDate, formatShortDateTime, plmApi } from '../lib/api.ts';
import { extractDriveFileId, uploadFileToGoogleDrive } from '../lib/googleDrive.ts';
import { DriveImage } from './DriveImage.tsx';
import { IS_GAS, previewSrc } from '../lib/platform.ts';

interface StyleWorkspaceDrawerProps {
  style: MasterStyleRecord | null;
  currentUser: WorkspaceUser;
  users: WorkspaceUser[];
  departmentRoles: DepartmentRoleRecord[];
  driveConnected: boolean;
  onDriveSignIn: () => Promise<void>;
  onClose: () => void;
  onUpdated: (updated: MasterStyleRecord) => void;
}

function parseColorwaySwatches(raw: string): Array<{ label: string; hex: string | null }> {
  if (!raw.trim()) return [];
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const hexMatch = part.match(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})/);
      return {
        label: part.replace(/\s*\(#[0-9a-fA-F]{3,6}\)/, '').trim(),
        hex: hexMatch ? hexMatch[0] : null,
      };
    });
}

export function StyleWorkspaceDrawer({
  style,
  currentUser,
  users,
  departmentRoles,
  driveConnected,
  onDriveSignIn,
  onClose,
  onUpdated,
}: StyleWorkspaceDrawerProps) {
  const [activeTab, setActiveTab] = useState<'pipeline' | 'audit' | 'comments'>('pipeline');
  const [auditLogs, setAuditLogs] = useState<AuditHistoryEntry[]>([]);
  const [comments, setComments] = useState<StyleComment[]>([]);
  const [imageError, setImageError] = useState(false);

  // Designer Techpack Form state
  const [colorwaysInput, setColorwaysInput] = useState('');
  const [techpackUrlInput, setTechpackUrlInput] = useState('');
  const [revisionNotesInput, setRevisionNotesInput] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);
  const [submittingTechpack, setSubmittingTechpack] = useState(false);
  const [techpackError, setTechpackError] = useState<string | null>(null);

  // Department Decision state
  const [decisionRemarks, setDecisionRemarks] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);

  // Comment & @mention autocomplete + image attachment state
  const [commentBody, setCommentBody] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<string[]>([]);
  const [uploadingCommentImage, setUploadingCommentImage] = useState(false);
  const [postingComment, setPostingComment] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  useEffect(() => {
    if (!style) return;
    setColorwaysInput(style.Colorways);
    setTechpackUrlInput(style.Techpack_URL);
    setRevisionNotesInput('');
    setTechpackError(null);
    setDecisionRemarks('');
    setDecisionError(null);
    setCommentError(null);
    setPendingAttachments([]);
    setImageError(false);

    let cancelled = false;
    Promise.all([plmApi.getAuditLogs(style.Style_ID), plmApi.getComments(style.Style_ID)])
      .then(([logs, cmts]) => {
        if (!cancelled) {
          setAuditLogs(logs);
          setComments(cmts);
        }
      })
      .catch(() => {
        // handled cleanly
      });

    return () => {
      cancelled = true;
    };
  }, [style?.Style_ID, style?.Last_Updated]);

  if (!style) return null;

  const isAssignedDesigner =
    currentUser.Role === 'Designer' &&
    currentUser.Email.toLowerCase() === style.Assigned_Designer.toLowerCase();

  const canSubmitTechpack =
    isAssignedDesigner && style.Overall_Status !== 'Ready for Production' && style.Overall_Status !== 'Pending Approval';

  const activeDeptRole = departmentRoles.find((d) => d.Department_Name === style.Current_Bottleneck);
  const canCurrentUserApproveActiveStage =
    style.Overall_Status === 'Pending Approval' &&
    Boolean(activeDeptRole) &&
    currentUser.Role === 'Department Head' &&
    (currentUser.Email.toLowerCase() === activeDeptRole!.Head_Approver_Email.toLowerCase() ||
      currentUser.Department === activeDeptRole!.Department_Name);

  const swatches = parseColorwaySwatches(style.Colorways);

  const uploadHelper = async (file: File | Blob, filename: string, isTechpack: boolean): Promise<string> => {
    if (driveConnected && !IS_GAS) {
      const driveFile = await uploadFileToGoogleDrive({
        file,
        filename,
        mimeType: file.type || 'application/octet-stream',
      });
      return driveFile.webViewLink || `https://drive.google.com/file/d/${driveFile.id}/view`;
    }

    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read selected file.'));
      reader.readAsDataURL(file);
    });
    if (isTechpack) {
      const res = await plmApi.uploadTechpackFile({ filename, contentBase64: base64 });
      return res.url;
    }
    const res = await plmApi.uploadCommentImage({ filename, contentBase64: base64 });
    return res.url;
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setTechpackError(null);
    setUploadingFile(true);
    try {
      const nextVer = `V${(Number.parseInt(style.Techpack_Version.replace(/^V/i, ''), 10) || 0) + 1}`;
      const targetName = driveConnected ? `${style.Style_ID}_${nextVer}_${file.name}` : file.name;
      const url = await uploadHelper(file, targetName, true);
      setTechpackUrlInput(url);
    } catch (err) {
      setTechpackError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleTechpackSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTechpackError(null);
    setSubmittingTechpack(true);
    try {
      const updated = await plmApi.submitTechpack(style.Style_ID, {
        Colorways: colorwaysInput,
        Techpack_URL: techpackUrlInput,
        Revision_Notes: revisionNotesInput,
      });
      onUpdated(updated);
      setRevisionNotesInput('');
      const logs = await plmApi.getAuditLogs(style.Style_ID);
      setAuditLogs(logs);
    } catch (err) {
      setTechpackError(err instanceof Error ? err.message : 'Failed to submit Techpack.');
    } finally {
      setSubmittingTechpack(false);
    }
  };

  const handleDeptDecision = async (
    dept: DepartmentName,
    decision: 'Approved' | 'Correction Needed'
  ) => {
    setDecisionError(null);
    if (decision === 'Correction Needed' && !decisionRemarks.trim()) {
      setDecisionError('Remarks explaining the required correction are mandatory.');
      return;
    }
    setSubmittingDecision(true);
    try {
      const updated = await plmApi.submitDepartmentDecision(style.Style_ID, dept, {
        decision,
        remarks: decisionRemarks.trim(),
      });
      onUpdated(updated);
      setDecisionRemarks('');
      const logs = await plmApi.getAuditLogs(style.Style_ID);
      setAuditLogs(logs);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Failed to record decision.');
    } finally {
      setSubmittingDecision(false);
    }
  };

  // Mention autocomplete candidates
  const mentionOptions = [
    ...DEPARTMENTS.map((d) => ({ handle: d, label: `${DEPARTMENT_LABELS[d]} Department` })),
    ...users.map((u) => ({ handle: u.Email, label: `${u.Name} (${u.Role})` })),
  ].filter((item) =>
    mentionQuery === null
      ? false
      : item.handle.toLowerCase().includes(mentionQuery.toLowerCase()) ||
        item.label.toLowerCase().includes(mentionQuery.toLowerCase())
  );

  const handleCommentInputChange = (val: string) => {
    setCommentBody(val);
    const match = val.match(/@([a-zA-Z0-9._@-]*)$/);
    setMentionQuery(match ? match[1] : null);
  };

  const insertMention = (handle: string) => {
    const replaced = commentBody.replace(/@([a-zA-Z0-9._@-]*)$/, `@${handle} `);
    setCommentBody(replaced);
    setMentionQuery(null);
  };

  const nextVerLabel = `V${(Number.parseInt(style.Techpack_Version.replace(/^V/i, ''), 10) || 0) + 1}`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-drawer-title"
    >
      <div className="bg-white w-full max-w-4xl h-full border-l border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-white">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-900 text-sm">{style.Style_ID}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">Sample {style.Sample_No || '—'}</span>
              {style.Bar && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>BAR {style.Bar}</span>
                </>
              )}
              {style.Production_Type && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{style.Production_Type}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{style.Monthly_Plan}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-semibold text-slate-800">{style.Techpack_Version}</span>
            </div>
            <h2 id="workspace-drawer-title" className="text-lg font-bold text-slate-900 mt-1">
              {style.Style_Description || 'Style Workspace & Approval Pipeline'}
            </h2>
            <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs">
              <span className="text-slate-600">
                Status: <strong className="text-slate-900">{style.Overall_Status}</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-600">
                Current Bottleneck: <strong className="text-blue-700">{style.Current_Bottleneck}</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className={style.Is_Overdue ? 'text-red-700 font-semibold' : 'text-slate-600'}>
                Deadline: {style.Target_Deadline ? formatShortDate(style.Target_Deadline) : "—"}
                {style.Is_Overdue ? ' (Overdue)' : ''}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer shrink-0"
            aria-label="Close style workspace"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Workspace Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/50">
          {/* Top Split: Garment Spec Visual & Designer Techpack Submission */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* CAD Spec Preview & Colorways */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between">
              <div>
                <div className="aspect-[4/3] bg-slate-50 border border-slate-200 rounded overflow-hidden mb-3 flex items-center justify-center">
                  {style.Preview_Image && !imageError ? (
                    <img
                      src={previewSrc(style.Preview_Image)}
                      alt={`${style.Style_ID} technical flat sketch`}
                      referrerPolicy="no-referrer"
                      onError={() => setImageError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="p-4 text-center text-xs text-slate-500">
                      <p className="font-mono font-semibold text-slate-700">{style.Style_ID}</p>
                      <p className="mt-1">Technical Flat CAD Preview</p>
                    </div>
                  )}
                </div>

                <div className="text-xs font-medium text-slate-700 mb-1.5">Approved Colorways</div>
                {swatches.length > 0 ? (
                  <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-slate-700">
                    {swatches.map((sw, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5">
                        {sw.hex && (
                          <span
                            className="w-3 h-3 rounded-xs border border-slate-300 shrink-0"
                            style={{ backgroundColor: sw.hex }}
                            aria-hidden="true"
                          />
                        )}
                        <span>{sw.label}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No colorways entered yet.</p>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  Designer: <strong className="text-slate-800">{style.Designer_Name || style.Assigned_Designer || '—'}</strong>
                </span>
                {style.Techpack_URL ? (
                  <a
                    href={style.Techpack_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-800"
                  >
                    Open {style.Techpack_Version} Spec
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="text-slate-400">No Techpack linked</span>
                )}
              </div>
            </div>

            {/* Step 2 / Re-Techpack Submission Panel */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
              <div className="flex items-start justify-between gap-4 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {style.Overall_Status === 'Not Started'
                      ? 'Colorway Entry & Initial Techpack Submission (V1)'
                      : style.Overall_Status === 'Correction Needed'
                        ? `Re-Techpack Revision Upload (${nextVerLabel})`
                        : `Techpack Revision Control (Current: ${style.Techpack_Version})`}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Uploading a revised Techpack increments the version automatically and resets any Correction Needed stage to Pending.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-slate-700 shrink-0">
                  {style.Techpack_Version} → {nextVerLabel}
                </span>
              </div>

              {!isAssignedDesigner ? (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-800">
                    <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                    <span>
                      {style.Assigned_Designer
                        ? `Locked to Assigned Designer (${style.Assigned_Designer})`
                        : `Designer ${style.Designer_Name || ''} is not linked to a login yet: an admin adds them on the Users page.`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    You are currently signed in as {currentUser.Name} ({currentUser.Role}).
                  </p>
                </div>
              ) : style.Overall_Status === 'Ready for Production' ? (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 font-medium">
                  Final production sign-off is complete. Techpack {style.Techpack_Version} is locked for manufacturing.
                </div>
              ) : style.Overall_Status === 'Pending Approval' ? (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-800">
                  Techpack {style.Techpack_Version} is under review by {style.Current_Bottleneck}. You can upload a revision if a department requests a correction.
                </div>
              ) : (
                <form onSubmit={handleTechpackSubmit} className="space-y-3">
                  {techpackError && (
                    <div className="p-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded">
                      {techpackError}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Colorway Details <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={colorwaysInput}
                      onChange={(e) => setColorwaysInput(e.target.value)}
                      placeholder="e.g., Obsidian Black (#111827), Cobalt Slate (#1E3A8A)"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-medium text-slate-700">
                        Techpack PDF / Document Link <span className="text-red-600">*</span>
                      </label>
                      <div className="flex items-center gap-3">
                        {!driveConnected && (
                          <button
                            type="button"
                            onClick={onDriveSignIn}
                            className="text-[11px] font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                          >
                            Connect Google Drive
                          </button>
                        )}
                        <label className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 cursor-pointer">
                          <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {uploadingFile
                              ? 'Uploading...'
                              : driveConnected
                                ? 'Upload to Google Drive'
                                : 'Upload PDF/Image'}
                          </span>
                          <input
                            type="file"
                            accept=".pdf,.png,.jpg,.jpeg"
                            onChange={handleFileUpload}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>
                    <input
                      type="text"
                      required
                      value={techpackUrlInput}
                      onChange={(e) => setTechpackUrlInput(e.target.value)}
                      placeholder="https://... or upload a PDF spec sheet above"
                      className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Submission / Revision Summary
                    </label>
                    <input
                      type="text"
                      value={revisionNotesInput}
                      onChange={(e) => setRevisionNotesInput(e.target.value)}
                      placeholder={
                        style.Overall_Status === 'Correction Needed'
                          ? 'Describe how the department correction was resolved...'
                          : 'Notes for department reviewers...'
                      }
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>

                  <div className="pt-1 flex justify-end">
                    <button
                      type="submit"
                      disabled={submittingTechpack || !canSubmitTechpack}
                      className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md cursor-pointer"
                    >
                      {submittingTechpack
                        ? 'Submitting...'
                        : style.Overall_Status === 'Not Started'
                          ? 'Submit Techpack V1 for Approval'
                          : `Upload Revised Techpack (${nextVerLabel})`}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Workspace Sub-Navigation Tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('pipeline')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'pipeline' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Department Approvals ({DEPARTMENTS.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('comments')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'comments' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              Comments &amp; @Mentions ({comments.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'audit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              Audit History ({auditLogs.length})
            </button>
          </div>

          {/* Tab 1: 8-Department Sequential Approval Pipeline */}
          {activeTab === 'pipeline' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
              {DEPARTMENTS.map((dept, index) => {
                const status = style[`${dept}_Status` as keyof MasterStyleRecord] as DeptApprovalStatus;
                const remarks = style[`${dept}_Remarks` as keyof MasterStyleRecord] as string;
                const roleCfg = departmentRoles.find((r) => r.Department_Name === dept);
                const isActiveTurn =
                  style.Overall_Status === 'Pending Approval' && style.Current_Bottleneck === dept;

                return (
                  <div
                    key={dept}
                    className={`p-4 ${isActiveTurn ? 'bg-blue-50/35' : ''}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-xs text-slate-400">0{index + 1}.</span>
                          <span className="text-sm font-semibold text-slate-900">
                            {DEPARTMENT_LABELS[dept]}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          {status === 'Approved' && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Approved
                            </span>
                          )}
                          {status === 'Correction Needed' && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                              Correction Needed
                            </span>
                          )}
                          {status === 'Pending' && (
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-medium ${
                                isActiveTurn ? 'text-blue-700 font-semibold' : 'text-slate-500'
                              }`}
                            >
                              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                              {isActiveTurn ? 'Active Review Turn' : 'Pending'}
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-slate-500">
                          Head Approver: <span className="font-mono text-slate-700">{roleCfg?.Head_Approver_Email}</span>
                          <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                          <span>SLA Target: {roleCfg?.SLA_Target_Days ?? 2}d</span>
                        </div>

                        {remarks && (
                          <p className="text-xs text-slate-800 pt-1">
                            <span className="font-medium text-slate-500">Remarks: </span>
                            {remarks}
                          </p>
                        )}
                      </div>

                      {!isActiveTurn && status === 'Pending' && (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-400 shrink-0">
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          {style.Overall_Status === 'Not Started'
                            ? 'Awaiting V1 Upload'
                            : style.Overall_Status === 'Correction Needed'
                              ? 'Paused for Revision'
                              : 'Waiting Upstream'}
                        </span>
                      )}
                    </div>

                    {/* Active Review Controls */}
                    {isActiveTurn && (
                      <div className="mt-4 pt-3 border-t border-slate-200/80">
                        {canCurrentUserApproveActiveStage ? (
                          <div className="space-y-3">
                            {decisionError && (
                              <div className="p-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded flex items-center gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                {decisionError}
                              </div>
                            )}
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">
                                Official {dept} Review Remarks (Mandatory if requesting correction)
                              </label>
                              <textarea
                                rows={2}
                                value={decisionRemarks}
                                onChange={(e) => setDecisionRemarks(e.target.value)}
                                placeholder={`Enter ${dept} technical sign-off notes or detailed correction instructions...`}
                                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-2.5">
                              <button
                                type="button"
                                disabled={submittingDecision}
                                onClick={() => handleDeptDecision(dept, 'Correction Needed')}
                                className="px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-md disabled:opacity-50 cursor-pointer"
                              >
                                Request Correction
                              </button>
                              <button
                                type="button"
                                disabled={submittingDecision}
                                onClick={() => handleDeptDecision(dept, 'Approved')}
                                className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md disabled:opacity-50 cursor-pointer"
                              >
                                Approve {dept} Stage
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-white border border-slate-200 rounded-md p-3">
                            <div className="flex items-center gap-2 text-slate-600">
                              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                              <span>
                                Approval locked exclusively to <strong>{dept} Head</strong> ({roleCfg?.Head_Approver_Email}).
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Tab 2: Collaborative Comments & @Mentions */}
          {activeTab === 'comments' && (
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
              <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                {comments.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    No comments yet. Use @Department (e.g., @Merch, @Trims) or @User, or attach/paste images to collaborate.
                  </p>
                ) : (
                  comments.map((c) => (
                    <div key={c.Comment_ID} className="pb-3 border-b border-slate-100 last:border-b-0">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{c.Author_Name}</span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-slate-500">{c.Author_Role}</span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400">
                          {formatShortDateTime(c.Created_At)}
                        </span>
                      </div>
                      {c.Body && (
                        <p className="text-sm text-slate-800 mt-1 whitespace-pre-wrap">{c.Body}</p>
                      )}
                      {c.Attachments && c.Attachments.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2.5">
                          {c.Attachments.map((imgUrl, idx) => {
                            const isDrive = Boolean(extractDriveFileId(imgUrl));
                            return (
                              <div key={`${c.Comment_ID}-${idx}`} className="flex flex-col gap-1">
                                <button
                                  type="button"
                                  onClick={() => setLightboxImage(imgUrl)}
                                  className="group relative w-28 h-20 rounded border border-slate-200 overflow-hidden bg-slate-50 hover:border-blue-500 transition-colors cursor-pointer"
                                  title="Click to inspect full image"
                                >
                                  <DriveImage
                                    src={imgUrl}
                                    alt={`Comment attachment ${idx + 1}`}
                                    driveConnected={driveConnected}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                  />
                                </button>
                                {isDrive && (
                                  <a
                                    href={imgUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-800"
                                  >
                                    Open in Drive
                                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                  </a>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {c.Mentions.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] font-mono text-blue-700">
                          {c.Mentions.map((m, i) => (
                            <span key={i}>@{m}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!commentBody.trim() && pendingAttachments.length === 0) return;
                  setCommentError(null);
                  setPostingComment(true);
                  try {
                    const updatedComments = await plmApi.postComment(
                      style.Style_ID,
                      commentBody.trim(),
                      pendingAttachments
                    );
                    setComments(updatedComments);
                    setCommentBody('');
                    setPendingAttachments([]);
                    setMentionQuery(null);
                  } catch (err) {
                    setCommentError(err instanceof Error ? err.message : 'Failed to post comment.');
                  } finally {
                    setPostingComment(false);
                  }
                }}
                className="relative pt-3 border-t border-slate-200 space-y-2.5"
              >
                {commentError && (
                  <div className="p-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
                    {commentError}
                  </div>
                )}

                {mentionQuery !== null && mentionOptions.length > 0 && (
                  <div className="absolute bottom-28 left-0 w-80 bg-white border border-slate-200 rounded-lg shadow-lg z-20 max-h-48 overflow-y-auto divide-y divide-slate-100">
                    {mentionOptions.slice(0, 8).map((opt) => (
                      <button
                        key={opt.handle}
                        type="button"
                        onClick={() => insertMention(opt.handle)}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="font-mono font-medium text-blue-700">@{opt.handle}</span>
                        <span className="text-slate-500 truncate">{opt.label}</span>
                      </button>
                    ))}
                  </div>
                )}

                {pendingAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-md">
                    {pendingAttachments.map((url, idx) => (
                      <div key={url} className="relative w-20 h-16 rounded border border-slate-200 overflow-hidden bg-white">
                        <DriveImage
                          src={url}
                          alt={`Pending attachment ${idx + 1}`}
                          driveConnected={driveConnected}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAttachments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="absolute top-0.5 right-0.5 p-0.5 bg-slate-900/80 text-white rounded-full hover:bg-red-600 cursor-pointer"
                          aria-label="Remove attached image"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <AtSign className="w-3.5 h-3.5" aria-hidden="true" />
                    Type <span className="font-mono text-slate-700">@Department</span>, attach, or{' '}
                    <span className="font-mono text-slate-700">Ctrl+V</span> paste screenshot
                    {driveConnected ? (
                      <span className="text-emerald-700 font-medium"> · Saving to Google Drive</span>
                    ) : (
                      <button
                        type="button"
                        onClick={onDriveSignIn}
                        className="text-blue-600 hover:text-blue-800 underline ml-1 cursor-pointer"
                      >
                        Connect Drive
                      </button>
                    )}
                  </span>

                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{uploadingCommentImage ? 'Uploading...' : 'Attach Image'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      multiple
                      disabled={uploadingCommentImage}
                      onChange={async (e: ChangeEvent<HTMLInputElement>) => {
                        const files = Array.from(e.target.files || []);
                        e.target.value = '';
                        if (files.length === 0) return;
                        setCommentError(null);
                        setUploadingCommentImage(true);
                        try {
                          for (const file of files.slice(0, 6 - pendingAttachments.length)) {
                            const targetName = driveConnected
                              ? `${style.Style_ID}_comment_${Date.now()}_${file.name}`
                              : file.name;
                            const url = await uploadHelper(file, targetName, false);
                            setPendingAttachments((prev) =>
                              prev.length < 6 ? [...prev, url] : prev
                            );
                          }
                        } catch (err) {
                          setCommentError(
                            err instanceof Error ? err.message : 'Failed to attach image.'
                          );
                        } finally {
                          setUploadingCommentImage(false);
                        }
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="flex gap-2 items-end">
                  <textarea
                    rows={2}
                    value={commentBody}
                    onChange={(e) => handleCommentInputChange(e.target.value)}
                    onPaste={async (e: ClipboardEvent<HTMLTextAreaElement>) => {
                      const items = Array.from(e.clipboardData?.items || []);
                      const imageItems = items.filter((it) => it.type.startsWith('image/'));
                      if (imageItems.length === 0) return;
                      e.preventDefault();
                      setCommentError(null);
                      setUploadingCommentImage(true);
                      try {
                        for (const item of imageItems) {
                          const blob = item.getAsFile();
                          if (!blob) continue;
                          const ext = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
                          const targetName = `${style.Style_ID}_paste_${Date.now()}.${ext}`;
                          const url = await uploadHelper(blob, targetName, false);
                          setPendingAttachments((prev) =>
                            prev.length < 6 ? [...prev, url] : prev
                          );
                        }
                      } catch (err) {
                        setCommentError(
                          err instanceof Error ? err.message : 'Failed to paste image.'
                        );
                      } finally {
                        setUploadingCommentImage(false);
                      }
                    }}
                    placeholder="Add production note, @Pattern @maya.chen, or Ctrl+V paste image..."
                    className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-none"
                  />
                  <button
                    type="submit"
                    disabled={
                      postingComment ||
                      uploadingCommentImage ||
                      (!commentBody.trim() && pendingAttachments.length === 0)
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md cursor-pointer shrink-0 h-9"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    Send
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Tab 3: Immutable Style Audit History */}
          {activeTab === 'audit' && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between text-xs text-slate-500">
                <span>Chronological append-only audit log for {style.Style_ID}</span>
                <span className="font-mono tabular-nums">{auditLogs.length} events</span>
              </div>
              <div className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <div key={log.Log_ID} className="p-4 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{log.Action_Taken}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-600">{log.Department}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-mono text-slate-700">{log.Techpack_Version}</span>
                      </div>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {formatShortDateTime(log.Timestamp)}
                      </span>
                    </div>
                    <p className="text-slate-700">{log.Remarks}</p>
                    <div className="text-[11px] font-mono text-slate-400">Updated by: {log.Updated_By}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {lightboxImage && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/80 flex items-center justify-center p-6"
          onClick={() => setLightboxImage(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Comment image preview"
        >
          <div
            className="relative max-w-4xl max-h-[90vh] bg-white rounded-lg overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute top-3 right-3 p-1.5 bg-slate-900/80 text-white rounded-full hover:bg-slate-900 cursor-pointer"
              aria-label="Close image preview"
            >
              <X className="w-4 h-4" />
            </button>
            <DriveImage
              src={lightboxImage}
              alt="Full size comment attachment"
              driveConnected={driveConnected}
              className="max-w-full max-h-[80vh] object-contain"
            />
            {extractDriveFileId(lightboxImage) && (
              <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex justify-end">
                <a
                  href={lightboxImage}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-800"
                >
                  Open in Google Drive
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
