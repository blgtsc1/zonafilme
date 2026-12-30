import type { Metadata } from 'next';
import { PublicStorefront } from '@/components/PublicStorefront';
import { getAllMovieStats } from '@/lib/communityStore';
import { getLiveStatsSnapshot } from '@/lib/liveStatsStore';
import { isEroticMovie, type Movie } from '@/lib/movieTypes';
import { getPremiumConfig } from '@/lib/premiumConfigStore';
import { listPublishedSeries } from '@/lib/seriesStore';
import {
  fetchPublicCatalogServer,
  type PublicMovieRecord,
  SITE_URL,
} from '@/lib/serverCatalog';

export const dynamic = 'force-dynamic';

interface HomePageProps {
  searchParams: Promise<{
    view?: string | string[];
    gen?: string | string[];
    q?: string | string[];
    sub?: string | string[];
    lang?: string | string[];
    qual?: string | string[];
    country?: string | string[];
    y1?: string | string[];
    y2?: string | string[];
    min?: string | string[];
    sort?: string | string[];
  }>;
}

export async function generateMetadata({ searchParams }: HomePageProps): Promise<Metadata> {
  const params = await searchParams;
  const hasFilterQuery = Boolean(
    firstParam(params?.view) ||
      firstParam(params?.gen) ||
      firstParam(params?.q) ||
      firstParam(params?.sub) ||
      firstParam(params?.lang) ||
      firstParam(params?.qual) ||
      firstParam(params?.country) ||
      firstParam(params?.y1) ||
      firstParam(params?.y2) ||
      firstParam(params?.min) ||
      firstParam(params?.sort)
  );

  return {
    alternates: {
      canonical: `${SITE_URL}/`,
    },
    ...(hasFilterQuery
      ? {
          robots: {
            index: false,
            follow: true,
          },
        }
      : {}),
  };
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
    createdAtIso: record.createdAtIso || '',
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
  const initialSeries = listPublishedSeries();
  const initialPremiumConfig = getPremiumConfig();

  const rawView = firstParam(params?.view);
  const initialView: 'all' | 'favorites' | 'history' =
    rawView === 'favorites' ? 'favorites' : rawView === 'history' ? 'history' : 'all';
  const initialGenre = firstParam(params?.gen) || 'Toate';
  const initialQuery = firstParam(params?.q);
  const initialLiveStats = getLiveStatsSnapshot();
  const statsMap = getAllMovieStats();
  const sfwCatalog = movies.filter((m) => !isEroticMovie(m)).slice(0, 12);

  const homeJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Acasă', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Catalog Filme Online', item: `${SITE_URL}/#catalog` },
        ],
      },
      ...(sfwCatalog.length > 0
        ? [
            {
              '@type': 'ItemList',
              name: 'Filme Online Subtitrate Recomandate',
              numberOfItems: sfwCatalog.length,
              itemListElement: sfwCatalog.map((m, idx) => ({
                '@type': 'ListItem',
                position: idx + 1,
                url: `${SITE_URL}/film/${encodeURIComponent(m.slug)}`,
                name: `${m.title}${m.year > 0 ? ` (${m.year})` : ''}`,
              })),
            },
          ]
        : []),
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd) }}
      />
      <PublicStorefront
        initialMovies={movies.map(toClientMovie)}
        initialSeries={initialSeries}
        initialLiveStats={initialLiveStats}
        initialStatsMap={statsMap}
        initialPremiumConfig={initialPremiumConfig}
        initialView={initialView}
        initialGenre={initialGenre}
        initialQuery={initialQuery}
      />
    </>
  );
}
