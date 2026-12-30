import dns from 'node:dns';
import dnsPromises from 'node:dns/promises';
import net from 'node:net';
import { NextRequest, NextResponse } from 'next/server';
import { getSeriesBySlug } from '@/lib/seriesStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';
import { fetchPublicCatalogServer } from '@/lib/serverCatalog';
import {
  buildTokenizedProxyPath,
  extractPrimaryWatchUrl,
  getAllowedCorsOrigin,
  ipSubnetKey,
  isAllowedStreamRequest,
  openStreamToken,
  sealStreamToken,
} from '@/lib/streamToken';

// VPS only has public IPv4 routing; avoid Undici IPv6 Happy-Eyeballs stalls/timeouts
dns.setDefaultResultOrder('ipv4first');

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_REDIRECTS = 3;
const CONNECT_TIMEOUT_MS = 12_000;
const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443']);
const DNS_CACHE_TTL_MS = 120_000;
const MANIFEST_CACHE_TTL_MS = 30_000;
const LEARNED_ORIGIN_TTL_MS = 60 * 60 * 1000;
const SEGMENT_TOKEN_TTL_MS = 3 * 60 * 60 * 1000;

const validatedHostCache = new Map<string, number>();
const manifestCache = new Map<string, { rawText: string; finalUrl: string; expiresAt: number }>();
const learnedOriginCache = new Map<string, { origin: string; expiresAt: number }>();

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  'instance-data',
]);

function applyCorsHeaders(headers: Headers, req: NextRequest): void {
  headers.set('Vary', 'Origin');
  const allowedOrigin = getAllowedCorsOrigin(req);
  if (allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Accept, Range');
  }
}

export async function OPTIONS(req: NextRequest) {
  const headers = new Headers();
  applyCorsHeaders(headers, req);
  return new NextResponse(null, { status: 204, headers });
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && parts[2] === 0) return true;
  if (a === 192 && b === 0 && parts[2] === 2) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) return isPrivateOrReservedIpv4(mapped);
  }
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
  if (/^fe[89ab]/.test(lower)) return true;
  if (lower.startsWith('ff')) return true;
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateOrReservedIpv4(ip);
  if (family === 6) return isPrivateOrReservedIpv6(ip);
  return true;
}

async function validatePublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL invalid.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Sunt permise doar adrese http:// sau https://.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URL-urile cu credențiale nu sunt permise.');
  }

  if (!ALLOWED_PORTS.has(parsed.port)) {
    throw new Error('Portul specificat nu este permis.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new Error('Gazda destinație nu este permisă.');
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Adresa IP destinație nu este permisă.');
    }
    return parsed;
  }

  const now = Date.now();
  const cachedExpiry = validatedHostCache.get(hostname);
  if (cachedExpiry && cachedExpiry > now) {
    return parsed;
  }

  const records = await dnsPromises.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Domeniul sursă nu a putut fi rezolvat.');
  }

  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('Adresa destinație rezolvă către o rețea privată nepermisă.');
    }
  }

  if (validatedHostCache.size > 500) {
    validatedHostCache.clear();
  }
  validatedHostCache.set(hostname, now + DNS_CACHE_TTL_MS);

  return parsed;
}

function buildEncryptedProxyUrl(
  absoluteUrl: string,
  ipKey: string,
  exp: number,
  isAppToken: boolean
): string {
  const token = sealStreamToken({
    k: 'u',
    u: absoluteUrl,
    ip: ipKey,
    exp,
    ...(isAppToken ? { app: 1 as const } : {}),
  });
  return buildTokenizedProxyPath(token);
}

function resolveRelativeUrl(uri: string, baseUrl: string): string {
  try {
    return new URL(uri, baseUrl).toString();
  } catch {
    return uri;
  }
}

function rewriteM3u8Manifest(
  manifestText: string,
  manifestUrl: string,
  clientIp: string,
  isAppToken: boolean
): string {
  const ipKey = ipSubnetKey(clientIp);
  const exp = Date.now() + SEGMENT_TOKEN_TTL_MS;

  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, rawUri: string) => {
          const absolute = resolveRelativeUrl(rawUri, manifestUrl);
          return `URI="${buildEncryptedProxyUrl(absolute, ipKey, exp, isAppToken)}"`;
        });
      }

      const absolute = resolveRelativeUrl(trimmed, manifestUrl);
      return buildEncryptedProxyUrl(absolute, ipKey, exp, isAppToken);
    })
    .join('\n');
}

