import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from './dataDir';
import { detectWatchSourceType } from './mediaUrl';
import { getMovieExtrasMap, type MovieQuality } from './movieExtrasStore';
import type { Movie } from './movieTypes';
import { extractPrimaryWatchUrl } from './streamToken';
import { listAllSubtitleRecords } from './subtitleStore';

export const SITE_URL = (
  process.env.APP_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  'https://zonafilme.com'
)
  .trim()
  .replace(/\/+$/, '');

export const ENTITY_LINKS = {
  site: SITE_URL,
  github: 'https://github.com/blgtsc1/zonafilme',
  deepwiki: 'https://deepwiki.com/blgtsc1/zonafilme',
  hfOrg: 'https://huggingface.co/zonafilme',
  hfSpace: 'https://huggingface.co/spaces/zonafilme/zonafilme',
  hfProfile: 'https://huggingface.co/blgtsc1',
} as const;

export interface PublicMovieRecord {
  id: string;
  title: string;
  slug: string;
  year: number;
  genres: string[];
  duration: number;
  description: string;
  cast: string;
  posterUrl: string;
  trailerUrl: string;
  watchUrl: string;
  rating: number;
  tmdbId: string;
  createdAtIso?: string;
  updatedAtIso: string;
  backdropUrl: string;
  hasSubtitle: boolean;
  country: string;
  audioLanguage: string;
  quality: MovieQuality;
  isDubbed: boolean;
  releaseDate: string;
}

interface FirestoreFieldValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  arrayValue?: {
    values?: FirestoreFieldValue[];
  };
}

interface FirestoreRunQueryRow {
  document?: {
    name?: string;
    fields?: Record<string, FirestoreFieldValue>;
    createTime?: string;
    updateTime?: string;
  };
}

interface CatalogCache {
  movies: PublicMovieRecord[];
  genres: Array<{ name: string; count: number }>;
  fetchedAt: number;
  lastFirestoreAttemptAt?: number;
}

let catalogCache: CatalogCache | null = null;
let inFlightCatalogFetch: Promise<{
  movies: PublicMovieRecord[];
  genres: Array<{ name: string; count: number }>;
}> | null = null;

// Cache catalog aggressively in RAM + on disk so PM2 restarts & crawlers
// never burn Firestore daily read quota (429 RESOURCE_EXHAUSTED).
const FRESH_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const STALE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const FORCE_REFRESH_COOLDOWN_MS = 60 * 1000; // at most 1 unauthenticated refresh/min
const ERROR_RETRY_COOLDOWN_MS = 5 * 60 * 1000; // wait 5 min before retrying after 429/failure

function getCacheFile(): string {
  return path.join(resolveDataDir(), 'catalog-cache.json');
}

function readDiskCache(): CatalogCache | null {
  try {
    const file = getCacheFile();
    if (!fs.existsSync(file)) return null;
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<CatalogCache>;
    if (!parsed || !Array.isArray(parsed.movies) || parsed.movies.length === 0) {
      return null;
    }
    const hasCreatedAt = parsed.movies.some((m) => Boolean(m && m.createdAtIso));
    return {
      movies: parsed.movies,
      genres: Array.isArray(parsed.genres) ? parsed.genres : computeGenresFromMovies(parsed.movies),
      fetchedAt: hasCreatedAt && typeof parsed.fetchedAt === 'number' ? parsed.fetchedAt : 0,
      lastFirestoreAttemptAt:
        hasCreatedAt && typeof parsed.lastFirestoreAttemptAt === 'number'
          ? parsed.lastFirestoreAttemptAt
          : 0,
    };
  } catch {
    return null;
  }
}

