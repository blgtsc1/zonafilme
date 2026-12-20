import { NextRequest, NextResponse } from 'next/server';
import {
  recordAnalyticsEvent,
  type AnalyticsEventType,
} from '@/lib/analyticsStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_TYPES = new Set<AnalyticsEventType>([
  'pageview',
  'movie_open',
  'movie_play',
  'heartbeat',
]);

const MAX_BODY_BYTES = 4_096;

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);

  const rl = checkRateLimit('analytics-track', ip, 90, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const contentLength = Number(req.headers.get('content-length') || '0');
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false }, { status: 413 });
  }

  let body: Record<string, unknown>;
  try {
    const rawText = await req.text();
    if (!rawText || rawText.length > MAX_BODY_BYTES) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const rawType = typeof body.type === 'string' ? (body.type.trim() as AnalyticsEventType) : 'pageview';
  const type: AnalyticsEventType = VALID_TYPES.has(rawType) ? rawType : 'pageview';
  const path = typeof body.path === 'string' ? body.path : '/';

  const userAgent = req.headers.get('user-agent') || '';
  const acceptLanguage = req.headers.get('accept-language') || '';

  const result = recordAnalyticsEvent({
    type,
    path,
    visitorId: typeof body.visitorId === 'string' ? body.visitorId : undefined,
    sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
    referrer: typeof body.referrer === 'string' ? body.referrer : undefined,
    screen: typeof body.screen === 'string' ? body.screen : undefined,
    language: typeof body.language === 'string' ? body.language : undefined,
    timezone: typeof body.timezone === 'string' ? body.timezone : undefined,
    webdriver: body.webdriver === true,
    movieSlug: typeof body.movieSlug === 'string' ? body.movieSlug : undefined,
    movieTitle: typeof body.movieTitle === 'string' ? body.movieTitle : undefined,
    ip,
    userAgent,
    acceptLanguage,
  });

  return NextResponse.json(
    { ok: true, recorded: result.recorded },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
