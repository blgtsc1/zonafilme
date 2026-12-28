import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from './dataDir';

export type MovieQuality = '4K' | 'Full HD' | 'HD' | 'CAM';

export interface MovieExtraRecord {
  backdropUrl?: string;
  country?: string;
  audioLanguage?: string;
  quality?: MovieQuality;
  isDubbed?: boolean;
  releaseDate?: string;
  updatedAt: number;
}

interface MovieExtrasData {
  version: 1;
  items: Record<string, MovieExtraRecord>;
}

interface MovieExtrasRuntime {
  file: string;
  data: MovieExtrasData;
}

const globalRef = globalThis as typeof globalThis & {
  __zfMovieExtras?: MovieExtrasRuntime;
};

function getRuntime(): MovieExtrasRuntime {
  if (globalRef.__zfMovieExtras) return globalRef.__zfMovieExtras;

  const dir = resolveDataDir();
  const file = path.join(dir, 'movie-extras.json');
  let data: MovieExtrasData = { version: 1, items: {} };

  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<MovieExtrasData>;
      if (parsed && parsed.items && typeof parsed.items === 'object') {
        data = { version: 1, items: parsed.items };
      }
    }
  } catch {
    // start clean
  }

  const rt: MovieExtrasRuntime = { file, data };
  globalRef.__zfMovieExtras = rt;
  return rt;
}

function flush(rt: MovieExtrasRuntime): void {
  try {
    const tmp = `${rt.file}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(rt.data, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, rt.file);
  } catch {
    // ignore disk errors
  }
}

function normalizeKey(slug: string): string {
  return String(slug || '').trim().toLowerCase().slice(0, 220);
}

function normalizeQuality(val: unknown): MovieQuality | undefined {
  if (val === '4K' || val === 'Full HD' || val === 'HD' || val === 'CAM') return val;
  return undefined;
}

function normalizeDate(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : undefined;
}

export function getMovieExtrasMap(): Record<string, MovieExtraRecord> {
  return getRuntime().data.items;
}

export function getMovieExtra(slug: string): MovieExtraRecord | null {
  const key = normalizeKey(slug);
  if (!key) return null;
  return getRuntime().data.items[key] || null;
}

export function upsertMovieExtra(
  slug: string,
  patch: {
    backdropUrl?: string;
    country?: string;
    audioLanguage?: string;
    quality?: MovieQuality;
    isDubbed?: boolean;
    releaseDate?: string;
  }
): MovieExtraRecord | null {
  const key = normalizeKey(slug);
  if (!key) return null;
  const rt = getRuntime();
  const prev = rt.data.items[key] || { updatedAt: Date.now() };
  const nextBackdrop =
    typeof patch.backdropUrl === 'string' && /^https?:\/\//i.test(patch.backdropUrl.trim())
      ? patch.backdropUrl.trim().slice(0, 1000)
      : prev.backdropUrl;
  const nextCountry =
    typeof patch.country === 'string'
      ? patch.country.trim().slice(0, 80) || undefined
      : prev.country;
  const nextAudioLanguage =
    typeof patch.audioLanguage === 'string'
      ? patch.audioLanguage.trim().slice(0, 60) || undefined
      : prev.audioLanguage;
  const nextQuality =
    patch.quality !== undefined ? normalizeQuality(patch.quality) : prev.quality;
  const nextIsDubbed =
    typeof patch.isDubbed === 'boolean' ? patch.isDubbed : prev.isDubbed;
  const nextReleaseDate =
    patch.releaseDate !== undefined ? normalizeDate(patch.releaseDate) : prev.releaseDate;

  const record: MovieExtraRecord = {
    ...(nextBackdrop ? { backdropUrl: nextBackdrop } : {}),
    ...(nextCountry ? { country: nextCountry } : {}),
    ...(nextAudioLanguage ? { audioLanguage: nextAudioLanguage } : {}),
    ...(nextQuality ? { quality: nextQuality } : {}),
    ...(typeof nextIsDubbed === 'boolean' ? { isDubbed: nextIsDubbed } : {}),
    ...(nextReleaseDate ? { releaseDate: nextReleaseDate } : {}),
    updatedAt: Date.now(),
  };
  rt.data.items[key] = record;
  flush(rt);
  return record;
}
