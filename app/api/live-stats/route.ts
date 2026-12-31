import { NextRequest, NextResponse } from 'next/server';
import {
  getLiveStatsSnapshot,
  recordLiveStatsEvent,
  type LiveStatsAction,
} from '@/lib/liveStatsStore';
import { checkRateLimit, extractClientIp, verifyFirebaseUser } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_ACTIONS = new Set<LiveStatsAction>([
  'presence',
  'watch_start',
  'watch_ping',
  'watch_stop',
  'leave',
]);

const MAX_BODY_BYTES = 2_048;

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('live-stats-get', ip, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  return NextResponse.json(getLiveStatsSnapshot(), {
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('live-stats-post', ip, 120, 60_000);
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

  const rawAction =
    typeof body.action === 'string' ? (body.action.trim() as LiveStatsAction) : 'presence';
  const action: LiveStatsAction = VALID_ACTIONS.has(rawAction) ? rawAction : 'presence';

  let authUser = null;
  const authHeader = (req.headers.get('authorization') || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    authUser = await verifyFirebaseUser(req);
  }

  const snapshot = recordLiveStatsEvent({
    action,
    sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
    visitorId: typeof body.visitorId === 'string' ? body.visitorId : undefined,
    slug: typeof body.slug === 'string' ? body.slug : undefined,
    title: typeof body.title === 'string' ? body.title : undefined,
    path: typeof body.path === 'string' ? body.path : undefined,
    userUid: authUser?.uid ?? null,
    userName: authUser
      ? authUser.displayName || authUser.email.split('@')[0] || 'Utilizator'
      : null,
    userEmail: authUser?.email ?? null,
    hasAuthContext: body.authChecked === true,
    ip,
    userAgent: req.headers.get('user-agent') || '',
    webdriver: body.webdriver === true,
  });

  return NextResponse.json(snapshot, {
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
