import type { Metadata } from 'next';
import { PublicStorefront } from '@/components/PublicStorefront';
import { getAllMovieStats } from '@/lib/communityStore';
import { getLiveStatsSnapshot } from '@/lib/liveStatsStore';
import { fetchPublicCatalogServer, SITE_URL, toPublicClientMovie } from '@/lib/serverCatalog';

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

export default async function AdultZonePage() {
  const { movies } = await fetchPublicCatalogServer();
  const initialLiveStats = getLiveStatsSnapshot();

  return (
    <PublicStorefront
      initialMovies={movies.map(toPublicClientMovie)}
      initialLiveStats={initialLiveStats}
      initialStatsMap={getAllMovieStats()}
      sectionMode="erotic"
    />
  );
}
