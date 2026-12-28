import { NextRequest, NextResponse } from 'next/server';
import type { PushSubscription } from 'web-push';
import {
  parseUserAgentForPush,
  removePushSubscription,
  savePushSubscription,
  type PushSource,
} from '@/lib/pushStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function normalizeSource(val: unknown): PushSource {
  if (val === 'prompt' || val === 'footer' || val === 'account') return val;
  return 'unknown';
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('push-sub', ip, 20, 60_000);
  if (!rl.allowed) return NextResponse.json({ error: 'Prea multe cereri.' }, { status: 429 });

  try {
    const body = (await req.json()) as { subscription?: PushSubscription; source?: unknown };
    if (!body?.subscription) {
      return NextResponse.json({ error: 'Subscripție lipsă.' }, { status: 400 });
    }
    const ua = req.headers.get('user-agent') || '';
    const parsedUa = parseUserAgentForPush(ua);
    const count = savePushSubscription(body.subscription, {
      ...parsedUa,
      source: normalizeSource(body.source),
    });
    return NextResponse.json({ ok: true, count });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la abonare.' },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = (await req.json()) as { endpoint?: string };
    const count = removePushSubscription(String(body?.endpoint || ''));
    return NextResponse.json({ ok: true, count });
  } catch {
    return NextResponse.json({ error: 'JSON invalid.' }, { status: 400 });
  }
}
