import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { resolveDataDir } from '@/lib/dataDir';
import { requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BACKUP_FILE_RE = /^zonafilme-backup-\d{8}-\d{6}\.tar\.gz$/;

function verifySignedBackupLink(file: string, expRaw: string, sigRaw: string): boolean {
  const secret = (process.env.ADMIN_API_SECRET || '').trim();
  if (!secret || secret.length < 16) return false;
  if (!/^\d+$/.test(expRaw) || !/^[a-f0-9]{64}$/i.test(sigRaw)) return false;

  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= Date.now()) return false;

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(`${file}:${expRaw}`, 'utf8')
    .digest('hex');

  const a = Buffer.from(sigRaw.toLowerCase(), 'utf8');
  const b = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  const file = (req.nextUrl.searchParams.get('file') || '').trim();
  if (!BACKUP_FILE_RE.test(file)) {
    return NextResponse.json(
      { error: 'Nume fișier backup invalid.' },
      { status: 400, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const exp = (req.nextUrl.searchParams.get('exp') || '').trim();
  const sig = (req.nextUrl.searchParams.get('sig') || '').trim();
  const hasValidSignature = exp && sig ? verifySignedBackupLink(file, exp, sig) : false;

  if (!hasValidSignature) {
    const auth = await requireAdminOrSecret(req);
    if (!auth.authorized) {
      return NextResponse.json(
        { error: 'Link de descărcare invalid sau expirat.' },
        { status: 401, headers: { 'Cache-Control': 'private, no-store' } }
      );
    }
  }

  const backupsDir = path.join(resolveDataDir(), 'backups');
  const resolved = path.resolve(backupsDir, file);
  const safeBase = path.resolve(backupsDir) + path.sep;
  if (!resolved.startsWith(safeBase) || !fs.existsSync(resolved)) {
    return NextResponse.json(
      { error: 'Arhiva de backup nu a fost găsită.' },
      { status: 404, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const stat = fs.statSync(resolved);
  const buffer = fs.readFileSync(resolved);

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/gzip',
      'Content-Disposition': `attachment; filename="${file}"`,
      'Content-Length': String(stat.size),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
