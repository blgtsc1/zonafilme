import dns from 'node:dns';
import dnsPromises from 'node:dns/promises';
import net from 'node:net';
import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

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

const validatedHostCache = new Map<string, number>();
const manifestCache = new Map<string, { body: string; expiresAt: number }>();
const learnedOriginCache = new Map<string, { origin: string; expiresAt: number }>();

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  'instance-data',
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0 && parts[2] === 0) return true;
  if (a === 192 && b === 0 && parts[2] === 2) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) return isPrivateOrReservedIpv4(mapped);
  }
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // Unique local fc00::/7
  if (/^fe[89ab]/.test(lower)) return true; // Link-local fe80::/10
  if (lower.startsWith('ff')) return true; // Multicast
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

function buildProxyUrl(targetUrl: string): string {
  return `/api/hls-proxy?url=${encodeURIComponent(targetUrl)}`;
}

function resolveRelativeUrl(uri: string, baseUrl: string): string {
  try {
    return new URL(uri, baseUrl).toString();
  } catch {
    return uri;
  }
}

function rewriteM3u8Manifest(manifestText: string, manifestUrl: string): string {
  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Rewrite URI="..." inside tags such as #EXT-X-KEY, #EXT-X-MAP, #EXT-X-MEDIA, #EXT-X-I-FRAME-STREAM-INF
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, rawUri: string) => {
          const absolute = resolveRelativeUrl(rawUri, manifestUrl);
          return `URI="${buildProxyUrl(absolute)}"`;
        });
      }

      // Segment or nested playlist URI line
      const absolute = resolveRelativeUrl(trimmed, manifestUrl);
      return buildProxyUrl(absolute);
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

/** Hosts that answer 200 only for a specific player origin (or 403 if Referer is the CDN itself). */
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

    // Timeout ONLY covers connection + response headers; cleared immediately once headers arrive
    // so large 10 MB+ .ts video segments are never aborted mid-stream.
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

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit('hls-proxy', clientIp, 720, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri către proxy. Încearcă din nou în câteva secunde.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(rl.retryAfterSec),
          'X-Content-Type-Options': 'nosniff',
        },
      }
    );
  }

  const rawUrl = req.nextUrl.searchParams.get('url')?.trim() || '';
  if (!rawUrl) {
    return NextResponse.json(
      { error: 'Lipsește parametrul url.' },
      { status: 400, headers: { 'X-Content-Type-Options': 'nosniff' } }
    );
  }

  let targetUrl: URL;
  try {
    targetUrl = await validatePublicHttpUrl(rawUrl);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'URL invalid.' },
      { status: 400, headers: { 'X-Content-Type-Options': 'nosniff' } }
    );
  }

  // Fast-path cached rewritten .m3u8 manifest for instant player startup
  const cacheKey = targetUrl.toString();
  if (isLikelyManifest(targetUrl, '')) {
    const cachedManifest = manifestCache.get(cacheKey);
    if (cachedManifest && cachedManifest.expiresAt > Date.now()) {
      return new NextResponse(cachedManifest.body, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'Cache-Control': 'public, max-age=30',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
  }

  // Hand off binary HLS segments (.ts/.m4s/.aac) to Nginx C zero-buffering proxy via X-Accel-Redirect
  // so Node.js SSR event-loop never stalls video streaming.
  if (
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
    accelHeaders.set('Cache-Control', 'public, max-age=3600, immutable');
    accelHeaders.set('X-Content-Type-Options', 'nosniff');
    return new NextResponse(null, { status: 200, headers: accelHeaders });
  }

  try {
    const rangeHeader = req.headers.get('range');
    const playbackHeaders = playbackHeadersFor(targetUrl);
    let { res, finalUrl } = await fetchWithSafeRedirects(targetUrl, rangeHeader, playbackHeaders);

    // Some CDNs answer 403 until the request carries the origin from Access-Control-Allow-Origin.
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
    const acao = res.headers.get('access-control-allow-origin') || '';
    const serverHeader = (res.headers.get('server') || '').toLowerCase();

    if (!res.ok) {
      const restrictedOrigin = acao && acao !== '*' ? acao : null;
      const isCloudflare = serverHeader.includes('cloudflare') || Boolean(res.headers.get('cf-ray'));

      let reason = `Serverul sursă (${finalUrl.hostname}) a refuzat cererea (HTTP ${res.status}).`;
      if (res.status === 403 && restrictedOrigin) {
        reason = `Serverul sursă (${finalUrl.hostname}) permite redarea doar pe domeniul ${restrictedOrigin}${isCloudflare ? ' și blochează cererile externe prin Cloudflare' : ''}.`;
      } else if (res.status === 403 && isCloudflare) {
        reason = `Serverul sursă (${finalUrl.hostname}) blochează accesul prin protecția Cloudflare (HTTP 403).`;
      } else if (res.status === 404 || res.status === 410) {
        reason = `Linkul video nu a fost găsit sau a expirat pe serverul ${finalUrl.hostname} (HTTP ${res.status}).`;
      }

      return NextResponse.json(
        {
          error: reason,
          upstreamStatus: res.status,
          restrictedOrigin,
          isCloudflare,
          host: finalUrl.hostname,
        },
        {
          status: res.status >= 400 && res.status < 600 ? res.status : 502,
          headers: { 'X-Content-Type-Options': 'nosniff' },
        }
      );
    }

    // Handle HLS playlists (.m3u8)
    if (isLikelyManifest(finalUrl, contentType)) {
      const text = await res.text();
      const trimmed = text.trimStart();

      // Never proxy HTML pages masquerading as .m3u8 (e.g. Cloudflare challenge / hotlink block)
      if (!trimmed.startsWith('#EXTM3U')) {
        return NextResponse.json(
          {
            error: `Serverul ${finalUrl.hostname} nu a returnat un playlist HLS valid (#EXTM3U). Este posibil ca linkul să fie protejat anti-hotlink sau expirat.`,
            host: finalUrl.hostname,
          },
          { status: 502, headers: { 'X-Content-Type-Options': 'nosniff' } }
        );
      }

      const rewritten = rewriteM3u8Manifest(text, finalUrl.toString());
      if (manifestCache.size > 100) manifestCache.clear();
      manifestCache.set(cacheKey, {
        body: rewritten,
        expiresAt: Date.now() + MANIFEST_CACHE_TTL_MS,
      });
      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'Cache-Control': 'public, max-age=30',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    // Block raw HTML responses from being echoed by the media proxy
    if (contentType.toLowerCase().includes('text/html')) {
      return NextResponse.json(
        {
          error: `Linkul de pe ${finalUrl.hostname} a returnat o pagină HTML în loc de un flux video.`,
          host: finalUrl.hostname,
        },
        { status: 415, headers: { 'X-Content-Type-Options': 'nosniff' } }
      );
    }

    // Stream video/audio/subtitle/key segments directly with browser cache for immutable .ts/.m4s
    const isImmutableSegment = /\.(ts|m4s|mp4|aac|vtt)(\?|$)/i.test(finalUrl.pathname);
    const outHeaders = new Headers();
    outHeaders.set('Content-Type', contentType || 'application/octet-stream');
    outHeaders.set(
      'Cache-Control',
      isImmutableSegment ? 'public, max-age=3600, immutable' : 'no-store'
    );
    outHeaders.set('X-Content-Type-Options', 'nosniff');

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
    return NextResponse.json(
      {
        error: `Eroare la conectarea cu serverul video (${targetUrl.hostname}). Verifică dacă linkul este activ.`,
      },
      { status: 502, headers: { 'X-Content-Type-Options': 'nosniff' } }
    );
  }
}
