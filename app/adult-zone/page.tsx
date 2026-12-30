import type { Metadata } from 'next';
import { PublicStorefront } from '@/components/PublicStorefront';
import { getAllMovieStats } from '@/lib/communityStore';
import { getLiveStatsSnapshot } from '@/lib/liveStatsStore';
import { isEroticMovie, type Movie } from '@/lib/movieTypes';
import { fetchPublicCatalogServer, type PublicMovieRecord, SITE_URL } from '@/lib/serverCatalog';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Adult Zone (18+) — Filme Online Subtitrate | ZonaFilme',
  description:
    'Secțiunea Adult Zone (18+) pe ZonaFilme cu filme online subtitrate în română. Redarea video este disponibilă exclusiv utilizatorilor autentificați.',
  alternates: { canonical: `${SITE_URL}/adult-zone` },
  openGraph: {
    title: 'Adult Zone (18+) — Filme Online Subtitrate | ZonaFilme',
    description:
      'Catalog separat Adult Zone (18+) cu informații IMDb și subtitrare în română. Autentifică-te gratuit pentru redare.',
    url: `${SITE_URL}/adult-zone`,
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
    createdAtIso: record.createdAtIso || '',
    updatedAtIso: record.updatedAtIso || '',
  };
}

export default async function AdultZonePage() {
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
