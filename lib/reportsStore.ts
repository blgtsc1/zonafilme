import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type MovieReportReason =
  | 'broken_stream'
  | 'subtitle_issue'
  | 'audio_quality'
  | 'wrong_movie'
  | 'other';

export interface MovieReportItem {
  id: string;
  slug: string;
  title: string;
  reason: MovieReportReason;
  details: string;
  status: 'open' | 'resolved';
  createdAt: number;
  resolvedAt?: number;
  ipHash: string;
}

interface ReportsStoreData {
  version: 1;
  items: MovieReportItem[];
}

interface ReportsRuntime {
  file: string;
  data: ReportsStoreData;
}

const MAX_REPORTS = 500;

const globalRef = globalThis as typeof globalThis & {
  __zfMovieReports?: ReportsRuntime;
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

function getRuntime(): ReportsRuntime {
  if (globalRef.__zfMovieReports) return globalRef.__zfMovieReports;

  const dir = resolveDataDir();
  const file = path.join(dir, 'movie-reports.json');
  let data: ReportsStoreData = { version: 1, items: [] };

  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ReportsStoreData>;
      if (parsed && Array.isArray(parsed.items)) {
        data = { version: 1, items: parsed.items };
      }
    }
  } catch {
    // start empty
  }

  const rt: ReportsRuntime = { file, data };
  globalRef.__zfMovieReports = rt;
  return rt;
}

function flush(rt: ReportsRuntime): void {
  try {
    const tmp = `${rt.file}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(rt.data, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, rt.file);
  } catch {
    // ignore
  }
}

export function createMovieReport(input: {
  slug: string;
  title: string;
  reason: MovieReportReason;
  details?: string;
  ip: string;
}): { ok: boolean; duplicate?: boolean; report?: MovieReportItem } {
  const rt = getRuntime();
  const slug = String(input.slug || '').trim().toLowerCase().slice(0, 200);
  const title = String(input.title || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
  const details = String(input.details || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 400);
  if (!slug || !title) return { ok: false };

  const ipHash = crypto
    .createHash('sha256')
    .update(`rep:${input.ip || 'unknown'}`)
    .digest('hex')
    .slice(0, 16);

  const now = Date.now();
  const dup = rt.data.items.find(
    (item) =>
      item.slug === slug &&
      item.reason === input.reason &&
      item.ipHash === ipHash &&
      item.status === 'open' &&
      now - item.createdAt < 15 * 60_000
  );
  if (dup) {
    return { ok: true, duplicate: true, report: dup };
  }

  const report: MovieReportItem = {
    id: `rep_${now.toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    slug,
    title,
    reason: input.reason,
    details,
    status: 'open',
    createdAt: now,
    ipHash,
  };

  rt.data.items = [report, ...rt.data.items].slice(0, MAX_REPORTS);
  flush(rt);
  return { ok: true, report };
}

export function listMovieReports(): {
  items: MovieReportItem[];
  openCount: number;
  resolvedCount: number;
} {
  const rt = getRuntime();
  const items = [...rt.data.items].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
    return b.createdAt - a.createdAt;
  });
  let openCount = 0;
  let resolvedCount = 0;
  for (const item of items) {
    if (item.status === 'open') openCount += 1;
    else resolvedCount += 1;
  }
  return { items, openCount, resolvedCount };
}

export function updateMovieReportStatus(id: string, status: 'open' | 'resolved'): boolean {
  const rt = getRuntime();
  const target = rt.data.items.find((r) => r.id === id);
  if (!target) return false;
  target.status = status;
  target.resolvedAt = status === 'resolved' ? Date.now() : undefined;
  flush(rt);
  return true;
}

export function deleteMovieReport(id: string): boolean {
  const rt = getRuntime();
  const before = rt.data.items.length;
  rt.data.items = rt.data.items.filter((r) => r.id !== id);
  if (rt.data.items.length === before) return false;
  flush(rt);
  return true;
}
