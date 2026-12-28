import { getMovieExtrasMap, type MovieQuality } from './movieExtrasStore';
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
    updateTime?: string;
  };
}

interface CatalogCache {
  movies: PublicMovieRecord[];
  genres: Array<{ name: string; count: number }>;
  fetchedAt: number;
}

let catalogCache: CatalogCache | null = null;
let inFlightCatalogFetch: Promise<{
  movies: PublicMovieRecord[];
  genres: Array<{ name: string; count: number }>;
}> | null = null;
const FRESH_TTL_MS = 60 * 1000;
const STALE_TTL_MS = 5 * 60 * 1000;

export function invalidatePublicCatalogCache(): void {
  catalogCache = null;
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
    return { movies: [], genres: [] };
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
          limit: 200,
        },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });

    if (!res.ok) {
      return catalogCache
        ? { movies: catalogCache.movies, genres: catalogCache.genres }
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

    movies.sort((a, b) => Date.parse(b.updatedAtIso) - Date.parse(a.updatedAtIso));
    const genres = Array.from(genreCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ro'));

    catalogCache = { movies, genres, fetchedAt: Date.now() };
    return { movies, genres };
  } catch {
    return catalogCache
      ? { movies: catalogCache.movies, genres: catalogCache.genres }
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
  if (!forceRefresh && catalogCache) {
    const age = now - catalogCache.fetchedAt;
    if (age < FRESH_TTL_MS) {
      return {
        movies: enrichWithLocalMetadata(catalogCache.movies),
        genres: catalogCache.genres,
      };
    }
    if (age < STALE_TTL_MS) {
      if (!inFlightCatalogFetch) {
        inFlightCatalogFetch = fetchPublicCatalogUncached().finally(() => {
          inFlightCatalogFetch = null;
        });
      }
      return {
        movies: enrichWithLocalMetadata(catalogCache.movies),
        genres: catalogCache.genres,
      };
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

export function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
