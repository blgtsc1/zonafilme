import { NextRequest, NextResponse } from 'next/server';
import { getSubtitleRecord, toPublicInfo } from '@/lib/subtitleStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit('subtitles-lookup', clientIp, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { found: false, subtitle: null },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const slug = (req.nextUrl.searchParams.get('slug') || '').trim();
  if (!slug) {
    return NextResponse.json({ found: false, subtitle: null }, { status: 400 });
  }

  const existing = getSubtitleRecord(slug);
  if (existing) {
    return NextResponse.json(
      { found: true, subtitle: toPublicInfo(existing) },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    { found: false, subtitle: null },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