function isDirectStreamSegment(url: URL): boolean {
  const lowerPath = url.pathname.toLowerCase();
  return (
    lowerPath.endsWith('.ts') ||
    lowerPath.endsWith('.m4s') ||
    lowerPath.endsWith('.aac') ||
    lowerPath.endsWith('.vtt') ||
    lowerPath.endsWith('.key')
  );
}

const PLAYBACK_ORIGIN_BY_HOST: Record<string, string> = {
  'filmm.link': 'https://sitefilme.com',
  'stf01.vip': 'https://sitefilme.com',
  'stf02.vip': 'https://sitefilme.com',
  'stf03.vip': 'https://sitefilme.com',
  'stf04.vip': 'https://sitefilme.com',
  'stf05.vip': 'https://sitefilme.com',
  'stf06.vip': 'https://sitefilme.com',
};

function playbackOriginFor(url: URL): string {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const explicit = PLAYBACK_ORIGIN_BY_HOST[host];
  if (explicit) return explicit;
  if (/^stf\d+\.vip$/.test(host)) return 'https://sitefilme.com';
  const learned = learnedOriginCache.get(host);
  if (learned && learned.expiresAt > Date.now()) {
    return learned.origin;
  }
  return '';
}

function playbackHeadersFor(url: URL): Record<string, string> {
  const origin = playbackOriginFor(url);
  if (!origin) return {};
  return {
    Origin: origin,
    Referer: `${origin.replace(/\/$/, '')}/`,
  };
}

async function fetchWithSafeRedirects(
  initialUrl: URL,
  rangeHeader: string | null,
  extraHeaders: Record<string, string> = {}
) {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const headers: HeadersInit = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: '*/*',
      ...extraHeaders,
    };
    if (rangeHeader) {
      headers.Range = rangeHeader;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONNECT_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(currentUrl.toString(), {
        method: 'GET',
        headers,
        redirect: 'manual',
        cache: 'no-store',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) {
        return { res, finalUrl: currentUrl };
      }
      await res.body?.cancel().catch(() => undefined);
      const nextRaw = new URL(location, currentUrl).toString();
      currentUrl = await validatePublicHttpUrl(nextRaw);
      continue;
    }

    return { res, finalUrl: currentUrl };
  }

  throw new Error('Prea multe redirecționări.');
}

function isLikelyManifest(url: URL, contentType: string): boolean {
  const lowerPath = url.pathname.toLowerCase();
  const lowerCt = contentType.toLowerCase();
  return (
    lowerPath.endsWith('.m3u8') ||
    lowerPath.includes('.m3u8') ||
    lowerCt.includes('mpegurl') ||
    lowerCt.includes('x-mpegurl')
  );
}

function isTmdbImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'image.tmdb.org';
  } catch {
    return false;
  }
}

