import { NextRequest, NextResponse } from 'next/server';
import { detectWatchSourceType } from '@/lib/mediaUrl';
import { isEroticMovie } from '@/lib/movieTypes';
import { extractClientIp } from '@/lib/serverAuth';
import {
  fetchPublicCatalogServer,
  SITE_URL,
  toPublicClientMovie,
} from '@/lib/serverCatalog';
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

function applyCatalogCors(headers: Headers, req: NextRequest): void {
  headers.set('Vary', 'User-Agent, Origin');
  const allowedOrigin = getAllowedCorsOrigin(req);
  if (allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Accept, Range');
  }
}

export async function OPTIONS(req: NextRequest) {
  const headers = new Headers();
  applyCatalogCors(headers, req);
  return new NextResponse(null, { status: 204, headers });
}

export async function GET(req: NextRequest) {
  const { movies } = await fetchPublicCatalogServer();
  const isApp = isKnownTvOrConsoleClient(req);
  const headers = new Headers();
  applyCatalogCors(headers, req);

  if (!isApp) {
    headers.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return NextResponse.json({ movies: movies.map(toPublicClientMovie) }, { headers });
  }

  const clientIp = extractClientIp(req);
  const ipKey = ipSubnetKey(clientIp);
  const exp = Date.now() + APP_TOKEN_TTL_MS;

  const appMovies = movies.map((record) => {
    const base = toPublicClientMovie(record);
    if (isEroticMovie(record)) return base;

    const primaryUrl = extractPrimaryWatchUrl(record.watchUrl || '');
    if (!primaryUrl) return base;

    const sourceType = detectWatchSourceType(primaryUrl);
    if (sourceType === 'hls' || sourceType === 'video') {
      const token = sealStreamToken({
        k: 'm',
        slug: record.slug,
        ip: ipKey,
        exp,
        app: 1,
      });
      const ext = sourceType === 'video' ? '.mp4' : '.m3u8';
      return {
        ...base,
        watchUrl: `${SITE_URL}${buildTokenizedProxyPath(token, ext)}`,
      };
    }

    return {
      ...base,
      watchUrl: primaryUrl,
    };
  });

  headers.set('Cache-Control', 'private, no-store');
  return NextResponse.json({ movies: appMovies }, { headers });
}
