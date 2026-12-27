import { NextRequest, NextResponse } from 'next/server';
import { createMovieReport, type MovieReportReason } from '@/lib/reportsStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_REASONS = new Set<MovieReportReason>([
  'broken_stream',
  'subtitle_issue',
  'audio_quality',
  'wrong_movie',
  'other',
]);

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('movie-report', ip, 10, 10 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Ai trimis prea multe raportări recent. Încearcă din nou mai târziu.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (!raw || raw.length > 2_048) {
      return NextResponse.json({ error: 'Date invalide.' }, { status: 400 });
    }
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Format JSON invalid.' }, { status: 400 });
  }

  const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const rawReason =
    typeof body.reason === 'string' ? (body.reason.trim() as MovieReportReason) : 'broken_stream';
  const reason: MovieReportReason = VALID_REASONS.has(rawReason) ? rawReason : 'broken_stream';
  const details = typeof body.details === 'string' ? body.details : '';

  if (!slug || !title) {
    return NextResponse.json({ error: 'Lipsește filmul raportat.' }, { status: 400 });
  }

  const res = createMovieReport({ slug, title, reason, details, ip });
  if (!res.ok) {
    return NextResponse.json({ error: 'Nu s-a putut înregistra raportarea.' }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    duplicate: Boolean(res.duplicate),
    message: res.duplicate
      ? 'Raportarea ta pentru acest film a fost deja înregistrată. Mulțumim!'
      : 'Raportare trimisă! Vom verifica filmul în cel mai scurt timp.',
  });
}
