import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from './dataDir';
import {
  generateSlug,
  MOVIE_CONSTRAINTS,
  type MovieFormData,
  type MovieStatus,
} from './movieTypes';

export interface StoredMovieRecord {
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
  status: MovieStatus;
  tmdbId: string;
  createdBy: string;
  createdAtIso: string;
  updatedAtIso: string;
}

interface MoviesStoreData {
  version: 1;
  items: StoredMovieRecord[];
}

interface MoviesStoreRuntime {
  file: string;
  data: MoviesStoreData;
}

const globalRef = globalThis as typeof globalThis & {
  __zfMoviesStore?: MoviesStoreRuntime;
};

function getMoviesFile(): string {
  return path.join(resolveDataDir(), 'movies.json');
}

function getLegacyCatalogCacheFile(): string {
  return path.join(resolveDataDir(), 'catalog-cache.json');
}

function normalizeRecord(raw: Partial<StoredMovieRecord>, nowIso: string): StoredMovieRecord | null {
  const title = String(raw.title || '').trim().slice(0, MOVIE_CONSTRAINTS.TITLE_MAX);
  const rawSlug = String(raw.slug || '').trim();
  const slug = generateSlug(rawSlug || title);
  if (!title || !slug) return null;

  const parsedYear = Math.trunc(Number(raw.year) || new Date().getFullYear());
  const year = Math.min(MOVIE_CONSTRAINTS.YEAR_MAX, Math.max(MOVIE_CONSTRAINTS.YEAR_MIN, parsedYear));

  const genres = Array.from(
    new Set(
      (Array.isArray(raw.genres) ? raw.genres : [])
        .map((g) => String(g || '').trim().slice(0, 40))
        .filter(Boolean)
    )
  ).slice(0, MOVIE_CONSTRAINTS.GENRES_MAX);

  const rawDuration = Math.trunc(Number(raw.duration) || 0);
  const duration = Math.min(
    MOVIE_CONSTRAINTS.DURATION_MAX,
    Math.max(MOVIE_CONSTRAINTS.DURATION_MIN, Number.isNaN(rawDuration) ? 0 : rawDuration)
  );

  const rawRating = Number(raw.rating);
  const rating = Number.isFinite(rawRating)
    ? Math.round(
        Math.min(MOVIE_CONSTRAINTS.RATING_MAX, Math.max(MOVIE_CONSTRAINTS.RATING_MIN, rawRating)) *
          10
      ) / 10
    : 0;

  const status: MovieStatus = raw.status === 'ciorna' ? 'ciorna' : 'publicat';
  const tmdbId = String(raw.tmdbId || '').replace(/\D/g, '').slice(0, MOVIE_CONSTRAINTS.TMDB_ID_MAX);
  const createdAtIso = String(raw.createdAtIso || raw.updatedAtIso || nowIso);
  const updatedAtIso = String(raw.updatedAtIso || createdAtIso || nowIso);

  return {
    id: String(raw.id || `mov_${crypto.randomBytes(8).toString('hex')}`).trim(),
    title,
    slug,
    year,
    genres,
    duration,
    description: String(raw.description || '').trim().slice(0, MOVIE_CONSTRAINTS.DESCRIPTION_MAX),
    cast: String(raw.cast || '').trim().slice(0, MOVIE_CONSTRAINTS.CAST_MAX),
    posterUrl: String(raw.posterUrl || '').trim().slice(0, MOVIE_CONSTRAINTS.URL_MAX),
    trailerUrl: String(raw.trailerUrl || '').trim().slice(0, MOVIE_CONSTRAINTS.URL_MAX),
    watchUrl: String(raw.watchUrl || '').trim().slice(0, MOVIE_CONSTRAINTS.URL_MAX),
    rating,
    status,
    tmdbId,
    createdBy: String(raw.createdBy || 'admin').trim(),
    createdAtIso,
    updatedAtIso,
  };
}

