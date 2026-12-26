import { PublicStorefront } from '@/components/PublicStorefront';
import type { Movie } from '@/lib/movieTypes';
import { getLiveStatsSnapshot } from '@/lib/liveStatsStore';
import { fetchPublicCatalogServer, type PublicMovieRecord } from '@/lib/serverCatalog';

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
    watchUrl: record.watchUrl || '',
    rating: record.rating,
    status: 'publicat',
    tmdbId: record.tmdbId,
    createdBy: '',
    createdAt: null,
    updatedAt: null,
  };
}

export default async function HomePage() {
  const { movies } = await fetchPublicCatalogServer();
  const initialLiveStats = getLiveStatsSnapshot();
  return (
    <PublicStorefront
      initialMovies={movies.map(toClientMovie)}
      initialLiveStats={initialLiveStats}
    />
  );
}
