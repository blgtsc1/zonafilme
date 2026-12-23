import type { Metadata } from 'next';
import { MovieRequestsView } from '@/components/MovieRequestsView';
import { SITE_URL } from '@/lib/serverCatalog';

export const metadata: Metadata = {
  title: 'Cere un film — ZonaFilme',
  description:
    'Propune un film nou pentru catalogul ZonaFilme sau susține cererile altor vizitatori prin vot.',
  alternates: {
    canonical: `${SITE_URL}/cere-film`,
  },
  openGraph: {
    title: 'Cere un film — ZonaFilme',
    description:
      'Nu găsești un film? Trimite-ne titlul dorit sau votează cererile comunității pe ZonaFilme.',
    url: `${SITE_URL}/cere-film`,
    type: 'website',
  },
};

export default function CereFilmPage() {
  return <MovieRequestsView />;
}