function writeDiskCache(cache: CatalogCache): void {
  if (!cache.movies || cache.movies.length === 0) return;
  try {
    const file = getCacheFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(cache), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch {
    // non-fatal disk cache failure
  }
}

function computeGenresFromMovies(
  movies: PublicMovieRecord[]
): Array<{ name: string; count: number }> {
  const genreCounts = new Map<string, number>();
  for (const m of movies) {
    for (const g of m.genres || []) {
      const clean = String(g || '').trim();
      if (clean) genreCounts.set(clean, (genreCounts.get(clean) || 0) + 1);
    }
  }
  return Array.from(genreCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ro'));
}

function ensureHydratedCache(): CatalogCache | null {
  if (!catalogCache) {
    catalogCache = readDiskCache();
  }
  return catalogCache;
}

export function invalidatePublicCatalogCache(): void {
  const existing = ensureHydratedCache();
  if (existing) {
    // Keep movies intact as fallback in case Firestore is throttled, mark stale for refresh
    existing.fetchedAt = 0;
    existing.lastFirestoreAttemptAt = 0;
  }
}

export type CatalogMovieSnapshotInput = Omit<
  PublicMovieRecord,
  'backdropUrl' | 'hasSubtitle' | 'country' | 'audioLanguage' | 'quality' | 'isDubbed' | 'releaseDate'
> & { status?: string; createdAtIso?: string };

export function upsertCatalogMovieSnapshot(movie: CatalogMovieSnapshotInput): void {
  const existing = ensureHydratedCache() ?? { movies: [], genres: [], fetchedAt: 0 };
  const slugLower = movie.slug.trim().toLowerCase();
  const prev = existing.movies.find(
    (m) => m.slug.toLowerCase() === slugLower || (movie.id && m.id === movie.id)
  );
  const nextMovies = existing.movies.filter(
    (m) => m.slug.toLowerCase() !== slugLower && (!movie.id || m.id !== movie.id)
  );
  if (movie.status !== 'ciorna') {
    const nowIso = new Date().toISOString();
    const resolvedCreatedAtIso = prev
      ? movie.createdAtIso || prev.createdAtIso || prev.updatedAtIso || nowIso
      : movie.createdAtIso || nowIso;
    nextMovies.push({
      id: movie.id,
      title: movie.title,
      slug: movie.slug,
      year: movie.year,
      genres: movie.genres,
      duration: movie.duration,
      description: movie.description,
      cast: movie.cast,
      posterUrl: movie.posterUrl,
      trailerUrl: movie.trailerUrl,
      watchUrl: movie.watchUrl,
      rating: movie.rating,
      tmdbId: movie.tmdbId,
      createdAtIso: resolvedCreatedAtIso,
      updatedAtIso: movie.updatedAtIso || nowIso,
      backdropUrl: prev?.backdropUrl || '',
      hasSubtitle: prev?.hasSubtitle || false,
      country: prev?.country || '',
      audioLanguage: prev?.audioLanguage || 'Engleză',
      quality: prev?.quality || 'Full HD',
      isDubbed: prev?.isDubbed || false,
      releaseDate: prev?.releaseDate || '',
    });
  }
  nextMovies.sort(
    (a, b) =>
      Date.parse(b.createdAtIso || b.updatedAtIso) -
      Date.parse(a.createdAtIso || a.updatedAtIso)
  );
  const updated: CatalogCache = {
    movies: nextMovies,
    genres: computeGenresFromMovies(nextMovies),
    fetchedAt: Date.now(),
    lastFirestoreAttemptAt: existing.lastFirestoreAttemptAt || 0,
  };
  catalogCache = updated;
  writeDiskCache(updated);
}

export function removeCatalogMovieSnapshot(target: { id?: string; slug?: string }): void {
  const existing = ensureHydratedCache();
  if (!existing || existing.movies.length === 0) return;
  const slugLower = (target.slug || '').trim().toLowerCase();
  const id = (target.id || '').trim();
  const nextMovies = existing.movies.filter(
    (m) => (!slugLower || m.slug.toLowerCase() !== slugLower) && (!id || m.id !== id)
  );
  const updated: CatalogCache = {
    movies: nextMovies,
    genres: computeGenresFromMovies(nextMovies),
    fetchedAt: Date.now(),
    lastFirestoreAttemptAt: existing.lastFirestoreAttemptAt || 0,
  };
  catalogCache = updated;
  writeDiskCache(updated);
}

export function syncCatalogMoviesSnapshot(items: CatalogMovieSnapshotInput[]): number {
  const existing = ensureHydratedCache();
  const prevBySlug = new Map<string, PublicMovieRecord>();
  for (const m of existing?.movies || []) {
    prevBySlug.set(m.slug.toLowerCase(), m);
  }

  const dedup = new Map<string, PublicMovieRecord>();
  const nowIso = new Date().toISOString();

  for (const movie of items) {
    if (movie.status === 'ciorna') continue;
    const slug = String(movie.slug || '').trim();
    const title = String(movie.title || '').trim();
    if (!slug || !title) continue;
    const key = slug.toLowerCase();
    const prev = prevBySlug.get(key);
    const candidate: PublicMovieRecord = {
      id: String(movie.id || prev?.id || slug),
      title,
      slug,
      year: Math.trunc(Number(movie.year) || 0),
      genres: Array.isArray(movie.genres) ? movie.genres.map(String).filter(Boolean) : [],
      duration: Math.trunc(Number(movie.duration) || 0),
      description: String(movie.description || ''),
      cast: String(movie.cast || ''),
      posterUrl: String(movie.posterUrl || ''),
      trailerUrl: String(movie.trailerUrl || ''),
      watchUrl: String(movie.watchUrl || ''),
      rating: Number(movie.rating) || 0,
      tmdbId: String(movie.tmdbId || ''),
      createdAtIso: movie.createdAtIso || prev?.createdAtIso || prev?.updatedAtIso || nowIso,
      updatedAtIso: movie.updatedAtIso || prev?.updatedAtIso || nowIso,
      backdropUrl: prev?.backdropUrl || '',
      hasSubtitle: prev?.hasSubtitle || false,
      country: prev?.country || '',
      audioLanguage: prev?.audioLanguage || 'Engleză',
      quality: prev?.quality || 'Full HD',
      isDubbed: prev?.isDubbed || false,
      releaseDate: prev?.releaseDate || '',
    };
    const existingEntry = dedup.get(key);
    if (
      !existingEntry ||
      Date.parse(candidate.updatedAtIso) >= Date.parse(existingEntry.updatedAtIso)
    ) {
      dedup.set(key, candidate);
    }
  }

  const nextMovies = Array.from(dedup.values()).sort(
    (a, b) =>
      Date.parse(b.createdAtIso || b.updatedAtIso) -
      Date.parse(a.createdAtIso || a.updatedAtIso)
  );
  if (nextMovies.length === 0) return 0;

  const updated: CatalogCache = {
    movies: nextMovies,
    genres: computeGenresFromMovies(nextMovies),
    fetchedAt: Date.now(),
    lastFirestoreAttemptAt: existing?.lastFirestoreAttemptAt || 0,
  };
  catalogCache = updated;
  writeDiskCache(updated);
  return nextMovies.length;
}

function readString(fields: Record<string, FirestoreFieldValue>, key: string): string {
  return String(fields[key]?.stringValue || '').trim();
}

function readNumber(fields: Record<string, FirestoreFieldValue>, key: string): number {
  const f = fields[key];
  if (!f) return 0;
  if (typeof f.doubleValue === 'number' && Number.isFinite(f.doubleValue)) return f.doubleValue;
  if (typeof f.integerValue === 'string') {
    const parsed = Number(f.integerValue);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function readStringArray(fields: Record<string, FirestoreFieldValue>, key: string): string[] {
  const values = fields[key]?.arrayValue?.values;
  if (!Array.isArray(values)) return [];
  return values
    .map((v) => String(v?.stringValue || '').trim())
    .filter(Boolean);
}

async function fetchPublicCatalogUncached(): Promise<{
  movies: PublicMovieRecord[];
  genres: Array<{ name: string; count: number }>;
}> {
  const fallback = ensureHydratedCache();
  const projectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  const databaseId = (
    process.env.FIREBASE_DATABASE_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID ||
    '(default)'
  ).trim();

  if (!projectId) {
    return fallback ? { movies: fallback.movies, genres: fallback.genres } : { movies: [], genres: [] };
  }

  if (fallback) {
    fallback.lastFirestoreAttemptAt = Date.now();
  }

  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'movies' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'publicat' },
            },
          },
          limit: 500,
        },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });

    if (!res.ok) {
      return fallback
        ? { movies: fallback.movies, genres: fallback.genres }
        : { movies: [], genres: [] };
    }

    const rows = (await res.json()) as FirestoreRunQueryRow[];
    const movies: PublicMovieRecord[] = [];
    const genreCounts = new Map<string, number>();

    for (const row of rows) {
      const doc = row.document;
      if (!doc?.fields || !doc.name) continue;
      const fields = doc.fields;
      const id = doc.name.split('/').pop() || '';
      const title = readString(fields, 'title');
      const slug = readString(fields, 'slug');
      if (!id || !title || !slug) continue;

      const genres = readStringArray(fields, 'genres');
      for (const g of genres) {
        genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
      }

      movies.push({
        id,
        title,
        slug,
        year: Math.trunc(readNumber(fields, 'year')),
        genres,
        duration: Math.trunc(readNumber(fields, 'duration')),
        description: readString(fields, 'description'),
        cast: readString(fields, 'cast'),
        posterUrl: readString(fields, 'posterUrl'),
        trailerUrl: readString(fields, 'trailerUrl'),
        watchUrl: readString(fields, 'watchUrl'),
        rating: readNumber(fields, 'rating'),
        tmdbId: readString(fields, 'tmdbId'),
        createdAtIso:
          fields.createdAt?.timestampValue ||
          doc.createTime ||
          fields.updatedAt?.timestampValue ||
          doc.updateTime ||
          new Date().toISOString(),
        updatedAtIso:
          fields.updatedAt?.timestampValue ||
          doc.updateTime ||
          new Date().toISOString(),
        backdropUrl: '',
        hasSubtitle: false,
        country: '',
        audioLanguage: 'Engleză',
        quality: 'Full HD',
        isDubbed: false,
        releaseDate: '',
      });
    }

    movies.sort(
      (a, b) =>
        Date.parse(b.createdAtIso || b.updatedAtIso) -
        Date.parse(a.createdAtIso || a.updatedAtIso)
    );
    const genres = Array.from(genreCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ro'));

    if (movies.length > 0) {
      const nextCache: CatalogCache = {
        movies,
        genres,
        fetchedAt: Date.now(),
        lastFirestoreAttemptAt: Date.now(),
      };
      catalogCache = nextCache;
      writeDiskCache(nextCache);
      return { movies, genres };
    }

    return fallback
      ? { movies: fallback.movies, genres: fallback.genres }
      : { movies, genres };
  } catch {
    return fallback
      ? { movies: fallback.movies, genres: fallback.genres }
      : { movies: [], genres: [] };
  }
}

