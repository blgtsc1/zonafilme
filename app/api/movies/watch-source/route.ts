import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, extractClientIp, verifyFirebaseUser } from '@/lib/serverAuth';
import { fetchPublicCatalogServer } from '@/lib/serverCatalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('movie-watch-source', ip, 90, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri. Încearcă din nou într-un minut.' },
      { status: 429 }
    );
  }

  const user = await verifyFirebaseUser(req);
  if (!user) {
    return NextResponse.json(
      { error: 'Autentificare necesară pentru a reda filmele din Adult Zone (18+).' },
      { status: 401, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const rawSlug = (req.nextUrl.searchParams.get('slug') || '').trim().toLowerCase();
  if (!rawSlug || rawSlug.length > 160) {
    return NextResponse.json({ error: 'Slug film invalid.' }, { status: 400 });
  }

  let { movies } = await fetchPublicCatalogServer();
  let found = movies.find((m) => m.slug.toLowerCase() === rawSlug);
  if (!found) {
    const refreshed = await fetchPublicCatalogServer(true);
    movies = refreshed.movies;
    found = movies.find((m) => m.slug.toLowerCase() === rawSlug);
  }

  if (!found) {
    return NextResponse.json({ error: 'Filmul nu a fost găsit.' }, { status: 404 });
  }

  return NextResponse.json(
    {
      ok: true,
      watchUrl: found.watchUrl || '',
    },
    {
      headers: {
        'Cache-Control': 'private, no-store',
      },
    }
  );
}
