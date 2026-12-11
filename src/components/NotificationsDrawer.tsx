import { ArrowRight, CheckCheck, Mail, X } from 'lucide-react';
import type { NotificationRecord } from '../types/plm.ts';
import { formatShortDateTime } from '../lib/api.ts';

interface NotificationsDrawerProps {
  open: boolean;
  notifications: NotificationRecord[];
  scope: 'mine' | 'all';
  /** Only admins may see every user's alerts. */
  canViewAll: boolean;
  onScopeChange: (s: 'mine' | 'all') => void;
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onOpenStyle: (styleId: string) => void;
}

export function NotificationsDrawer({
  open,
  notifications,
  scope,
  canViewAll,
  onScopeChange,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onOpenStyle,
}: NotificationsDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-drawer-title"
    >
      <div className="bg-white w-full max-w-md h-full border-l border-slate-200 shadow-xl flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 id="notifications-drawer-title" className="text-base font-semibold text-slate-900">
              In-App &amp; Email Alerts
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Automated routing dispatches for intake, approvals, corrections, and @mentions.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
            aria-label="Close notifications"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/60">
          {canViewAll ? (
          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => onScopeChange('mine')}
              className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                scope === 'mine' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              My Inbox
            </button>
            <button
              type="button"
              onClick={() => onScopeChange('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                scope === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              All System Alerts
            </button>
          </div>
          ) : (
            <span className="text-xs font-medium text-slate-700">My Inbox</span>
          )}

          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Mark all read
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No notifications in this queue.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.Notification_ID}
                className={`p-4 space-y-1.5 transition-colors ${
                  n.Is_Read ? 'bg-white' : 'bg-blue-50/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`text-xs font-semibold ${
                      n.Type === 'CORRECTION_NEEDED'
                        ? 'text-red-700'
                        : n.Type === 'READY_FOR_PRODUCTION'
                          ? 'text-emerald-700'
                          : 'text-slate-900'
                    }`}
                  >
                    {n.Title}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                    {formatShortDateTime(n.Created_At)}
                  </span>
                </div>
                <p className="text-xs text-slate-700">{n.Message}</p>
                <div className="flex items-center justify-between pt-1 text-[11px]">
                  <span className="inline-flex items-center gap-1 font-mono text-slate-500">
                    <Mail className="w-3 h-3" aria-hidden="true" />
                    To: {n.Email_Dispatched_To}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.Is_Read) onMarkRead(n.Notification_ID);
                      onOpenStyle(n.Style_ID);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    Open {n.Style_ID}
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
