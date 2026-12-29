import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { resolveDataDir } from './dataDir';
import {
  convertSubtitleBufferToVtt,
  saveManualSubtitle,
  toPublicInfo,
  type SubtitlePublicInfo,
} from './subtitleStore';

export type SubtitleProviderId = 'opensubtitles' | 'subdl' | 'opensubtitles_public';

export interface OnlineSubtitleCandidate {
  id: string;
  provider: SubtitleProviderId;
  providerLabel: string;
  language: 'ro' | 'en';
  releaseName: string;
  downloadRef: string;
  score: number;
  hearingImpaired?: boolean;
}

export interface SubtitleProviderStatus {
  openSubtitlesApi: boolean;
  subdlApi: boolean;
  openSubtitlesPublic: boolean;
}

const MAX_DOWNLOAD_BYTES = 4 * 1024 * 1024;
const PROVIDER_TIMEOUT_MS = 10_000;
const USER_AGENT = 'ZonaFilme v1.0 (https://zonafilme.com)';

let cachedDotEnv: Record<string, string> | null = null;
function readDotEnvKey(name: string): string {
  const fromProc = (process.env[name] || '').trim();
  if (fromProc) return fromProc;
  if (!cachedDotEnv) {
    cachedDotEnv = {};
    try {
      const envPath = path.resolve(resolveDataDir(), '..', '.env');
      if (fs.existsSync(envPath)) {
        const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
        for (const line of lines) {
          const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
          if (m) cachedDotEnv[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
        }
      }
    } catch {
      // ignore
    }
  }
  return cachedDotEnv[name] || '';
}

function getOpenSubtitlesKey(): string {
  return readDotEnvKey('OPENSUBTITLES_API_KEY');
}

function getSubdlKey(): string {
  return readDotEnvKey('SUBDL_API_KEY');
}

function getTmdbKey(): string {
  return (process.env.TMDB_ACCESS_TOKEN || process.env.TMDB_API_KEY || '').trim();
}

export function getSubtitleProviderStatus(): SubtitleProviderStatus {
  return {
    openSubtitlesApi: Boolean(getOpenSubtitlesKey()),
    subdlApi: Boolean(getSubdlKey()),
    openSubtitlesPublic: true,
  };
}

function isAllowedDownloadHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'dl.subdl.com' ||
      host.endsWith('.strem.io') ||
      host === 'opensubtitles.com' ||
      host.endsWith('.opensubtitles.com') ||
      host === 'opensubtitles.org' ||
      host.endsWith('.opensubtitles.org') ||
      host.endsWith('.amazonaws.com')
    );
  } catch {
    return false;
  }
}