function flush(rt: MoviesStoreRuntime): void {
  fs.mkdirSync(path.dirname(rt.file), { recursive: true });
  const tmp = `${rt.file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(rt.data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, rt.file);
}

function seedFromLegacyCache(nowIso: string): StoredMovieRecord[] {
  try {
    const legacyFile = getLegacyCatalogCacheFile();
    if (!fs.existsSync(legacyFile)) return [];
    const parsed = JSON.parse(fs.readFileSync(legacyFile, 'utf8')) as {
      movies?: Array<Partial<StoredMovieRecord>>;
    };
    if (!parsed || !Array.isArray(parsed.movies)) return [];
    const dedup = new Map<string, StoredMovieRecord>();
    for (const row of parsed.movies) {
      const rec = normalizeRecord({ ...row, status: row.status === 'ciorna' ? 'ciorna' : 'publicat' }, nowIso);
      if (rec) {
        dedup.set(rec.slug.toLowerCase(), rec);
      }
    }
    return Array.from(dedup.values());
  } catch {
    return [];
  }
}

function getRuntime(): MoviesStoreRuntime {
  if (globalRef.__zfMoviesStore) {
    return globalRef.__zfMoviesStore;
  }

  const file = getMoviesFile();
  const nowIso = new Date().toISOString();
  let data: MoviesStoreData = { version: 1, items: [] };
  let seeded = false;

  if (fs.existsSync(file)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<MoviesStoreData>;
      if (parsed && Array.isArray(parsed.items)) {
        const items: StoredMovieRecord[] = [];
        for (const row of parsed.items) {
          const rec = normalizeRecord(row, nowIso);
          if (rec) items.push(rec);
        }
        data = { version: 1, items };
      }
    } catch {
      data = { version: 1, items: [] };
    }
  } else {
    const seededItems = seedFromLegacyCache(nowIso);
    if (seededItems.length > 0) {
      data = { version: 1, items: seededItems };
      seeded = true;
    }
  }

  const rt: MoviesStoreRuntime = { file, data };
  globalRef.__zfMoviesStore = rt;
  if (seeded) {
    try {
      flush(rt);
    } catch {
      // ignore initial flush error
    }
  }
  return rt;
}

function cloneMovie(m: StoredMovieRecord): StoredMovieRecord {
  return { ...m, genres: [...m.genres] };
}

function sanitizeFormFields(data: MovieFormData) {
  const title = String(data.title || '').trim().slice(0, MOVIE_CONSTRAINTS.TITLE_MAX);
  const slug = generateSlug(title);
  if (!title || !slug) {
    throw new Error('Titlul filmului este obligatoriu.');
  }

  const parsedYear = Math.trunc(Number(data.year));
  if (!Number.isFinite(parsedYear)) {
    throw new Error('Anul lansării este invalid.');
  }
  const year = Math.min(MOVIE_CONSTRAINTS.YEAR_MAX, Math.max(MOVIE_CONSTRAINTS.YEAR_MIN, parsedYear));

  const genres = Array.from(
    new Set(
      (Array.isArray(data.genres) ? data.genres : [])
        .map((g) => String(g || '').trim().slice(0, 40))
        .filter(Boolean)
    )
  ).slice(0, MOVIE_CONSTRAINTS.GENRES_MAX);

  const rawDuration = String(data.duration || '').trim() ? Math.trunc(Number(data.duration)) : 0;
  const duration = Math.min(
    MOVIE_CONSTRAINTS.DURATION_MAX,
    Math.max(MOVIE_CONSTRAINTS.DURATION_MIN, Number.isNaN(rawDuration) ? 0 : rawDuration)
  );

  const rawRating = String(data.rating || '').trim()
    ? Number(String(data.rating).replace(',', '.'))
    : 0;
  const rating = Number.isNaN(rawRating)
    ? 0
    : Math.round(
        Math.min(MOVIE_CONSTRAINTS.RATING_MAX, Math.max(MOVIE_CONSTRAINTS.RATING_MIN, rawRating)) *
          10
      ) / 10;

  const tmdbId = String(data.tmdbId || '').replace(/\D/g, '').slice(0, MOVIE_CONSTRAINTS.TMDB_ID_MAX);

  return {
    title,
    slug,
    year,
    genres,
    duration,
    description: String(data.description || '').trim().slice(0, MOVIE_CONSTRAINTS.DESCRIPTION_MAX),
    cast: String(data.cast || '').trim().slice(0, MOVIE_CONSTRAINTS.CAST_MAX),
    posterUrl: String(data.posterUrl || '').trim().slice(0, MOVIE_CONSTRAINTS.URL_MAX),
    trailerUrl: String(data.trailerUrl || '').trim().slice(0, MOVIE_CONSTRAINTS.URL_MAX),
    watchUrl: String(data.watchUrl || '').trim().slice(0, MOVIE_CONSTRAINTS.URL_MAX),
    rating,
    status: (data.status === 'publicat' ? 'publicat' : 'ciorna') as MovieStatus,
    tmdbId,
  };
}

export function listAllMoviesLocal(): StoredMovieRecord[] {
  const rt = getRuntime();
  return [...rt.data.items]
    .sort(
      (a, b) =>
        Date.parse(b.updatedAtIso || b.createdAtIso) -
        Date.parse(a.updatedAtIso || a.createdAtIso)
    )
    .map(cloneMovie);
}

export function listPublishedMoviesLocal(): StoredMovieRecord[] {
  const rt = getRuntime();
  return rt.data.items
    .filter((m) => m.status === 'publicat')
    .sort(
      (a, b) =>
        Date.parse(b.createdAtIso || b.updatedAtIso) -
        Date.parse(a.createdAtIso || a.updatedAtIso)
    )
    .map(cloneMovie);
}

export function isLocalSlugUnique(slug: string, excludeId?: string): boolean {
  const target = generateSlug(slug);
  if (!target) return false;
  const rt = getRuntime();
  return rt.data.items.every(
    (item) => item.slug.toLowerCase() !== target || (Boolean(excludeId) && item.id === excludeId)
  );
}

export function createMovieLocal(data: MovieFormData, adminUid: string): StoredMovieRecord {
  const rt = getRuntime();
  const sanitized = sanitizeFormFields(data);
  if (!isLocalSlugUnique(sanitized.slug)) {
    throw new Error(
      `Există deja un film cu slug-ul „${sanitized.slug}”. Modifică titlul pentru a genera un slug unic.`
    );
  }
  const nowIso = new Date().toISOString();
  const created: StoredMovieRecord = {
    id: `mov_${crypto.randomBytes(8).toString('hex')}`,
    ...sanitized,
    createdBy: String(adminUid || 'admin').trim(),
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
  rt.data.items.push(created);
  flush(rt);
  return cloneMovie(created);
}

export function updateMovieLocal(movieId: string, data: MovieFormData): StoredMovieRecord | null {
  const rt = getRuntime();
  const idx = rt.data.items.findIndex((m) => m.id === movieId);
  if (idx === -1) return null;
  const existing = rt.data.items[idx];
  const sanitized = sanitizeFormFields(data);
  if (!isLocalSlugUnique(sanitized.slug, movieId)) {
    throw new Error(
      `Există deja un alt film cu slug-ul „${sanitized.slug}”. Modifică titlul pentru a păstra un slug unic.`
    );
  }
  const updated: StoredMovieRecord = {
    ...existing,
    ...sanitized,
    createdBy: existing.createdBy,
    createdAtIso: existing.createdAtIso,
    updatedAtIso: new Date().toISOString(),
  };
  rt.data.items[idx] = updated;
  flush(rt);
  return cloneMovie(updated);
}

export function toggleMovieStatusLocal(
  movieId: string,
  nextStatus: MovieStatus
): StoredMovieRecord | null {
  const rt = getRuntime();
  const idx = rt.data.items.findIndex((m) => m.id === movieId);
  if (idx === -1) return null;
  const updated: StoredMovieRecord = {
    ...rt.data.items[idx],
    status: nextStatus === 'publicat' ? 'publicat' : 'ciorna',
    updatedAtIso: new Date().toISOString(),
  };
  rt.data.items[idx] = updated;
  flush(rt);
  return cloneMovie(updated);
}

export function deleteMovieLocal(movieId: string): boolean {
  const rt = getRuntime();
  const prevLen = rt.data.items.length;
  rt.data.items = rt.data.items.filter((m) => m.id !== movieId);
  if (rt.data.items.length === prevLen) return false;
  flush(rt);
  return true;
}

export function upsertMovieSnapshotLocal(
  movie: Partial<StoredMovieRecord> & { slug: string; title: string }
): StoredMovieRecord | null {
  const rt = getRuntime();
  const nowIso = new Date().toISOString();
  const normalized = normalizeRecord(movie, nowIso);
  if (!normalized) return null;
  const slugLower = normalized.slug.toLowerCase();
  const idx = rt.data.items.findIndex(
    (m) => m.slug.toLowerCase() === slugLower || (movie.id && m.id === movie.id)
  );
  if (idx !== -1) {
    const prev = rt.data.items[idx];
    rt.data.items[idx] = {
      ...normalized,
      id: prev.id,
      createdBy: prev.createdBy || normalized.createdBy,
      createdAtIso: movie.createdAtIso || prev.createdAtIso || nowIso,
      updatedAtIso: movie.updatedAtIso || nowIso,
    };
    flush(rt);
    return cloneMovie(rt.data.items[idx]);
  }
  rt.data.items.push(normalized);
  flush(rt);
  return cloneMovie(normalized);
}

export function removeMovieSnapshotLocal(target: { id?: string; slug?: string }): boolean {
  const rt = getRuntime();
  const slugLower = (target.slug || '').trim().toLowerCase();
  const id = (target.id || '').trim();
  const prevLen = rt.data.items.length;
  rt.data.items = rt.data.items.filter(
    (m) => (!slugLower || m.slug.toLowerCase() !== slugLower) && (!id || m.id !== id)
  );
  if (rt.data.items.length === prevLen) return false;
  flush(rt);
  return true;
}

export function mergeMoviesLocal(incoming: Array<Partial<StoredMovieRecord>>): {
  added: number;
  total: number;
} {
  const rt = getRuntime();
  const existingSlugs = new Set(rt.data.items.map((m) => m.slug.toLowerCase()));
  const nowIso = new Date().toISOString();
  let added = 0;

  for (const raw of incoming) {
    const rec = normalizeRecord(raw, nowIso);
    if (!rec) continue;
    const key = rec.slug.toLowerCase();
    if (existingSlugs.has(key)) continue;
    existingSlugs.add(key);
    rt.data.items.push(rec);
    added += 1;
  }

  if (added > 0) {
    flush(rt);
  }
  return { added, total: rt.data.items.length };
}
