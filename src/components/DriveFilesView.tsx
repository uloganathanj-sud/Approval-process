import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, FileText, FolderOpen, RefreshCw, Trash2, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  deleteDriveFile,
  listDriveFiles,
  type DriveFileItem,
} from '../lib/googleDrive.ts';
import { formatShortDateTime } from '../lib/api.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface DriveFilesViewProps {
  driveUser: User | null;
  driveConnected: boolean;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

function formatBytes(sizeStr?: string): string {
  const bytes = Number(sizeStr);
  if (!bytes || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DriveFilesView({
  driveUser,
  driveConnected,
  onSignIn,
  onSignOut,
}: DriveFilesViewProps) {
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DriveFileItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadFiles = useCallback(async () => {
    if (!driveConnected) return;
    setLoading(true);
    setError(null);
    try {
      const list = await listDriveFiles();
      setFiles(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Google Drive files.');
    } finally {
      setLoading(false);
    }
  }, [driveConnected]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  const handleConnect = async () => {
    setAuthLoading(true);
    setError(null);
    try {
      await onSignIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleConfirmedDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteDriveFile(confirmDelete.id);
      setFiles((prev) => prev.filter((f) => f.id !== confirmDelete.id));
      setConfirmDelete(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete file.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="bg-panel border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Google Drive Techpack &amp; Attachment Vault
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Files saved in your <span className="font-mono text-slate-700">Approval Process Techpacks</span> Drive folder open directly in the browser.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {driveConnected && driveUser ? (
            <>
              <span className="text-xs text-slate-600">
                Connected: <strong className="text-slate-900">{driveUser.email}</strong>
              </span>
              <button
                type="button"
                onClick={loadFiles}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-panel border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                Refresh
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md cursor-pointer"
              >
                Disconnect
              </button>
            </>
          ) : (
            <GoogleSignInButton
              onClick={handleConnect}
              loading={authLoading}
              label="Sign in with Google"
            />
          )}
        </div>
      </div>

      {error && (
        <div className="mx-5 mt-4 p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
          {error}
        </div>
      )}

      {!driveConnected ? (
        <div className="py-14 px-6 text-center space-y-3">
          <FolderOpen className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-900">Connect Google Drive to store &amp; open files in the cloud</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Once signed in, Techpack PDFs and comment screenshots upload straight to Google Drive so anyone with access can open them in one click.
          </p>
          <div className="pt-1">
            <GoogleSignInButton
              onClick={handleConnect}
              loading={authLoading}
              label="Sign in with Google"
            />
          </div>
        </div>
      ) : loading ? (
        <div className="p-6 space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
          ))}
        </div>
      ) : files.length === 0 ? (
        <div className="py-12 px-6 text-center text-xs text-slate-500">
          No files saved in your Google Drive folder yet. Upload a Techpack or attach/paste a comment image inside any style workspace.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">File Name</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4 text-right">Size</th>
                <th className="py-2.5 px-4">Last Modified</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {files.map((file) => (
                <tr key={file.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-medium text-slate-900 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                    <span className="truncate max-w-sm">{file.name}</span>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-500">{file.mimeType}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                    {formatBytes(file.size)}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {file.modifiedTime ? formatShortDateTime(file.modifiedTime) : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-3">
                      <a
                        href={file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-800"
                      >
                        Open in Drive
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(file)}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label={`Delete ${file.name} from Google Drive`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Mandatory Confirmation Dialog before Deleting from Google Drive */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-delete-title"
        >
          <div className="bg-panel border border-slate-200 rounded-lg max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h3 id="drive-delete-title" className="text-sm font-semibold text-slate-900">
                Delete file from Google Drive?
              </h3>
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Cancel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Are you sure you want to permanently delete{' '}
              <strong className="text-slate-900">{confirmDelete.name}</strong> from your Google Drive? Any style links pointing to this file will stop opening.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-panel border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmedDelete}
                className="px-3.5 py-1.5 text-xs font-medium text-white dark:text-slate-950 bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-md cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
