import fs from 'node:fs';
import path from 'node:path';

export interface MovieExtraRecord {
  backdropUrl?: string;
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

function resolveDataDir(): string {
  const configured = (process.env.ANALYTICS_DATA_DIR || '').trim();
  if (configured) return configured;
  const cwd = process.cwd();
  if (/[\\/]\.next[\\/]standalone$/i.test(cwd)) {
    return path.resolve(cwd, '..', '..', 'data');
  }
  return path.join(cwd, 'data');
}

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
  patch: { backdropUrl?: string }
): MovieExtraRecord | null {
  const key = normalizeKey(slug);
  if (!key) return null;
  const rt = getRuntime();
  const prev = rt.data.items[key] || { updatedAt: Date.now() };
  const nextBackdrop =
    typeof patch.backdropUrl === 'string' && /^https?:\/\//i.test(patch.backdropUrl.trim())
      ? patch.backdropUrl.trim().slice(0, 1000)
      : prev.backdropUrl;

  const record: MovieExtraRecord = {
    ...(nextBackdrop ? { backdropUrl: nextBackdrop } : {}),
    updatedAt: Date.now(),
  };
  rt.data.items[key] = record;
  flush(rt);
  return record;
}
