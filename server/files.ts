import fs from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import { getStorage } from 'firebase-admin/storage';
import { config } from './config.ts';
import { firebaseApp } from './firebase.ts';

/**
 * Uploaded techpacks and comment images. Production stores them in a private
 * Cloud Storage bucket; they are only served through /api/uploads to signed-in users.
 * Local development writes to data/uploads.
 */

const LOCAL_DIR = path.resolve(process.cwd(), 'data', 'uploads');
const PREFIX = 'uploads/';

const CONTENT_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export function contentTypeFor(filename: string): string {
  return CONTENT_TYPES[path.extname(filename).toLowerCase()] ?? 'application/octet-stream';
}

function bucket() {
  if (!config.storageBucket) throw new Error('STORAGE_BUCKET is not configured.');
  return getStorage(firebaseApp()).bucket(config.storageBucket);
}

export async function saveFile(name: string, data: Buffer): Promise<void> {
  if (config.fileBackend === 'gcs') {
    await bucket().file(PREFIX + name).save(data, { contentType: contentTypeFor(name), resumable: false });
    return;
  }
  fs.mkdirSync(LOCAL_DIR, { recursive: true });
  fs.writeFileSync(path.join(LOCAL_DIR, name), data);
}

/** Streams a stored file to the response, or answers 404. `name` must already be a safe basename. */
export async function sendFile(name: string, res: Response): Promise<void> {
  res.setHeader('Content-Type', contentTypeFor(name));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  if (config.fileBackend === 'gcs') {
    const file = bucket().file(PREFIX + name);
    const [exists] = await file.exists();
    if (!exists) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    await new Promise<void>((resolve, reject) => {
      file.createReadStream().on('error', reject).on('end', resolve).pipe(res);
    });
    return;
  }
  const full = path.join(LOCAL_DIR, name);
  if (!fs.existsSync(full)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  fs.createReadStream(full).pipe(res);
}
