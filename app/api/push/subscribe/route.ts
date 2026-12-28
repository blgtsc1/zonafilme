import { NextRequest, NextResponse } from 'next/server';
import type { PushSubscription } from 'web-push';
import { removePushSubscription, savePushSubscription } from '@/lib/pushStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('push-sub', ip, 20, 60_000);
  if (!rl.allowed) return NextResponse.json({ error: 'Prea multe cereri.' }, { status: 429 });

  try {
    const body = (await req.json()) as { subscription?: PushSubscription };
    if (!body?.subscription) {
      return NextResponse.json({ error: 'Subscripție lipsă.' }, { status: 400 });
    }
    const count = savePushSubscription(body.subscription);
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