function unwrapNestedToken(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (
      (host === 'zonafilme.com' || host === 'www.zonafilme.com') &&
      parsed.pathname === '/api/hls-proxy'
    ) {
      return (parsed.searchParams.get('t') || '').trim();
    }
  } catch {
    // ignore
  }
  return '';
}

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit('hls-proxy', clientIp, 720, 60_000);
  if (!rl.allowed) {
    const headers = new Headers({
      'Retry-After': String(rl.retryAfterSec),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    applyCorsHeaders(headers, req);
    return NextResponse.json(
      { error: 'Prea multe cereri către proxy. Încearcă din nou în câteva secunde.' },
      { status: 429, headers }
    );
  }

  let token = req.nextUrl.searchParams.get('t')?.trim() || '';
  const rawUrl = req.nextUrl.searchParams.get('url')?.trim() || '';

  // Double-proxy unwrap safety for PS4/Tizen clients passing a tokenized URL into ?url=
  if (!token && rawUrl) {
    const nestedToken = unwrapNestedToken(rawUrl);
    if (nestedToken) {
      token = nestedToken;
    }
  }

  let resolvedUrl = '';
  let isTokenized = false;
  let isAppToken = false;

  if (token) {
    const opened = openStreamToken(token, clientIp);
    if (!opened.ok) {
      const headers = new Headers({
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      applyCorsHeaders(headers, req);
      return NextResponse.json(
        {
          error:
            opened.reason === 'expired'
              ? 'Sesiunea video a expirat. Reîncarcă pagina.'
              : 'Acces neautorizat la fluxul video.',
        },
        { status: 403, headers }
      );
    }

    isTokenized = true;
    isAppToken = Boolean(opened.payload.app);

    if (!isAllowedStreamRequest(req, isAppToken)) {
      const headers = new Headers({
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      applyCorsHeaders(headers, req);
      return NextResponse.json(
        { error: 'Redarea externă (hotlinking) nu este permisă.' },
        { status: 403, headers }
      );
    }

    if (opened.payload.k === 'm') {
      const targetSlug = opened.payload.slug.toLowerCase();
      let { movies } = await fetchPublicCatalogServer();
      let found = movies.find((m) => m.slug.toLowerCase() === targetSlug);
      if (!found) {
        const refreshed = await fetchPublicCatalogServer(true);
        movies = refreshed.movies;
        found = movies.find((m) => m.slug.toLowerCase() === targetSlug);
      }
      resolvedUrl = found ? extractPrimaryWatchUrl(found.watchUrl || '') : '';
      if (!resolvedUrl) {
        const headers = new Headers({
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        applyCorsHeaders(headers, req);
        return NextResponse.json(
          { error: 'Sursa video nu a fost găsită.' },
          { status: 404, headers }
        );
      }
    } else if (opened.payload.k === 'e') {
      const targetEpId = opened.payload.ep;
      const series = getSeriesBySlug(opened.payload.slug, false);
      const ep = series?.episodes.find((item) => item.id === targetEpId);
      resolvedUrl = ep ? extractPrimaryWatchUrl(ep.watchUrl || '') : '';
      if (!resolvedUrl) {
        const headers = new Headers({
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        applyCorsHeaders(headers, req);
        return NextResponse.json(
          { error: 'Sursa episodului nu a fost găsită.' },
          { status: 404, headers }
        );
      }
    } else {
      resolvedUrl = opened.payload.u;
    }
  } else {
    // Untokenized ?url= is ONLY allowed for image.tmdb.org posters (PS4 image cache)
    if (!rawUrl || !isTmdbImageUrl(rawUrl)) {
      const headers = new Headers({
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      applyCorsHeaders(headers, req);
      return NextResponse.json(
        { error: 'Acces direct blocat. Fluxurile video pot fi redate doar prin ZonaFilme.com.' },
        { status: 403, headers }
      );
    }
    resolvedUrl = rawUrl;
  }

  let targetUrl: URL;
  try {
    targetUrl = await validatePublicHttpUrl(resolvedUrl);
  } catch (err) {
    const headers = new Headers({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    applyCorsHeaders(headers, req);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'URL invalid.' },
      { status: 400, headers }
    );
  }

  // Fast-path cached RAW .m3u8 manifest rewritten with fresh per-client encrypted tokens
  const cacheKey = targetUrl.toString();
  if (isTokenized && isLikelyManifest(targetUrl, '')) {
    const cachedManifest = manifestCache.get(cacheKey);
    if (cachedManifest && cachedManifest.expiresAt > Date.now()) {
      const rewritten = rewriteM3u8Manifest(
        cachedManifest.rawText,
        cachedManifest.finalUrl,
        clientIp,
        isAppToken
      );
      const headers = new Headers({
        'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      applyCorsHeaders(headers, req);
      return new NextResponse(rewritten, { status: 200, headers });
    }
  }

  // Hand off verified binary HLS segments (.ts/.m4s/.aac) to Nginx C zero-buffering proxy
  if (
    isTokenized &&
    req.headers.get('x-nginx-hls-accel') === '1' &&
    isDirectStreamSegment(targetUrl) &&
    !isLikelyManifest(targetUrl, '')
  ) {
    const origin = playbackOriginFor(targetUrl);
    const accelHeaders = new Headers();
    accelHeaders.set('X-Accel-Redirect', '/_hls_accel');
    accelHeaders.set('X-HLS-Target', targetUrl.toString());
    accelHeaders.set('X-HLS-Host', targetUrl.host);
    accelHeaders.set('X-HLS-Origin', origin);
    accelHeaders.set('X-HLS-Referer', origin ? `${origin.replace(/\/$/, '')}/` : '');
    accelHeaders.set('X-HLS-Cors-Origin', getAllowedCorsOrigin(req) || '');
    accelHeaders.set('Cache-Control', 'private, max-age=3600');
    accelHeaders.set('X-Content-Type-Options', 'nosniff');
    return new NextResponse(null, { status: 200, headers: accelHeaders });
  }

  try {
    const rangeHeader = req.headers.get('range');
    const playbackHeaders = playbackHeadersFor(targetUrl);
    let { res, finalUrl } = await fetchWithSafeRedirects(targetUrl, rangeHeader, playbackHeaders);

    if (res.status === 403 && !playbackHeaders.Referer) {
      const allowedOrigin = res.headers.get('access-control-allow-origin') || '';
      if (allowedOrigin.startsWith('https://') && allowedOrigin !== '*') {
        await res.body?.cancel().catch(() => undefined);
        const host = targetUrl.hostname.toLowerCase().replace(/^www\./, '');
        if (learnedOriginCache.size > 200) learnedOriginCache.clear();
        learnedOriginCache.set(host, {
          origin: allowedOrigin,
          expiresAt: Date.now() + LEARNED_ORIGIN_TTL_MS,
        });
        const retryHeaders = {
          Origin: allowedOrigin,
          Referer: `${allowedOrigin.replace(/\/$/, '')}/`,
        };
        ({ res, finalUrl } = await fetchWithSafeRedirects(targetUrl, rangeHeader, retryHeaders));
      }
    }

    const contentType = res.headers.get('content-type') || '';

    if (!res.ok) {
      const headers = new Headers({
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      applyCorsHeaders(headers, req);
      return NextResponse.json(
        {
          error:
            res.status === 404 || res.status === 410
              ? 'Fluxul video nu a fost găsit sau a expirat pe sursă.'
              : `Serverul video a refuzat cererea (HTTP ${res.status}).`,
          upstreamStatus: res.status,
        },
        {
          status: res.status >= 400 && res.status < 600 ? res.status : 502,
          headers,
        }
      );
    }

    if (isTokenized && isLikelyManifest(finalUrl, contentType)) {
      const text = await res.text();
      const trimmed = text.trimStart();

      if (!trimmed.startsWith('#EXTM3U')) {
        const headers = new Headers({
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        applyCorsHeaders(headers, req);
        return NextResponse.json(
          { error: 'Sursa nu a returnat un playlist HLS valid (#EXTM3U).' },
          { status: 502, headers }
        );
      }

      if (manifestCache.size > 100) manifestCache.clear();
      manifestCache.set(cacheKey, {
        rawText: text,
        finalUrl: finalUrl.toString(),
        expiresAt: Date.now() + MANIFEST_CACHE_TTL_MS,
      });

      const rewritten = rewriteM3u8Manifest(text, finalUrl.toString(), clientIp, isAppToken);
      const headers = new Headers({
        'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      applyCorsHeaders(headers, req);
      return new NextResponse(rewritten, { status: 200, headers });
    }

    if (contentType.toLowerCase().includes('text/html')) {
      const headers = new Headers({
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      applyCorsHeaders(headers, req);
      return NextResponse.json(
        { error: 'Sursa a returnat o pagină HTML în loc de flux video.' },
        { status: 415, headers }
      );
    }

    const outHeaders = new Headers();
    outHeaders.set('Content-Type', contentType || 'application/octet-stream');
    outHeaders.set(
      'Cache-Control',
      isTokenized ? 'private, max-age=3600' : 'public, max-age=86400'
    );
    outHeaders.set('X-Content-Type-Options', 'nosniff');
    applyCorsHeaders(outHeaders, req);

    const contentLength = res.headers.get('content-length');
    if (contentLength) outHeaders.set('Content-Length', contentLength);

    const contentRange = res.headers.get('content-range');
    if (contentRange) outHeaders.set('Content-Range', contentRange);

    const acceptRanges = res.headers.get('accept-ranges');
    if (acceptRanges) outHeaders.set('Accept-Ranges', acceptRanges);

    return new NextResponse(res.body, {
      status: res.status,
      headers: outHeaders,
    });
  } catch (err) {
    console.error('HLS proxy error:', err);
    const headers = new Headers({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    applyCorsHeaders(headers, req);
    return NextResponse.json(
      { error: 'Eroare la conectarea cu serverul video. Verifică dacă sursa este activă.' },
      { status: 502, headers }
    );
  }
}
