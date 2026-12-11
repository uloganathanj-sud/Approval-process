import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createServer as createViteServer } from 'vite';
import { db, DEPT_LIST, initDatabase, UPLOADS_DIR } from './server/db.ts';
import type {
  AuditHistoryEntry,
  DashboardAnalytics,
  DepartmentMatrixRow,
  DepartmentName,
  DepartmentRoleRecord,
  DeptApprovalStatus,
  MasterStyleRecord,
  NotificationRecord,
  StyleComment,
  TimeframeFilter,
  WorkspaceUser,
} from './src/types/plm.ts';

initDatabase();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '6mb' }));

// Reference date for consistent SLA / timeframe calculations
function getNowIso(): string {
  return new Date().toISOString();
}

function runTransaction(fn: () => void): void {
  db.exec('BEGIN IMMEDIATE');
  try {
    fn();
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

function getDeptStatusCol(dept: DepartmentName): string {
  return `${dept}_Status`;
}

function getDeptRemarksCol(dept: DepartmentName): string {
  return `${dept}_Remarks`;
}

function isSafeHttpOrUploadUrl(url: string): boolean {
  if (!url.trim()) return true;
  if (url.startsWith('/api/uploads/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getAllDepartmentRoles(): DepartmentRoleRecord[] {
  const rows = db.prepare('SELECT * FROM Department_Roles').all() as Array<{
    Department_Name: DepartmentName;
    Head_Approver_Email: string;
    Team_Member_Emails: string;
    SLA_Target_Days: number;
  }>;
  const orderMap = new Map(DEPT_LIST.map((d, idx) => [d, idx]));
  return rows
    .map((r) => ({
      Department_Name: r.Department_Name,
      Head_Approver_Email: r.Head_Approver_Email,
      Team_Member_Emails: JSON.parse(r.Team_Member_Emails || '[]') as string[],
      SLA_Target_Days: r.SLA_Target_Days,
    }))
    .sort((a, b) => (orderMap.get(a.Department_Name) ?? 99) - (orderMap.get(b.Department_Name) ?? 99));
}

function enrichStyleWithSla(
  style: MasterStyleRecord,
  deptRolesMap: Map<DepartmentName, DepartmentRoleRecord>
): MasterStyleRecord {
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
    if (deptCfg && daysSinceUpdate > deptCfg.SLA_Target_Days) {
      slaBreached = true;
    }
  }

  return {
    ...style,
    Is_Overdue: isOverdue,
    Days_Since_Update: daysSinceUpdate,
    SLA_Breached: slaBreached,
  };
}

function createNotification(params: {
  recipientEmail: string;
  recipientDepartment?: string | null;
  styleId: string;
  type: NotificationRecord['Type'];
  title: string;
  message: string;
}): void {
  db.prepare(`
    INSERT INTO Notifications (
      Recipient_Email, Recipient_Department, Style_ID, Type, Title, Message, Email_Dispatched_To, Is_Read, Created_At
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    params.recipientEmail,
    params.recipientDepartment ?? null,
    params.styleId,
    params.type,
    params.title,
    params.message,
    params.recipientEmail,
    getNowIso()
  );
}

function appendAuditLog(params: {
  styleId: string;
  lotNo: string;
  department: string;
  actionTaken: string;
  remarks: string;
  techpackVersion: string;
  updatedBy: string;
}): void {
  db.prepare(`
    INSERT INTO Audit_History_Log (Timestamp, Style_ID, Lot_No, Department, Action_Taken, Remarks, Techpack_Version, Updated_By)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    getNowIso(),
    params.styleId,
    params.lotNo,
    params.department,
    params.actionTaken,
    params.remarks,
    params.techpackVersion,
    params.updatedBy
  );
}

interface AuthedRequest extends Request {
  currentUser?: WorkspaceUser;
}

function attachUser(req: AuthedRequest, res: Response, next: NextFunction): void {
  const emailHeader = req.header('x-user-email')?.trim().toLowerCase();
  const targetEmail = emailHeader || 'uloganathan.j@technosport.in';
  const user = db
    .prepare('SELECT Email, Name, Role, Department, Title FROM Users WHERE LOWER(Email) = ?')
    .get(targetEmail) as WorkspaceUser | undefined;

  if (!user) {
    res.status(401).json({ error: 'Authenticated workspace user not found.' });
    return;
  }
  req.currentUser = user;
  next();
}

app.use('/api', attachUser);

// Workspace directory & current user session
app.get('/api/users', (req: AuthedRequest, res: Response) => {
  const users = db.prepare('SELECT Email, Name, Role, Department, Title FROM Users ORDER BY Role, Name').all() as unknown as WorkspaceUser[];
  res.json({
    currentUser: req.currentUser,
    users,
  });
});

// Department Roles & SLA Routing (Table 3)
app.get('/api/department-roles', (_req: AuthedRequest, res: Response) => {
  res.json(getAllDepartmentRoles());
});

app.put('/api/department-roles/:dept', (req: AuthedRequest, res: Response) => {
  const user = req.currentUser!;
  const dept = req.params.dept as DepartmentName;
  if (!DEPT_LIST.includes(dept)) {
    res.status(400).json({ error: 'Invalid department name.' });
    return;
  }
  const canEdit = user.Role === 'Planner' || (user.Role === 'Department Head' && user.Department === 'Management');
  if (!canEdit) {
    res.status(403).json({ error: 'Only Planners or Management Head can update department routing and SLA targets.' });
    return;
  }

  const { Head_Approver_Email, Team_Member_Emails, SLA_Target_Days } = req.body as {
    Head_Approver_Email?: string;
    Team_Member_Emails?: string[];
    SLA_Target_Days?: number;
  };

  if (!Head_Approver_Email || typeof Head_Approver_Email !== 'string' || !Head_Approver_Email.includes('@')) {
    res.status(400).json({ error: 'Valid Head_Approver_Email is required.' });
    return;
  }

  const slaDays = Number(SLA_Target_Days);
  if (!Number.isInteger(slaDays) || slaDays < 1 || slaDays > 30) {
    res.status(400).json({ error: 'SLA_Target_Days must be an integer between 1 and 30.' });
    return;
  }

  const cleanMembers = Array.isArray(Team_Member_Emails)
    ? Team_Member_Emails.map((e) => String(e).trim()).filter((e) => e.includes('@')).slice(0, 20)
    : [];

  db.prepare(`
    UPDATE Department_Roles
    SET Head_Approver_Email = ?, Team_Member_Emails = ?, SLA_Target_Days = ?
    WHERE Department_Name = ?
  `).run(Head_Approver_Email.trim(), JSON.stringify(cleanMembers), slaDays, dept);

  res.json(getAllDepartmentRoles());
});

// Master Style Tracker list with timeframe filtering
function filterStylesByTimeframe(
  styles: MasterStyleRecord[],
  timeframe: TimeframeFilter,
  refDateStr?: string,
  monthlyPlanFilter?: string
): MasterStyleRecord[] {
  if (monthlyPlanFilter && monthlyPlanFilter !== 'ALL') {
    styles = styles.filter((s) => s.Monthly_Plan === monthlyPlanFilter);
  }
  if (timeframe === 'all') return styles;

  const refDate = refDateStr && !Number.isNaN(Date.parse(refDateStr)) ? new Date(refDateStr) : new Date();
  const refYear = refDate.getUTCFullYear();
  const refMonth = refDate.getUTCMonth();
  const refDay = refDate.getUTCDate();

  return styles.filter((s) => {
    const d = new Date(s.Created_Date);
    if (Number.isNaN(d.getTime())) return true;
    if (timeframe === 'day') {
      return d.getUTCFullYear() === refYear && d.getUTCMonth() === refMonth && d.getUTCDate() === refDay;
    }
    if (timeframe === 'week') {
      const diffDays = Math.abs(refDate.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
      return diffDays <= 7;
    }
    if (timeframe === 'month') {
      const monthName = refDate.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
      const targetPlan = `${monthName} ${refYear}`;
      return (
        s.Monthly_Plan.toLowerCase() === targetPlan.toLowerCase() ||
        (d.getUTCFullYear() === refYear && d.getUTCMonth() === refMonth)
      );
    }
    if (timeframe === 'year') {
      return d.getUTCFullYear() === refYear || s.Monthly_Plan.endsWith(String(refYear));
    }
    return true;
  });
}

app.get('/api/styles', (req: AuthedRequest, res: Response) => {
  const deptRoles = getAllDepartmentRoles();
  const deptMap = new Map(deptRoles.map((d) => [d.Department_Name, d]));

  const rows = db.prepare('SELECT * FROM Master_Style_Tracker ORDER BY Last_Updated DESC').all() as unknown as MasterStyleRecord[];
  const enriched = rows.map((r) => enrichStyleWithSla(r, deptMap));

  const timeframe = (req.query.timeframe as TimeframeFilter) || 'all';
  const refDate = req.query.refDate as string | undefined;
  const monthlyPlan = req.query.monthlyPlan as string | undefined;

  const filtered = filterStylesByTimeframe(enriched, timeframe, refDate, monthlyPlan);
  res.json(filtered);
});

// Analytics & Bottleneck Matrix
app.get('/api/analytics', (req: AuthedRequest, res: Response) => {
  const deptRoles = getAllDepartmentRoles();
  const deptMap = new Map(deptRoles.map((d) => [d.Department_Name, d]));

  const rows = db.prepare('SELECT * FROM Master_Style_Tracker').all() as unknown as MasterStyleRecord[];
  const enriched = rows.map((r) => enrichStyleWithSla(r, deptMap));

  const timeframe = (req.query.timeframe as TimeframeFilter) || 'all';
  const refDate = req.query.refDate as string | undefined;
  const monthlyPlan = req.query.monthlyPlan as string | undefined;

  const styles = filterStylesByTimeframe(enriched, timeframe, refDate, monthlyPlan);
  const styleIdSet = new Set(styles.map((s) => s.Style_ID));

  const auditRows = db
    .prepare("SELECT Style_ID, Department, Action_Taken FROM Audit_History_Log WHERE Action_Taken = 'Correction Needed'")
    .all() as Array<{ Style_ID: string; Department: string; Action_Taken: string }>;

  const correctionsByDept = new Map<string, number>();
  for (const a of auditRows) {
    if (styleIdSet.has(a.Style_ID)) {
      correctionsByDept.set(a.Department, (correctionsByDept.get(a.Department) ?? 0) + 1);
    }
  }

  const departmentMatrix: DepartmentMatrixRow[] = DEPT_LIST.map((dept) => {
    const cfg = deptMap.get(dept)!;
    const statusCol = getDeptStatusCol(dept) as keyof MasterStyleRecord;

    let pendingCount = 0;
    let bottleneckCount = 0;
    let approvedCount = 0;
    let slaBreachCount = 0;
    const overdueStyles: string[] = [];

    for (const s of styles) {
      const deptStatus = s[statusCol] as DeptApprovalStatus;
      if (deptStatus === 'Pending') pendingCount++;
      if (deptStatus === 'Approved') approvedCount++;

      const isActiveBottleneck =
        s.Current_Bottleneck === dept || s.Current_Bottleneck === `Designer (Fix ${dept})`;
      if (s.Current_Bottleneck === dept) {
        bottleneckCount++;
      }
      if (isActiveBottleneck && s.SLA_Breached) {
        slaBreachCount++;
        overdueStyles.push(s.Style_ID);
      }
    }

    return {
      department: dept,
      label: dept === 'Accessories' ? 'Accessories (Trims)' : dept === 'Quality' ? 'Quality (QA)' : dept,
      headEmail: cfg.Head_Approver_Email,
      slaTargetDays: cfg.SLA_Target_Days,
      pendingCount,
      bottleneckCount,
      approvedCount,
      correctionsRaisedCount: correctionsByDept.get(dept) ?? 0,
      slaBreachCount,
      overdueStyles,
    };
  });

  const analytics: DashboardAnalytics = {
    totalPlanned: styles.length,
    readyForProduction: styles.filter((s) => s.Overall_Status === 'Ready for Production').length,
    inProgressOrPending: styles.filter(
      (s) => s.Overall_Status === 'Pending Approval' || s.Overall_Status === 'In Progress'
    ).length,
    correctionNeeded: styles.filter((s) => s.Overall_Status === 'Correction Needed').length,
    notStarted: styles.filter((s) => s.Overall_Status === 'Not Started').length,
    slaBreachTotal: styles.filter((s) => s.SLA_Breached).length,
    departmentMatrix,
  };

  res.json(analytics);
});

// Step 1: Style Intake & Task Creation (Planner Only)
app.post('/api/styles', (req: AuthedRequest, res: Response) => {
  const user = req.currentUser!;
  if (user.Role !== 'Planner') {
    res.status(403).json({ error: 'Only a Planner / Merchandiser can create new style intakes.' });
    return;
  }

  const {
    Style_ID,
    Lot_No,
    Season,
    Monthly_Plan,
    Target_Deadline,
    Assigned_Designer,
    Colorways,
    Preview_Image,
  } = req.body as {
    Style_ID?: string;
    Lot_No?: string;
    Season?: string;
    Monthly_Plan?: string;
    Target_Deadline?: string;
    Assigned_Designer?: string;
    Colorways?: string;
    Preview_Image?: string;
  };

  const cleanStyleId = String(Style_ID ?? '').trim().toUpperCase();
  const cleanLotNo = String(Lot_No ?? '').trim();
  const cleanSeason = String(Season ?? '').trim().toUpperCase();
  const cleanMonthlyPlan = String(Monthly_Plan ?? '').trim();
  const cleanDeadline = String(Target_Deadline ?? '').trim();
  const cleanDesigner = String(Assigned_Designer ?? '').trim().toLowerCase();
  const cleanColorways = String(Colorways ?? '').trim();

  if (!cleanStyleId || !/^[A-Z0-9_-]{2,24}$/.test(cleanStyleId)) {
    res.status(400).json({ error: 'Style No must be 2–24 alphanumeric/hyphen characters (e.g., OR-10).' });
    return;
  }
  if (!cleanLotNo || !cleanSeason || !cleanMonthlyPlan || !cleanDeadline || !cleanDesigner) {
    res.status(400).json({ error: 'Style No, Lot No, Season, Monthly Plan, Target Deadline, and Assigned Designer are required.' });
    return;
  }

  const existing = db.prepare('SELECT Style_ID FROM Master_Style_Tracker WHERE Style_ID = ?').get(cleanStyleId);
  if (existing) {
    res.status(409).json({ error: `Style ${cleanStyleId} already exists in Master Style Tracker.` });
    return;
  }

  const designerUser = db
    .prepare("SELECT Email, Name FROM Users WHERE LOWER(Email) = ? AND Role = 'Designer'")
    .get(cleanDesigner) as { Email: string; Name: string } | undefined;
  if (!designerUser) {
    res.status(400).json({ error: 'Assigned Designer must be a valid Designer in the team directory.' });
    return;
  }

  const allowedPreviews = [
    '/src/assets/images/techpack_hoodie_cad_1796880318728.jpg',
    '/src/assets/images/techpack_overshirt_cad_1796880319024.jpg',
    '/src/assets/images/techpack_activewear_cad_1796880320702.jpg',
  ];
  const chosenPreview =
    Preview_Image && allowedPreviews.includes(Preview_Image)
      ? Preview_Image
      : allowedPreviews[0];

  const nowIso = getNowIso();

  runTransaction(() => {
    db.prepare(`
      INSERT INTO Master_Style_Tracker (
        Style_ID, Lot_No, Season, Monthly_Plan, Created_Date, Target_Deadline,
        Assigned_Designer, Colorways, Techpack_URL, Techpack_Version,
        Overall_Status, Current_Bottleneck, Preview_Image, Last_Updated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 'V0', 'Not Started', 'Design', ?, ?)
    `).run(
      cleanStyleId,
      cleanLotNo,
      cleanSeason,
      cleanMonthlyPlan,
      nowIso,
      cleanDeadline,
      designerUser.Email,
      cleanColorways,
      chosenPreview,
      nowIso
    );

    appendAuditLog({
      styleId: cleanStyleId,
      lotNo: cleanLotNo,
      department: 'Planning',
      actionTaken: 'Style Intake Created',
      remarks: `Planned for ${cleanMonthlyPlan} (${cleanSeason}). Target deadline ${cleanDeadline}. Assigned to ${designerUser.Name}.`,
      techpackVersion: 'V0',
      updatedBy: user.Email,
    });

    createNotification({
      recipientEmail: designerUser.Email,
      recipientDepartment: 'Design',
      styleId: cleanStyleId,
      type: 'ASSIGNMENT',
      title: `New Style Assigned: ${cleanStyleId} (${cleanSeason})`,
      message: `${user.Name} assigned ${cleanStyleId} (${cleanLotNo}) with deadline ${cleanDeadline}. Open style workspace to finalize colorways & submit V1 Techpack.`,
    });
  });

  const created = db.prepare('SELECT * FROM Master_Style_Tracker WHERE Style_ID = ?').get(cleanStyleId) as unknown as MasterStyleRecord;
  res.status(201).json(created);
});

// Safe Techpack File Upload Endpoint
app.post('/api/uploads', (req: AuthedRequest, res: Response) => {
  const user = req.currentUser!;
  if (user.Role !== 'Designer') {
    res.status(403).json({ error: 'Only Designers can upload Techpack files.' });
    return;
  }

  const { filename, contentBase64 } = req.body as { filename?: string; contentBase64?: string };
  if (!filename || !contentBase64) {
    res.status(400).json({ error: 'Filename and file content are required.' });
    return;
  }

  const ext = path.extname(filename).toLowerCase();
  if (!['.pdf', '.png', '.jpg', '.jpeg'].includes(ext)) {
    res.status(400).json({ error: 'Only PDF, PNG, and JPG Techpack files are permitted.' });
    return;
  }

  const base64Body = contentBase64.includes(',') ? contentBase64.split(',')[1] : contentBase64;
  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
    res.status(400).json({ error: 'File must be between 1 byte and 4 MB.' });
    return;
  }

  const safeName = `techpack_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, safeName);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid upload path.' });
    return;
  }

  fs.writeFileSync(targetPath, buffer);
  res.status(201).json({ url: `/api/uploads/${safeName}`, filename: safeName });
});

app.get('/api/uploads/:filename', (req: AuthedRequest, res: Response) => {
  const safeBasename = path.basename(req.params.filename);
  const resolved = path.resolve(UPLOADS_DIR, safeBasename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Techpack file not found.' });
    return;
  }
  res.sendFile(resolved);
});

// Step 2 & Re-Techpack Loop: Colorway Entry & Techpack Submission / Revision (Assigned Designer Only)
app.post('/api/styles/:id/techpack', (req: AuthedRequest, res: Response) => {
  const user = req.currentUser!;
  if (user.Role !== 'Designer') {
    res.status(403).json({ error: 'Only a Designer can enter colorways and submit Techpack versions.' });
    return;
  }

  const styleId = req.params.id;
  const style = db.prepare('SELECT * FROM Master_Style_Tracker WHERE Style_ID = ?').get(styleId) as unknown as
    | MasterStyleRecord
    | undefined;

  if (!style) {
    res.status(404).json({ error: 'Style not found.' });
    return;
  }

  if (style.Assigned_Designer.toLowerCase() !== user.Email.toLowerCase()) {
    res.status(403).json({
      error: `Only the assigned designer (${style.Assigned_Designer}) can submit Techpack revisions for ${styleId}.`,
    });
    return;
  }

  if (style.Overall_Status === 'Ready for Production') {
    res.status(400).json({ error: 'Style is already Ready for Production and locked.' });
    return;
  }

  const { Colorways, Techpack_URL, Revision_Notes } = req.body as {
    Colorways?: string;
    Techpack_URL?: string;
    Revision_Notes?: string;
  };

  const cleanColorways = String(Colorways ?? '').trim();
  const cleanUrl = String(Techpack_URL ?? '').trim();
  const cleanNotes = String(Revision_Notes ?? '').trim();

  if (!cleanColorways) {
    res.status(400).json({ error: 'Colorway details are required before submitting a Techpack.' });
    return;
  }
  if (!cleanUrl || !isSafeHttpOrUploadUrl(cleanUrl)) {
    res.status(400).json({ error: 'A valid Techpack PDF upload or http(s) URL is required.' });
    return;
  }

  const currentVerNum = Number.parseInt(style.Techpack_Version.replace(/^V/i, ''), 10) || 0;
  const nextVersion = `V${currentVerNum + 1}`;
  const isRevision = currentVerNum >= 1 || style.Overall_Status === 'Correction Needed';
  const nowIso = getNowIso();

  // Reset any 'Correction Needed' statuses back to 'Pending' for re-verification
  const updatedStatuses: Record<DepartmentName, DeptApprovalStatus> = {
    Design: style.Design_Status === 'Correction Needed' ? 'Pending' : style.Design_Status,
    Fabric: style.Fabric_Status === 'Correction Needed' ? 'Pending' : style.Fabric_Status,
    CAD: style.CAD_Status === 'Correction Needed' ? 'Pending' : style.CAD_Status,
    Pattern: style.Pattern_Status === 'Correction Needed' ? 'Pending' : style.Pattern_Status,
    Accessories: style.Accessories_Status === 'Correction Needed' ? 'Pending' : style.Accessories_Status,
    Production: style.Production_Status === 'Correction Needed' ? 'Pending' : style.Production_Status,
    Quality: style.Quality_Status === 'Correction Needed' ? 'Pending' : style.Quality_Status,
    Management: style.Management_Status === 'Correction Needed' ? 'Pending' : style.Management_Status,
  };

  const nextPendingDept = DEPT_LIST.find((d) => updatedStatuses[d] === 'Pending') ?? 'Design';
  const deptRoles = getAllDepartmentRoles();
  const nextDeptRole = deptRoles.find((d) => d.Department_Name === nextPendingDept);

  runTransaction(() => {
    db.prepare(`
      UPDATE Master_Style_Tracker
      SET Colorways = ?,
          Techpack_URL = ?,
          Techpack_Version = ?,
          Overall_Status = 'Pending Approval',
          Current_Bottleneck = ?,
          Design_Status = ?,
          Fabric_Status = ?,
          CAD_Status = ?,
          Pattern_Status = ?,
          Accessories_Status = ?,
          Production_Status = ?,
          Quality_Status = ?,
          Management_Status = ?,
          Last_Updated = ?
      WHERE Style_ID = ?
    `).run(
      cleanColorways,
      cleanUrl,
      nextVersion,
      nextPendingDept,
      updatedStatuses.Design,
      updatedStatuses.Fabric,
      updatedStatuses.CAD,
      updatedStatuses.Pattern,
      updatedStatuses.Accessories,
      updatedStatuses.Production,
      updatedStatuses.Quality,
      updatedStatuses.Management,
      nowIso,
      styleId
    );

    appendAuditLog({
      styleId,
      lotNo: style.Lot_No,
      department: 'Design',
      actionTaken: isRevision ? 'Revised Techpack Submitted' : 'Techpack Submitted',
      remarks:
        cleanNotes ||
        (isRevision
          ? `Uploaded revised Techpack ${nextVersion}; Correction Needed stages reset to Pending.`
          : `Finalized colorways (${cleanColorways}) and submitted initial Techpack ${nextVersion}.`),
      techpackVersion: nextVersion,
      updatedBy: user.Email,
    });

    if (nextDeptRole) {
      createNotification({
        recipientEmail: nextDeptRole.Head_Approver_Email,
        recipientDepartment: nextPendingDept,
        styleId,
        type: 'APPROVAL_NEEDED',
        title: `${styleId} (${nextVersion}) Ready for ${nextPendingDept} Review`,
        message: `${user.Name} submitted ${nextVersion} for ${styleId}. Pipeline bottleneck is now at ${nextPendingDept}.`,
      });
    }
  });

  const updated = db.prepare('SELECT * FROM Master_Style_Tracker WHERE Style_ID = ?').get(styleId) as unknown as MasterStyleRecord;
  res.json(updated);
});

// Step 3: Department-Wise Review & Approval Loop (Department Head of active stage ONLY)
app.post('/api/styles/:id/departments/:dept/decision', (req: AuthedRequest, res: Response) => {
  const user = req.currentUser!;
  const styleId = req.params.id;
  const dept = req.params.dept as DepartmentName;

  if (!DEPT_LIST.includes(dept)) {
    res.status(400).json({ error: 'Invalid department.' });
    return;
  }

  const deptRoles = getAllDepartmentRoles();
  const deptRole = deptRoles.find((d) => d.Department_Name === dept);
  if (!deptRole) {
    res.status(404).json({ error: 'Department role configuration missing.' });
    return;
  }

  // Strict Role Lock: Only the designated Department Head for this exact department can approve/reject
  const isAuthorizedHead =
    user.Role === 'Department Head' &&
    (user.Email.toLowerCase() === deptRole.Head_Approver_Email.toLowerCase() || user.Department === dept);

  if (!isAuthorizedHead) {
    res.status(403).json({
      error: `Approval locked: Only the ${dept} Department Head (${deptRole.Head_Approver_Email}) can record a decision for ${dept}.`,
    });
    return;
  }

  const style = db.prepare('SELECT * FROM Master_Style_Tracker WHERE Style_ID = ?').get(styleId) as unknown as
    | MasterStyleRecord
    | undefined;
  if (!style) {
    res.status(404).json({ error: 'Style not found.' });
    return;
  }

  if (style.Overall_Status === 'Not Started') {
    res.status(400).json({ error: 'Designer must submit Techpack V1 before department reviews can begin.' });
    return;
  }
  if (style.Overall_Status === 'Correction Needed') {
    res.status(400).json({ error: 'Style is awaiting a revised Techpack from the Assigned Designer.' });
    return;
  }
  if (style.Overall_Status === 'Ready for Production') {
    res.status(400).json({ error: 'Style has completed all approvals and is Ready for Production.' });
    return;
  }
  if (style.Current_Bottleneck !== dept) {
    res.status(400).json({
      error: `Sequential pipeline gate: Currently awaiting ${style.Current_Bottleneck}, not ${dept}.`,
    });
    return;
  }

  const { decision, remarks } = req.body as {
    decision?: 'Approved' | 'Correction Needed';
    remarks?: string;
  };

  if (decision !== 'Approved' && decision !== 'Correction Needed') {
    res.status(400).json({ error: "Decision must be 'Approved' or 'Correction Needed'." });
    return;
  }

  const cleanRemarks = String(remarks ?? '').trim();
  if (decision === 'Correction Needed' && !cleanRemarks) {
    res.status(400).json({ error: 'Official remarks explaining the required fix are mandatory when raising a correction.' });
    return;
  }

  const statusCol = getDeptStatusCol(dept);
  const remarksCol = getDeptRemarksCol(dept);
  const nowIso = getNowIso();

  runTransaction(() => {
    if (decision === 'Approved') {
      const currentIdx = DEPT_LIST.indexOf(dept);
      let nextPendingDept: DepartmentName | null = null;
      for (let i = currentIdx + 1; i < DEPT_LIST.length; i++) {
        const candidate = DEPT_LIST[i];
        const col = getDeptStatusCol(candidate) as keyof MasterStyleRecord;
        if (style[col] !== 'Approved') {
          nextPendingDept = candidate;
          break;
        }
      }

      const nextOverall = nextPendingDept ? 'Pending Approval' : 'Ready for Production';
      const nextBottleneck = nextPendingDept ?? 'Completed';

      db.prepare(`
        UPDATE Master_Style_Tracker
        SET ${statusCol} = 'Approved',
            ${remarksCol} = ?,
            Overall_Status = ?,
            Current_Bottleneck = ?,
            Last_Updated = ?
        WHERE Style_ID = ?
      `).run(cleanRemarks || 'Approved', nextOverall, nextBottleneck, nowIso, styleId);

      appendAuditLog({
        styleId,
        lotNo: style.Lot_No,
        department: dept,
        actionTaken: 'Approved',
        remarks: cleanRemarks || `${dept} sign-off recorded.`,
        techpackVersion: style.Techpack_Version,
        updatedBy: user.Email,
      });

      if (nextPendingDept) {
        const nextRole = deptRoles.find((d) => d.Department_Name === nextPendingDept);
        if (nextRole) {
          createNotification({
            recipientEmail: nextRole.Head_Approver_Email,
            recipientDepartment: nextPendingDept,
            styleId,
            type: 'APPROVAL_NEEDED',
            title: `${styleId} Advanced to ${nextPendingDept}`,
            message: `${dept} approved ${styleId} (${style.Techpack_Version}). Please review and sign off.`,
          });
        }
      } else {
        createNotification({
          recipientEmail: style.Assigned_Designer,
          recipientDepartment: 'Design',
          styleId,
          type: 'READY_FOR_PRODUCTION',
          title: `${styleId} Ready for Production`,
          message: `All 8 departments including Management have signed off on ${styleId} (${style.Techpack_Version}).`,
        });
        createNotification({
          recipientEmail: 'uloganathan.j@technosport.in',
          recipientDepartment: 'Management',
          styleId,
          type: 'READY_FOR_PRODUCTION',
          title: `${styleId} Ready for Production`,
          message: `Final production sign-off completed for ${styleId} (${style.Lot_No}).`,
        });
      }
    } else {
      // Correction Needed (Rejection)
      const nextBottleneck = `Designer (Fix ${dept})`;
      db.prepare(`
        UPDATE Master_Style_Tracker
        SET ${statusCol} = 'Correction Needed',
            ${remarksCol} = ?,
            Overall_Status = 'Correction Needed',
            Current_Bottleneck = ?,
            Last_Updated = ?
        WHERE Style_ID = ?
      `).run(cleanRemarks, nextBottleneck, nowIso, styleId);

      appendAuditLog({
        styleId,
        lotNo: style.Lot_No,
        department: dept,
        actionTaken: 'Correction Needed',
        remarks: cleanRemarks,
        techpackVersion: style.Techpack_Version,
        updatedBy: user.Email,
      });

      createNotification({
        recipientEmail: style.Assigned_Designer,
        recipientDepartment: 'Design',
        styleId,
        type: 'CORRECTION_NEEDED',
        title: `Correction Needed: ${styleId} (${dept})`,
        message: `${dept} Head (${user.Name}) requested changes: "${cleanRemarks}". Upload revised Techpack to continue.`,
      });
    }
  });

  const updated = db.prepare('SELECT * FROM Master_Style_Tracker WHERE Style_ID = ?').get(styleId) as unknown as MasterStyleRecord;
  res.json(updated);
});

// Audit History Log (Read-only, immutable append-only log)
app.get('/api/audit-logs', (req: AuthedRequest, res: Response) => {
  const styleId = req.query.styleId as string | undefined;
  let logs: AuditHistoryEntry[];
  if (styleId) {
    logs = db
      .prepare('SELECT * FROM Audit_History_Log WHERE Style_ID = ? ORDER BY Timestamp DESC, Log_ID DESC LIMIT 200')
      .all(styleId) as unknown as AuditHistoryEntry[];
  } else {
    logs = db
      .prepare('SELECT * FROM Audit_History_Log ORDER BY Timestamp DESC, Log_ID DESC LIMIT 250')
      .all() as unknown as AuditHistoryEntry[];
  }
  res.json(logs);
});

// Comment Image Attachment Upload (All authenticated workspace users)
app.post('/api/comment-uploads', (req: AuthedRequest, res: Response) => {
  const { filename, contentBase64 } = req.body as { filename?: string; contentBase64?: string };
  if (!filename || !contentBase64) {
    res.status(400).json({ error: 'Filename and image content are required.' });
    return;
  }

  const ext = path.extname(filename).toLowerCase();
  if (!['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) {
    res.status(400).json({ error: 'Only PNG, JPG, WEBP, and GIF images can be attached to comments.' });
    return;
  }

  const base64Body = contentBase64.includes(',') ? contentBase64.split(',')[1] : contentBase64;
  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
    res.status(400).json({ error: 'Comment image must be between 1 byte and 4 MB.' });
    return;
  }

  const safeName = `comment_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, safeName);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid upload path.' });
    return;
  }

  fs.writeFileSync(targetPath, buffer);
  res.status(201).json({ url: `/api/uploads/${safeName}`, filename: safeName });
});

// Collaborative Comments & @Mentions
app.get('/api/styles/:id/comments', (req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM Style_Comments WHERE Style_ID = ? ORDER BY Created_At ASC, Comment_ID ASC')
    .all(req.params.id) as Array<{
    Comment_ID: number;
    Style_ID: string;
    Author_Email: string;
    Author_Name: string;
    Author_Role: string;
    Body: string;
    Mentions: string;
    Attachments: string;
    Created_At: string;
  }>;

  const parsed: StyleComment[] = rows.map((r) => ({
    ...r,
    Mentions: JSON.parse(r.Mentions || '[]') as string[],
    Attachments: JSON.parse(r.Attachments || '[]') as string[],
  }));
  res.json(parsed);
});

app.post('/api/styles/:id/comments', (req: AuthedRequest, res: Response) => {
  const user = req.currentUser!;
  const styleId = req.params.id;
  const style = db.prepare('SELECT Style_ID, Lot_No FROM Master_Style_Tracker WHERE Style_ID = ?').get(styleId) as
    | { Style_ID: string; Lot_No: string }
    | undefined;
  if (!style) {
    res.status(404).json({ error: 'Style not found.' });
    return;
  }

  const payload = req.body as { body?: string; attachments?: string[] };
  const bodyText = String(payload.body ?? '').trim();
  const rawAttachments = Array.isArray(payload.attachments) ? payload.attachments : [];
  const safeAttachments = rawAttachments
    .map((u) => String(u).trim())
    .filter(
      (u) =>
        /^\/api\/uploads\/[a-zA-Z0-9_.-]+\.(png|jpg|jpeg|webp|gif)$/i.test(u) ||
        /^https:\/\/drive\.google\.com\/file\/d\/[a-zA-Z0-9_-]+\/view(?:\?.*)?$/i.test(u)
    )
    .slice(0, 6);

  if (bodyText.length > 2000) {
    res.status(400).json({ error: 'Comment text must be 2000 characters or fewer.' });
    return;
  }
  if (!bodyText && safeAttachments.length === 0) {
    res.status(400).json({ error: 'Please enter a comment or attach/paste at least one image.' });
    return;
  }

  const mentionMatches = bodyText.match(/@([a-zA-Z0-9._@-]+)/g) ?? [];
  const rawMentions = Array.from(new Set(mentionMatches.map((m) => m.slice(1))));

  const deptRoles = getAllDepartmentRoles();
  const allUsers = db.prepare('SELECT Email, Name, Role, Department, Title FROM Users').all() as unknown as WorkspaceUser[];
  const nowIso = getNowIso();
  const notifMessage = bodyText || `Shared ${safeAttachments.length} image attachment(s).`;

  runTransaction(() => {
    db.prepare(`
      INSERT INTO Style_Comments (Style_ID, Author_Email, Author_Name, Author_Role, Body, Mentions, Attachments, Created_At)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      styleId,
      user.Email,
      user.Name,
      user.Department ? `${user.Role} (${user.Department})` : user.Role,
      bodyText,
      JSON.stringify(rawMentions),
      JSON.stringify(safeAttachments),
      nowIso
    );

    const notifiedEmails = new Set<string>();
    for (const token of rawMentions) {
      const lowerToken = token.toLowerCase();
      const matchedDept = deptRoles.find((d) => d.Department_Name.toLowerCase() === lowerToken);
      if (matchedDept) {
        const recipients = [matchedDept.Head_Approver_Email, ...matchedDept.Team_Member_Emails];
        for (const email of recipients) {
          if (!notifiedEmails.has(email)) {
            notifiedEmails.add(email);
            createNotification({
              recipientEmail: email,
              recipientDepartment: matchedDept.Department_Name,
              styleId,
              type: 'MENTION',
              title: `${user.Name} mentioned @${matchedDept.Department_Name} on ${styleId}`,
              message: notifMessage,
            });
          }
        }
        continue;
      }

      const matchedUser = allUsers.find(
        (u) =>
          u.Email.toLowerCase() === lowerToken ||
          u.Email.split('@')[0].toLowerCase() === lowerToken ||
          u.Name.replace(/\s+/g, '').toLowerCase() === lowerToken
      );
      if (matchedUser && !notifiedEmails.has(matchedUser.Email)) {
        notifiedEmails.add(matchedUser.Email);
        createNotification({
          recipientEmail: matchedUser.Email,
          recipientDepartment: matchedUser.Department,
          styleId,
          type: 'MENTION',
          title: `${user.Name} tagged you on ${styleId}`,
          message: notifMessage,
        });
      }
    }
  });

  const comments = db
    .prepare('SELECT * FROM Style_Comments WHERE Style_ID = ? ORDER BY Created_At ASC, Comment_ID ASC')
    .all(styleId) as Array<{
    Comment_ID: number;
    Style_ID: string;
    Author_Email: string;
    Author_Name: string;
    Author_Role: string;
    Body: string;
    Mentions: string;
    Attachments: string;
    Created_At: string;
  }>;

  res.status(201).json(
    comments.map((r) => ({
      ...r,
      Mentions: JSON.parse(r.Mentions || '[]') as string[],
      Attachments: JSON.parse(r.Attachments || '[]') as string[],
    }))
  );
});

// Notifications Feed (scoped to current user or all email alerts log)
app.get('/api/notifications', (req: AuthedRequest, res: Response) => {
  const user = req.currentUser!;
  const scope = req.query.scope as string | undefined;

  let rows: Array<{
    Notification_ID: number;
    Recipient_Email: string;
    Recipient_Department: string | null;
    Style_ID: string;
    Type: NotificationRecord['Type'];
    Title: string;
    Message: string;
    Email_Dispatched_To: string;
    Is_Read: number;
    Created_At: string;
  }>;

  if (scope === 'all') {
    rows = db
      .prepare('SELECT * FROM Notifications ORDER BY Created_At DESC, Notification_ID DESC LIMIT 100')
      .all() as typeof rows;
  } else {
    rows = db
      .prepare(
        'SELECT * FROM Notifications WHERE LOWER(Recipient_Email) = ? OR (? IS NOT NULL AND Recipient_Department = ?) ORDER BY Created_At DESC, Notification_ID DESC LIMIT 60'
      )
      .all(user.Email.toLowerCase(), user.Department, user.Department) as typeof rows;
  }

  res.json(
    rows.map((r) => ({
      ...r,
      Is_Read: Boolean(r.Is_Read),
    }))
  );
});

app.post('/api/notifications/:id/read', (req: AuthedRequest, res: Response) => {
  const id = Number.parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: 'Invalid notification id.' });
    return;
  }
  db.prepare('UPDATE Notifications SET Is_Read = 1 WHERE Notification_ID = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/notifications/mark-all-read', (req: AuthedRequest, res: Response) => {
  const user = req.currentUser!;
  db.prepare(
    'UPDATE Notifications SET Is_Read = 1 WHERE LOWER(Recipient_Email) = ? OR (? IS NOT NULL AND Recipient_Department = ?)'
  ).run(user.Email.toLowerCase(), user.Department, user.Department);
  res.json({ ok: true });
});

// Server bootstrap (Vite middleware in dev, static dist in prod)
async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AtelierFlow PLM server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
