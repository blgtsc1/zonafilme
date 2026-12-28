import { NextRequest, NextResponse } from 'next/server';
import { recordPushEvent, type PushFunnelEvent } from '@/lib/pushStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_EVENTS = new Set<PushFunnelEvent>(['promptShown', 'denied', 'dismissed']);

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('push-event', ip, 30, 60_000);
  if (!rl.allowed) return NextResponse.json({ error: 'Prea multe cereri.' }, { status: 429 });

  let body: { event?: string };
  try {
    body = (await req.json()) as { event?: string };
  } catch {
    return NextResponse.json({ error: 'JSON invalid.' }, { status: 400 });
  }

  const event = String(body?.event || '').trim() as PushFunnelEvent;
  if (!VALID_EVENTS.has(event)) {
    return NextResponse.json({ error: 'Eveniment invalid.' }, { status: 400 });
  }

  recordPushEvent(event);
  return NextResponse.json({ ok: true });
}