function inferQuality(m: PublicMovieRecord, explicit?: MovieQuality): MovieQuality {
  if (explicit === '4K' || explicit === 'Full HD' || explicit === 'HD' || explicit === 'CAM') {
    return explicit;
  }
  const haystack = `${m.title} ${m.watchUrl}`;
  if (/\b(4k|2160p|uhd)\b/i.test(haystack)) return '4K';
  if (/\b(cam|hdcam|hdts|telesync)\b/i.test(haystack)) return 'CAM';
  return 'Full HD';
}

function enrichWithLocalMetadata(movies: PublicMovieRecord[]): PublicMovieRecord[] {
  const extras = getMovieExtrasMap();
  const subs = listAllSubtitleRecords();
  return movies.map((m) => {
    const key = m.slug.toLowerCase();
    const extra = extras[key];
    const isDubbed =
      typeof extra?.isDubbed === 'boolean'
        ? extra.isDubbed
        : extra?.audioLanguage === 'Română' ||
          /\b(dublat|dub\s*ro)\b/i.test(`${m.title} ${m.description}`);
    const audioLanguage = extra?.audioLanguage || (isDubbed ? 'Română' : 'Engleză');
    const quality = inferQuality(m, extra?.quality);
    const releaseDate = extra?.releaseDate || (m.year > 0 ? `${m.year}-01-01` : '');
    return {
      ...m,
      backdropUrl: extra?.backdropUrl || m.backdropUrl || '',
      hasSubtitle: Boolean(subs[key]),
      country: extra?.country || '',
      audioLanguage,
      quality,
      isDubbed,
      releaseDate,
    };
  });
}

