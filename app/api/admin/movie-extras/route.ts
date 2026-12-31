import { NextRequest, NextResponse } from 'next/server';
import { getMovieExtrasMap, upsertMovieExtra, type MovieQuality } from '@/lib/movieExtrasStore';
import { requireAdminOrSecret } from '@/lib/serverAuth';
import {
  invalidatePublicCatalogCache,
  removeCatalogMovieSnapshot,
  syncCatalogMoviesSnapshot,
  upsertCatalogMovieSnapshot,
  type CatalogMovieSnapshotInput,
} from '@/lib/serverCatalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }
  return NextResponse.json({ extras: getMovieExtrasMap() }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }

  let body: {
    slug?: string;
    backdropUrl?: string;
    country?: string;
    audioLanguage?: string;
    quality?: MovieQuality;
    isDubbed?: boolean;
    releaseDate?: string;
    invalidateOnly?: boolean;
    movieSnapshot?: CatalogMovieSnapshotInput;
    removeMovie?: { id?: string; slug?: string };
    catalogSync?: CatalogMovieSnapshotInput[];
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Format JSON invalid.' }, { status: 400 });
  }

  if (body.movieSnapshot && body.movieSnapshot.slug) {
    upsertCatalogMovieSnapshot({
      ...body.movieSnapshot,
      createdAtIso: body.movieSnapshot.createdAtIso || undefined,
      updatedAtIso: body.movieSnapshot.updatedAtIso || new Date().toISOString(),
    });
    return NextResponse.json({ ok: true });
  }

  if (Array.isArray(body.catalogSync) && body.catalogSync.length > 0) {
    const syncedCount = syncCatalogMoviesSnapshot(body.catalogSync);
    return NextResponse.json({ ok: true, syncedCount });
  }

  if (body.removeMovie && (body.removeMovie.id || body.removeMovie.slug)) {
    removeCatalogMovieSnapshot(body.removeMovie);
    return NextResponse.json({ ok: true });
  }

  if (body.invalidateOnly) {
    invalidatePublicCatalogCache();
    return NextResponse.json({ ok: true });
  }

  const slug = String(body.slug || '').trim();
  if (!slug) {
    return NextResponse.json({ error: 'Slug lipsă.' }, { status: 400 });
  }

  const record = upsertMovieExtra(slug, {
    backdropUrl: body.backdropUrl,
    country: body.country,
    audioLanguage: body.audioLanguage,
    quality: body.quality,
    isDubbed: body.isDubbed,
    releaseDate: body.releaseDate,
  });
  return NextResponse.json({ ok: true, record });
}
