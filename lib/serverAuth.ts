import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';

interface RateBucketEntry {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, Map<string, RateBucketEntry>>();
const MAX_KEYS_PER_BUCKET = 5_000;

export function normalizeIp(raw: string): string {
  let ip = raw.trim().toLowerCase();
  if (!ip) return '';
  if (ip.startsWith('[')) {
    const closeIdx = ip.indexOf(']');
    if (closeIdx > 0) ip = ip.slice(1, closeIdx);
  }
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  return ip.slice(0, 64);
}

export function extractClientIp(req: NextRequest): string {
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp) {
    const normalized = normalizeIp(cfIp);
    if (normalized) return normalized;
  }
  const realIp = req.headers.get('x-real-ip');
  if (realIp) {
    const normalized = normalizeIp(realIp);
    if (normalized) return normalized;
  }
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const parts = xff
      .split(',')
      .map((s) => normalizeIp(s))
      .filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return 'unknown';
}

export function checkRateLimit(
  bucketName: string,
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  let bucket = rateBuckets.get(bucketName);
  if (!bucket) {
    bucket = new Map<string, RateBucketEntry>();
    rateBuckets.set(bucketName, bucket);
  }

  const now = Date.now();
  if (bucket.size > MAX_KEYS_PER_BUCKET) {
    for (const [k, v] of bucket) {
      if (v.resetAt <= now) bucket.delete(k);
    }
    if (bucket.size > MAX_KEYS_PER_BUCKET) {
      bucket.clear();
    }
  }

  const existing = bucket.get(key);
  if (!existing || existing.resetAt <= now) {
    bucket.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      retryAfterSec: Math.ceil(windowMs / 1000),
    };
  }

  existing.count += 1;
  const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  if (existing.count > maxRequests) {
    return { allowed: false, remaining: 0, retryAfterSec };
  }
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSec,
  };
}

export function isValidAdminSecret(req: NextRequest): boolean {
  const expected = (process.env.ADMIN_API_SECRET || '').trim();
  if (!expected || expected.length < 16) return false;
  const provided = (req.headers.get('x-admin-secret') || '').trim();
  if (!provided) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

interface VerifiedAdminCacheEntry {
  uid: string;
  email: string;
  isAdmin: boolean;
  expiresAt: number;
}

const verifiedTokenCache = new Map<string, VerifiedAdminCacheEntry>();
const TOKEN_CACHE_TTL_MS = 5 * 60 * 1000;

function tokenCacheKey(idToken: string): string {
  return crypto.createHash('sha256').update(idToken).digest('hex');
}

async function checkFirestoreAdminDoc(
  uid: string,
  idToken: string,
  projectId: string,
  databaseId: string
): Promise<boolean> {
  if (!projectId || !uid) return false;
  const dbSegment = encodeURIComponent(databaseId || '(default)');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${dbSegment}/documents/admins/${encodeURIComponent(uid)}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface AdminAuthResult {
  authorized: boolean;
  status: 200 | 401 | 403;
  via?: 'secret' | 'firebase';
  uid?: string;
  email?: string;
  error?: string;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  emailVerified: boolean;
  isAdmin: boolean;
}

const verifiedUserCache = new Map<string, { user: VerifiedFirebaseUser; expiresAt: number }>();

export async function verifyFirebaseUser(req: NextRequest): Promise<VerifiedFirebaseUser | null> {
  const authHeader = (req.headers.get('authorization') || '').trim();
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length < 40) return null;

  const cacheKey = tokenCacheKey(idToken);
  const cached = verifiedUserCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }

  const apiKey = (
    process.env.FIREBASE_WEB_API_KEY ||
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
    ''
  ).trim();
  if (!apiKey) return null;

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
        signal: AbortSignal.timeout(8_000),
      }
    );
    if (!lookupRes.ok) return null;

    const payload = (await lookupRes.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        displayName?: string;
        photoUrl?: string;
        emailVerified?: boolean;
      }>;
    };
    const u = payload.users?.[0];
    if (!u?.localId) return null;

    const uid = u.localId;
    const email = (u.email || '').trim().toLowerCase();
    const emailVerified = Boolean(u.emailVerified);
    const configuredAdminEmail = (
      process.env.ADMIN_EMAIL ||
      process.env.NEXT_PUBLIC_ADMIN_EMAIL ||
      ''
    )
      .trim()
      .toLowerCase();
    const configuredAdminUid = (
      process.env.ADMIN_UID ||
      process.env.NEXT_PUBLIC_ADMIN_UID ||
      ''
    ).trim();

    let isAdmin = false;
    if (emailVerified) {
      if (configuredAdminUid && uid === configuredAdminUid) {
        isAdmin = true;
      } else if (configuredAdminEmail && email === configuredAdminEmail) {
        isAdmin = true;
      } else {
        const projectId = (
          process.env.FIREBASE_PROJECT_ID ||
          process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
          ''
        ).trim();
        const databaseId = (
          process.env.FIREBASE_DATABASE_ID ||
          process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID ||
          '(default)'
        ).trim();
        isAdmin = await checkFirestoreAdminDoc(uid, idToken, projectId, databaseId);
      }
    }

    const userObj: VerifiedFirebaseUser = {
      uid,
      email,
      displayName: String(u.displayName || '').trim(),
      photoUrl: String(u.photoUrl || '').trim(),
      emailVerified,
      isAdmin,
    };

    if (verifiedUserCache.size > 500) verifiedUserCache.clear();
    verifiedUserCache.set(cacheKey, { user: userObj, expiresAt: Date.now() + TOKEN_CACHE_TTL_MS });
    return userObj;
  } catch {
    return null;
  }
}