async function fetchBoundedBuffer(url: string, headers: Record<string, string> = {}): Promise<Buffer> {
  if (!isAllowedDownloadHost(url)) {
    throw new Error('Gazda de descărcare a subtitrării nu este permisă.');
  }
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, ...headers },
    redirect: 'follow',
    cache: 'no-store',
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Descărcarea subtitrării a eșuat (HTTP ${res.status}).`);
  }
  const ab = await res.arrayBuffer();
  if (ab.byteLength === 0) {
    throw new Error('Fișierul descărcat este gol.');
  }
  if (ab.byteLength > MAX_DOWNLOAD_BYTES) {
    throw new Error('Fișierul descărcat depășește limita de 4 MB.');
  }
  return Buffer.from(ab);
}

export interface EpisodeMatchTarget {
  seasonNumber?: number;
  episodeNumber?: number;
}

function matchEpisodeTag(
  rawName: string,
  seasonNumber?: number,
  episodeNumber?: number
): 'match' | 'mismatch' | 'unknown' {
  if (!seasonNumber || !episodeNumber || seasonNumber <= 0 || episodeNumber <= 0) {
    return 'unknown';
  }
  const s = Math.trunc(seasonNumber);
  const e = Math.trunc(episodeNumber);
  const text = rawName || '';

  const patterns: RegExp[] = [
    /\bS(\d{1,2})\s*[-._ ]?\s*E(\d{1,3})\b/gi,
    /\b(\d{1,2})x(\d{1,3})\b/gi,
    /\bSeason\s*(\d{1,2})\D{1,12}Episode\s*(\d{1,3})\b/gi,
  ];

  let foundAnyTag = false;
  for (const rx of patterns) {
    let m: RegExpExecArray | null;
    while ((m = rx.exec(text)) !== null) {
      foundAnyTag = true;
      if (Number(m[1]) === s && Number(m[2]) === e) {
        return 'match';
      }
    }
  }

  return foundAnyTag ? 'mismatch' : 'unknown';
}

/**
 * Minimal pure-Node ZIP extractor supporting Stored (0) and Deflate (8) entries.
 * Extracts the best matching .srt or .vtt subtitle file from a ZIP archive
 * (preferring exact SxxExx matches when extracting for a TV episode).
 */
export function extractSubtitleFromZipBuffer(
  zipBuf: Buffer,
  episodeTarget?: EpisodeMatchTarget
): { buffer: Buffer; filename: string } {
  if (zipBuf.length < 22) {
    throw new Error('Arhiva ZIP este invalidă.');
  }

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const searchStart = Math.max(0, zipBuf.length - 65_557);
  for (let i = zipBuf.length - 22; i >= searchStart; i -= 1) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Nu s-a găsit directorul central al arhivei ZIP.');
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  let cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);

  type ZipEntry = {
    filename: string;
    size: number;
    compMethod: number;
    compSize: number;
    localOffset: number;
  };
  const candidates: ZipEntry[] = [];

  for (let idx = 0; idx < totalEntries && cdOffset + 46 <= zipBuf.length; idx += 1) {
    if (zipBuf.readUInt32LE(cdOffset) !== 0x02014b50) break;
    const compMethod = zipBuf.readUInt16LE(cdOffset + 10);
    const compSize = zipBuf.readUInt32LE(cdOffset + 20);
    const uncompSize = zipBuf.readUInt32LE(cdOffset + 24);
    const nameLen = zipBuf.readUInt16LE(cdOffset + 28);
    const extraLen = zipBuf.readUInt16LE(cdOffset + 30);
    const commentLen = zipBuf.readUInt16LE(cdOffset + 32);
    const localOffset = zipBuf.readUInt32LE(cdOffset + 42);

    const filename = zipBuf.toString('utf8', cdOffset + 46, cdOffset + 46 + nameLen);
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (!/\.(srt|vtt)$/i.test(filename) || filename.includes('__MACOSX')) continue;
    if (uncompSize > MAX_DOWNLOAD_BYTES || compSize > MAX_DOWNLOAD_BYTES) continue;
    if (compMethod !== 0 && compMethod !== 8) continue;

    candidates.push({ filename, size: uncompSize, compMethod, compSize, localOffset });
  }

  if (candidates.length === 0) {
    throw new Error('Arhiva ZIP nu conține fișiere .srt sau .vtt valide.');
  }

  const wantEpisode =
    Boolean(episodeTarget?.seasonNumber && episodeTarget.seasonNumber > 0) &&
    Boolean(episodeTarget?.episodeNumber && episodeTarget.episodeNumber > 0);

  let pool = candidates;
  if (wantEpisode) {
    const exactMatches = candidates.filter(
      (c) => matchEpisodeTag(c.filename, episodeTarget?.seasonNumber, episodeTarget?.episodeNumber) === 'match'
    );
    if (exactMatches.length > 0) {
      pool = exactMatches;
    } else if (candidates.length > 1) {
      const hasOtherEpisodes = candidates.some(
        (c) =>
          matchEpisodeTag(c.filename, episodeTarget?.seasonNumber, episodeTarget?.episodeNumber) === 'mismatch'
      );
      if (hasOtherEpisodes) {
        throw new Error(
          `Arhiva ZIP (pachet sezon) nu conține episodul S${String(episodeTarget?.seasonNumber).padStart(2, '0')}E${String(episodeTarget?.episodeNumber).padStart(2, '0')}.`
        );
      }
    }
  }

  // Prefer Romanian-tagged entries inside multi-language ZIPs, then largest subtitle file
  pool.sort((a, b) => {
    const aRo = /(\.|_|-|\/)(ro|rum|ron|romana|romanian)(\.|_|-|$)/i.test(a.filename) ? 1 : 0;
    const bRo = /(\.|_|-|\/)(ro|rum|ron|romana|romanian)(\.|_|-|$)/i.test(b.filename) ? 1 : 0;
    if (aRo !== bRo) return bRo - aRo;
    return b.size - a.size;
  });
  const best = pool[0];

  if (best.localOffset + 30 > zipBuf.length || zipBuf.readUInt32LE(best.localOffset) !== 0x04034b50) {
    throw new Error('Header ZIP local invalid.');
  }
  const localNameLen = zipBuf.readUInt16LE(best.localOffset + 26);
  const localExtraLen = zipBuf.readUInt16LE(best.localOffset + 28);
  const dataStart = best.localOffset + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + best.compSize;
  if (dataEnd > zipBuf.length) {
    throw new Error('Arhiva ZIP este trunchiată.');
  }

  const slice = zipBuf.subarray(dataStart, dataEnd);
  const out = best.compMethod === 0 ? Buffer.from(slice) : zlib.inflateRawSync(slice);
  if (out.length > MAX_DOWNLOAD_BYTES) {
    throw new Error('Subtitrarea extrasă depășește limita de 4 MB.');
  }
  const baseName = best.filename.split(/[\\/]/).pop() || 'subtitrare.srt';
  return { buffer: out, filename: baseName };
}

function scoreReleaseName(
  name: string,
  lang: 'ro' | 'en',
  providerBonus: number,
  episodeTarget?: EpisodeMatchTarget
): number {
  const s = name.toLowerCase();
  let score = providerBonus + (lang === 'ro' ? 100 : 20);
  if (/web[\s._-]?dl|webrip|amzn|nf|dsnp|atvp|max|hbo/.test(s)) score += 20;
  if (/blu[\s._-]?ray|bdrip|brrip|remux/.test(s)) score += 16;
  if (/1080p|2160p|4k/.test(s)) score += 10;
  if (/720p/.test(s)) score += 5;
  if (/hdts|hdcam|telesync|camrip|\bcam\b|\bts\b/.test(s)) score -= 35;
  if (/\.ro\.|romana|romanian|sub[\s._-]?ro/.test(s)) score += 8;
  if (episodeTarget?.seasonNumber && episodeTarget?.episodeNumber) {
    const epMatch = matchEpisodeTag(name, episodeTarget.seasonNumber, episodeTarget.episodeNumber);
    if (epMatch === 'match') score += 30;
    else if (epMatch === 'mismatch') score -= 90;
  }
  return score;
}

async function fetchTmdbJson(apiPath: string): Promise<Record<string, unknown> | null> {
  const key = getTmdbKey();
  if (!key) return null;
  const isBearer = key.startsWith('eyJ') && key.length > 60;
  const sep = apiPath.includes('?') ? '&' : '?';
  const url = isBearer
    ? `https://api.themoviedb.org/3${apiPath}`
    : `https://api.themoviedb.org/3${apiPath}${sep}api_key=${encodeURIComponent(key)}`;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (isBearer) headers.Authorization = `Bearer ${key}`;

  try {
    const res = await fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function resolveMovieIdentifiers(input: {
  tmdbId?: string;
  imdbId?: string;
  title?: string;
  year?: number;
  mediaType?: 'movie' | 'tv';
}): Promise<{ tmdbId: string; imdbId: string }> {
  const kind = input.mediaType === 'tv' ? 'tv' : 'movie';
  let tmdbId = (input.tmdbId || '').replace(/[^0-9]/g, '').trim();
  let imdbId = /^tt\d{5,12}$/i.test((input.imdbId || '').trim()) ? input.imdbId!.trim().toLowerCase() : '';

  if (!tmdbId && !imdbId && input.title?.trim()) {
    const cleanTitle = input.title.split(/\s+[–-]\s+/)[0].trim();
    const yrKey = kind === 'tv' ? 'first_air_date_year' : 'year';
    const yrParam = input.year && input.year > 1900 ? `&${yrKey}=${input.year}` : '';
    for (const adultFlag of ['false', 'true']) {
      const search = await fetchTmdbJson(
        `/search/${kind}?query=${encodeURIComponent(cleanTitle)}${yrParam}&include_adult=${adultFlag}&language=en-US`
      );
      const results = Array.isArray(search?.results) ? (search!.results as Array<{ id?: number }>) : [];
      if (results[0]?.id) {
        tmdbId = String(results[0].id);
        break;
      }
      if (yrParam) {
        const retry = await fetchTmdbJson(
          `/search/${kind}?query=${encodeURIComponent(cleanTitle)}&include_adult=${adultFlag}&language=en-US`
        );
        const retryResults = Array.isArray(retry?.results) ? (retry!.results as Array<{ id?: number }>) : [];
        if (retryResults[0]?.id) {
          tmdbId = String(retryResults[0].id);
          break;
        }
      }
    }
  }

  if (tmdbId && !imdbId) {
    const ext = await fetchTmdbJson(`/${kind}/${encodeURIComponent(tmdbId)}/external_ids`);
    const rawImdb = typeof ext?.imdb_id === 'string' ? ext.imdb_id.trim().toLowerCase() : '';
    if (/^tt\d{5,12}$/.test(rawImdb)) imdbId = rawImdb;
  }

  return { tmdbId, imdbId };
}

async function searchOpenSubtitlesApi(params: {
  tmdbId: string;
  imdbId: string;
  title: string;
  includeEnglish: boolean;
  mediaType?: 'movie' | 'tv';
  seasonNumber?: number;
  episodeNumber?: number;
}): Promise<OnlineSubtitleCandidate[]> {
  const apiKey = getOpenSubtitlesKey();
  if (!apiKey) return [];

  const isTvEpisode =
    params.mediaType === 'tv' &&
    typeof params.seasonNumber === 'number' &&
    params.seasonNumber > 0 &&
    typeof params.episodeNumber === 'number' &&
    params.episodeNumber > 0;

  const qs = new URLSearchParams();
  if (isTvEpisode) {
    qs.set('type', 'episode');
    qs.set('season_number', String(params.seasonNumber));
    qs.set('episode_number', String(params.episodeNumber));
    if (params.tmdbId) qs.set('parent_tmdb_id', params.tmdbId);
    else if (params.imdbId) qs.set('parent_imdb_id', params.imdbId.replace(/^tt/i, ''));
    else if (params.title) qs.set('query', params.title);
    else return [];
  } else {
    if (params.tmdbId) qs.set('tmdb_id', params.tmdbId);
    else if (params.imdbId) qs.set('imdb_id', params.imdbId.replace(/^tt/i, ''));
    else if (params.title) qs.set('query', params.title);
    else return [];
  }
  qs.set('languages', params.includeEnglish ? 'ro,en' : 'ro');
  qs.set('order_by', 'download_count');

  try {
    const res = await fetch(`https://api.opensubtitles.com/api/v1/subtitles?${qs.toString()}`, {
      headers: {
        'Api-Key': apiKey,
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: Array<{
        id?: string;
        attributes?: {
          language?: string;
          release?: string;
          hearing_impaired?: boolean;
          feature_details?: {
            season_number?: number;
            episode_number?: number;
          };
          files?: Array<{ file_id?: number; file_name?: string }>;
        };
      }>;
    };
    const epTarget = isTvEpisode
      ? { seasonNumber: params.seasonNumber, episodeNumber: params.episodeNumber }
      : undefined;
    const out: OnlineSubtitleCandidate[] = [];
    for (const item of data.data || []) {
      const file = item.attributes?.files?.[0];
      if (!file?.file_id) continue;
      if (isTvEpisode) {
        const fd = item.attributes?.feature_details;
        if (
          typeof fd?.season_number === 'number' &&
          fd.season_number > 0 &&
          fd.season_number !== params.seasonNumber
        ) {
          continue;
        }
        if (
          typeof fd?.episode_number === 'number' &&
          fd.episode_number > 0 &&
          fd.episode_number !== params.episodeNumber
        ) {
          continue;
        }
      }
      const langRaw = (item.attributes?.language || '').toLowerCase();
      const language: 'ro' | 'en' = langRaw.startsWith('ro') ? 'ro' : 'en';
      if (language === 'en' && !params.includeEnglish) continue;
      const releaseName = (item.attributes?.release || file.file_name || 'subtitrare.srt').slice(0, 160);
      if (
        isTvEpisode &&
        matchEpisodeTag(releaseName, params.seasonNumber, params.episodeNumber) === 'mismatch'
      ) {
        continue;
      }
      out.push({
        id: `osapi_${file.file_id}`,
        provider: 'opensubtitles',
        providerLabel: 'OpenSubtitles API',
        language,
        releaseName,
        downloadRef: String(file.file_id),
        hearingImpaired: Boolean(item.attributes?.hearing_impaired),
        score:
          scoreReleaseName(releaseName, language, 35, epTarget) -
          (item.attributes?.hearing_impaired ? 5 : 0),
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function searchSubdlApi(params: {
  tmdbId: string;
  imdbId: string;
  title: string;
  year?: number;
  includeEnglish: boolean;
  mediaType?: 'movie' | 'tv';
  seasonNumber?: number;
  episodeNumber?: number;
}): Promise<OnlineSubtitleCandidate[]> {
  const apiKey = getSubdlKey();
  if (!apiKey) return [];

  const isTvEpisode =
    params.mediaType === 'tv' &&
    typeof params.seasonNumber === 'number' &&
    params.seasonNumber > 0 &&
    typeof params.episodeNumber === 'number' &&
    params.episodeNumber > 0;

  const qs = new URLSearchParams();
  qs.set('api_key', apiKey);
  qs.set('type', isTvEpisode ? 'tv' : 'movie');
  qs.set('languages', params.includeEnglish ? 'RO,EN' : 'RO');
  qs.set('subs_per_page', '15');
  if (isTvEpisode) {
    qs.set('season_number', String(params.seasonNumber));
    qs.set('episode_number', String(params.episodeNumber));
  }
  if (params.tmdbId) qs.set('tmdb_id', params.tmdbId);
  else if (params.imdbId) qs.set('imdb_id', params.imdbId);
  else if (params.title) {
    qs.set('film_name', params.title);
    if (params.year && params.year > 1900) qs.set('year', String(params.year));
  } else {
    return [];
  }

  try {
    const res = await fetch(`https://api.subdl.com/api/v1/subtitles?${qs.toString()}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      status?: boolean;
      subtitles?: Array<{
        release_name?: string;
        name?: string;
        lang?: string;
        url?: string;
        hi?: boolean;
        season?: number;
        episode?: number;
        episode_from?: number;
        episode_end?: number;
        full_season?: boolean;
      }>;
    };
    const epTarget = isTvEpisode
      ? { seasonNumber: params.seasonNumber, episodeNumber: params.episodeNumber }
      : undefined;
    const out: OnlineSubtitleCandidate[] = [];
    for (const item of data.subtitles || []) {
      if (!item.url) continue;
      if (isTvEpisode) {
        if (typeof item.season === 'number' && item.season > 0 && item.season !== params.seasonNumber) {
          continue;
        }
        if (!item.full_season) {
          if (
            typeof item.episode_from === 'number' &&
            typeof item.episode_end === 'number' &&
            item.episode_from > 0 &&
            item.episode_end >= item.episode_from &&
            (params.episodeNumber! < item.episode_from || params.episodeNumber! > item.episode_end)
          ) {
            continue;
          }
          if (
            typeof item.episode === 'number' &&
            item.episode > 0 &&
            item.episode !== params.episodeNumber
          ) {
            continue;
          }
        }
      }
      const langRaw = (item.lang || '').toLowerCase();
      const language: 'ro' | 'en' = langRaw.startsWith('ro') || langRaw.includes('roman') ? 'ro' : 'en';
      if (language === 'en' && !params.includeEnglish) continue;
      const fullUrl = item.url.startsWith('http')
        ? item.url
        : `https://dl.subdl.com${item.url.startsWith('/') ? '' : '/'}${item.url}`;
      const releaseName = (item.release_name || item.name || 'subtitrare.srt').slice(0, 160);
      if (
        isTvEpisode &&
        !item.full_season &&
        matchEpisodeTag(releaseName, params.seasonNumber, params.episodeNumber) === 'mismatch'
      ) {
        continue;
      }
      out.push({
        id: `subdl_${Buffer.from(fullUrl).toString('base64url').slice(0, 14)}`,
        provider: 'subdl',
        providerLabel: 'SubDL API',
        language,
        releaseName,
        downloadRef: fullUrl,
        hearingImpaired: Boolean(item.hi),
        score:
          scoreReleaseName(releaseName, language, 30, epTarget) -
          (item.hi ? 5 : 0) -
          (item.full_season ? 15 : 0),
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function searchOpenSubtitlesPublic(params: {
  imdbId: string;
  includeEnglish: boolean;
  mediaType?: 'movie' | 'tv';
  seasonNumber?: number;
  episodeNumber?: number;
}): Promise<OnlineSubtitleCandidate[]> {
  if (!params.imdbId) return [];
  const isTvEpisode =
    params.mediaType === 'tv' &&
    typeof params.seasonNumber === 'number' &&
    params.seasonNumber > 0 &&
    typeof params.episodeNumber === 'number' &&
    params.episodeNumber > 0;
  const endpoint = isTvEpisode
    ? `https://opensubtitles-v3.strem.io/subtitles/series/${encodeURIComponent(
        params.imdbId
      )}:${params.seasonNumber}:${params.episodeNumber}.json`
    : `https://opensubtitles-v3.strem.io/subtitles/movie/${encodeURIComponent(params.imdbId)}.json`;
  try {
    const res = await fetch(
      endpoint,
      {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      subtitles?: Array<{
        id?: string;
        url?: string;
        lang?: string;
        subtitleFileName?: string;
        movieReleaseName?: string;
      }>;
    };
    const epTarget = isTvEpisode
      ? { seasonNumber: params.seasonNumber, episodeNumber: params.episodeNumber }
      : undefined;
    const out: OnlineSubtitleCandidate[] = [];
    for (const item of data.subtitles || []) {
      if (!item.url || !isAllowedDownloadHost(item.url)) continue;
      const langRaw = (item.lang || '').toLowerCase();
      const isRo = langRaw === 'ron' || langRaw === 'rum' || langRaw === 'ro';
      const isEn = langRaw === 'eng' || langRaw === 'en';
      if (!isRo && !(isEn && params.includeEnglish)) continue;
      const language: 'ro' | 'en' = isRo ? 'ro' : 'en';
      const releaseName = (item.movieReleaseName || item.subtitleFileName || 'subtitrare.srt').slice(0, 160);
      if (
        isTvEpisode &&
        matchEpisodeTag(releaseName, params.seasonNumber, params.episodeNumber) === 'mismatch'
      ) {
        continue;
      }
      out.push({
        id: `ospub_${item.id || out.length}`,
        provider: 'opensubtitles_public',
        providerLabel: 'OpenSubtitles Public',
        language,
        releaseName,
        downloadRef: item.url,
        score: scoreReleaseName(releaseName, language, 20, epTarget),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function searchOnlineSubtitles(input: {
  tmdbId?: string;
  imdbId?: string;
  title?: string;
  year?: number;
  includeEnglish?: boolean;
  mediaType?: 'movie' | 'tv';
  seasonNumber?: number;
  episodeNumber?: number;
}): Promise<{
  tmdbId: string;
  imdbId: string;
  candidates: OnlineSubtitleCandidate[];
  providers: SubtitleProviderStatus;
}> {
  const includeEnglish = input.includeEnglish !== false;
  const mediaType = input.mediaType === 'tv' ? 'tv' : 'movie';
  const seasonNumber =
    typeof input.seasonNumber === 'number' && input.seasonNumber > 0
      ? Math.trunc(input.seasonNumber)
      : undefined;
  const episodeNumber =
    typeof input.episodeNumber === 'number' && input.episodeNumber > 0
      ? Math.trunc(input.episodeNumber)
      : undefined;
  const { tmdbId, imdbId } = await resolveMovieIdentifiers({ ...input, mediaType });
  const title = (input.title || '').split(/\s+[–-]\s+/)[0].trim();

  const [osApi, subdl, osPub] = await Promise.all([
    searchOpenSubtitlesApi({
      tmdbId,
      imdbId,
      title,
      includeEnglish,
      mediaType,
      seasonNumber,
      episodeNumber,
    }),
    searchSubdlApi({
      tmdbId,
      imdbId,
      title,
      year: input.year,
      includeEnglish,
      mediaType,
      seasonNumber,
      episodeNumber,
    }),
    searchOpenSubtitlesPublic({
      imdbId,
      includeEnglish,
      mediaType,
      seasonNumber,
      episodeNumber,
    }),
  ]);

  const seen = new Set<string>();
  const combined = [...osApi, ...subdl, ...osPub]
    .sort((a, b) => b.score - a.score)
    .filter((item) => {
      const k = `${item.language}:${item.provider}:${item.downloadRef}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

  // Cap: up to 12 RO + up to 6 EN so the modal stays crisp and fast
  const roList = combined.filter((c) => c.language === 'ro').slice(0, 12);
  const enList = combined.filter((c) => c.language === 'en').slice(0, 6);

  return {
    tmdbId,
    imdbId,
    candidates: [...roList, ...enList],
    providers: getSubtitleProviderStatus(),
  };
}

export async function downloadOnlineSubtitle(candidate: {
  provider: SubtitleProviderId;
  downloadRef: string;
  releaseName?: string;
  seasonNumber?: number;
  episodeNumber?: number;
}): Promise<{ buffer: Buffer; filename: string }> {
  const fallbackName = (candidate.releaseName || 'subtitrare.srt')
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .slice(0, 120);

  if (candidate.provider === 'opensubtitles') {
    const apiKey = getOpenSubtitlesKey();
    if (!apiKey) throw new Error('Cheia OPENSUBTITLES_API_KEY lipsește.');
    const fileId = Number(candidate.downloadRef);
    if (!Number.isInteger(fileId) || fileId <= 0) throw new Error('file_id invalid.');

    const res = await fetch('https://api.opensubtitles.com/api/v1/download', {
      method: 'POST',
      headers: {
        'Api-Key': apiKey,
        'User-Agent': USER_AGENT,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ file_id: fileId }),
      cache: 'no-store',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`OpenSubtitles download a eșuat (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as { link?: string; file_name?: string };
    if (!data.link) throw new Error('OpenSubtitles nu a returnat un link de descărcare.');
    const buffer = await fetchBoundedBuffer(data.link);
    return { buffer, filename: data.file_name || fallbackName };
  }

  if (candidate.provider === 'subdl') {
    const rawBuf = await fetchBoundedBuffer(candidate.downloadRef);
    // Check ZIP magic bytes PK\x03\x04
    if (rawBuf.length > 4 && rawBuf[0] === 0x50 && rawBuf[1] === 0x4b) {
      return extractSubtitleFromZipBuffer(rawBuf, {
        seasonNumber: candidate.seasonNumber,
        episodeNumber: candidate.episodeNumber,
      });
    }
    return { buffer: rawBuf, filename: fallbackName.endsWith('.srt') ? fallbackName : `${fallbackName}.srt` };
  }

  if (candidate.provider === 'opensubtitles_public') {
    const buffer = await fetchBoundedBuffer(candidate.downloadRef);
    return { buffer, filename: fallbackName.endsWith('.srt') ? fallbackName : `${fallbackName}.srt` };
  }

  throw new Error('Furnizor de subtitrări necunoscut.');
}

async function translateBatchEnToRo(text: string): Promise<string> {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ro&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return text;
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data) || !Array.isArray(data[0])) return text;
    return (data[0] as Array<unknown[]>)
      .map((part) => (typeof part?.[0] === 'string' ? part[0] : ''))
      .join('');
  } catch {
    return text;
  }
}

export async function translateVttToRomanian(vttText: string): Promise<string> {
  const blocks = vttText.replace(/\r\n/g, '\n').split(/\n{2,}/);
  const cues: Array<{ header: string; text: string }> = [];

  for (const block of blocks) {
    const lines = block.trim().split('\n');
    if (lines.length === 0 || /^WEBVTT/i.test(lines[0])) continue;
    const tsIdx = lines.findIndex((l) => l.includes('-->'));
    if (tsIdx === -1) continue;
    const header = lines[tsIdx];
    const text = lines.slice(tsIdx + 1).join('\n').trim();
    if (!text) continue;
    cues.push({ header, text });
  }

  if (cues.length === 0) throw new Error('Subtitrarea nu conține replici de tradus.');

  const SEP = '\n|||\n';
  const chunks: Array<{ start: number; items: string[] }> = [];
  let current: string[] = [];
  let currentLen = 0;
  let chunkStart = 0;

  for (let i = 0; i < cues.length; i += 1) {
    const t = cues[i].text.replace(/\|\|\|/g, '|');
    if (current.length > 0 && currentLen + t.length + SEP.length > 1800) {
      chunks.push({ start: chunkStart, items: current });
      current = [];
      currentLen = 0;
      chunkStart = i;
    }
    current.push(t);
    currentLen += t.length + SEP.length;
  }
  if (current.length > 0) chunks.push({ start: chunkStart, items: current });

  const translatedTexts = new Array<string>(cues.length);
  const CONCURRENCY = 3;
  for (let i = 0; i < chunks.length; i += CONCURRENCY) {
    const slice = chunks.slice(i, i + CONCURRENCY);
    await Promise.all(
      slice.map(async (chunk) => {
        const joined = chunk.items.join(SEP);
        const translated = await translateBatchEnToRo(joined);
        const parts = translated.split(/\s*\|\|\|\s*/);
        if (parts.length === chunk.items.length) {
          for (let j = 0; j < chunk.items.length; j += 1) {
            translatedTexts[chunk.start + j] = parts[j].trim() || chunk.items[j];
          }
        } else {
          // Fallback: keep original chunk lines intact if separator drifted
          for (let j = 0; j < chunk.items.length; j += 1) {
            translatedTexts[chunk.start + j] = chunk.items[j];
          }
        }
      })
    );
  }

  const outLines: string[] = ['WEBVTT', ''];
  for (let i = 0; i < cues.length; i += 1) {
    outLines.push(cues[i].header);
    outLines.push(translatedTexts[i] || cues[i].text);
    outLines.push('');
  }
  return outLines.join('\n');
}

export async function autoFetchAndSaveSubtitle(input: {
  slug: string;
  tmdbId?: string;
  imdbId?: string;
  title?: string;
  year?: number;
  allowTranslateFallback?: boolean;
  mediaType?: 'movie' | 'tv';
  seasonNumber?: number;
  episodeNumber?: number;
}): Promise<{
  found: boolean;
  subtitle: SubtitlePublicInfo | null;
  providerLabel: string;
  translated: boolean;
  message: string;
}> {
  const { candidates } = await searchOnlineSubtitles({
    tmdbId: input.tmdbId,
    imdbId: input.imdbId,
    title: input.title,
    year: input.year,
    includeEnglish: input.allowTranslateFallback !== false,
    mediaType: input.mediaType,
    seasonNumber: input.seasonNumber,
    episodeNumber: input.episodeNumber,
  });

  const roCandidates = candidates.filter((c) => c.language === 'ro');
  const enCandidates = candidates.filter((c) => c.language === 'en');

  // Try up to 4 Romanian candidates in ranked order
  for (const candidate of roCandidates.slice(0, 4)) {
    try {
      const { buffer, filename } = await downloadOnlineSubtitle({
        ...candidate,
        seasonNumber: input.seasonNumber,
        episodeNumber: input.episodeNumber,
      });
      const rec = saveManualSubtitle({
        slug: input.slug,
        buffer,
        filename,
        language: 'ro',
        label: 'Română',
        source: 'auto',
      });
      return {
        found: true,
        subtitle: toPublicInfo(rec),
        providerLabel: candidate.providerLabel,
        translated: false,
        message: `Subtitrare RO atașată automat din ${candidate.providerLabel} (${filename}).`,
      };
    } catch {
      // Try next candidate
    }
  }

  // Optional EN -> RO fallback if zero RO subtitles worked
  if (input.allowTranslateFallback !== false && enCandidates.length > 0) {
    for (const candidate of enCandidates.slice(0, 2)) {
      try {
        const { buffer, filename } = await downloadOnlineSubtitle({
          ...candidate,
          seasonNumber: input.seasonNumber,
          episodeNumber: input.episodeNumber,
        });
        const enVtt = convertSubtitleBufferToVtt(buffer);
        const roVtt = await translateVttToRomanian(enVtt);
        const rec = saveManualSubtitle({
          slug: input.slug,
          buffer: Buffer.from(roVtt, 'utf8'),
          filename: `[RO-Auto] ${filename}`,
          language: 'ro',
          label: 'Română (auto)',
          source: 'auto',
        });
        return {
          found: true,
          subtitle: toPublicInfo(rec),
          providerLabel: `${candidate.providerLabel} · EN→RO`,
          translated: true,
          message: `Nu s-a găsit RO nativ — s-a tradus automat din EN (${candidate.providerLabel}).`,
        };
      } catch {
        // Try next EN candidate
      }
    }
  }

  return {
    found: false,
    subtitle: null,
    providerLabel: '',
    translated: false,
    message: 'Nu s-a găsit o subtitrare validă online momentan. Poți încărca manual fișierul .srt/.vtt.',
  };
}
