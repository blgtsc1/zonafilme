import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { preconnect } from 'react-dom';
import { SeriesDetailClient } from '@/components/SeriesDetailClient';
import { getLiveStatsSnapshot } from '@/lib/liveStatsStore';
import { extractSafeOrigin } from '@/lib/mediaUrl';
import { getSeriesBySlug, listPublishedSeries, toPublicSeriesRecord } from '@/lib/seriesStore';
import { SITE_URL } from '@/lib/serverCatalog';

export const dynamic = 'force-dynamic';

interface SeriesPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ s?: string; e?: string }>;
}

export async function generateMetadata({ params }: SeriesPageProps): Promise<Metadata> {
  const { slug } = await params;
  const series = getSeriesBySlug(slug, false);
  if (!series) {
    return { title: 'Serial negăsit | ZonaFilme' };
  }

  const title = `${series.title}${series.year ? ` (${series.year})` : ''} — Serial Online Subtitrat | ZonaFilme`;
  const description =
    series.description?.slice(0, 160) ||
    `Urmărește ${series.title} online subtitrat în română — toate sezoanele și episoadele pe ZonaFilme.com.`;

  return {
    title,
    description,
    alternates: {
      canonical: `${SITE_URL}/seriale/${encodeURIComponent(series.slug)}`,
    },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}/seriale/${encodeURIComponent(series.slug)}`,
      type: 'video.tv_show',
      images: series.backdropUrl || series.posterUrl ? [series.backdropUrl || series.posterUrl] : [],
    },
  };
}

export default async function SeriesSlugPage({ params, searchParams }: SeriesPageProps) {
  const { slug } = await params;
  const query = await searchParams;
  const series = getSeriesBySlug(slug, false);
  if (!series) {
    notFound();
  }

  const otherSeries = listPublishedSeries()
    .filter((item) => item.id !== series.id)
    .map(toPublicSeriesRecord);
  const initialLiveStats = getLiveStatsSnapshot();

  const initialSeason = query.s && /^\d+$/.test(query.s) ? Number(query.s) : undefined;
  const initialEpisode = query.e && /^\d+$/.test(query.e) ? Number(query.e) : undefined;

  // Warm connection only to poster origin; never leak upstream video hosts in SSR HTML
  const posterOrigin = extractSafeOrigin(series.posterUrl);
  if (posterOrigin) {
    preconnect(posterOrigin);
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'TVSeries',
    name: series.title,
    description: series.description || undefined,
    image: series.posterUrl || undefined,
    numberOfEpisodes: series.episodes.length,
    genre: series.genres.length > 0 ? series.genres : undefined,
    url: `${SITE_URL}/seriale/${encodeURIComponent(series.slug)}`,
    ...(series.rating > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: series.rating,
            bestRating: 10,
            worstRating: 0,
            ratingCount: 1,
          },
        }
      : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <SeriesDetailClient
        series={toPublicSeriesRecord(series)}
        otherSeries={otherSeries}
        initialLiveStats={initialLiveStats}
        initialSeason={initialSeason}
        initialEpisode={initialEpisode}
      />
    </>
  );
}
