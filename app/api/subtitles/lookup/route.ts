import { NextRequest, NextResponse } from 'next/server';
import {
  autoFetchRomanianSubtitleForMovie,
  getSubtitleRecord,
  toPublicInfo,
} from '@/lib/subtitleStore';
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
  const title = (req.nextUrl.searchParams.get('title') || '').trim();
  const yearRaw = Number(req.nextUrl.searchParams.get('year') || '0');
  const tmdbId = (req.nextUrl.searchParams.get('tmdbId') || '').trim();
  const allowAuto = req.nextUrl.searchParams.get('auto') !== '0';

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

  if (allowAuto && title) {
    const result = await autoFetchRomanianSubtitleForMovie({
      slug,
      title,
      year: Number.isFinite(yearRaw) && yearRaw > 1888 ? yearRaw : undefined,
      tmdbId: tmdbId || undefined,
      force: false,
    });
    if (result.record) {
      return NextResponse.json(
        { found: true, subtitle: toPublicInfo(result.record) },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  return NextResponse.json(
    { found: false, subtitle: null },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
