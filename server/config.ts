import fs from 'node:fs';
import path from 'node:path';

/**
 * All runtime settings come from environment variables (see .env.example and DEPLOYMENT.md).
 */

function readFirebaseWebConfig(): { projectId?: string; storageBucket?: string; firestoreDatabaseId?: string } {
  try {
    const file = path.resolve(process.cwd(), 'firebase-applet-config.json');
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

const web = readFirebaseWebConfig();
const isProduction = process.env.NODE_ENV === 'production';

function list(value: string | undefined): string[] {
  return String(value ?? '')
    .split(/[,;\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

export const config = {
  isProduction,
  port: Number(process.env.PORT) || 3000,

  /** Public URL of the app, used for links in emails. */
  appUrl: (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL' ? process.env.APP_URL : '').replace(/\/+$/, ''),

  /** Google Workspace domain(s) allowed to sign in, e.g. "technosport.in". */
  allowedDomains: list(process.env.ALLOWED_DOMAINS ?? 'technosport.in'),
  /** Always treated as admins (can manage users and department routing). */
  adminEmails: list(process.env.ADMIN_EMAILS),
  /** People in an allowed domain but not in the Users list get view + comment access. */
  allowUnlistedUsers: bool(process.env.ALLOW_UNLISTED_USERS, true),

  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || web.projectId || '',
  firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID || web.firestoreDatabaseId || '(default)',
  storageBucket: process.env.STORAGE_BUCKET ?? web.storageBucket ?? '',

  /** "firestore" (production) or "memory" (local development; saved to data/dev-store.json). */
  dataBackend: (process.env.DATA_BACKEND || (isProduction ? 'firestore' : 'memory')) as 'firestore' | 'memory',
  /** "gcs" (Cloud Storage bucket) or "local" (data/uploads folder, development only). */
  fileBackend: (process.env.FILE_BACKEND || (isProduction ? 'gcs' : 'local')) as 'gcs' | 'local',

  /** Developer-only login without Google. Can never be enabled in production. */
  devLogin: !isProduction && bool(process.env.DEV_LOGIN, false),
  seedDemoData: bool(process.env.SEED_DEMO_DATA, false),

  sessionDays: Math.min(Math.max(Number(process.env.SESSION_DAYS) || 7, 1), 14),

  smtp: {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT) || 465,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || process.env.SMTP_USER || '',
  },

  /** Shared secret for the scheduled SLA digest endpoint (Cloud Scheduler). */
  cronSecret: process.env.CRON_SECRET || '',
};

export function isAllowedEmail(email: string): boolean {
  const domain = email.toLowerCase().split('@')[1] ?? '';
  return config.allowedDomains.length === 0 || config.allowedDomains.includes(domain);
}
