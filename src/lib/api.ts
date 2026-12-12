import type {
  ColorOption,
  AuditHistoryEntry,
  DashboardAnalytics,
  DepartmentName,
  DepartmentRoleRecord,
  MasterStyleRecord,
  NotificationRecord,
  SessionInfo,
  StyleComment,
  TimeframeFilter,
  WorkspaceUser,
} from '../types/plm.ts';
import { IS_GAS, gasRequest } from './platform.ts';

/** Thrown when the session is missing or expired; the app then shows the sign-in screen. */
export class AuthRequiredError extends Error {}

let onAuthRequired: (() => void) | null = null;
export function setAuthRequiredHandler(fn: () => void): void {
  onAuthRequired = fn;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  let status: number;
  let data: unknown;
  if (IS_GAS) {
    // Apps Script: identity is the signed-in Google Workspace user, checked by Code.gs.
    ({ status, data } = await gasRequest(options.method || 'GET', url, options.body as string | undefined));
  } else {
    // Identity comes only from the httpOnly session cookie set by the server after Google sign-in.
    const res = await fetch(url, { ...options, headers, credentials: 'same-origin' });
    status = res.status;
    data = await res.json().catch(() => ({}));
  }
  if (status === 401) {
    onAuthRequired?.();
    throw new AuthRequiredError((data as { error?: string })?.error || 'Please sign in.');
  }
  if (status < 200 || status >= 300) {
    throw new Error((data as { error?: string })?.error || `Request failed (${status})`);
  }
  return data as T;
}

export const plmApi = {
  getSession: () => apiFetch<SessionInfo>('/api/session'),

  signIn: (idToken: string) =>
    apiFetch<{ user: WorkspaceUser }>('/api/session', { method: 'POST', body: JSON.stringify({ idToken }) }),

  devSignIn: (email: string) =>
    apiFetch<{ user: WorkspaceUser }>('/api/dev-session', { method: 'POST', body: JSON.stringify({ email }) }),

  signOut: () => apiFetch<{ ok: boolean }>('/api/logout', { method: 'POST' }),

  saveUser: (user: WorkspaceUser) =>
    apiFetch<{ users: WorkspaceUser[] }>(`/api/users/${encodeURIComponent(user.Email.trim().toLowerCase())}`, {
      method: 'PUT',
      body: JSON.stringify(user),
    }),

  getUsers: () =>
    apiFetch<{ currentUser: WorkspaceUser; users: WorkspaceUser[] }>('/api/users'),

  getColors: () => apiFetch<ColorOption[]>('/api/colors'),

  saveColors: (colors: ColorOption[]) =>
    apiFetch<ColorOption[]>('/api/colors', { method: 'PUT', body: JSON.stringify({ colors }) }),

  getDepartmentRoles: () =>
    apiFetch<DepartmentRoleRecord[]>('/api/department-roles'),

  updateDepartmentRole: (
    dept: DepartmentName,
    payload: {
      Head_Approver_Email: string;
      Team_Member_Emails: string[];
      SLA_Target_Days: number;
    }
  ) =>
    apiFetch<DepartmentRoleRecord[]>(`/api/department-roles/${encodeURIComponent(dept)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getStyles: (params?: { timeframe?: TimeframeFilter; monthlyPlan?: string; refDate?: string }) => {
    const qs = new URLSearchParams();
    if (params?.timeframe) qs.set('timeframe', params.timeframe);
    if (params?.monthlyPlan) qs.set('monthlyPlan', params.monthlyPlan);
    if (params?.refDate) qs.set('refDate', params.refDate);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<MasterStyleRecord[]>(`/api/styles${suffix}`);
  },

  getAnalytics: (params?: { timeframe?: TimeframeFilter; monthlyPlan?: string; refDate?: string }) => {
    const qs = new URLSearchParams();
    if (params?.timeframe) qs.set('timeframe', params.timeframe);
    if (params?.monthlyPlan) qs.set('monthlyPlan', params.monthlyPlan);
    if (params?.refDate) qs.set('refDate', params.refDate);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<DashboardAnalytics>(`/api/analytics${suffix}`);
  },

  createStyle: (payload: {
    Style_ID: string;
    Sample_No: string;
    Style_Description: string;
    Production_Type: string;
    Lot_No: string;
    Season: string;
    Monthly_Plan: string;
    Target_Deadline: string;
    Assigned_Designer: string;
    Colorways: string;
    Preview_Image: string;
  }) =>
    apiFetch<MasterStyleRecord>('/api/styles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  uploadTechpackFile: (payload: { filename: string; contentBase64: string }) =>
    apiFetch<{ url: string; filename: string }>('/api/uploads', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitTechpack: (
    styleId: string,
    payload: { Colorways: string; Techpack_URL: string; Revision_Notes?: string }
  ) =>
    apiFetch<MasterStyleRecord>(`/api/styles/${encodeURIComponent(styleId)}/techpack`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitDepartmentDecision: (
    styleId: string,
    dept: DepartmentName,
    payload: { decision: 'Approved' | 'Correction Needed'; remarks: string }
  ) =>
    apiFetch<MasterStyleRecord>(
      `/api/styles/${encodeURIComponent(styleId)}/departments/${encodeURIComponent(dept)}/decision`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getAuditLogs: (styleId?: string) => {
    const suffix = styleId ? `?styleId=${encodeURIComponent(styleId)}` : '';
    return apiFetch<AuditHistoryEntry[]>(`/api/audit-logs${suffix}`);
  },

  uploadCommentImage: (payload: { filename: string; contentBase64: string }) =>
    apiFetch<{ url: string; filename: string }>('/api/comment-uploads', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getComments: (styleId: string) =>
    apiFetch<StyleComment[]>(`/api/styles/${encodeURIComponent(styleId)}/comments`),

  postComment: (styleId: string, body: string, attachments: string[] = []) =>
    apiFetch<StyleComment[]>(`/api/styles/${encodeURIComponent(styleId)}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body, attachments }),
    }),

  getNotifications: (scope: 'mine' | 'all' = 'mine') =>
    apiFetch<NotificationRecord[]>(`/api/notifications?scope=${scope}`),

  markNotificationRead: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }),

  /** Apps Script only: an uploaded Drive file's bytes, for in-app image previews. */
  getFileContent: (fileId: string) =>
    apiFetch<{ mimeType: string; base64: string }>(`/api/files/${encodeURIComponent(fileId)}`),

  markAllNotificationsRead: () =>
    apiFetch<{ ok: boolean }>('/api/notifications/mark-all-read', { method: 'POST' }),
};

export function formatShortDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }) + ' · ' + d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatShortDate(dateStr: string): string {
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
