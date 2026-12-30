import { NextRequest, NextResponse } from 'next/server';
import { getMovieExtrasMap, upsertMovieExtra, type MovieQuality } from '@/lib/movieExtrasStore';
import { requireAdminOrSecret } from '@/lib/serverAuth';
import {
  invalidatePublicCatalogCache,
  upsertCatalogMovieSnapshot,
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
    movieSnapshot?: {
      id: string;
      title: string;
      slug: string;
      year: number;
      genres: string[];
      duration: number;
      description: string;
      cast: string;
      posterUrl: string;
      trailerUrl: string;
      watchUrl: string;
      rating: number;
      tmdbId: string;
      status?: string;
      createdAtIso?: string;
      updatedAtIso?: string;
    };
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
  invalidatePublicCatalogCache();
  return NextResponse.json({ ok: true, record });
}
