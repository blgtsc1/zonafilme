import { NextRequest, NextResponse } from 'next/server';
import { detectWatchSourceType } from '@/lib/mediaUrl';
import { getSeriesBySlug, listPublishedSeries, toPublicSeriesRecord } from '@/lib/seriesStore';
import type { SeriesRecord } from '@/lib/seriesTypes';
import { extractClientIp } from '@/lib/serverAuth';
import { SITE_URL } from '@/lib/serverCatalog';
import {
  buildTokenizedProxyPath,
  extractPrimaryWatchUrl,
  getAllowedCorsOrigin,
  ipSubnetKey,
  isKnownTvOrConsoleClient,
  sealStreamToken,
} from '@/lib/streamToken';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const APP_TOKEN_TTL_MS = 6 * 60 * 60 * 1000;

function applySeriesCors(headers: Headers, req: NextRequest): void {
  headers.set('Vary', 'User-Agent, Origin');
  const allowedOrigin = getAllowedCorsOrigin(req);
  if (allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Accept, Range');
  }
}

function toAppSeriesRecord(series: SeriesRecord, ipKey: string, exp: number): SeriesRecord {
  const pub = toPublicSeriesRecord(series);
  return {
    ...pub,
    episodes: series.episodes.map((ep, idx) => {
      const baseEp = pub.episodes[idx];
      const primaryUrl = extractPrimaryWatchUrl(ep.watchUrl || '');
      if (!primaryUrl) return baseEp;

      const sourceType = detectWatchSourceType(primaryUrl);
      if (sourceType === 'hls' || sourceType === 'video') {
        const token = sealStreamToken({
          k: 'e',
          slug: series.slug,
          ep: ep.id,
          ip: ipKey,
          exp,
          app: 1,
        });
        const ext = sourceType === 'video' ? '.mp4' : '.m3u8';
        return {
          ...baseEp,
          watchUrl: `${SITE_URL}${buildTokenizedProxyPath(token, ext)}`,
        };
      }

      return {
        ...baseEp,
        watchUrl: primaryUrl,
      };
    }),
  };
}

export async function OPTIONS(req: NextRequest) {
  const headers = new Headers();
  applySeriesCors(headers, req);
  return new NextResponse(null, { status: 204, headers });
}

export async function GET(req: NextRequest) {
  const slug = (req.nextUrl.searchParams.get('slug') || '').trim();
  const isApp = isKnownTvOrConsoleClient(req);
  const headers = new Headers();
  applySeriesCors(headers, req);

  if (!isApp) {
    headers.set('Cache-Control', 'public, max-age=30');
    if (slug) {
      const found = getSeriesBySlug(slug, false);
      if (!found) {
        return NextResponse.json({ error: 'Serialul nu a fost găsit.' }, { status: 404, headers });
      }
      return NextResponse.json({ series: toPublicSeriesRecord(found) }, { headers });
    }
    return NextResponse.json(
      { series: listPublishedSeries().map(toPublicSeriesRecord) },
      { headers }
    );
  }

  const clientIp = extractClientIp(req);
  const ipKey = ipSubnetKey(clientIp);
  const exp = Date.now() + APP_TOKEN_TTL_MS;
  headers.set('Cache-Control', 'private, no-store');

  if (slug) {
    const found = getSeriesBySlug(slug, false);
    if (!found) {
      return NextResponse.json({ error: 'Serialul nu a fost găsit.' }, { status: 404, headers });
    }
    return NextResponse.json({ series: toAppSeriesRecord(found, ipKey, exp) }, { headers });
  }

  return NextResponse.json(
    { series: listPublishedSeries().map((s) => toAppSeriesRecord(s, ipKey, exp)) },
    { headers }
  );
}
