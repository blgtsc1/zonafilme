import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';

export type StreamTokenPayload =
  | { k: 'm'; slug: string; ip: string; exp: number; app?: 1 }
  | { k: 'e'; slug: string; ep: string; ip: string; exp: number; app?: 1 }
  | { k: 'u'; u: string; ip: string; exp: number; app?: 1 };

const TOKEN_VERSION = 1;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function getStreamKey(): Buffer {
  const secret = (
    process.env.STREAM_TOKEN_SECRET ||
    process.env.ADMIN_API_SECRET ||
    process.env.FIREBASE_WEB_API_KEY ||
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
    'zonafilme-dev-only-key'
  ).trim();
  return crypto
    .createHash('sha256')
    .update(`zonafilme-stream-v1:${secret}`, 'utf8')
    .digest();
}

export function ipSubnetKey(ip: string): string {
  const normalized = (ip || '').trim().toLowerCase().replace(/^::ffff:/, '');
  if (!normalized || normalized === 'unknown' || normalized === '127.0.0.1' || normalized === '::1') {
    return 'local';
  }
  if (normalized.includes('.') && !normalized.includes(':')) {
    const parts = normalized.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.${parts[2]}`;
    }
  }
  if (normalized.includes(':')) {
    const groups = normalized.split(':').filter(Boolean);
    if (groups.length > 0) {
      return groups.slice(0, 3).join(':');
    }
  }
  return normalized.slice(0, 32);
}

export function sealStreamToken(payload: StreamTokenPayload): string {
  const key = getStreamKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from([TOKEN_VERSION]), iv, authTag, encrypted]).toString('base64url');
}

export function openStreamToken(
  token: string,
  clientIp: string
):
  | { ok: true; payload: StreamTokenPayload }
  | { ok: false; reason: 'invalid' | 'expired' | 'ip_mismatch' } {
  const rawToken = (token || '').trim();
  if (!rawToken || rawToken.length > 4096) {
    return { ok: false, reason: 'invalid' };
  }

  let packed: Buffer;
  try {
    packed = Buffer.from(rawToken, 'base64url');
  } catch {
    return { ok: false, reason: 'invalid' };
  }

  if (packed.length < 1 + IV_LENGTH + AUTH_TAG_LENGTH + 2 || packed[0] !== TOKEN_VERSION) {
    return { ok: false, reason: 'invalid' };
  }

  const iv = packed.subarray(1, 1 + IV_LENGTH);
  const authTag = packed.subarray(1 + IV_LENGTH, 1 + IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = packed.subarray(1 + IV_LENGTH + AUTH_TAG_LENGTH);

  let decoded: unknown;
  try {
    const key = getStreamKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    decoded = JSON.parse(decrypted);
  } catch {
    return { ok: false, reason: 'invalid' };
  }

  if (!decoded || typeof decoded !== 'object') {
    return { ok: false, reason: 'invalid' };
  }

  const payload = decoded as Partial<StreamTokenPayload>;
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || typeof payload.ip !== 'string') {
    return { ok: false, reason: 'invalid' };
  }

  if (payload.k === 'm') {
    if (typeof payload.slug !== 'string' || !payload.slug) return { ok: false, reason: 'invalid' };
  } else if (payload.k === 'e') {
    if (
      typeof payload.slug !== 'string' ||
      !payload.slug ||
      typeof payload.ep !== 'string' ||
      !payload.ep
    ) {
      return { ok: false, reason: 'invalid' };
    }
  } else if (payload.k === 'u') {
    if (typeof payload.u !== 'string' || !payload.u) return { ok: false, reason: 'invalid' };
  } else {
    return { ok: false, reason: 'invalid' };
  }

  if (payload.exp <= Date.now()) {
    return { ok: false, reason: 'expired' };
  }

  if (payload.ip !== ipSubnetKey(clientIp)) {
    return { ok: false, reason: 'ip_mismatch' };
  }

  return { ok: true, payload: payload as StreamTokenPayload };
}

export function buildTokenizedProxyPath(
  token: string,
  ext?: '.m3u8' | '.mp4' | '.ts' | '.m4s' | '.vtt' | '.key'
): string {
  return `/api/hls-proxy?t=${encodeURIComponent(token)}${ext ? `&ext=${ext}` : ''}`;
}

const TV_OR_CONSOLE_UA_TOKENS = [
  'zonafilme-ps4',
  'playstation 4',
  'zonafilme-samsungtv',
  'tizen',
  'smart-tv',
  'smarttv',
  'webos',
  'android tv',
  'googletv',
];

export function isKnownTvOrConsoleClient(req: NextRequest): boolean {
  const ua = (req.headers.get('user-agent') || '').toLowerCase();
  if (!ua) return false;
  return TV_OR_CONSOLE_UA_TOKENS.some((token) => ua.includes(token));
}

function isTrustedWebOrigin(val: string, isReferer = false): boolean {
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (isReferer) {
    return (
      trimmed.startsWith('https://zonafilme.com/') ||
      trimmed === 'https://zonafilme.com' ||
      trimmed.startsWith('https://www.zonafilme.com/') ||
      trimmed === 'https://www.zonafilme.com' ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(trimmed)
    );
  }
  return (
    trimmed === 'https://zonafilme.com' ||
    trimmed === 'https://www.zonafilme.com' ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(trimmed)
  );
}

export function getAllowedCorsOrigin(req: NextRequest): string | null {
  const origin = (req.headers.get('origin') || '').trim();
  if (isTrustedWebOrigin(origin, false)) {
    return origin;
  }
  if (isKnownTvOrConsoleClient(req) && (origin === 'null' || origin.startsWith('file://'))) {
    return '*';
  }
  return null;
}

export function isAllowedStreamRequest(req: NextRequest, isNativeAppToken: boolean): boolean {
  const origin = (req.headers.get('origin') || '').trim();
  const referer = (req.headers.get('referer') || '').trim();
  const secFetchSite = (req.headers.get('sec-fetch-site') || '').trim().toLowerCase();
  const secFetchMode = (req.headers.get('sec-fetch-mode') || '').trim().toLowerCase();

  if (secFetchMode === 'navigate') {
    return false;
  }

  if (isNativeAppToken) {
    if (origin && origin !== 'null' && !origin.startsWith('file://') && !isTrustedWebOrigin(origin, false)) {
      return false;
    }
    if (referer && !referer.startsWith('file://') && !isTrustedWebOrigin(referer, true)) {
      return false;
    }
    return true;
  }

  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'same-site') {
    return false;
  }
  if (origin && !isTrustedWebOrigin(origin, false)) {
    return false;
  }
  if (referer && !isTrustedWebOrigin(referer, true)) {
    return false;
  }

  return (
    isTrustedWebOrigin(origin, false) ||
    isTrustedWebOrigin(referer, true) ||
    secFetchSite === 'same-origin' ||
    secFetchSite === 'same-site'
  );
}

export function extractPrimaryWatchUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (!trimmed.includes('|')) return trimmed;
  const parts = trimmed
    .split('|')
    .map((p) => p.trim())
    .filter((p) => /^https?:\/\//i.test(p));
  return parts[0] || trimmed;
}
