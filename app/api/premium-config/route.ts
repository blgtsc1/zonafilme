import { NextRequest, NextResponse } from 'next/server';
import { getPremiumConfig } from '@/lib/premiumConfigStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('premium_config', ip, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri. Încearcă din nou într-un minut.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  return NextResponse.json(
    { config: getPremiumConfig() },
    {
      headers: {
        'Cache-Control': 'public, max-age=30, stale-while-revalidate=60',
      },
    }
  );
}
