import type { Metadata } from 'next';
import { SeriesCatalogClient } from '@/components/SeriesCatalogClient';
import { getLiveStatsSnapshot } from '@/lib/liveStatsStore';
import { listPublishedSeries, toPublicSeriesRecord } from '@/lib/seriesStore';
import { SITE_URL } from '@/lib/serverCatalog';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Seriale Online Subtitrate în Română — Toate Sezoanele | ZonaFilme',
  description:
    'Urmărește seriale online subtitrate în română, organizate pe sezoane și episoade, cu player HLS rapid pe telefon și calculator.',
  alternates: {
    canonical: `${SITE_URL}/seriale`,
  },
  openGraph: {
    title: 'Seriale Online Subtitrate în Română | ZonaFilme',
    description:
      'Colecție de seriale online organizate pe sezoane și episoade pe ZonaFilme.com.',
    url: `${SITE_URL}/seriale`,
    type: 'website',
  },
};

export default function SerialePage() {
  const initialSeries = listPublishedSeries().map(toPublicSeriesRecord);
  const initialLiveStats = getLiveStatsSnapshot();

  return (
    <SeriesCatalogClient
      initialSeries={initialSeries}
      initialLiveStats={initialLiveStats}
    />
  );
}
