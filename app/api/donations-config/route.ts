import { NextRequest, NextResponse } from 'next/server';
import { getDonationsConfig } from '@/lib/donationsConfigStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('donations-config-get', ip, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }
  return NextResponse.json(
    { config: getDonationsConfig() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
