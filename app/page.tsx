import { PublicStorefront } from '@/components/PublicStorefront';
import { getAllMovieStats } from '@/lib/communityStore';
import { getLiveStatsSnapshot } from '@/lib/liveStatsStore';
import { isEroticMovie, type Movie } from '@/lib/movieTypes';
import { fetchPublicCatalogServer, type PublicMovieRecord } from '@/lib/serverCatalog';

export const dynamic = 'force-dynamic';

interface HomePageProps {
  searchParams: Promise<{
    view?: string | string[];
    gen?: string | string[];
    q?: string | string[];
  }>;
}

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
    updatedAtIso: record.updatedAtIso || '',
  };
}

function firstParam(val?: string | string[]): string {
  if (Array.isArray(val)) return (val[0] || '').trim();
  return (val || '').trim();
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const [params, { movies }] = await Promise.all([
    searchParams,
    fetchPublicCatalogServer(),
  ]);

  const rawView = firstParam(params?.view);
  const initialView: 'all' | 'favorites' | 'history' =
    rawView === 'favorites' ? 'favorites' : rawView === 'history' ? 'history' : 'all';
  const initialGenre = firstParam(params?.gen) || 'Toate';
  const initialQuery = firstParam(params?.q);
  const initialLiveStats = getLiveStatsSnapshot();

  return (
    <PublicStorefront
      initialMovies={movies.map(toClientMovie)}
      initialLiveStats={initialLiveStats}
      initialStatsMap={getAllMovieStats()}
      initialView={initialView}
      initialGenre={initialGenre}
      initialQuery={initialQuery}
    />
  );
}
