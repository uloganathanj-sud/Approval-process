import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
// Access token strictly cached in memory only (never localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedFolderId: string | null = null;

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export function initDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthDisconnected?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        cachedFolderId = null;
        onAuthDisconnected?.();
      }
    } else {
      cachedAccessToken = null;
      cachedFolderId = null;
      onAuthDisconnected?.();
    }
  });
}

/**
 * Google sign-in. Also used to log in to the portal: the caller sends the Firebase ID token
 * to the server, which verifies it. `hostedDomain` pre-selects the company Google account.
 */
export async function googleDriveSignIn(hostedDomain?: string): Promise<{ user: User; accessToken: string; idToken: string }> {
  try {
    isSigningIn = true;
    provider.setCustomParameters({ prompt: 'select_account', ...(hostedDomain ? { hd: hostedDomain } : {}) });
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Drive access token.');
    }
    cachedAccessToken = credential.accessToken;
    cachedFolderId = null;
    const idToken = await result.user.getIdToken(true);
    return { user: result.user, accessToken: cachedAccessToken, idToken };
  } finally {
    isSigningIn = false;
  }
}

export async function googleDriveSignOut(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
  cachedFolderId = null;
}

export function getDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function extractDriveFileId(url: string): string | null {
  const match = url.match(/^https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)\/view/);
  return match ? match[1] : null;
}

async function ensureAppFolder(accessToken: string): Promise<string> {
  if (cachedFolderId) return cachedFolderId;

  const query = encodeURIComponent(
    "name = 'Approval Process Techpacks' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&spaces=drive`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!searchRes.ok) {
    throw new Error('Failed to check Google Drive folder.');
  }
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string; name: string }> };
  if (searchData.files && searchData.files.length > 0) {
    cachedFolderId = searchData.files[0].id;
    return cachedFolderId;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'Approval Process Techpacks',
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error('Failed to create Google Drive folder.');
  }
  const created = (await createRes.json()) as { id: string };
  cachedFolderId = created.id;
  return cachedFolderId;
}

export async function uploadFileToGoogleDrive(params: {
  file: Blob;
  filename: string;
  mimeType: string;
}): Promise<DriveFileItem> {
  const accessToken = getDriveAccessToken();
  if (!accessToken) {
    throw new Error('Please connect Google Drive first.');
  }

  const folderId = await ensureAppFolder(accessToken);
  const metadata = {
    name: params.filename,
    parents: [folderId],
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', params.file, params.filename);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google Drive upload failed (${res.status}): ${errText || res.statusText}`);
  }

  const fileData = (await res.json()) as DriveFileItem;
  if (!fileData.webViewLink) {
    fileData.webViewLink = `https://drive.google.com/file/d/${fileData.id}/view`;
  }
  return fileData;
}

export async function listDriveFiles(): Promise<DriveFileItem[]> {
  const accessToken = getDriveAccessToken();
  if (!accessToken) return [];

  const folderId = await ensureAppFolder(accessToken);
  const query = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime desc&pageSize=50&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error('Failed to list Google Drive files.');
  }
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files ?? [];
}

export async function deleteDriveFile(fileId: string): Promise<void> {
  const accessToken = getDriveAccessToken();
  if (!accessToken) {
    throw new Error('Please connect Google Drive first.');
  }
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Failed to delete file from Google Drive (${res.status}).`);
  }
}

export async function fetchDriveMediaObjectUrl(fileId: string): Promise<string> {
  const accessToken = getDriveAccessToken();
  if (!accessToken) {
    throw new Error('Connect Google Drive to preview this image.');
  }
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error('Unable to load image from Google Drive.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
