export const DEPARTMENTS = [
  'Design',
  'Fabric',
  'CAD',
  'Pattern',
  'Accessories',
  'Production',
  'Quality',
  'Management',
] as const;

export type DepartmentName = (typeof DEPARTMENTS)[number];

export const DEPARTMENT_LABELS: Record<DepartmentName, string> = {
  Design: 'Design',
  Fabric: 'Fabric',
  CAD: 'CAD',
  Pattern: 'Pattern',
  Accessories: 'Accessories (Trims)',
  Production: 'Production',
  Quality: 'Quality (QA)',
  Management: 'Management',
};

export type DeptApprovalStatus = 'Pending' | 'Approved' | 'Correction Needed';

export type OverallStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Pending Approval'
  | 'Correction Needed'
  | 'Ready for Production';

export type UserRole = 'Planner' | 'Designer' | 'Department Head' | 'Team Member';

export interface WorkspaceUser {
  Email: string;
  Name: string;
  Role: UserRole;
  Department: DepartmentName | null;
  Title: string;
  /** Admins manage users and department routing. */
  Is_Admin?: boolean;
  /** false = deactivated; the person can no longer sign in. */
  Active?: boolean;
  /** Set on the signed-in user only: false when the person is not in the Users list (view-only). */
  Listed?: boolean;
}

export interface SessionInfo {
  user: WorkspaceUser | null;
  devLogin: boolean;
  allowedDomains: string[];
  demoUsers?: WorkspaceUser[];
}

export interface DepartmentRoleRecord {
  Department_Name: DepartmentName;
  Head_Approver_Email: string;
  Team_Member_Emails: string[];
  SLA_Target_Days: number;
}

export interface MasterStyleRecord {
  Style_ID: string;
  Lot_No: string;
  Season: string;
  Monthly_Plan: string;
  Created_Date: string;
  Target_Deadline: string;
  Assigned_Designer: string;
  Colorways: string;
  Techpack_URL: string;
  Techpack_Version: string;
  Overall_Status: OverallStatus;
  Current_Bottleneck: string;
  Preview_Image: string;
  Design_Status: DeptApprovalStatus;
  Design_Remarks: string;
  Fabric_Status: DeptApprovalStatus;
  Fabric_Remarks: string;
  CAD_Status: DeptApprovalStatus;
  CAD_Remarks: string;
  Pattern_Status: DeptApprovalStatus;
  Pattern_Remarks: string;
  Accessories_Status: DeptApprovalStatus;
  Accessories_Remarks: string;
  Production_Status: DeptApprovalStatus;
  Production_Remarks: string;
  Quality_Status: DeptApprovalStatus;
  Quality_Remarks: string;
  Management_Status: DeptApprovalStatus;
  Management_Remarks: string;
  Last_Updated: string;
  Created_By?: string;
  // Computed server-side SLA flags
  Is_Overdue?: boolean;
  Days_Since_Update?: number;
  SLA_Breached?: boolean;
}

export interface AuditHistoryEntry {
  Log_ID: string;
  Timestamp: string;
  Style_ID: string;
  Lot_No: string;
  Department: string;
  Action_Taken: string;
  Remarks: string;
  Techpack_Version: string;
  Updated_By: string;
  Attachment_URL?: string;
}

export interface StyleComment {
  Comment_ID: string;
  Style_ID: string;
  Author_Email: string;
  Author_Name: string;
  Author_Role: string;
  Body: string;
  Mentions: string[];
  Attachments: string[];
  Created_At: string;
}

export interface NotificationRecord {
  Notification_ID: string;
  Recipient_Email: string;
  Recipient_Department: string | null;
  Style_ID: string;
  Type: 'ASSIGNMENT' | 'APPROVAL_NEEDED' | 'CORRECTION_NEEDED' | 'READY_FOR_PRODUCTION' | 'MENTION';
  Title: string;
  Message: string;
  Email_Dispatched_To: string;
  Is_Read: boolean;
  Created_At: string;
}

export type TimeframeFilter = 'all' | 'day' | 'week' | 'month' | 'year';

export interface DepartmentMatrixRow {
  department: DepartmentName;
  label: string;
  headEmail: string;
  slaTargetDays: number;
  pendingCount: number;
  bottleneckCount: number;
  approvedCount: number;
  correctionsRaisedCount: number;
  slaBreachCount: number;
  overdueStyles: string[];
}

export interface DashboardAnalytics {
  totalPlanned: number;
  readyForProduction: number;
  inProgressOrPending: number;
  correctionNeeded: number;
  notStarted: number;
  slaBreachTotal: number;
  departmentMatrix: DepartmentMatrixRow[];
}
