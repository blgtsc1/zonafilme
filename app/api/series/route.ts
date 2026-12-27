import { NextRequest, NextResponse } from 'next/server';
import { getSeriesBySlug, listPublishedSeries } from '@/lib/seriesStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const slug = (req.nextUrl.searchParams.get('slug') || '').trim();
  if (slug) {
    const found = getSeriesBySlug(slug, false);
    if (!found) {
      return NextResponse.json({ error: 'Serialul nu a fost găsit.' }, { status: 404 });
    }
    return NextResponse.json(
      { series: found },
      { headers: { 'Cache-Control': 'public, max-age=30' } }
    );
  }

  return NextResponse.json(
    { series: listPublishedSeries() },
    { headers: { 'Cache-Control': 'public, max-age=30' } }
  );
}
