import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, isAllowedEmail } from './server/config.ts';
import { getStore, newId, type TxContext } from './server/store.ts';
import {
  clearSession,
  createDevSession,
  createSession,
  csrfGuard,
  optionalUser,
  requireUser,
  type AuthedRequest,
  type SessionUser,
} from './server/auth.ts';
import { mailEnabled, sendMails, type OutgoingMail } from './server/mailer.ts';
import { saveFile, sendFile } from './server/files.ts';
import { seedDemoData } from './server/seed-demo.ts';
import {
  DEPARTMENTS,
  DEPARTMENT_LABELS,
  FINAL_DEPARTMENT,
  type AuditHistoryEntry,
  type DashboardAnalytics,
  type DepartmentMatrixRow,
  type DepartmentName,
  type DepartmentRoleRecord,
  type DeptApprovalStatus,
  type MasterStyleRecord,
  type NotificationRecord,
  type StyleComment,
  type TimeframeFilter,
  type UserRole,
  type WorkspaceUser,
} from './src/types/plm.ts';

const DEPT_LIST: readonly DepartmentName[] = DEPARTMENTS;
const ROLES: readonly UserRole[] = ['Planner', 'Designer', 'Department Head', 'Team Member'];

// Collections
const C = {
  users: 'users',
  depts: 'departmentRoles',
  styles: 'styles',
  audit: 'auditLog',
  comments: 'comments',
  notifs: 'notifications',
  settings: 'settings',
} as const;

