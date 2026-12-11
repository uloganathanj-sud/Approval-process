import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { config } from './config.ts';

/**
 * firebase-admin uses Application Default Credentials: on Cloud Run this is the
 * service's own service account, locally it is GOOGLE_APPLICATION_CREDENTIALS
 * (or the Firebase emulators when FIREBASE_AUTH_EMULATOR_HOST / FIRESTORE_EMULATOR_HOST are set).
 */
export function firebaseApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;
  if (!config.firebaseProjectId) {
    throw new Error('Firebase project id is not configured (FIREBASE_PROJECT_ID or firebase-applet-config.json).');
  }
  return initializeApp({
    projectId: config.firebaseProjectId,
    storageBucket: config.storageBucket || undefined,
  });
}
