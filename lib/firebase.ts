'use client';

import { getFirestore } from 'firebase/firestore';
import {
  app,
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  CONFIGURED_ADMIN_UID,
  googleProvider,
} from './firebaseApp';

const firestoreDatabaseId =
  (process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID || '').trim() || '(default)';

// CRITICAL: Always pass firestoreDatabaseId explicitly for provisioned Enterprise Firestore
export const db = getFirestore(app, firestoreDatabaseId);
export { app, auth, BOOTSTRAPPED_ADMIN_EMAIL, CONFIGURED_ADMIN_UID, googleProvider };