export async function requireAdminOrSecret(req: NextRequest): Promise<AdminAuthResult> {
  if (isValidAdminSecret(req)) {
    return { authorized: true, status: 200, via: 'secret' };
  }

  const authHeader = (req.headers.get('authorization') || '').trim();
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return {
      authorized: false,
      status: 401,
      error: 'Autentificare necesară (Firebase ID Token sau x-admin-secret).',
    };
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length < 40) {
    return { authorized: false, status: 401, error: 'Token de autentificare invalid.' };
  }

  const cacheKey = tokenCacheKey(idToken);
  const cached = verifiedTokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.isAdmin
      ? { authorized: true, status: 200, via: 'firebase', uid: cached.uid, email: cached.email }
      : { authorized: false, status: 403, error: 'Acces interzis. Contul nu are rol de administrator.' };
  }

  const apiKey = (
    process.env.FIREBASE_WEB_API_KEY ||
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
    ''
  ).trim();
  if (!apiKey) {
    return {
      authorized: false,
      status: 401,
      error: 'Configurația Firebase server-side lipsește.',
    };
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
        signal: AbortSignal.timeout(8_000),
      }
    );

    if (!lookupRes.ok) {
      return { authorized: false, status: 401, error: 'Token Firebase invalid sau expirat.' };
    }

    const payload = (await lookupRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = payload.users?.[0];
    if (!user?.localId || !user.emailVerified) {
      return {
        authorized: false,
        status: 403,
        error: 'Contul trebuie să aibă adresa de email verificată.',
      };
    }

    const uid = user.localId;
    const email = (user.email || '').trim().toLowerCase();
    const configuredAdminEmail = (
      process.env.ADMIN_EMAIL ||
      process.env.NEXT_PUBLIC_ADMIN_EMAIL ||
      ''
    )
      .trim()
      .toLowerCase();
    const configuredAdminUid = (
      process.env.ADMIN_UID ||
      process.env.NEXT_PUBLIC_ADMIN_UID ||
      ''
    ).trim();

    let isAdmin = false;
    if (configuredAdminUid && uid === configuredAdminUid) {
      isAdmin = true;
    } else if (configuredAdminEmail && email === configuredAdminEmail) {
      isAdmin = true;
    } else {
      const projectId = (
        process.env.FIREBASE_PROJECT_ID ||
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
        ''
      ).trim();
      const databaseId = (
        process.env.FIREBASE_DATABASE_ID ||
        process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID ||
        '(default)'
      ).trim();
      isAdmin = await checkFirestoreAdminDoc(uid, idToken, projectId, databaseId);
    }

    if (verifiedTokenCache.size > 500) {
      verifiedTokenCache.clear();
    }
    verifiedTokenCache.set(cacheKey, {
      uid,
      email,
      isAdmin,
      expiresAt: Date.now() + TOKEN_CACHE_TTL_MS,
    });

    if (!isAdmin) {
      return {
        authorized: false,
        status: 403,
        error: 'Acces interzis. Contul nu are rol de administrator.',
      };
    }

    return { authorized: true, status: 200, via: 'firebase', uid, email };
  } catch {
    return {
      authorized: false,
      status: 401,
      error: 'Nu s-a putut verifica tokenul de autentificare.',
    };
  }
}
