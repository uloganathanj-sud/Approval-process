/**
 * Apps Script build replacement for googleDrive.ts (swapped in by vite.config.ts).
 * There is no Firebase here: the page is already signed in as the Workspace user, and
 * Code.gs saves uploads to the portal's Drive folder and serves image previews.
 */
import { plmApi } from './api.ts';

export interface User {
  email: string | null;
}

export const SCOPES: string[] = [];

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export function initDriveAuth(): () => void {
  return () => undefined;
}

export async function googleDriveSignIn(): Promise<{ user: User; accessToken: string; idToken: string }> {
  throw new Error('Not used in the Apps Script version.');
}

export async function googleDriveSignOut(): Promise<void> {
  /* nothing to do */
}

export function getDriveAccessToken(): string | null {
  return null;
}

export function extractDriveFileId(url: string): string | null {
  const match = url.match(/^https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)\/view/);
  return match ? match[1] : null;
}

export async function uploadFileToGoogleDrive(): Promise<DriveFileItem> {
  throw new Error('Not used in the Apps Script version.');
}

export async function listDriveFiles(): Promise<DriveFileItem[]> {
  return [];
}

export async function deleteDriveFile(): Promise<void> {
  throw new Error('Not used in the Apps Script version.');
}

export async function fetchDriveMediaObjectUrl(fileId: string): Promise<string> {
  const { mimeType, base64 } = await plmApi.getFileContent(fileId);
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}
