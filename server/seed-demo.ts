import {
  DEPARTMENTS,
  type DepartmentName,
  type DeptApprovalStatus,
  type MasterStyleRecord,
  type OverallStatus,
  type WorkspaceUser,
} from '../src/types/plm.ts';
import { getStore, newId } from './store.ts';

/**
 * Sample data for demos and local development only (SEED_DEMO_DATA=true).
 * Uses @example.com addresses so it can never be confused with real staff.
 * Department heads are <department>.head@example.com (e.g. merch.head@example.com).
 */
export async function seedDemoData(): Promise<void> {
  const store = getStore();
  if ((await store.list('styles', { limit: 1 })).length > 0) return;

  const users: WorkspaceUser[] = [
    { Email: 'planner@example.com', Name: 'Demo Planner', Role: 'Planner', Department: null, Title: 'Merchandiser' },
    { Email: 'maya.chen@example.com', Name: 'Maya Chen', Role: 'Designer', Department: 'Design', Title: 'Senior Designer' },
    { Email: 'arjun.rao@example.com', Name: 'Arjun Rao', Role: 'Designer', Department: 'Design', Title: 'Designer' },
    { Email: 'kiran.mehta@example.com', Name: 'Kiran Mehta', Role: 'Team Member', Department: null, Title: 'Production Coordinator' },
    ...DEPARTMENTS.map((d): WorkspaceUser => ({
      Email: `${d.toLowerCase()}.head@example.com`, Name: `${d} Head`, Role: 'Department Head', Department: d, Title: `${d} approver`,
    })),
  ];
  for (const u of users) await store.set('users', u.Email, { ...u, Is_Admin: u.Role === 'Planner', Active: true });
  for (const d of DEPARTMENTS) {
    await store.set('departmentRoles', d, {
      Department_Name: d, Head_Approver_Email: `${d.toLowerCase()}.head@example.com`, Team_Member_Emails: [], SLA_Target_Days: 2,
    });
  }

  const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
  const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const plan = new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const make = (p: {
    id: string; sample: string; desc: string; designer: string; designerName: string; approvedUpTo: number;
    status: OverallStatus; correction?: { dept: DepartmentName; remarks: string }; version: string; image: string; updated: number;
  }) => {
    const style: Record<string, unknown> = {
      Style_ID: p.id, Sample_No: p.sample, Style_Description: p.desc, Designer_Name: p.designerName, Bar: 'A',
      Production_Type: 'INHOUSE', Lot_No: '', Season: 'SS27', Monthly_Plan: plan, Created_Date: daysAgo(p.updated + 3),
      Target_Deadline: inDays(10 - p.updated), Assigned_Designer: p.designer, Colorways: 'Carbon Black (#0F172A), Cobalt Blue (#2563EB)',
      Techpack_URL: p.version === 'V0' ? '' : `https://example.com/techpacks/${p.id}-${p.version}.pdf`, Techpack_Version: p.version,
      Overall_Status: p.status, Preview_Image: p.image, Last_Updated: daysAgo(p.updated), Created_By: 'planner@example.com',
    };
    DEPARTMENTS.forEach((d, i) => {
      const st: DeptApprovalStatus = i < p.approvedUpTo ? 'Approved' : p.correction?.dept === d ? 'Correction Needed' : 'Pending';
      style[`${d}_Status`] = st;
      style[`${d}_Remarks`] = st === 'Approved' ? 'Approved' : st === 'Correction Needed' ? p.correction!.remarks : '';
    });
    const next = DEPARTMENTS[p.approvedUpTo];
    style.Current_Bottleneck = p.status === 'Ready for Production' ? 'Completed'
      : p.correction ? `Designer (Fix ${p.correction.dept})` : p.status === 'Not Started' ? 'Design' : next;
    return style as unknown as MasterStyleRecord;
  };
  const hoodie = '/src/assets/images/techpack_hoodie_cad_1796880318728.jpg';
  const shirt = '/src/assets/images/techpack_overshirt_cad_1796880319024.jpg';
  const tee = '/src/assets/images/techpack_activewear_cad_1796880320702.jpg';
  const styles = [
    make({ id: 'OR-10', sample: 'SAM381', desc: 'MENS ZIP HOODIE', designer: 'maya.chen@example.com', designerName: 'Maya Chen', approvedUpTo: 2, status: 'Pending Approval', version: 'V2', image: hoodie, updated: 1 }),
    make({ id: 'TS-204', sample: 'NILL', desc: 'MENS OVERSHIRT', designer: 'arjun.rao@example.com', designerName: 'Arjun Rao', approvedUpTo: 3, status: 'Correction Needed', correction: { dept: 'Merch', remarks: 'Update the costing sheet for the new trims.' }, version: 'V1', image: shirt, updated: 2 }),
    make({ id: 'PR-305', sample: 'SAM402', desc: 'MENS TRAINING TEE', designer: 'maya.chen@example.com', designerName: 'Maya Chen', approvedUpTo: 0, status: 'Pending Approval', version: 'V1', image: tee, updated: 4 }),
    make({ id: 'NW-0', sample: 'NILL', desc: 'MENS TRACK PANT', designer: 'arjun.rao@example.com', designerName: 'Arjun Rao', approvedUpTo: DEPARTMENTS.length, status: 'Ready for Production', version: 'V1', image: tee, updated: 6 }),
    make({ id: 'KD-12', sample: 'NILL', desc: 'BOYS CREW NECK', designer: 'maya.chen@example.com', designerName: 'Maya Chen', approvedUpTo: 0, status: 'Not Started', version: 'V0', image: tee, updated: 0 }),
  ];
  for (const s of styles) {
    await store.set('styles', s.Style_ID, { ...s });
    const id = newId();
    await store.set('auditLog', id, {
      Log_ID: id, Timestamp: s.Created_Date, Style_ID: s.Style_ID, Lot_No: s.Lot_No, Department: 'Planning',
      Action_Taken: 'Style Intake Created', Remarks: `Demo style ${s.Style_Description}.`, Techpack_Version: 'V0',
      Updated_By: 'planner@example.com', Attachment_URL: '',
    });
  }
}
