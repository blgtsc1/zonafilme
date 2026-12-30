import { NextResponse } from 'next/server';
import { isEroticMovie, type Movie } from '@/lib/movieTypes';
import { fetchPublicCatalogServer, type PublicMovieRecord } from '@/lib/serverCatalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function toClientMovie(record: PublicMovieRecord): Movie {
  return {
    id: record.id,
    title: record.title,
    slug: record.slug,
    year: record.year,
    genres: record.genres,
    duration: record.duration,
    description: record.description,
    cast: record.cast,
    posterUrl: record.posterUrl,
    trailerUrl: record.trailerUrl,
    watchUrl: isEroticMovie(record) ? '' : record.watchUrl || '',
    rating: record.rating,
    status: 'publicat',
    tmdbId: record.tmdbId,
    createdBy: '',
    createdAt: null,
    updatedAt: null,
    backdropUrl: record.backdropUrl || '',
    hasSubtitle: Boolean(record.hasSubtitle),
    country: record.country || '',
    audioLanguage: record.audioLanguage || 'Engleză',
    quality: record.quality || 'Full HD',
    isDubbed: Boolean(record.isDubbed),
    releaseDate: record.releaseDate || '',
    createdAtIso: record.createdAtIso || '',
    updatedAtIso: record.updatedAtIso || '',
  };
}

export async function GET() {
  const { movies } = await fetchPublicCatalogServer();
  return NextResponse.json(
    { movies: movies.map(toClientMovie) },
    { headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' } }
  );
}