export async function fetchPublicCatalogServer(forceRefresh = false): Promise<{
  movies: PublicMovieRecord[];
  genres: Array<{ name: string; count: number }>;
}> {
  const now = Date.now();
  const existing = ensureHydratedCache();

  if (existing && existing.movies.length > 0) {
    const age = now - existing.fetchedAt;
    const sinceAttempt = now - (existing.lastFirestoreAttemptAt || 0);

    // Rate-limit even forceRefresh calls so invalid/404 crawler URLs cannot burn Firestore quota
    if (forceRefresh && sinceAttempt < FORCE_REFRESH_COOLDOWN_MS) {
      return {
        movies: enrichWithLocalMetadata(existing.movies),
        genres: existing.genres,
      };
    }

    if (!forceRefresh) {
      if (age < FRESH_TTL_MS || sinceAttempt < ERROR_RETRY_COOLDOWN_MS) {
        return {
          movies: enrichWithLocalMetadata(existing.movies),
          genres: existing.genres,
        };
      }
      if (age < STALE_TTL_MS) {
        if (!inFlightCatalogFetch) {
          inFlightCatalogFetch = fetchPublicCatalogUncached().finally(() => {
            inFlightCatalogFetch = null;
          });
        }
        return {
          movies: enrichWithLocalMetadata(existing.movies),
          genres: existing.genres,
        };
      }
    }
  }

  if (forceRefresh || !inFlightCatalogFetch) {
    inFlightCatalogFetch = fetchPublicCatalogUncached().finally(() => {
      inFlightCatalogFetch = null;
    });
  }
  const result = await inFlightCatalogFetch;
  return {
    movies: enrichWithLocalMetadata(result.movies),
    genres: result.genres,
  };
}

export function toPublicClientMovie(record: PublicMovieRecord): Movie {
  const primaryUrl = extractPrimaryWatchUrl(record.watchUrl || '');
  const sourceType = detectWatchSourceType(primaryUrl);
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
    watchUrl: '',
    hasWatchStream: Boolean(primaryUrl) && sourceType !== 'none',
    watchSourceType: sourceType,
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

export function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
