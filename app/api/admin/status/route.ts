import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, extractClientIp, requireAdminOrSecret } from '@/lib/serverAuth';
import { fetchPublicCatalogServer } from '@/lib/serverCatalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit('admin-status', clientIp, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const authCheck = await requireAdminOrSecret(req);
  if (!authCheck.authorized) {
    return NextResponse.json(
      { error: authCheck.error || 'Acces neautorizat.' },
      { status: authCheck.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const catalog = await fetchPublicCatalogServer();
  return NextResponse.json(
    {
      ok: true,
      app: 'ZonaFilme',
      authVia: authCheck.via,
      publishedMoviesCount: catalog.movies.length,
      genresCount: catalog.genres.length,
      tmdbConfigured: Boolean((process.env.TMDB_API_KEY || '').trim()),
      indexNowConfigured: Boolean((process.env.INDEXNOW_KEY || '').trim()),
      timestamp: Date.now(),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
