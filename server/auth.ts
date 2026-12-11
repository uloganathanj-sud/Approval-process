import type { NextFunction, Request, Response } from 'express';
import { getAuth } from 'firebase-admin/auth';
import { config, isAllowedEmail } from './config.ts';
import { firebaseApp } from './firebase.ts';
import { getStore } from './store.ts';
import type { WorkspaceUser } from '../src/types/plm.ts';

/**
 * Sign-in flow:
 *  1. The browser signs in with Google through Firebase Auth and gets an ID token.
 *  2. POST /api/session verifies the token here (signature, project, email verified,
 *     company domain) and exchanges it for an httpOnly session cookie.
 *  3. Every /api request is authenticated from that cookie. Nothing the browser
 *     sends (headers, body) can choose who the user is.
 */

export const SESSION_COOKIE = '__session'; // the only cookie name Firebase Hosting forwards
const DEV_PREFIX = 'dev:';

export interface AuthedRequest extends Request {
  currentUser?: SessionUser;
}

export interface SessionUser extends WorkspaceUser {
  Is_Admin: boolean;
  Listed: boolean; // false = allowed domain but not in the Users list (view + comment only)
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const k = part.slice(0, i).trim();
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignore malformed */ }
  }
  return out;
}

function cookieHeader(value: string, maxAgeSec: number): string {
  return [
    `${SESSION_COOKIE}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
    'SameSite=Strict',
    config.isProduction ? 'Secure' : '',
  ].filter(Boolean).join('; ');
}

/** Looks up the person in the Users list; unlisted company accounts become view-only Team Members. */
export async function resolveUser(email: string, displayName?: string): Promise<SessionUser | null> {
  const lower = email.toLowerCase();
  const record = await getStore().get<WorkspaceUser & { Is_Admin?: boolean; Active?: boolean } & Record<string, unknown>>('users', lower);
  const isEnvAdmin = config.adminEmails.includes(lower);
  if (record && record.Active !== false) {
    return { ...record, Email: lower, Is_Admin: Boolean(record.Is_Admin) || isEnvAdmin, Listed: true };
  }
  if (record && record.Active === false && !isEnvAdmin) return null;
  if (!isEnvAdmin && !config.allowUnlistedUsers) return null;
  return {
    Email: lower,
    Name: displayName || lower.split('@')[0],
    Role: 'Team Member',
    Department: null,
    Title: isEnvAdmin ? 'Administrator' : 'Viewer',
    Is_Admin: isEnvAdmin,
    Listed: false,
  };
}

/** POST /api/session  { idToken } */
export async function createSession(req: Request, res: Response): Promise<void> {
  const idToken = String((req.body as { idToken?: string })?.idToken ?? '');
  if (!idToken) {
    res.status(400).json({ error: 'Missing sign-in token.' });
    return;
  }
  const auth = getAuth(firebaseApp());
  let decoded;
  try {
    decoded = await auth.verifyIdToken(idToken, true);
  } catch {
    res.status(401).json({ error: 'Google sign-in could not be verified. Please try again.' });
    return;
  }
  const email = String(decoded.email ?? '').toLowerCase();
  if (!email || decoded.email_verified !== true) {
    res.status(403).json({ error: 'Your Google account email is not verified.' });
    return;
  }
  if (!isAllowedEmail(email)) {
    res.status(403).json({ error: `Only ${config.allowedDomains.map((d) => '@' + d).join(', ')} accounts can use this portal.` });
    return;
  }
  // Only exchange recently issued tokens (Firebase recommendation for session cookies).
  if (Date.now() / 1000 - Number(decoded.auth_time) > 5 * 60) {
    res.status(401).json({ error: 'Sign-in expired. Please sign in again.' });
    return;
  }
  const user = await resolveUser(email, decoded.name as string | undefined);
  if (!user) {
    res.status(403).json({ error: `${email} does not have access. Ask an admin to add you.` });
    return;
  }
  const expiresIn = config.sessionDays * 24 * 60 * 60 * 1000;
  const cookie = await auth.createSessionCookie(idToken, { expiresIn });
  res.setHeader('Set-Cookie', cookieHeader(cookie, expiresIn / 1000));
  res.json({ user });
}

/** POST /api/dev-session  { email }  — local development only. */
export async function createDevSession(req: Request, res: Response): Promise<void> {
  if (!config.devLogin) {
    res.status(404).json({ error: 'Not found.' });
    return;
  }
  const email = String((req.body as { email?: string })?.email ?? '').trim().toLowerCase();
  const user = email ? await resolveUser(email) : null;
  if (!user) {
    res.status(403).json({ error: 'Unknown user.' });
    return;
  }
  res.setHeader('Set-Cookie', cookieHeader(DEV_PREFIX + email, 7 * 24 * 3600));
  res.json({ user });
}

export function clearSession(_req: Request, res: Response): void {
  res.setHeader('Set-Cookie', cookieHeader('', 0));
  res.json({ ok: true });
}

async function userFromCookie(req: Request): Promise<SessionUser | null> {
  const cookie = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!cookie) return null;
  if (cookie.startsWith(DEV_PREFIX)) {
    return config.devLogin ? resolveUser(cookie.slice(DEV_PREFIX.length)) : null;
  }
  try {
    const decoded = await getAuth(firebaseApp()).verifySessionCookie(cookie, false);
    const email = String(decoded.email ?? '').toLowerCase();
    if (!email || !isAllowedEmail(email)) return null;
    return resolveUser(email, decoded.name as string | undefined);
  } catch {
    return null;
  }
}

/** Express middleware: rejects unauthenticated /api calls with 401. */
export async function requireUser(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await userFromCookie(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in.' });
      return;
    }
    req.currentUser = user;
    next();
  } catch (err) {
    next(err);
  }
}

/** Optional variant used by GET /api/session. */
export async function optionalUser(req: Request): Promise<SessionUser | null> {
  try {
    return await userFromCookie(req);
  } catch {
    return null;
  }
}

/**
 * CSRF defence in depth (the cookie is already SameSite=Strict): state-changing
 * requests must be JSON and, when the browser sends an Origin, it must be ours.
 */
export function csrfGuard(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* invalid */ }
    const expected = req.headers['x-forwarded-host'] || req.headers.host;
    if (!host || host !== expected) {
      res.status(403).json({ error: 'Cross-site request blocked.' });
      return;
    }
  }
  if (req.headers['content-length'] !== '0' && req.headers['content-length'] && !req.is('application/json')) {
    res.status(415).json({ error: 'Requests must be JSON.' });
    return;
  }
  next();
}
