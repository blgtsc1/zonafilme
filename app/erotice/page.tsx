import type { Metadata } from 'next';
import { PublicStorefront } from '@/components/PublicStorefront';
import { getAllMovieStats } from '@/lib/communityStore';
import { getLiveStatsSnapshot } from '@/lib/liveStatsStore';
import { isEroticMovie, type Movie } from '@/lib/movieTypes';
import { fetchPublicCatalogServer, type PublicMovieRecord, SITE_URL } from '@/lib/serverCatalog';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Filme Erotice (18+) Online Subtitrate | ZonaFilme',
  description:
    'Secțiune dedicată de filme erotice (18+) online subtitrate în română pe ZonaFilme. Redarea video este disponibilă exclusiv utilizatorilor autentificați.',
  alternates: { canonical: `${SITE_URL}/erotice` },
  openGraph: {
    title: 'Filme Erotice (18+) Online Subtitrate | ZonaFilme',
    description:
      'Catalog separat pentru filme erotice (18+) cu informații IMDb și subtitrare în română. Autentifică-te gratuit pentru redare.',
    url: `${SITE_URL}/erotice`,
    type: 'website',
    siteName: 'ZonaFilme',
    locale: 'ro_RO',
  },
};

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

export default async function EroticePage() {
  const { movies } = await fetchPublicCatalogServer();
  const initialLiveStats = getLiveStatsSnapshot();

  return (
    <PublicStorefront
      initialMovies={movies.map(toClientMovie)}
      initialLiveStats={initialLiveStats}
      initialStatsMap={getAllMovieStats()}
      sectionMode="erotic"
    />
  );
}
