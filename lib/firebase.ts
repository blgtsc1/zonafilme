'use client';

import { initializeApp, getApps, getApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';

const firebaseConfig: FirebaseOptions = {
  apiKey: (process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '').trim(),
  authDomain: (process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '').trim(),
  projectId: (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '').trim(),
  storageBucket: (process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '').trim(),
  messagingSenderId: (process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '').trim(),
  appId: (process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '').trim(),
};

const firestoreDatabaseId =
  (process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID || '').trim() || '(default)';

const hasFirebaseConfig = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

const app =
  getApps().length > 0
    ? getApp()
    : initializeApp(
        hasFirebaseConfig
          ? firebaseConfig
          : {
              apiKey: 'demo-placeholder-key',
              authDomain: 'demo-placeholder.firebaseapp.com',
              projectId: 'demo-placeholder',
              appId: '1:000000000000:web:0000000000000000000000',
            }
      );

// CRITICAL: Always pass firestoreDatabaseId explicitly for provisioned Enterprise Firestore
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = (process.env.NEXT_PUBLIC_ADMIN_EMAIL || '')
  .trim()
  .toLowerCase();
export const CONFIGURED_ADMIN_UID = (process.env.NEXT_PUBLIC_ADMIN_UID || '').trim();

async function testConnection() {
  if (!hasFirebaseConfig) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Verifică configurația Firebase — clientul Firestore este offline.');
    }
  }
}

if (typeof window !== 'undefined') {
  testConnection();
}
