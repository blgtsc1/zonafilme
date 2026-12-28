import { NextResponse } from 'next/server';
import { getVapidPublicKey, listActiveAnnouncements } from '@/lib/pushStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      announcements: listActiveAnnouncements(),
      vapidPublicKey: getVapidPublicKey(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