const store = getStore();
const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');
app.use(express.json({ limit: '8mb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// ============================================================================
// Helpers
// ============================================================================

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Handler = (req: AuthedRequest, res: Response) => Promise<void>;
const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req as AuthedRequest, res).catch(next);
};

const nowIso = (): string => new Date().toISOString();
const statusCol = (d: DepartmentName) => `${d}_Status` as keyof MasterStyleRecord;
const remarksCol = (d: DepartmentName) => `${d}_Remarks` as keyof MasterStyleRecord;

function isSafeHttpOrUploadUrl(url: string): boolean {
  if (!url.trim()) return true;
  if (/^\/api\/uploads\/[a-zA-Z0-9_.-]+$/.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Strips server-computed fields before a style is written back. */
function storedStyle(s: MasterStyleRecord): Record<string, unknown> {
  const { Is_Overdue: _a, Days_Since_Update: _b, SLA_Breached: _c, ...rest } = s;
  return rest;
}

async function getAllDepartmentRoles(): Promise<DepartmentRoleRecord[]> {
  const rows = await store.list<DepartmentRoleRecord & Record<string, unknown>>(C.depts);
  return DEPT_LIST.map((d) => {
    const r = rows.find((x) => x.Department_Name === d);
    return {
      Department_Name: d,
      Head_Approver_Email: String(r?.Head_Approver_Email ?? '').toLowerCase(),
      Team_Member_Emails: Array.isArray(r?.Team_Member_Emails) ? r!.Team_Member_Emails.map((e) => String(e).toLowerCase()) : [],
      SLA_Target_Days: Number(r?.SLA_Target_Days) || 2,
    };
  });
}

async function ensureDepartmentRoles(): Promise<void> {
  const existing = await store.list<DepartmentRoleRecord & Record<string, unknown>>(C.depts);
  for (const d of DEPT_LIST) {
    if (!existing.some((x) => x.Department_Name === d)) {
      await store.set(C.depts, d, { Department_Name: d, Head_Approver_Email: '', Team_Member_Emails: [], SLA_Target_Days: 2 });
    }
  }
}

async function listUsers(includeInactive = false): Promise<WorkspaceUser[]> {
  const rows = await store.list<WorkspaceUser & Record<string, unknown>>(C.users);
  return rows
    .filter((u) => includeInactive || u.Active !== false)
    .map((u) => ({
      Email: u.Email, Name: u.Name, Role: u.Role, Department: u.Department ?? null, Title: u.Title ?? '',
      Is_Admin: Boolean(u.Is_Admin), Active: u.Active !== false,
    }))
    .sort((a, b) => a.Role.localeCompare(b.Role) || a.Name.localeCompare(b.Name));
}

function enrichStyleWithSla(style: MasterStyleRecord, deptRolesMap: Map<DepartmentName, DepartmentRoleRecord>): MasterStyleRecord {
  // A style that was waiting on a step that no longer exists (the old Final step) is done once every step approved.
  if (
    style.Overall_Status !== 'Ready for Production' &&
    style.Overall_Status !== 'Not Started' &&
    DEPT_LIST.every((d) => (style as unknown as Record<string, unknown>)[`${d}_Status`] === 'Approved')
  ) {
    style = { ...style, Overall_Status: 'Ready for Production', Current_Bottleneck: 'Completed' };
  }
  const now = new Date();
  const lastUpdatedMs = Date.parse(style.Last_Updated);
  const daysSinceUpdate = Number.isNaN(lastUpdatedMs)
    ? 0
    : Math.max(0, Math.floor((now.getTime() - lastUpdatedMs) / (1000 * 60 * 60 * 24)));
  const deadlineDate = new Date(`${style.Target_Deadline}T23:59:59Z`);
  const isNotCompleted = style.Overall_Status !== 'Ready for Production';
  const isOverdue = isNotCompleted && !Number.isNaN(deadlineDate.getTime()) && now > deadlineDate;
  let slaBreached = isOverdue;
  if (isNotCompleted && DEPT_LIST.includes(style.Current_Bottleneck as DepartmentName)) {
    const deptCfg = deptRolesMap.get(style.Current_Bottleneck as DepartmentName);
    if (deptCfg && daysSinceUpdate > deptCfg.SLA_Target_Days) slaBreached = true;
  }
  return { ...style, Is_Overdue: isOverdue, Days_Since_Update: daysSinceUpdate, SLA_Breached: slaBreached };
}

/** Records an in-app notification inside a transaction and queues the matching email. */
function notify(
  tx: TxContext,
  outbox: OutgoingMail[],
  p: { to: string; dept?: string | null; styleId: string; type: NotificationRecord['Type']; title: string; message: string }
): void {
  const to = p.to.trim().toLowerCase();
  if (!to.includes('@')) return;
  const id = newId();
  const rec: NotificationRecord = {
    Notification_ID: id,
    Recipient_Email: to,
    Recipient_Department: p.dept ?? null,
    Style_ID: p.styleId,
    Type: p.type,
    Title: p.title,
    Message: p.message,
    Email_Dispatched_To: mailEnabled() ? to : '',
    Is_Read: false,
    Created_At: nowIso(),
  };
  tx.set(C.notifs, id, rec as unknown as Record<string, unknown>);
  outbox.push({ to, subject: p.title, text: p.message, styleId: p.styleId });
}

function audit(
  tx: TxContext,
  p: { styleId: string; lotNo: string; department: string; action: string; remarks: string; version: string; by: string; attachment?: string }
): void {
  const id = newId();
  const rec: AuditHistoryEntry = {
    Log_ID: id,
    Timestamp: nowIso(),
    Style_ID: p.styleId,
    Lot_No: p.lotNo,
    Department: p.department,
    Action_Taken: p.action,
    Remarks: p.remarks,
    Techpack_Version: p.version,
    Updated_By: p.by,
    Attachment_URL: p.attachment ?? '',
  };
  tx.set(C.audit, id, rec as unknown as Record<string, unknown>);
}

/** Runs a transaction that may queue notifications, then sends the emails once it has committed. */
async function withNotifications<R>(fn: (tx: TxContext, outbox: OutgoingMail[]) => Promise<R>): Promise<R> {
  let outbox: OutgoingMail[] = [];
  const result = await store.transaction(async (tx) => {
    outbox = []; // Firestore may retry the function: start each attempt clean
    return fn(tx, outbox);
  });
  await sendMails(outbox);
  return result;
}

function canManageRouting(u: SessionUser): boolean {
  return u.Is_Admin || u.Role === 'Planner' || (u.Role === 'Department Head' && u.Department === FINAL_DEPARTMENT);
}

function requireAdmin(u: SessionUser): void {
  if (!u.Is_Admin) throw new HttpError(403, 'Only an admin can do this.');
}

// ============================================================================
// Public endpoints (no session required)
// ============================================================================

app.get('/healthz', (_req, res) => { res.json({ ok: true }); });

app.use('/api', csrfGuard);

app.get('/api/session', wrap(async (req, res) => {
  const user = await optionalUser(req);
  res.json({
    user,
    devLogin: config.devLogin,
    allowedDomains: config.allowedDomains,
    demoUsers: config.devLogin ? await listUsers() : undefined,
  });
}));
app.post('/api/session', wrap(async (req, res) => createSession(req, res)));
app.post('/api/dev-session', wrap(async (req, res) => createDevSession(req, res)));
app.post('/api/logout', (req, res) => clearSession(req, res));

/** Daily SLA / overdue digest, called by Cloud Scheduler with the shared secret. */
app.post('/api/cron/sla-digest', wrap(async (req, res) => {
  const secret = String(req.headers['x-cron-secret'] ?? '');
  const ok = config.cronSecret.length >= 16 && secret.length === config.cronSecret.length &&
    crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(config.cronSecret));
  if (!ok) throw new HttpError(403, 'Forbidden.');

  const deptRoles = await getAllDepartmentRoles();
  const deptMap = new Map(deptRoles.map((d) => [d.Department_Name, d]));
  const styles = (await store.list<MasterStyleRecord & Record<string, unknown>>(C.styles)).map((s) => enrichStyleWithSla(s, deptMap));
  const byDept = new Map<DepartmentName, string[]>();
  const byDesigner = new Map<string, string[]>();
  for (const s of styles) {
    const d = s.Current_Bottleneck as DepartmentName;
    if (s.Overall_Status === 'Pending Approval' && DEPT_LIST.includes(d) && (s.Days_Since_Update ?? 0) > (deptMap.get(d)?.SLA_Target_Days ?? 2)) {
      byDept.set(d, [...(byDept.get(d) ?? []), `${s.Style_ID} (${s.Days_Since_Update} days waiting, SLA ${deptMap.get(d)?.SLA_Target_Days} days)`]);
    }
    if (s.Is_Overdue) {
      const key = s.Assigned_Designer.toLowerCase();
      byDesigner.set(key, [...(byDesigner.get(key) ?? []), `${s.Style_ID} (deadline ${s.Target_Deadline}, ${s.Overall_Status}, now with ${s.Current_Bottleneck})`]);
    }
  }
  const mails: OutgoingMail[] = [];
  for (const [d, items] of byDept) {
    const cfg = deptMap.get(d)!;
    for (const to of [cfg.Head_Approver_Email, ...cfg.Team_Member_Emails].filter(Boolean)) {
      mails.push({ to, subject: `SLA breach: ${items.length} style(s) waiting on ${d}`, text: `These styles have been waiting on ${d} longer than the SLA:\n- ${items.join('\n- ')}` });
    }
  }
  for (const [to, items] of byDesigner) {
    mails.push({ to, subject: `Overdue: ${items.length} style(s) past techpack deadline`, text: `These styles are past their techpack release deadline:\n- ${items.join('\n- ')}` });
  }
  await sendMails(mails);
  res.json({ sent: mails.length });
}));

// ============================================================================
// Everything below requires a signed-in user
// ============================================================================

app.use('/api', (req, res, next) => { requireUser(req as AuthedRequest, res, next); });

// ---------------------------------------------------------------- Users

app.get('/api/users', wrap(async (req, res) => {
  const me = req.currentUser!;
  res.json({ currentUser: me, users: await listUsers(me.Is_Admin) });
}));

app.put('/api/users/:email', wrap(async (req, res) => {
  const me = req.currentUser!;
  requireAdmin(me);
  const email = String(req.params.email).trim().toLowerCase();
  const body = req.body as Partial<WorkspaceUser>;
  if (!/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  if (!isAllowedEmail(email)) throw new HttpError(400, `Only ${config.allowedDomains.map((d) => '@' + d).join(', ')} accounts can be added.`);
  const name = String(body.Name ?? '').trim();
  const role = body.Role as UserRole;
  const department = (body.Department || null) as DepartmentName | null;
  if (!name) throw new HttpError(400, 'Name is required.');
  if (!ROLES.includes(role)) throw new HttpError(400, 'Choose a valid role.');
  if (department && !DEPT_LIST.includes(department)) throw new HttpError(400, 'Invalid department.');
  if (role === 'Department Head' && !department) throw new HttpError(400, 'A Department Head needs a department.');
  const active = body.Active !== false;
  const isAdmin = Boolean(body.Is_Admin);
  if (email === me.Email && (!active || !isAdmin)) {
    throw new HttpError(400, 'You cannot remove your own admin access or deactivate yourself.');
  }
  await store.set(C.users, email, {
    Email: email, Name: name, Role: role, Department: department, Title: String(body.Title ?? '').trim(),
    Is_Admin: isAdmin, Active: active,
  });
  res.json({ users: await listUsers(true) });
}));

// ---------------------------------------------------------------- Department routing

// Company color list: everyone reads it for the color dropdown, admins replace it.
interface ColorEntry { Name: string; Hex: string }

function cleanColors(input: unknown): ColorEntry[] {
  if (!Array.isArray(input)) throw new HttpError(400, 'colors must be a list.');
  if (input.length > 3000) throw new HttpError(400, 'At most 3000 colors.');
  const seen = new Set<string>();
  const out: ColorEntry[] = [];
  for (const raw of input as Array<Record<string, unknown>>) {
    const name = String(raw?.Name ?? '').replace(/[,\t|]+/g, ' ').replace(/\s+/g, ' ').trim();
    let hex = String(raw?.Hex ?? '').trim().toUpperCase();
    if (!name) continue;
    if (name.length > 60) throw new HttpError(400, `Color name is too long: ${name.slice(0, 20)}…`);
    if (hex && !hex.startsWith('#')) hex = '#' + hex;
    if (hex && !/^#[0-9A-F]{6}$/.test(hex)) throw new HttpError(400, `Color code for ${name} must look like #1F2A44.`);
    if (seen.has(name.toUpperCase())) continue;
    seen.add(name.toUpperCase());
    out.push({ Name: name, Hex: hex });
  }
  return out;
}

app.get('/api/colors', wrap(async (_req, res) => {
  const doc = await store.get<{ Colors?: ColorEntry[] }>(C.settings, 'colors');
  res.json(doc?.Colors ?? []);
}));

app.put('/api/colors', wrap(async (req, res) => {
  requireAdmin(req.currentUser!);
  const colors = cleanColors((req.body as { colors?: unknown }).colors);
  await store.set(C.settings, 'colors', { Colors: colors });
  res.json(colors);
}));

app.get('/api/department-roles', wrap(async (_req, res) => {
  res.json(await getAllDepartmentRoles());
}));

app.put('/api/department-roles/:dept', wrap(async (req, res) => {
  const user = req.currentUser!;
  const dept = req.params.dept as DepartmentName;
  if (!DEPT_LIST.includes(dept)) throw new HttpError(400, 'Invalid department name.');
  if (!canManageRouting(user)) throw new HttpError(403, 'Only admins, Planners or the final approver can update department routing and SLA targets.');
  const { Head_Approver_Email, Team_Member_Emails, SLA_Target_Days } = req.body as {
    Head_Approver_Email?: string; Team_Member_Emails?: string[]; SLA_Target_Days?: number;
  };
  const head = String(Head_Approver_Email ?? '').trim().toLowerCase();
  if (!head.includes('@')) throw new HttpError(400, 'Valid Head_Approver_Email is required.');
  const slaDays = Number(SLA_Target_Days);
  if (!Number.isInteger(slaDays) || slaDays < 1 || slaDays > 30) throw new HttpError(400, 'SLA_Target_Days must be an integer between 1 and 30.');
  const members = Array.isArray(Team_Member_Emails)
    ? Team_Member_Emails.map((e) => String(e).trim().toLowerCase()).filter((e) => e.includes('@')).slice(0, 30)
    : [];
  await store.set(C.depts, dept, { Department_Name: dept, Head_Approver_Email: head, Team_Member_Emails: members, SLA_Target_Days: slaDays });
  res.json(await getAllDepartmentRoles());
}));

// ---------------------------------------------------------------- Styles & analytics

function filterStylesByTimeframe(styles: MasterStyleRecord[], timeframe: TimeframeFilter, refDateStr?: string, monthlyPlanFilter?: string): MasterStyleRecord[] {
  if (monthlyPlanFilter && monthlyPlanFilter !== 'ALL') {
    const plans = new Set(monthlyPlanFilter.split(',').map((p) => p.trim().toLowerCase()).filter(Boolean));
    styles = styles.filter((s) => plans.has(String(s.Monthly_Plan || '').trim().toLowerCase()));
  }
  if (timeframe === 'all') return styles;
  const refDate = refDateStr && !Number.isNaN(Date.parse(refDateStr)) ? new Date(refDateStr) : new Date();
  const refYear = refDate.getUTCFullYear();
  const refMonth = refDate.getUTCMonth();
  const refDay = refDate.getUTCDate();
  return styles.filter((s) => {
    const d = new Date(s.Created_Date);
    if (Number.isNaN(d.getTime())) return true;
    if (timeframe === 'day') return d.getUTCFullYear() === refYear && d.getUTCMonth() === refMonth && d.getUTCDate() === refDay;
    if (timeframe === 'week') return Math.abs(refDate.getTime() - d.getTime()) / 86400000 <= 7;
    if (timeframe === 'month') {
      const targetPlan = `${refDate.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })} ${refYear}`;
      return s.Monthly_Plan.toLowerCase() === targetPlan.toLowerCase() || (d.getUTCFullYear() === refYear && d.getUTCMonth() === refMonth);
    }
    if (timeframe === 'year') return d.getUTCFullYear() === refYear || s.Monthly_Plan.endsWith(String(refYear));
    return true;
  });
}

async function loadStyles(req: Request): Promise<{ styles: MasterStyleRecord[]; deptRoles: DepartmentRoleRecord[] }> {
  const deptRoles = await getAllDepartmentRoles();
  const deptMap = new Map(deptRoles.map((d) => [d.Department_Name, d]));
  const rows = await store.list<MasterStyleRecord & Record<string, unknown>>(C.styles);
  const enriched = rows.map((r) => enrichStyleWithSla(r, deptMap)).sort((a, b) => b.Last_Updated.localeCompare(a.Last_Updated));
  const styles = filterStylesByTimeframe(
    enriched,
    (req.query.timeframe as TimeframeFilter) || 'all',
    req.query.refDate as string | undefined,
    req.query.monthlyPlan as string | undefined
  );
  return { styles, deptRoles };
}

app.get('/api/styles', wrap(async (req, res) => {
  res.json((await loadStyles(req)).styles);
}));

app.get('/api/analytics', wrap(async (req, res) => {
  const { styles, deptRoles } = await loadStyles(req);
  const deptMap = new Map(deptRoles.map((d) => [d.Department_Name, d]));
  const styleIdSet = new Set(styles.map((s) => s.Style_ID));
  const corrections = await store.list<AuditHistoryEntry & Record<string, unknown>>(C.audit, { where: ['Action_Taken', 'Correction Needed'] });
  const correctionsByDept = new Map<string, number>();
  for (const a of corrections) {
    if (styleIdSet.has(a.Style_ID)) correctionsByDept.set(a.Department, (correctionsByDept.get(a.Department) ?? 0) + 1);
  }
  const departmentMatrix: DepartmentMatrixRow[] = DEPT_LIST.map((dept) => {
    const cfg = deptMap.get(dept)!;
    let pendingCount = 0, bottleneckCount = 0, approvedCount = 0, slaBreachCount = 0;
    const overdueStyles: string[] = [];
    for (const s of styles) {
      const st = s[statusCol(dept)] as DeptApprovalStatus;
      if (st === 'Pending') pendingCount++;
      if (st === 'Approved') approvedCount++;
      if (s.Overall_Status === 'Not Started') continue; // the designer has not sent techpack V1 yet
      if (s.Current_Bottleneck === dept) bottleneckCount++;
      const isActive = s.Current_Bottleneck === dept || s.Current_Bottleneck === `Designer (Fix ${dept})`;
      if (isActive && s.SLA_Breached) { slaBreachCount++; overdueStyles.push(s.Style_ID); }
    }
    return {
      department: dept,
      label: DEPARTMENT_LABELS[dept],
      headEmail: cfg.Head_Approver_Email,
      slaTargetDays: cfg.SLA_Target_Days,
      pendingCount, bottleneckCount, approvedCount,
      correctionsRaisedCount: correctionsByDept.get(dept) ?? 0,
      slaBreachCount, overdueStyles,
    };
  });
  const analytics: DashboardAnalytics = {
    totalPlanned: styles.length,
    readyForProduction: styles.filter((s) => s.Overall_Status === 'Ready for Production').length,
    inProgressOrPending: styles.filter((s) => s.Overall_Status === 'Pending Approval' || s.Overall_Status === 'In Progress').length,
    correctionNeeded: styles.filter((s) => s.Overall_Status === 'Correction Needed').length,
    notStarted: styles.filter((s) => s.Overall_Status === 'Not Started').length,
    slaBreachTotal: styles.filter((s) => s.SLA_Breached).length,
    departmentMatrix,
  };
  res.json(analytics);
}));

// Step 1: Style intake (Planner or admin)
const STYLE_ID_RE = /^[A-Z0-9][A-Z0-9/_.-]{1,29}$/;

app.post('/api/styles', wrap(async (req, res) => {
  const user = req.currentUser!;
  if (user.Role !== 'Planner' && user.Role !== 'Designer' && !user.Is_Admin) throw new HttpError(403, 'Only a Planner, a Designer or an admin can add a new style.');
  const b = req.body as Record<string, string | undefined>;
  const text = (k: string) => String(b[k] ?? '').trim();
  const styleId = text('Style_ID').toUpperCase();
  const description = text('Style_Description').toUpperCase();
  const plan = text('Monthly_Plan');
  const deadline = text('Target_Deadline');
  // A designer (who is not also an admin or Planner) always adds the style for themselves.
  const designerEmail = user.Role === 'Designer' && !user.Is_Admin ? user.Email : text('Assigned_Designer').toLowerCase();
  const productionType = text('Production_Type').toUpperCase();
  if (!STYLE_ID_RE.test(styleId)) throw new HttpError(400, 'Style No must be 2–30 letters, numbers or / - _ . (e.g., OR51/137).');
  if (!description || !plan || !designerEmail) throw new HttpError(400, 'Style No, Style Description, Monthly Plan and Designer are required.');
  if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) throw new HttpError(400, 'Target Deadline must be a date (YYYY-MM-DD).');
  if (productionType && productionType !== 'INHOUSE' && productionType !== 'FOB') throw new HttpError(400, 'Inhouse / FOB must be INHOUSE or FOB.');
  const designer = await store.get<WorkspaceUser & Record<string, unknown>>(C.users, designerEmail);
  if (!designer || designer.Role !== 'Designer' || designer.Active === false) {
    throw new HttpError(400, 'Assigned Designer must be an active Designer in the Users list.');
  }
  const allowedPreviews = [
    '/src/assets/images/techpack_hoodie_cad_1796880318728.jpg',
    '/src/assets/images/techpack_overshirt_cad_1796880319024.jpg',
    '/src/assets/images/techpack_activewear_cad_1796880320702.jpg',
  ];
  const preview = b.Preview_Image && allowedPreviews.includes(b.Preview_Image) ? b.Preview_Image : allowedPreviews[0];

  const created = await withNotifications(async (tx, outbox) => {
    if (await tx.get(C.styles, styleId)) throw new HttpError(409, `Style ${styleId} already exists in Master Style Tracker.`);
    const now = nowIso();
    const style = {
      Style_ID: styleId, Sample_No: text('Sample_No').toUpperCase() || 'NILL', Style_Description: description,
      Designer_Name: designer.Name, Bar: 'A', Production_Type: productionType,
      Lot_No: text('Lot_No'), Season: text('Season').toUpperCase(), Monthly_Plan: plan, Created_Date: now, Target_Deadline: deadline,
      Assigned_Designer: designerEmail, Colorways: text('Colorways'), Techpack_URL: '', Techpack_Version: 'V0',
      Overall_Status: 'Not Started', Current_Bottleneck: 'Design', Preview_Image: preview,
      Last_Updated: now, Created_By: user.Email,
    } as Record<string, unknown>;
    for (const d of DEPT_LIST) { style[`${d}_Status`] = 'Pending'; style[`${d}_Remarks`] = ''; }
    tx.set(C.styles, styleId, style);
    audit(tx, { styleId, lotNo: style.Sample_No as string, department: 'Planning', action: 'Style Intake Created',
      remarks: `${description} planned for ${plan}${deadline ? `, target deadline ${deadline}` : ''}. Assigned to ${designer.Name}.`, version: 'V0', by: user.Email });
    notify(tx, outbox, { to: designerEmail, dept: 'Design', styleId, type: 'ASSIGNMENT',
      title: `New Style Assigned: ${styleId} (${description})`,
      message: `${user.Name} assigned ${styleId} (${description})${deadline ? ` with deadline ${deadline}` : ''}. Open the style to add colorways and submit the V1 techpack.` });
    return style as unknown as MasterStyleRecord;
  });
  res.status(201).json(created);
}));

// ---------------------------------------------------------------- Uploads

const UPLOAD_NAME = /^(techpack|comment)_\d+_[0-9a-f]{8}\.(pdf|png|jpg|jpeg|webp|gif)$/;

async function handleUpload(req: AuthedRequest, res: Response, kind: 'techpack' | 'comment'): Promise<void> {
  const { filename, contentBase64 } = req.body as { filename?: string; contentBase64?: string };
  if (!filename || !contentBase64) throw new HttpError(400, 'Filename and file content are required.');
  const ext = path.extname(filename).toLowerCase();
  const allowed = kind === 'techpack' ? ['.pdf', '.png', '.jpg', '.jpeg'] : ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
  if (!allowed.includes(ext)) throw new HttpError(400, `Allowed file types: ${allowed.join(', ')}`);
  const buffer = Buffer.from(contentBase64.includes(',') ? contentBase64.split(',')[1] : contentBase64, 'base64');
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) throw new HttpError(400, 'File must be between 1 byte and 5 MB.');
  const safeName = `${kind}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
  await saveFile(safeName, buffer);
  res.status(201).json({ url: `/api/uploads/${safeName}`, filename: safeName });
}

app.post('/api/uploads', wrap(async (req, res) => {
  if (req.currentUser!.Role !== 'Designer') throw new HttpError(403, 'Only Designers can upload Techpack files.');
  await handleUpload(req, res, 'techpack');
}));
app.post('/api/comment-uploads', wrap(async (req, res) => handleUpload(req, res, 'comment')));
app.get('/api/uploads/:filename', wrap(async (req, res) => {
  const name = path.basename(req.params.filename);
  if (!UPLOAD_NAME.test(name)) throw new HttpError(404, 'File not found.');
  await sendFile(name, res);
}));

// ---------------------------------------------------------------- Step 2: techpack submission / revision

app.post('/api/styles/:id/techpack', wrap(async (req, res) => {
  const user = req.currentUser!;
  if (user.Role !== 'Designer') throw new HttpError(403, 'Only a Designer can enter colorways and submit Techpack versions.');
  const styleId = req.params.id;
  const { Colorways, Techpack_URL, Revision_Notes } = req.body as { Colorways?: string; Techpack_URL?: string; Revision_Notes?: string };
  const colorways = String(Colorways ?? '').trim();
  const url = String(Techpack_URL ?? '').trim();
  const notes = String(Revision_Notes ?? '').trim();
  if (!colorways) throw new HttpError(400, 'Colorway details are required before submitting a Techpack.');
  if (!url || !isSafeHttpOrUploadUrl(url)) throw new HttpError(400, 'A valid Techpack PDF upload or http(s) URL is required.');
  const deptRoles = await getAllDepartmentRoles();

  const updated = await withNotifications(async (tx, outbox) => {
    const style = await tx.get<MasterStyleRecord & Record<string, unknown>>(C.styles, styleId);
    if (!style) throw new HttpError(404, 'Style not found.');
    if (style.Assigned_Designer.toLowerCase() !== user.Email) {
      throw new HttpError(403, `Only the assigned designer (${style.Assigned_Designer}) can submit Techpack revisions for ${styleId}.`);
    }
    if (style.Overall_Status === 'Ready for Production') throw new HttpError(400, 'Style is already Ready for Production and locked.');
    if (style.Overall_Status === 'Pending Approval') {
      throw new HttpError(400, `Techpack ${style.Techpack_Version} is under department review. A revision can be uploaded when a correction is requested.`);
    }
    const currentVer = Number.parseInt(String(style.Techpack_Version).replace(/^V/i, ''), 10) || 0;
    const nextVersion = `V${currentVer + 1}`;
    const isRevision = currentVer >= 1;
    const reset: string[] = [];
    for (const d of DEPT_LIST) {
      if (style[statusCol(d)] === 'Correction Needed') {
        (style as Record<string, unknown>)[statusCol(d)] = 'Pending';
        reset.push(d);
      }
    }
    const nextDept = DEPT_LIST.find((d) => style[statusCol(d)] !== 'Approved') ?? 'Design';
    const now = nowIso();
    Object.assign(style, {
      Colorways: colorways, Techpack_URL: url, Techpack_Version: nextVersion,
      Overall_Status: 'Pending Approval', Current_Bottleneck: nextDept, Last_Updated: now,
    });
    tx.set(C.styles, styleId, storedStyle(style));
    audit(tx, {
      styleId, lotNo: style.Lot_No, department: 'Design', version: nextVersion, by: user.Email, attachment: url,
      action: isRevision ? 'Revised Techpack Submitted' : 'Techpack Submitted',
      remarks: notes || (isRevision
        ? `Uploaded revised Techpack ${nextVersion}; ${reset.join(', ') || 'Correction Needed'} reset to Pending.`
        : `Finalized colorways (${colorways}) and submitted initial Techpack ${nextVersion}.`),
    });
    const role = deptRoles.find((d) => d.Department_Name === nextDept);
    for (const to of [role?.Head_Approver_Email, ...(role?.Team_Member_Emails ?? [])]) {
      if (to) notify(tx, outbox, { to, dept: nextDept, styleId, type: 'APPROVAL_NEEDED',
        title: `${styleId} (${nextVersion}) Ready for ${nextDept} Review`,
        message: `${user.Name} submitted ${nextVersion} for ${styleId}${notes ? ` — "${notes}"` : ''}. The pipeline is now waiting on ${nextDept}.` });
    }
    return style;
  });
  res.json(updated);
}));

// ---------------------------------------------------------------- Step 3: department decision

app.post('/api/styles/:id/departments/:dept/decision', wrap(async (req, res) => {
  const user = req.currentUser!;
  const styleId = req.params.id;
  const dept = req.params.dept as DepartmentName;
  if (!DEPT_LIST.includes(dept)) throw new HttpError(400, 'Invalid department.');
  const deptRoles = await getAllDepartmentRoles();
  const role = deptRoles.find((d) => d.Department_Name === dept)!;

  // Only the configured head of this department, or a Department Head user assigned to it.
  const isAuthorizedHead =
    user.Listed && user.Role === 'Department Head' &&
    ((role.Head_Approver_Email !== '' && user.Email === role.Head_Approver_Email) || user.Department === dept);
  if (!isAuthorizedHead) {
    throw new HttpError(403, `Approval locked: only the ${dept} Department Head${role.Head_Approver_Email ? ` (${role.Head_Approver_Email})` : ''} can record a decision for ${dept}.`);
  }
  const { decision, remarks } = req.body as { decision?: string; remarks?: string };
  if (decision !== 'Approved' && decision !== 'Correction Needed') throw new HttpError(400, "Decision must be 'Approved' or 'Correction Needed'.");
  const cleanRemarks = String(remarks ?? '').trim();
  if (decision === 'Correction Needed' && !cleanRemarks) {
    throw new HttpError(400, 'Official remarks explaining the required fix are mandatory when raising a correction.');
  }

  const updated = await withNotifications(async (tx, outbox) => {
    const style = await tx.get<MasterStyleRecord & Record<string, unknown>>(C.styles, styleId);
    if (!style) throw new HttpError(404, 'Style not found.');
    if (style.Overall_Status === 'Not Started' || style.Overall_Status === 'In Progress') throw new HttpError(400, 'Designer must submit Techpack V1 before department reviews can begin.');
    if (style.Overall_Status === 'Correction Needed') throw new HttpError(400, 'Style is awaiting a revised Techpack from the Assigned Designer.');
    if (style.Overall_Status === 'Ready for Production') throw new HttpError(400, 'Style has completed all approvals and is Ready for Production.');
    if (style.Current_Bottleneck !== dept) throw new HttpError(400, `Sequential pipeline gate: currently awaiting ${style.Current_Bottleneck}, not ${dept}.`);

    const now = nowIso();
    const s = style as Record<string, unknown>;
    if (decision === 'Approved') {
      s[statusCol(dept)] = 'Approved';
      s[remarksCol(dept)] = cleanRemarks || 'Approved';
      const nextDept = DEPT_LIST.slice(DEPT_LIST.indexOf(dept) + 1).find((d) => style[statusCol(d)] !== 'Approved') ?? null;
      Object.assign(style, {
        Overall_Status: nextDept ? 'Pending Approval' : 'Ready for Production',
        Current_Bottleneck: nextDept ?? 'Completed',
        Last_Updated: now,
      });
      tx.set(C.styles, styleId, storedStyle(style));
      audit(tx, { styleId, lotNo: style.Lot_No, department: dept, action: 'Approved', remarks: cleanRemarks || `${dept} sign-off recorded.`, version: style.Techpack_Version, by: user.Email });
      if (nextDept) {
        const next = deptRoles.find((d) => d.Department_Name === nextDept);
        for (const to of [next?.Head_Approver_Email, ...(next?.Team_Member_Emails ?? [])]) {
          if (to) notify(tx, outbox, { to, dept: nextDept, styleId, type: 'APPROVAL_NEEDED',
            title: `${styleId} Advanced to ${nextDept}`,
            message: `${dept} approved ${styleId} (${style.Techpack_Version}). Please review and sign off.` });
        }
      } else {
        audit(tx, { styleId, lotNo: style.Lot_No, department: 'System', action: 'Ready for Production', remarks: `All ${DEPT_LIST.length} approval steps approved ${style.Techpack_Version}.`, version: style.Techpack_Version, by: user.Email });
        const prod = deptRoles.find((d) => d.Department_Name === 'Merch');
        const recipients = new Set([style.Assigned_Designer, style.Created_By ?? '', prod?.Head_Approver_Email ?? '', ...(prod?.Team_Member_Emails ?? [])]);
        for (const to of recipients) {
          if (to) notify(tx, outbox, { to, dept: 'Merch', styleId, type: 'READY_FOR_PRODUCTION',
            title: `${styleId} Ready for Production`,
            message: `All ${DEPT_LIST.length} approval steps including the final approval have signed off on ${styleId} (${style.Style_Description || style.Lot_No}, ${style.Techpack_Version}).` });
        }
      }
    } else {
      s[statusCol(dept)] = 'Correction Needed';
      s[remarksCol(dept)] = cleanRemarks;
      Object.assign(style, { Overall_Status: 'Correction Needed', Current_Bottleneck: `Designer (Fix ${dept})`, Last_Updated: now });
      tx.set(C.styles, styleId, storedStyle(style));
      audit(tx, { styleId, lotNo: style.Lot_No, department: dept, action: 'Correction Needed', remarks: cleanRemarks, version: style.Techpack_Version, by: user.Email });
      notify(tx, outbox, { to: style.Assigned_Designer, dept: 'Design', styleId, type: 'CORRECTION_NEEDED',
        title: `Correction Needed: ${styleId} (${dept})`,
        message: `${dept} Head (${user.Name}) requested changes: "${cleanRemarks}". Upload a revised techpack to continue.` });
    }
    return style;
  });
  res.json(updated);
}));

// ---------------------------------------------------------------- Audit log

app.get('/api/audit-logs', wrap(async (req, res) => {
  const styleId = req.query.styleId as string | undefined;
  const logs = styleId
    ? await store.list<AuditHistoryEntry & Record<string, unknown>>(C.audit, { where: ['Style_ID', styleId], orderByDesc: 'Timestamp', limit: 200 })
    : await store.list<AuditHistoryEntry & Record<string, unknown>>(C.audit, { orderByDesc: 'Timestamp', limit: 250 });
  // Events written in the same millisecond keep their creation order via the sortable Log_ID.
  logs.sort((a, b) => b.Timestamp.localeCompare(a.Timestamp) || b.Log_ID.localeCompare(a.Log_ID));
  res.json(logs);
}));

// ---------------------------------------------------------------- Comments & @mentions

async function commentsFor(styleId: string): Promise<StyleComment[]> {
  const rows = await store.list<StyleComment & Record<string, unknown>>(C.comments, { where: ['Style_ID', styleId] });
  return rows.sort((a, b) => a.Created_At.localeCompare(b.Created_At) || a.Comment_ID.localeCompare(b.Comment_ID));
}

app.get('/api/styles/:id/comments', wrap(async (req, res) => {
  res.json(await commentsFor(req.params.id));
}));

app.post('/api/styles/:id/comments', wrap(async (req, res) => {
  const user = req.currentUser!;
  const styleId = req.params.id;
  const payload = req.body as { body?: string; attachments?: string[] };
  const bodyText = String(payload.body ?? '').trim();
  const attachments = (Array.isArray(payload.attachments) ? payload.attachments : [])
    .map((u) => String(u).trim())
    .filter((u) => /^\/api\/uploads\/comment_[a-zA-Z0-9_.-]+\.(png|jpg|jpeg|webp|gif)$/i.test(u) ||
      /^https:\/\/drive\.google\.com\/file\/d\/[a-zA-Z0-9_-]+\/view(?:\?.*)?$/i.test(u))
    .slice(0, 6);
  if (bodyText.length > 2000) throw new HttpError(400, 'Comment text must be 2000 characters or fewer.');
  if (!bodyText && attachments.length === 0) throw new HttpError(400, 'Please enter a comment or attach at least one image.');

  const mentions = Array.from(new Set((bodyText.match(/@([a-zA-Z0-9._@-]+)/g) ?? []).map((m) => m.slice(1).replace(/[.\-]+$/, ''))));
  const deptRoles = await getAllDepartmentRoles();
  const allUsers = await listUsers();
  const message = `${user.Name} on ${styleId}: ${bodyText ? `"${bodyText}"` : `shared ${attachments.length} image attachment(s).`}`;
  const aliases: Record<string, DepartmentName> = { qa: 'Quality', bom: 'Fabric', designdep: 'Design' };

  await withNotifications(async (tx, outbox) => {
    const style = await tx.get<MasterStyleRecord & Record<string, unknown>>(C.styles, styleId);
    if (!style) throw new HttpError(404, 'Style not found.');
    const id = newId();
    tx.set(C.comments, id, {
      Comment_ID: id, Style_ID: styleId, Author_Email: user.Email, Author_Name: user.Name,
      Author_Role: user.Department ? `${user.Role} (${user.Department})` : user.Role,
      Body: bodyText, Mentions: mentions, Attachments: attachments, Created_At: nowIso(),
    });
    const notified = new Set<string>([user.Email]);
    for (const token of mentions) {
      const lower = token.toLowerCase();
      const deptName = DEPT_LIST.find((d) => d.toLowerCase() === lower) ?? aliases[lower];
      if (deptName) {
        const d = deptRoles.find((r) => r.Department_Name === deptName)!;
        for (const to of [d.Head_Approver_Email, ...d.Team_Member_Emails]) {
          if (to && !notified.has(to)) {
            notified.add(to);
            notify(tx, outbox, { to, dept: deptName, styleId, type: 'MENTION', title: `${user.Name} mentioned @${deptName} on ${styleId}`, message });
          }
        }
        continue;
      }
      const u = allUsers.find((x) => x.Email === lower || x.Email.split('@')[0] === lower || x.Name.replace(/\s+/g, '').toLowerCase() === lower);
      if (u && !notified.has(u.Email)) {
        notified.add(u.Email);
        notify(tx, outbox, { to: u.Email, dept: u.Department, styleId, type: 'MENTION', title: `${user.Name} tagged you on ${styleId}`, message });
      }
    }
  });
  res.status(201).json(await commentsFor(styleId));
}));

// ---------------------------------------------------------------- Notifications

app.get('/api/notifications', wrap(async (req, res) => {
  const user = req.currentUser!;
  const all = req.query.scope === 'all' && user.Is_Admin;
  const rows = all
    ? await store.list<NotificationRecord & Record<string, unknown>>(C.notifs, { orderByDesc: 'Created_At', limit: 100 })
    : await store.list<NotificationRecord & Record<string, unknown>>(C.notifs, { where: ['Recipient_Email', user.Email], orderByDesc: 'Created_At', limit: 60 });
  res.json(rows);
}));

app.post('/api/notifications/:id/read', wrap(async (req, res) => {
  const user = req.currentUser!;
  const n = await store.get<NotificationRecord & Record<string, unknown>>(C.notifs, req.params.id);
  if (!n || n.Recipient_Email !== user.Email) throw new HttpError(404, 'Notification not found.');
  await store.set(C.notifs, n.Notification_ID, { ...n, Is_Read: true });
  res.json({ ok: true });
}));

app.post('/api/notifications/mark-all-read', wrap(async (req, res) => {
  const user = req.currentUser!;
  const rows = await store.list<NotificationRecord & Record<string, unknown>>(C.notifs, { where: ['Recipient_Email', user.Email] });
  for (const n of rows.filter((x) => !x.Is_Read)) await store.set(C.notifs, n.Notification_ID, { ...n, Is_Read: true });
  res.json({ ok: true });
}));

app.use('/api', (_req, res) => { res.status(404).json({ error: 'Not found.' }); });

// Errors: known HttpErrors become JSON with their status; anything else is logged and hidden.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

// ============================================================================
// Server bootstrap (Vite middleware in dev, static dist in prod)
// ============================================================================

async function startServer(): Promise<void> {
  if (config.seedDemoData) await seedDemoData();
  await ensureDepartmentRoles();

  if (!config.isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => res.sendFile(path.resolve(distPath, 'index.html')));
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`Approval Process server on http://0.0.0.0:${config.port} (data: ${config.dataBackend}, files: ${config.fileBackend}, email: ${mailEnabled() ? 'on' : 'off'})`);
    if (config.devLogin) console.warn('DEV_LOGIN is enabled: anyone can sign in as any user. Never use this in production.');
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
