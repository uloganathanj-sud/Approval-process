import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DepartmentName,
  DepartmentRoleRecord,
  MasterStyleRecord,
  WorkspaceUser,
} from '../src/types/plm.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DB_PATH = path.resolve(DATA_DIR, 'atelierflow.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export const DEPT_LIST: readonly DepartmentName[] = [
  'Design',
  'Fabric',
  'CAD',
  'Pattern',
  'Accessories',
  'Production',
  'Quality',
  'Management',
];

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS Users (
      Email TEXT PRIMARY KEY,
      Name TEXT NOT NULL,
      Role TEXT NOT NULL CHECK(Role IN ('Planner', 'Designer', 'Department Head', 'Team Member')),
      Department TEXT,
      Title TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Department_Roles (
      Department_Name TEXT PRIMARY KEY,
      Head_Approver_Email TEXT NOT NULL,
      Team_Member_Emails TEXT NOT NULL,
      SLA_Target_Days INTEGER NOT NULL DEFAULT 2
    );

    CREATE TABLE IF NOT EXISTS Master_Style_Tracker (
      Style_ID TEXT PRIMARY KEY,
      Lot_No TEXT NOT NULL,
      Season TEXT NOT NULL,
      Monthly_Plan TEXT NOT NULL,
      Created_Date TEXT NOT NULL,
      Target_Deadline TEXT NOT NULL,
      Assigned_Designer TEXT NOT NULL,
      Colorways TEXT NOT NULL DEFAULT '',
      Techpack_URL TEXT NOT NULL DEFAULT '',
      Techpack_Version TEXT NOT NULL DEFAULT 'V0',
      Overall_Status TEXT NOT NULL DEFAULT 'Not Started',
      Current_Bottleneck TEXT NOT NULL DEFAULT 'Design',
      Preview_Image TEXT NOT NULL DEFAULT '',
      Design_Status TEXT NOT NULL DEFAULT 'Pending',
      Design_Remarks TEXT NOT NULL DEFAULT '',
      Fabric_Status TEXT NOT NULL DEFAULT 'Pending',
      Fabric_Remarks TEXT NOT NULL DEFAULT '',
      CAD_Status TEXT NOT NULL DEFAULT 'Pending',
      CAD_Remarks TEXT NOT NULL DEFAULT '',
      Pattern_Status TEXT NOT NULL DEFAULT 'Pending',
      Pattern_Remarks TEXT NOT NULL DEFAULT '',
      Accessories_Status TEXT NOT NULL DEFAULT 'Pending',
      Accessories_Remarks TEXT NOT NULL DEFAULT '',
      Production_Status TEXT NOT NULL DEFAULT 'Pending',
      Production_Remarks TEXT NOT NULL DEFAULT '',
      Quality_Status TEXT NOT NULL DEFAULT 'Pending',
      Quality_Remarks TEXT NOT NULL DEFAULT '',
      Management_Status TEXT NOT NULL DEFAULT 'Pending',
      Management_Remarks TEXT NOT NULL DEFAULT '',
      Last_Updated TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Audit_History_Log (
      Log_ID INTEGER PRIMARY KEY AUTOINCREMENT,
      Timestamp TEXT NOT NULL,
      Style_ID TEXT NOT NULL,
      Lot_No TEXT NOT NULL,
      Department TEXT NOT NULL,
      Action_Taken TEXT NOT NULL,
      Remarks TEXT NOT NULL,
      Techpack_Version TEXT NOT NULL,
      Updated_By TEXT NOT NULL,
      FOREIGN KEY (Style_ID) REFERENCES Master_Style_Tracker(Style_ID) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Style_Comments (
      Comment_ID INTEGER PRIMARY KEY AUTOINCREMENT,
      Style_ID TEXT NOT NULL,
      Author_Email TEXT NOT NULL,
      Author_Name TEXT NOT NULL,
      Author_Role TEXT NOT NULL,
      Body TEXT NOT NULL,
      Mentions TEXT NOT NULL DEFAULT '[]',
      Attachments TEXT NOT NULL DEFAULT '[]',
      Created_At TEXT NOT NULL,
      FOREIGN KEY (Style_ID) REFERENCES Master_Style_Tracker(Style_ID) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Notifications (
      Notification_ID INTEGER PRIMARY KEY AUTOINCREMENT,
      Recipient_Email TEXT NOT NULL,
      Recipient_Department TEXT,
      Style_ID TEXT NOT NULL,
      Type TEXT NOT NULL,
      Title TEXT NOT NULL,
      Message TEXT NOT NULL,
      Email_Dispatched_To TEXT NOT NULL,
      Is_Read INTEGER NOT NULL DEFAULT 0,
      Created_At TEXT NOT NULL,
      FOREIGN KEY (Style_ID) REFERENCES Master_Style_Tracker(Style_ID) ON DELETE CASCADE
    );
  `);

  const commentColumns = db.prepare('PRAGMA table_info(Style_Comments)').all() as Array<{ name: string }>;
  if (!commentColumns.some((col) => col.name === 'Attachments')) {
    db.exec("ALTER TABLE Style_Comments ADD COLUMN Attachments TEXT NOT NULL DEFAULT '[]';");
  }

  seedInitialData();
}

function seedInitialData(): void {
  const userCount = db.prepare('SELECT COUNT(*) as cnt FROM Users').get() as { cnt: number };
  if (userCount.cnt === 0) {
    const insertUser = db.prepare(
      'INSERT INTO Users (Email, Name, Role, Department, Title) VALUES (?, ?, ?, ?, ?)'
    );
    const seedUsers: WorkspaceUser[] = [
      {
        Email: 'uloganathan.j@technosport.in',
        Name: 'Loganathan U.',
        Role: 'Planner',
        Department: null,
        Title: 'Lead Apparel Planner & Merchandiser',
      },
      {
        Email: 'maya.chen@technosport.in',
        Name: 'Maya Chen',
        Role: 'Designer',
        Department: 'Design',
        Title: 'Senior Performance Apparel Designer',
      },
      {
        Email: 'arjun.rao@technosport.in',
        Name: 'Arjun Rao',
        Role: 'Designer',
        Department: 'Design',
        Title: 'Technical Outerwear Designer',
      },
      {
        Email: 'design.head@technosport.in',
        Name: 'Elena Vance',
        Role: 'Department Head',
        Department: 'Design',
        Title: 'Head of Creative & Techpack Design',
      },
      {
        Email: 'fabric.head@technosport.in',
        Name: 'Rohan Kulkarni',
        Role: 'Department Head',
        Department: 'Fabric',
        Title: 'Head of Fabric R&D & Sourcing',
      },
      {
        Email: 'cad.head@technosport.in',
        Name: 'Sonia Patel',
        Role: 'Department Head',
        Department: 'CAD',
        Title: 'Head of Technical CAD & Grading',
      },
      {
        Email: 'pattern.head@technosport.in',
        Name: 'Vikram Nair',
        Role: 'Department Head',
        Department: 'Pattern',
        Title: 'Master Pattern Engineering Head',
      },
      {
        Email: 'trims.head@technosport.in',
        Name: 'Priya Sharma',
        Role: 'Department Head',
        Department: 'Accessories',
        Title: 'Head of Trims & Accessories',
      },
      {
        Email: 'prod.head@technosport.in',
        Name: 'Marcus Reid',
        Role: 'Department Head',
        Department: 'Production',
        Title: 'VP of Garment Production',
      },
      {
        Email: 'qa.head@technosport.in',
        Name: 'Nadia Lim',
        Role: 'Department Head',
        Department: 'Quality',
        Title: 'Head of Quality Assurance (QA)',
      },
      {
        Email: 'mgmt.head@technosport.in',
        Name: 'Siddharth Menon',
        Role: 'Department Head',
        Department: 'Management',
        Title: 'Director of Operations & Sign-Off',
      },
      {
        Email: 'kiran.mehta@technosport.in',
        Name: 'Kiran Mehta',
        Role: 'Team Member',
        Department: 'Production',
        Title: 'Junior Merchandising Coordinator',
      },
    ];

    for (const u of seedUsers) {
      insertUser.run(u.Email, u.Name, u.Role, u.Department, u.Title);
    }
  }

  const deptCount = db.prepare('SELECT COUNT(*) as cnt FROM Department_Roles').get() as { cnt: number };
  if (deptCount.cnt === 0) {
    const insertDept = db.prepare(
      'INSERT INTO Department_Roles (Department_Name, Head_Approver_Email, Team_Member_Emails, SLA_Target_Days) VALUES (?, ?, ?, ?)'
    );
    const seedDepts: DepartmentRoleRecord[] = [
      {
        Department_Name: 'Design',
        Head_Approver_Email: 'design.head@technosport.in',
        Team_Member_Emails: ['maya.chen@technosport.in', 'arjun.rao@technosport.in'],
        SLA_Target_Days: 2,
      },
      {
        Department_Name: 'Fabric',
        Head_Approver_Email: 'fabric.head@technosport.in',
        Team_Member_Emails: ['fabric.lab@technosport.in'],
        SLA_Target_Days: 3,
      },
      {
        Department_Name: 'CAD',
        Head_Approver_Email: 'cad.head@technosport.in',
        Team_Member_Emails: ['cad.team@technosport.in'],
        SLA_Target_Days: 2,
      },
      {
        Department_Name: 'Pattern',
        Head_Approver_Email: 'pattern.head@technosport.in',
        Team_Member_Emails: ['pattern.maker@technosport.in'],
        SLA_Target_Days: 3,
      },
      {
        Department_Name: 'Accessories',
        Head_Approver_Email: 'trims.head@technosport.in',
        Team_Member_Emails: ['trims.buyer@technosport.in'],
        SLA_Target_Days: 2,
      },
      {
        Department_Name: 'Production',
        Head_Approver_Email: 'prod.head@technosport.in',
        Team_Member_Emails: ['kiran.mehta@technosport.in', 'line.planning@technosport.in'],
        SLA_Target_Days: 2,
      },
      {
        Department_Name: 'Quality',
        Head_Approver_Email: 'qa.head@technosport.in',
        Team_Member_Emails: ['qa.inspector@technosport.in'],
        SLA_Target_Days: 2,
      },
      {
        Department_Name: 'Management',
        Head_Approver_Email: 'mgmt.head@technosport.in',
        Team_Member_Emails: ['uloganathan.j@technosport.in'],
        SLA_Target_Days: 1,
      },
    ];
    for (const d of seedDepts) {
      insertDept.run(
        d.Department_Name,
        d.Head_Approver_Email,
        JSON.stringify(d.Team_Member_Emails),
        d.SLA_Target_Days
      );
    }
  }

  const styleCount = db.prepare('SELECT COUNT(*) as cnt FROM Master_Style_Tracker').get() as { cnt: number };
  if (styleCount.cnt === 0) {
    const insertStyle = db.prepare(`
      INSERT INTO Master_Style_Tracker (
        Style_ID, Lot_No, Season, Monthly_Plan, Created_Date, Target_Deadline,
        Assigned_Designer, Colorways, Techpack_URL, Techpack_Version,
        Overall_Status, Current_Bottleneck, Preview_Image,
        Design_Status, Design_Remarks,
        Fabric_Status, Fabric_Remarks,
        CAD_Status, CAD_Remarks,
        Pattern_Status, Pattern_Remarks,
        Accessories_Status, Accessories_Remarks,
        Production_Status, Production_Remarks,
        Quality_Status, Quality_Remarks,
        Management_Status, Management_Remarks,
        Last_Updated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedStyles: Omit<MasterStyleRecord, 'Is_Overdue' | 'Days_Since_Update' | 'SLA_Breached'>[] = [
      {
        Style_ID: 'OR-10',
        Lot_No: 'OR-10/20',
        Season: 'SS27',
        Monthly_Plan: 'December 2026',
        Created_Date: '2026-12-02T09:30:00Z',
        Target_Deadline: '2026-12-16',
        Assigned_Designer: 'maya.chen@technosport.in',
        Colorways: 'Obsidian Black (#111827), Cobalt Slate (#1E3A8A), Heather Ash (#94A3B8)',
        Techpack_URL: 'https://specs.technosport.example/techpacks/OR-10-V2.pdf',
        Techpack_Version: 'V2',
        Overall_Status: 'Pending Approval',
        Current_Bottleneck: 'Pattern',
        Preview_Image: '/src/assets/images/techpack_hoodie_cad_1796880318728.jpg',
        Design_Status: 'Approved',
        Design_Remarks: 'V2 hood drawcord channel & raglan stitch spec verified.',
        Fabric_Status: 'Approved',
        Fabric_Remarks: '280 GSM interlock moisture-wicking lab dip approved.',
        CAD_Status: 'Approved',
        CAD_Remarks: 'XS-XXL grading tolerances locked within ±0.5cm.',
        Pattern_Status: 'Pending',
        Pattern_Remarks: '',
        Accessories_Status: 'Pending',
        Accessories_Remarks: '',
        Production_Status: 'Pending',
        Production_Remarks: '',
        Quality_Status: 'Pending',
        Quality_Remarks: '',
        Management_Status: 'Pending',
        Management_Remarks: '',
        Last_Updated: '2026-12-08T14:20:00Z',
      },
      {
        Style_ID: 'TS-204',
        Lot_No: 'TS-204/01',
        Season: 'SS27',
        Monthly_Plan: 'December 2026',
        Created_Date: '2026-12-01T11:00:00Z',
        Target_Deadline: '2026-12-12',
        Assigned_Designer: 'arjun.rao@technosport.in',
        Colorways: 'Tactical Olive (#3F4E4F), Charcoal Slate (#1E293B), Stone Khaki (#D6D3D1)',
        Techpack_URL: 'https://specs.technosport.example/techpacks/TS-204-V1.pdf',
        Techpack_Version: 'V1',
        Overall_Status: 'Correction Needed',
        Current_Bottleneck: 'Designer (Fix CAD)',
        Preview_Image: '/src/assets/images/techpack_overshirt_cad_1796880319024.jpg',
        Design_Status: 'Approved',
        Design_Remarks: 'Bellows chest pocket proportions approved.',
        Fabric_Status: 'Approved',
        Fabric_Remarks: '195 GSM ripstop nylon DWR finish cleared.',
        CAD_Status: 'Correction Needed',
        CAD_Remarks: 'Back yoke seam allowance conflicts with cuff placket spec on Size L/XL. Please update POM table.',
        Pattern_Status: 'Pending',
        Pattern_Remarks: '',
        Accessories_Status: 'Pending',
        Accessories_Remarks: '',
        Production_Status: 'Pending',
        Production_Remarks: '',
        Quality_Status: 'Pending',
        Quality_Remarks: '',
        Management_Status: 'Pending',
        Management_Remarks: '',
        Last_Updated: '2026-12-07T16:45:00Z',
      },
      {
        Style_ID: 'ATH-88',
        Lot_No: 'ATH-88/12',
        Season: 'SS27',
        Monthly_Plan: 'December 2026',
        Created_Date: '2026-11-20T08:15:00Z',
        Target_Deadline: '2026-12-10',
        Assigned_Designer: 'maya.chen@technosport.in',
        Colorways: 'Electric Cobalt (#2563EB), Pure White (#F8FAFC), Carbon (#0F172A)',
        Techpack_URL: 'https://specs.technosport.example/techpacks/ATH-88-V3.pdf',
        Techpack_Version: 'V3',
        Overall_Status: 'Ready for Production',
        Current_Bottleneck: 'Completed',
        Preview_Image: '/src/assets/images/techpack_activewear_cad_1796880320702.jpg',
        Design_Status: 'Approved',
        Design_Remarks: 'Flatlock mesh panel placement approved.',
        Fabric_Status: 'Approved',
        Fabric_Remarks: '145 GSM micro-mesh & stretch jersey lot cleared.',
        CAD_Status: 'Approved',
        CAD_Remarks: 'Marker efficiency 86.4% verified.',
        Pattern_Status: 'Approved',
        Pattern_Remarks: 'Gusset pattern fit sample signed off.',
        Accessories_Status: 'Approved',
        Accessories_Remarks: 'Reflective heat-transfer logo & braided drawcord in warehouse.',
        Production_Status: 'Approved',
        Production_Remarks: 'Line 4 SMV allocation confirmed at 14.2 mins.',
        Quality_Status: 'Approved',
        Quality_Remarks: 'AQL 1.5 wash shrinkage & seam pull tests passed.',
        Management_Status: 'Approved',
        Management_Remarks: 'Cleared for bulk cut order release.',
        Last_Updated: '2026-12-09T10:15:00Z',
      },
      {
        Style_ID: 'KN-119',
        Lot_No: 'KN-119/08',
        Season: 'FW26',
        Monthly_Plan: 'December 2026',
        Created_Date: '2026-11-24T10:00:00Z',
        Target_Deadline: '2026-12-05',
        Assigned_Designer: 'maya.chen@technosport.in',
        Colorways: 'Deep Burgundy (#7F1D1D), Midnight Navy (#172554)',
        Techpack_URL: 'https://specs.technosport.example/techpacks/KN-119-V1.pdf',
        Techpack_Version: 'V1',
        Overall_Status: 'Pending Approval',
        Current_Bottleneck: 'Quality',
        Preview_Image: '/src/assets/images/techpack_hoodie_cad_1796880318728.jpg',
        Design_Status: 'Approved',
        Design_Remarks: 'Approved.',
        Fabric_Status: 'Approved',
        Fabric_Remarks: '320 GSM brushed fleece approved.',
        CAD_Status: 'Approved',
        CAD_Remarks: 'Approved.',
        Pattern_Status: 'Approved',
        Pattern_Remarks: 'Rib cuff stretch recovery confirmed.',
        Accessories_Status: 'Approved',
        Accessories_Remarks: 'YKK #5 reverse coil zipper stock verified.',
        Production_Status: 'Approved',
        Production_Remarks: 'Sewing sequence finalized.',
        Quality_Status: 'Pending',
        Quality_Remarks: '',
        Management_Status: 'Pending',
        Management_Remarks: '',
        Last_Updated: '2026-12-04T09:00:00Z',
      },
      {
        Style_ID: 'VN-412',
        Lot_No: 'VN-412/05',
        Season: 'SS27',
        Monthly_Plan: 'January 2027',
        Created_Date: '2026-12-09T09:10:00Z',
        Target_Deadline: '2026-12-22',
        Assigned_Designer: 'arjun.rao@technosport.in',
        Colorways: 'Graphite (#334155), Signal Amber (#D97706)',
        Techpack_URL: '',
        Techpack_Version: 'V0',
        Overall_Status: 'Not Started',
        Current_Bottleneck: 'Design',
        Preview_Image: '/src/assets/images/techpack_overshirt_cad_1796880319024.jpg',
        Design_Status: 'Pending',
        Design_Remarks: '',
        Fabric_Status: 'Pending',
        Fabric_Remarks: '',
        CAD_Status: 'Pending',
        CAD_Remarks: '',
        Pattern_Status: 'Pending',
        Pattern_Remarks: '',
        Accessories_Status: 'Pending',
        Accessories_Remarks: '',
        Production_Status: 'Pending',
        Production_Remarks: '',
        Quality_Status: 'Pending',
        Quality_Remarks: '',
        Management_Status: 'Pending',
        Management_Remarks: '',
        Last_Updated: '2026-12-09T09:10:00Z',
      },
      {
        Style_ID: 'PR-305',
        Lot_No: 'PR-305/14',
        Season: 'SS27',
        Monthly_Plan: 'December 2026',
        Created_Date: '2026-12-03T13:20:00Z',
        Target_Deadline: '2026-12-18',
        Assigned_Designer: 'maya.chen@technosport.in',
        Colorways: 'Glacier Mist (#E2E8F0), Deep Teal (#0F766E)',
        Techpack_URL: 'https://specs.technosport.example/techpacks/PR-305-V1.pdf',
        Techpack_Version: 'V1',
        Overall_Status: 'Pending Approval',
        Current_Bottleneck: 'Fabric',
        Preview_Image: '/src/assets/images/techpack_activewear_cad_1796880320702.jpg',
        Design_Status: 'Approved',
        Design_Remarks: 'Laser-cut ventilation perforation pattern locked.',
        Fabric_Status: 'Pending',
        Fabric_Remarks: '',
        CAD_Status: 'Pending',
        CAD_Remarks: '',
        Pattern_Status: 'Pending',
        Pattern_Remarks: '',
        Accessories_Status: 'Pending',
        Accessories_Remarks: '',
        Production_Status: 'Pending',
        Production_Remarks: '',
        Quality_Status: 'Pending',
        Quality_Remarks: '',
        Management_Status: 'Pending',
        Management_Remarks: '',
        Last_Updated: '2026-12-05T11:30:00Z',
      },
      {
        Style_ID: 'CR-072',
        Lot_No: 'CR-072/03',
        Season: 'SS27',
        Monthly_Plan: 'January 2027',
        Created_Date: '2026-12-04T15:00:00Z',
        Target_Deadline: '2026-12-20',
        Assigned_Designer: 'arjun.rao@technosport.in',
        Colorways: 'Jet Black (#09090B), Sandstorm (#D6CFC7)',
        Techpack_URL: 'https://specs.technosport.example/techpacks/CR-072-V2.pdf',
        Techpack_Version: 'V2',
        Overall_Status: 'Pending Approval',
        Current_Bottleneck: 'Accessories',
        Preview_Image: '/src/assets/images/techpack_overshirt_cad_1796880319024.jpg',
        Design_Status: 'Approved',
        Design_Remarks: 'Storm flap snap spacing verified.',
        Fabric_Status: 'Approved',
        Fabric_Remarks: '3-layer bonded membrane waterproof test passed.',
        CAD_Status: 'Approved',
        CAD_Remarks: 'Seam tape width allowance added to pattern.',
        Pattern_Status: 'Approved',
        Pattern_Remarks: 'Articulated elbow darts verified.',
        Accessories_Status: 'Pending',
        Accessories_Remarks: '',
        Production_Status: 'Pending',
        Production_Remarks: '',
        Quality_Status: 'Pending',
        Quality_Remarks: '',
        Management_Status: 'Pending',
        Management_Remarks: '',
        Last_Updated: '2026-12-08T17:10:00Z',
      },
      {
        Style_ID: 'LX-510',
        Lot_No: 'LX-510/19',
        Season: 'FW26',
        Monthly_Plan: 'November 2026',
        Created_Date: '2026-11-05T10:00:00Z',
        Target_Deadline: '2026-11-28',
        Assigned_Designer: 'maya.chen@technosport.in',
        Colorways: 'Forest Pine (#14532D), Charcoal (#1E293B)',
        Techpack_URL: 'https://specs.technosport.example/techpacks/LX-510-V2.pdf',
        Techpack_Version: 'V2',
        Overall_Status: 'Ready for Production',
        Current_Bottleneck: 'Completed',
        Preview_Image: '/src/assets/images/techpack_hoodie_cad_1796880318728.jpg',
        Design_Status: 'Approved',
        Design_Remarks: 'Approved.',
        Fabric_Status: 'Approved',
        Fabric_Remarks: 'Approved.',
        CAD_Status: 'Approved',
        CAD_Remarks: 'Approved.',
        Pattern_Status: 'Approved',
        Pattern_Remarks: 'Approved.',
        Accessories_Status: 'Approved',
        Accessories_Remarks: 'Approved.',
        Production_Status: 'Approved',
        Production_Remarks: 'Approved.',
        Quality_Status: 'Approved',
        Quality_Remarks: 'Approved.',
        Management_Status: 'Approved',
        Management_Remarks: 'Final sign-off logged.',
        Last_Updated: '2026-11-26T18:00:00Z',
      },
    ];

    for (const s of seedStyles) {
      insertStyle.run(
        s.Style_ID, s.Lot_No, s.Season, s.Monthly_Plan, s.Created_Date, s.Target_Deadline,
        s.Assigned_Designer, s.Colorways, s.Techpack_URL, s.Techpack_Version,
        s.Overall_Status, s.Current_Bottleneck, s.Preview_Image,
        s.Design_Status, s.Design_Remarks,
        s.Fabric_Status, s.Fabric_Remarks,
        s.CAD_Status, s.CAD_Remarks,
        s.Pattern_Status, s.Pattern_Remarks,
        s.Accessories_Status, s.Accessories_Remarks,
        s.Production_Status, s.Production_Remarks,
        s.Quality_Status, s.Quality_Remarks,
        s.Management_Status, s.Management_Remarks,
        s.Last_Updated
      );
    }

    const insertAudit = db.prepare(`
      INSERT INTO Audit_History_Log (Timestamp, Style_ID, Lot_No, Department, Action_Taken, Remarks, Techpack_Version, Updated_By)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedAudits = [
      ['2026-12-02T09:30:00Z', 'OR-10', 'OR-10/20', 'Planning', 'Style Intake Created', 'Assigned to Maya Chen for SS27 December drop.', 'V0', 'uloganathan.j@technosport.in'],
      ['2026-12-03T11:15:00Z', 'OR-10', 'OR-10/20', 'Design', 'Techpack Submitted', 'Initial V1 techpack and 3 core colorways uploaded.', 'V1', 'maya.chen@technosport.in'],
      ['2026-12-04T10:05:00Z', 'OR-10', 'OR-10/20', 'Design', 'Approved', 'Design aesthetics and stitch callouts verified.', 'V1', 'design.head@technosport.in'],
      ['2026-12-05T15:40:00Z', 'OR-10', 'OR-10/20', 'Fabric', 'Correction Needed', 'Interlock GSM spec missing pilling test requirement; please revise to 280 GSM.', 'V1', 'fabric.head@technosport.in'],
      ['2026-12-06T12:20:00Z', 'OR-10', 'OR-10/20', 'Design', 'Revised Techpack Submitted', 'Updated fabric spec sheet to 280 GSM interlock per Fabric QA feedback.', 'V2', 'maya.chen@technosport.in'],
      ['2026-12-07T09:45:00Z', 'OR-10', 'OR-10/20', 'Fabric', 'Approved', '280 GSM interlock moisture-wicking lab dip approved.', 'V2', 'fabric.head@technosport.in'],
      ['2026-12-08T14:20:00Z', 'OR-10', 'OR-10/20', 'CAD', 'Approved', 'XS-XXL grading tolerances locked within ±0.5cm.', 'V2', 'cad.head@technosport.in'],
      ['2026-12-01T11:00:00Z', 'TS-204', 'TS-204/01', 'Planning', 'Style Intake Created', 'Utility overshirt intake created for SS27.', 'V0', 'uloganathan.j@technosport.in'],
      ['2026-12-02T16:00:00Z', 'TS-204', 'TS-204/01', 'Design', 'Techpack Submitted', 'Uploaded V1 CAD and ripstop fabric colorway matrix.', 'V1', 'arjun.rao@technosport.in'],
      ['2026-12-04T11:30:00Z', 'TS-204', 'TS-204/01', 'Design', 'Approved', 'Bellows chest pocket proportions approved.', 'V1', 'design.head@technosport.in'],
      ['2026-12-05T14:10:00Z', 'TS-204', 'TS-204/01', 'Fabric', 'Approved', '195 GSM ripstop nylon DWR finish cleared.', 'V1', 'fabric.head@technosport.in'],
      ['2026-12-07T16:45:00Z', 'TS-204', 'TS-204/01', 'CAD', 'Correction Needed', 'Back yoke seam allowance conflicts with cuff placket spec on Size L/XL. Please update POM table.', 'V1', 'cad.head@technosport.in'],
      ['2026-11-20T08:15:00Z', 'ATH-88', 'ATH-88/12', 'Planning', 'Style Intake Created', 'SS27 activewear set intake created.', 'V0', 'uloganathan.j@technosport.in'],
      ['2026-12-09T10:15:00Z', 'ATH-88', 'ATH-88/12', 'Management', 'Approved', 'Cleared for bulk cut order release.', 'V3', 'mgmt.head@technosport.in'],
      ['2026-12-09T09:10:00Z', 'VN-412', 'VN-412/05', 'Planning', 'Style Intake Created', 'New intake assigned to Arjun Rao.', 'V0', 'uloganathan.j@technosport.in'],
      ['2026-12-04T09:00:00Z', 'KN-119', 'KN-119/08', 'Production', 'Approved', 'Sewing sequence finalized. Forwarded to Quality (QA).', 'V1', 'prod.head@technosport.in'],
    ];

    for (const a of seedAudits) {
      insertAudit.run(...a);
    }

    const insertComment = db.prepare(`
      INSERT INTO Style_Comments (Style_ID, Author_Email, Author_Name, Author_Role, Body, Mentions, Created_At)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertComment.run(
      'OR-10',
      'cad.head@technosport.in',
      'Sonia Patel',
      'Department Head (CAD)',
      '@Pattern Please verify the raglan sleeve ease on Size M before advancing to @Accessories.',
      JSON.stringify(['Pattern', 'Accessories']),
      '2026-12-08T14:25:00Z'
    );
    insertComment.run(
      'TS-204',
      'cad.head@technosport.in',
      'Sonia Patel',
      'Department Head (CAD)',
      '@arjun.rao@technosport.in Uploaded annotated POM screenshot in CAD folder—please bump to V2 once back yoke allowance is adjusted.',
      JSON.stringify(['arjun.rao@technosport.in']),
      '2026-12-07T16:50:00Z'
    );

    const insertNotif = db.prepare(`
      INSERT INTO Notifications (Recipient_Email, Recipient_Department, Style_ID, Type, Title, Message, Email_Dispatched_To, Is_Read, Created_At)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertNotif.run(
      'pattern.head@technosport.in',
      'Pattern',
      'OR-10',
      'APPROVAL_NEEDED',
      'OR-10 Ready for Pattern Review (V2)',
      'CAD approved OR-10 (OR-10/20). Bottleneck shifted to Pattern.',
      'pattern.head@technosport.in',
      0,
      '2026-12-08T14:20:00Z'
    );
    insertNotif.run(
      'arjun.rao@technosport.in',
      'Design',
      'TS-204',
      'CORRECTION_NEEDED',
      'Correction Needed on TS-204 (CAD)',
      'CAD Head flagged POM table seam allowance conflict on Size L/XL. Revised Techpack V2 required.',
      'arjun.rao@technosport.in',
      0,
      '2026-12-07T16:45:00Z'
    );
    insertNotif.run(
      'arjun.rao@technosport.in',
      'Design',
      'VN-412',
      'ASSIGNMENT',
      'New Style Assigned: VN-412 (SS27)',
      'Planner Loganathan U. assigned VN-412/05 (Target: 2026-12-22). Enter colorways & submit V1 techpack.',
      'arjun.rao@technosport.in',
      0,
      '2026-12-09T09:10:00Z'
    );
    insertNotif.run(
      'qa.head@technosport.in',
      'Quality',
      'KN-119',
      'APPROVAL_NEEDED',
      'SLA Alert: KN-119 Pending Quality Sign-Off',
      'KN-119/08 has exceeded target deadline 2026-12-05 and Quality SLA.',
      'qa.head@technosport.in',
      0,
      '2026-12-09T08:00:00Z'
    );
  }
}
