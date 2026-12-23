import { NextRequest, NextResponse } from 'next/server';
import {
  buildVoterHash,
  getAllMovieStats,
  getMovieStatsForSlug,
  isLikelyBotUserAgent,
  recordMovieView,
  toggleMovieReaction,
} from '@/lib/communityStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('movie-stats-get', ip, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri. Încearcă din nou în câteva secunde.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const slug = (req.nextUrl.searchParams.get('slug') || '').trim();
  const visitorId = (req.nextUrl.searchParams.get('visitorId') || '').trim();

  if (slug) {
    const voterHash = buildVoterHash(ip, visitorId);
    const stats = getMovieStatsForSlug(slug, voterHash);
    return NextResponse.json({ stats }, { headers: { 'Cache-Control': 'no-store' } });
  }

  return NextResponse.json(
    { stats: getAllMovieStats() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('movie-stats-post', ip, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe acțiuni. Încearcă peste câteva secunde.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  if (isLikelyBotUserAgent(req.headers.get('user-agent') || '')) {
    return NextResponse.json({ error: 'Acțiune blocată pentru traficul automat.' }, { status: 403 });
  }

  let body: { action?: string; slug?: string; visitorId?: string };
  try {
    body = (await req.json()) as { action?: string; slug?: string; visitorId?: string };
  } catch {
    return NextResponse.json({ error: 'Payload JSON invalid.' }, { status: 400 });
  }

  const action = String(body.action || '').trim().toLowerCase();
  const slug = String(body.slug || '').trim();
  const visitorId = String(body.visitorId || '').trim();
  if (!slug) {
    return NextResponse.json({ error: 'Slug de film lipsă.' }, { status: 400 });
  }

  const voterHash = buildVoterHash(ip, visitorId);

  try {
    if (action === 'view') {
      const stats = recordMovieView(slug, voterHash);
      return NextResponse.json({ ok: true, stats }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (action === 'like' || action === 'dislike') {
      const stats = toggleMovieReaction(slug, voterHash, action);
      return NextResponse.json({ ok: true, stats }, { headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ error: 'Acțiune necunoscută.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la procesarea reacției.' },
      { status: 400 }
    );
  }
}
