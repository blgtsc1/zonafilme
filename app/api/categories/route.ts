import { NextResponse } from 'next/server';
import { listAllCategories } from '@/lib/categoryStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(listAllCategories(), {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}
