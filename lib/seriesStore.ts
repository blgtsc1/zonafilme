import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { resolveDataDir } from './dataDir';
import { detectWatchSourceType } from './mediaUrl';
import {
  slugifySeriesTitle,
  sortEpisodes,
  type EpisodeFormInput,
  type EpisodeRecord,
  type SeriesFormInput,
  type SeriesRecord,
  type SeriesStatus,
} from './seriesTypes';
import { extractPrimaryWatchUrl } from './streamToken';

interface SeriesStoreData {
  version: 1;
  items: SeriesRecord[];
}

interface SeriesStoreRuntime {
  file: string;
  data: SeriesStoreData;
}

const globalRef = globalThis as typeof globalThis & {
  __zfSeriesStore?: SeriesStoreRuntime;
};

function getDataFile(): string {
  return path.join(resolveDataDir(), 'series.json');
}

function getRuntime(): SeriesStoreRuntime {
  if (globalRef.__zfSeriesStore) {
    return globalRef.__zfSeriesStore;
  }

  const file = getDataFile();
  let data: SeriesStoreData = { version: 1, items: [] };
  try {
    if (fs.existsSync(file)) {
      const raw = fs.readFileSync(file, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SeriesStoreData>;
      if (parsed && Array.isArray(parsed.items)) {
        data = {
          version: 1,
          items: parsed.items.map((item) => ({
            ...item,
            episodes: Array.isArray(item.episodes) ? sortEpisodes(item.episodes) : [],
          })),
        };
      }
    }
  } catch {
    data = { version: 1, items: [] };
  }

  const rt: SeriesStoreRuntime = { file, data };
  globalRef.__zfSeriesStore = rt;
  return rt;
}

function flush(rt: SeriesStoreRuntime): void {
  const tmp = `${rt.file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(rt.data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, rt.file);
}

function cleanHttpUrl(raw: unknown): string {
  const val = String(raw || '').trim().slice(0, 2000);
  if (!val) return '';
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return val;
    }
    return '';
  } catch {
    return '';
  }
}

function cleanSubtitleUrl(raw: unknown): string {
  const val = String(raw || '').trim().slice(0, 2000);
  if (!val) return '';
  if (val.startsWith('/api/subtitles/')) return val;
  return cleanHttpUrl(val);
}

function cleanGenres(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .map((g) => String(g || '').trim().slice(0, 40))
        .filter(Boolean)
    )
  ).slice(0, 12);
}

function cleanStatus(raw: unknown): SeriesStatus {
  return raw === 'ciorna' ? 'ciorna' : 'publicat';
}

function ensureUniqueSlug(items: SeriesRecord[], baseRaw: string, excludeId?: string): string {
  const base = slugifySeriesTitle(baseRaw) || `serial-${Date.now().toString(36)}`;
  const used = new Set(
    items.filter((item) => item.id !== excludeId).map((item) => item.slug.toLowerCase())
  );
  if (!used.has(base)) return base;
  let counter = 2;
  while (used.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function cloneSeries(item: SeriesRecord): SeriesRecord {
  return {
    ...item,
    genres: [...item.genres],
    episodes: sortEpisodes(item.episodes).map((ep) => ({ ...ep })),
  };
}

export function listAllSeries(): SeriesRecord[] {
  return [...getRuntime().data.items]
    .sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt)
    .map(cloneSeries);
}

export function listPublishedSeries(): SeriesRecord[] {
  return listAllSeries().filter((item) => item.status === 'publicat');
}

export function getSeriesBySlug(slug: string, includeDraft = false): SeriesRecord | null {
  const target = String(slug || '').trim().toLowerCase();
  if (!target) return null;
  const found = getRuntime().data.items.find(
    (item) =>
      item.slug.toLowerCase() === target && (includeDraft || item.status === 'publicat')
  );
  return found ? cloneSeries(found) : null;
}

export function getSeriesById(id: string): SeriesRecord | null {
  const target = String(id || '').trim();
  if (!target) return null;
  const found = getRuntime().data.items.find((item) => item.id === target);
  return found ? cloneSeries(found) : null;
}

export function createSeries(input: SeriesFormInput): SeriesRecord {
  const title = String(input.title || '').trim().slice(0, 200);
  if (!title) {
    throw new Error('Titlul serialului este obligatoriu.');
  }

  const rt = getRuntime();
  const now = Date.now();
  const rawYear = Number(input.year);
  const year =
    Number.isFinite(rawYear) && rawYear >= 1900 && rawYear <= 2100
      ? Math.floor(rawYear)
      : new Date().getFullYear();
  const rawRating = Number(input.rating);
  const rating = Number.isFinite(rawRating)
    ? Math.max(0, Math.min(10, Math.round(rawRating * 10) / 10))
    : 0;

  const record: SeriesRecord = {
    id: generateId('ser'),
    slug: ensureUniqueSlug(rt.data.items, input.slug || title),
    title,
    year,
    genres: cleanGenres(input.genres),
    description: String(input.description || '').trim().slice(0, 5000),
    cast: String(input.cast || '').trim().slice(0, 1000),
    posterUrl: cleanHttpUrl(input.posterUrl),
    backdropUrl: cleanHttpUrl(input.backdropUrl),
    trailerUrl: cleanHttpUrl(input.trailerUrl),
    rating,
    tmdbId: String(input.tmdbId || '').trim().replace(/[^\d]/g, '').slice(0, 20),
    status: cleanStatus(input.status),
    episodes: [],
    createdAt: now,
    updatedAt: now,
  };

  rt.data.items.unshift(record);
  flush(rt);
  return cloneSeries(record);
}

export function updateSeries(id: string, patch: Partial<SeriesFormInput>): SeriesRecord | null {
  const rt = getRuntime();
  const idx = rt.data.items.findIndex((item) => item.id === id);
  if (idx === -1) return null;

  const current = rt.data.items[idx];
  const nextTitle =
    patch.title !== undefined ? String(patch.title || '').trim().slice(0, 200) : current.title;
  if (!nextTitle) {
    throw new Error('Titlul serialului nu poate fi gol.');
  }

  const nextSlug =
    patch.slug !== undefined && patch.slug.trim()
      ? ensureUniqueSlug(rt.data.items, patch.slug, current.id)
      : patch.title !== undefined && patch.title.trim() !== current.title && !patch.slug
        ? current.slug
        : current.slug;

  const rawYear = patch.year !== undefined ? Number(patch.year) : current.year;
  const nextYear =
    Number.isFinite(rawYear) && rawYear >= 1900 && rawYear <= 2100
      ? Math.floor(rawYear)
      : current.year;

  const rawRating = patch.rating !== undefined ? Number(patch.rating) : current.rating;
  const nextRating = Number.isFinite(rawRating)
    ? Math.max(0, Math.min(10, Math.round(rawRating * 10) / 10))
    : current.rating;

  const updated: SeriesRecord = {
    ...current,
    slug: nextSlug,
    title: nextTitle,
    year: nextYear,
    genres: patch.genres !== undefined ? cleanGenres(patch.genres) : current.genres,
    description:
      patch.description !== undefined
        ? String(patch.description || '').trim().slice(0, 5000)
        : current.description,
    cast:
      patch.cast !== undefined ? String(patch.cast || '').trim().slice(0, 1000) : current.cast,
    posterUrl:
      patch.posterUrl !== undefined ? cleanHttpUrl(patch.posterUrl) : current.posterUrl,
    backdropUrl:
      patch.backdropUrl !== undefined ? cleanHttpUrl(patch.backdropUrl) : current.backdropUrl,
    trailerUrl:
      patch.trailerUrl !== undefined ? cleanHttpUrl(patch.trailerUrl) : current.trailerUrl,
    rating: nextRating,
    tmdbId:
      patch.tmdbId !== undefined
        ? String(patch.tmdbId || '').trim().replace(/[^\d]/g, '').slice(0, 20)
        : current.tmdbId,
    status: patch.status !== undefined ? cleanStatus(patch.status) : current.status,
    updatedAt: Date.now(),
  };

  rt.data.items[idx] = updated;
  flush(rt);
  return cloneSeries(updated);
}

export function toggleSeriesStatus(id: string, status: SeriesStatus): SeriesRecord | null {
  return updateSeries(id, { status: cleanStatus(status) });
}

export function deleteSeries(id: string): boolean {
  const rt = getRuntime();
  const prevLen = rt.data.items.length;
  rt.data.items = rt.data.items.filter((item) => item.id !== id);
  if (rt.data.items.length === prevLen) return false;
  flush(rt);
  return true;
}

export function addEpisode(
  seriesId: string,
  input: EpisodeFormInput
): { series: SeriesRecord; episode: EpisodeRecord } | null {
  const rt = getRuntime();
  const idx = rt.data.items.findIndex((item) => item.id === seriesId);
  if (idx === -1) return null;

  const watchUrl = cleanHttpUrl(input.watchUrl);
  if (!watchUrl) {
    throw new Error('Linkul video al episodului este invalid (trebuie să înceapă cu http:// sau https://).');
  }

  const seasonNumber = Math.max(1, Math.min(99, Math.floor(Number(input.seasonNumber) || 1)));
  const episodeNumber = Math.max(1, Math.min(9999, Math.floor(Number(input.episodeNumber) || 1)));
  const rawDuration = Number(input.duration);
  const duration =
    Number.isFinite(rawDuration) && rawDuration > 0 ? Math.min(Math.floor(rawDuration), 1000) : 0;

  const ep: EpisodeRecord = {
    id: generateId('ep'),
    seasonNumber,
    episodeNumber,
    title: String(input.title || '').trim().slice(0, 200),
    watchUrl,
    subtitleUrl: cleanSubtitleUrl(input.subtitleUrl) || undefined,
    duration,
    description: String(input.description || '').trim().slice(0, 2000) || undefined,
    addedAt: Date.now(),
  };

  const current = rt.data.items[idx];
  const updated: SeriesRecord = {
    ...current,
    episodes: sortEpisodes([...current.episodes, ep]),
    updatedAt: Date.now(),
  };

  rt.data.items[idx] = updated;
  flush(rt);
  return { series: cloneSeries(updated), episode: { ...ep } };
}

export function bulkAddEpisodes(
  seriesId: string,
  params: { seasonNumber: number; startEpisodeNumber: number; urls: string[] }
): { series: SeriesRecord; addedCount: number } | null {
  const rt = getRuntime();
  const idx = rt.data.items.findIndex((item) => item.id === seriesId);
  if (idx === -1) return null;

  const seasonNumber = Math.max(1, Math.min(99, Math.floor(Number(params.seasonNumber) || 1)));
  const startEp = Math.max(1, Math.min(9999, Math.floor(Number(params.startEpisodeNumber) || 1)));
  const validUrls = (Array.isArray(params.urls) ? params.urls : [])
    .map((u) => cleanHttpUrl(u))
    .filter(Boolean)
    .slice(0, 200);

  if (validUrls.length === 0) {
    throw new Error('Nu a fost găsit niciun link video valid (http:// sau https://).');
  }

  const now = Date.now();
  const newEpisodes: EpisodeRecord[] = validUrls.map((watchUrl, i) => ({
    id: generateId('ep'),
    seasonNumber,
    episodeNumber: startEp + i,
    title: '',
    watchUrl,
    duration: 0,
    addedAt: now + i,
  }));

  const current = rt.data.items[idx];
  const updated: SeriesRecord = {
    ...current,
    episodes: sortEpisodes([...current.episodes, ...newEpisodes]),
    updatedAt: Date.now(),
  };

  rt.data.items[idx] = updated;
  flush(rt);
  return { series: cloneSeries(updated), addedCount: newEpisodes.length };
}

export function updateEpisode(
  seriesId: string,
  episodeId: string,
  patch: Partial<EpisodeFormInput>
): { series: SeriesRecord; episode: EpisodeRecord } | null {
  const rt = getRuntime();
  const idx = rt.data.items.findIndex((item) => item.id === seriesId);
  if (idx === -1) return null;

  const current = rt.data.items[idx];
  const epIdx = current.episodes.findIndex((ep) => ep.id === episodeId);
  if (epIdx === -1) return null;

  const existing = current.episodes[epIdx];
  let nextWatchUrl = existing.watchUrl;
  if (patch.watchUrl !== undefined) {
    const cleaned = cleanHttpUrl(patch.watchUrl);
    if (!cleaned) {
      throw new Error('Linkul video al episodului este invalid.');
    }
    nextWatchUrl = cleaned;
  }

  const nextDuration =
    patch.duration !== undefined
      ? Number.isFinite(Number(patch.duration)) && Number(patch.duration) > 0
        ? Math.min(Math.floor(Number(patch.duration)), 1000)
        : 0
      : existing.duration;

  const nextEpisode: EpisodeRecord = {
    ...existing,
    seasonNumber:
      patch.seasonNumber !== undefined
        ? Math.max(1, Math.min(99, Math.floor(Number(patch.seasonNumber) || 1)))
        : existing.seasonNumber,
    episodeNumber:
      patch.episodeNumber !== undefined
        ? Math.max(1, Math.min(9999, Math.floor(Number(patch.episodeNumber) || 1)))
        : existing.episodeNumber,
    title:
      patch.title !== undefined ? String(patch.title || '').trim().slice(0, 200) : existing.title,
    watchUrl: nextWatchUrl,
    subtitleUrl:
      patch.subtitleUrl !== undefined
        ? cleanSubtitleUrl(patch.subtitleUrl) || undefined
        : existing.subtitleUrl,
    duration: nextDuration,
    description:
      patch.description !== undefined
        ? String(patch.description || '').trim().slice(0, 2000) || undefined
        : existing.description,
  };

  const nextEpisodes = [...current.episodes];
  nextEpisodes[epIdx] = nextEpisode;

  const updated: SeriesRecord = {
    ...current,
    episodes: sortEpisodes(nextEpisodes),
    updatedAt: Date.now(),
  };

  rt.data.items[idx] = updated;
  flush(rt);
  return { series: cloneSeries(updated), episode: { ...nextEpisode } };
}

export function deleteEpisode(seriesId: string, episodeId: string): SeriesRecord | null {
  const rt = getRuntime();
  const idx = rt.data.items.findIndex((item) => item.id === seriesId);
  if (idx === -1) return null;

  const current = rt.data.items[idx];
  const nextEpisodes = current.episodes.filter((ep) => ep.id !== episodeId);
  if (nextEpisodes.length === current.episodes.length) return null;

  const updated: SeriesRecord = {
    ...current,
    episodes: sortEpisodes(nextEpisodes),
    updatedAt: Date.now(),
  };

  rt.data.items[idx] = updated;
  flush(rt);
  return cloneSeries(updated);
}

export function toPublicSeriesRecord(series: SeriesRecord): SeriesRecord {
  return {
    ...series,
    genres: [...series.genres],
    episodes: series.episodes.map((ep) => {
      const primaryUrl = extractPrimaryWatchUrl(ep.watchUrl || '');
      const sourceType = detectWatchSourceType(primaryUrl);
      return {
        ...ep,
        watchUrl: '',
        hasWatchStream: Boolean(primaryUrl) && sourceType !== 'none',
        watchSourceType: sourceType,
      };
    }),
  };
}
