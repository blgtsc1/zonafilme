import { NextRequest, NextResponse } from 'next/server';
import { getAdminActiveLiveUsers } from '@/lib/liveStatsStore';
import { requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.error || 'Neautorizat.' },
      { status: auth.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(getAdminActiveLiveUsers(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
