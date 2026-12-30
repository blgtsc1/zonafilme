import { NextRequest, NextResponse } from 'next/server';
import { detectWatchSourceType } from '@/lib/mediaUrl';
import { isEroticMovie } from '@/lib/movieTypes';
import { getSeriesBySlug } from '@/lib/seriesStore';
import { checkRateLimit, extractClientIp, verifyFirebaseUser } from '@/lib/serverAuth';
import { fetchPublicCatalogServer } from '@/lib/serverCatalog';
import {
  buildTokenizedProxyPath,
  extractPrimaryWatchUrl,
  ipSubnetKey,
  isAllowedStreamRequest,
  sealStreamToken,
} from '@/lib/streamToken';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const WEB_TOKEN_TTL_MS = 2 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('movie-watch-source', ip, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri. Încearcă din nou într-un minut.' },
      { status: 429, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  if (!isAllowedStreamRequest(req, false)) {
    return NextResponse.json(
      { error: 'Cerere neautorizată.' },
      { status: 403, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const kind = (req.nextUrl.searchParams.get('kind') || 'movie').trim().toLowerCase();
  const rawSlug = (req.nextUrl.searchParams.get('slug') || '').trim().toLowerCase();
  if (!rawSlug || rawSlug.length > 160) {
    return NextResponse.json(
      { error: 'Slug invalid.' },
      { status: 400, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  if (kind === 'series') {
    const epId = (req.nextUrl.searchParams.get('ep') || '').trim();
    if (!epId || epId.length > 120) {
      return NextResponse.json(
        { error: 'Episod invalid.' },
        { status: 400, headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    const series = getSeriesBySlug(rawSlug, false);
    const episode = series?.episodes.find((item) => item.id === epId);
    if (!series || !episode) {
      return NextResponse.json(
        { error: 'Episodul nu a fost găsit.' },
        { status: 404, headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    const rawUrl = extractPrimaryWatchUrl(episode.watchUrl || '');
    const sourceType = detectWatchSourceType(rawUrl);

    if (sourceType === 'hls' || sourceType === 'video') {
      const token = sealStreamToken({
        k: 'e',
        slug: series.slug,
        ep: episode.id,
        ip: ipSubnetKey(ip),
        exp: Date.now() + WEB_TOKEN_TTL_MS,
      });
      const ext = sourceType === 'video' ? '.mp4' : '.m3u8';
      return NextResponse.json(
        {
          ok: true,
          sourceType,
          watchUrl: buildTokenizedProxyPath(token, ext),
          tokenized: true,
        },
        { headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    return NextResponse.json(
      { ok: true, sourceType, watchUrl: rawUrl, tokenized: false },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  let { movies } = await fetchPublicCatalogServer();
  let found = movies.find((m) => m.slug.toLowerCase() === rawSlug);
  if (!found) {
    const refreshed = await fetchPublicCatalogServer(true);
    movies = refreshed.movies;
    found = movies.find((m) => m.slug.toLowerCase() === rawSlug);
  }

  if (!found) {
    return NextResponse.json(
      { error: 'Filmul nu a fost găsit.' },
      { status: 404, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  if (isEroticMovie(found)) {
    const user = await verifyFirebaseUser(req);
    if (!user) {
      return NextResponse.json(
        { error: 'Autentificare necesară pentru a reda filmele din Adult Zone (18+).' },
        { status: 401, headers: { 'Cache-Control': 'private, no-store' } }
      );
    }
  }

  const rawUrl = extractPrimaryWatchUrl(found.watchUrl || '');
  const sourceType = detectWatchSourceType(rawUrl);

  if (sourceType === 'hls' || sourceType === 'video') {
    const token = sealStreamToken({
      k: 'm',
      slug: found.slug,
      ip: ipSubnetKey(ip),
      exp: Date.now() + WEB_TOKEN_TTL_MS,
    });
    const ext = sourceType === 'video' ? '.mp4' : '.m3u8';
    return NextResponse.json(
      {
        ok: true,
        sourceType,
        watchUrl: buildTokenizedProxyPath(token, ext),
        tokenized: true,
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  return NextResponse.json(
    { ok: true, sourceType, watchUrl: rawUrl, tokenized: false },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
