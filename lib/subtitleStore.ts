import fs from 'node:fs';
import path from 'node:path';
import type { RemoteSubtitleCandidate, SubtitlePublicInfo } from './subtitleTypes';

export type { RemoteSubtitleCandidate, SubtitlePublicInfo };

export interface SubtitleRecord {
  slug: string;
  fileName: string;
  label: string;
  language: string;
  source: 'auto' | 'manual';
  releaseName: string;
  imdbId?: string;
  offsetSec?: number;
  updatedAt: number;
}

interface SubtitleMapStore {
  version: 1;
  items: Record<string, SubtitleRecord>;
  notFoundCache: Record<string, number>;
}

interface SubtitleRuntime {
  dir: string;
  mapFile: string;
  store: SubtitleMapStore;
  inFlight: Map<string, Promise<SubtitleRecord | null>>;
}

const MAX_SUBTITLE_BYTES = 4 * 1024 * 1024;
const NOT_FOUND_TTL_MS = 6 * 60 * 60 * 1000;

const ALLOWED_DOWNLOAD_HOSTS = [
  'strem.io',
  'opensubtitles.org',
];

const globalForSubtitles = globalThis as typeof globalThis & {
  __zonafilmeSubtitles?: SubtitleRuntime;
};

function resolveSubtitlesDir(): string {
  const explicit = (process.env.SUBTITLES_DATA_DIR || '').trim();
  if (explicit) return path.resolve(explicit);

  const analyticsDir = (process.env.ANALYTICS_DATA_DIR || '').trim();
  if (analyticsDir) return path.join(path.resolve(analyticsDir), 'subtitles');

  const cwd = process.cwd();
  if (/[\\/]\.next[\\/]standalone$/i.test(cwd)) {
    return path.resolve(cwd, '..', '..', 'data', 'subtitles');
  }
  return path.join(cwd, 'data', 'subtitles');
}

function atomicWriteJson(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

function getRuntime(): SubtitleRuntime {
  if (globalForSubtitles.__zonafilmeSubtitles) {
    return globalForSubtitles.__zonafilmeSubtitles;
  }

  const dir = resolveSubtitlesDir();
  const mapFile = path.join(dir, 'map.json');
  let store: SubtitleMapStore = { version: 1, items: {}, notFoundCache: {} };

  try {
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(mapFile)) {
      const parsed = JSON.parse(fs.readFileSync(mapFile, 'utf8')) as Partial<SubtitleMapStore>;
      if (parsed && parsed.items && typeof parsed.items === 'object') {
        store = {
          version: 1,
          items: parsed.items,
          notFoundCache:
            parsed.notFoundCache && typeof parsed.notFoundCache === 'object'
              ? parsed.notFoundCache
              : {},
        };
      }
    }
  } catch {
    // start with empty map if unreadable
  }

  const rt: SubtitleRuntime = {
    dir,
    mapFile,
    store,
    inFlight: new Map(),
  };
  globalForSubtitles.__zonafilmeSubtitles = rt;
  return rt;
}

function saveMap(rt: SubtitleRuntime): void {
  try {
    atomicWriteJson(rt.mapFile, rt.store);
  } catch {
    // non-fatal
  }
}

export function sanitizeSlugKey(raw: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180);
}

export function toPublicInfo(rec: SubtitleRecord): SubtitlePublicInfo {
  const offsetSec =
    typeof rec.offsetSec === 'number' && Number.isFinite(rec.offsetSec)
      ? Math.round(rec.offsetSec * 10) / 10
      : 0;
  return {
    slug: rec.slug,
    url: `/api/subtitles/file/${encodeURIComponent(rec.fileName)}?v=${rec.updatedAt}`,
    label: rec.label,
    language: rec.language,
    source: rec.source,
    releaseName: rec.releaseName,
    imdbId: rec.imdbId,
    offsetSec,
    updatedAt: rec.updatedAt,
  };
}

export function getSubtitleRecord(slug: string): SubtitleRecord | null {
  const rt = getRuntime();
  const key = sanitizeSlugKey(slug);
  if (!key) return null;
  const rec = rt.store.items[key];
  if (!rec) return null;
  const fullPath = path.join(rt.dir, rec.fileName);
  if (!fs.existsSync(fullPath)) {
    delete rt.store.items[key];
    saveMap(rt);
    return null;
  }
  return rec;
}

export function listAllSubtitleRecords(): Record<string, SubtitlePublicInfo> {
  const rt = getRuntime();
  const out: Record<string, SubtitlePublicInfo> = {};
  let dirty = false;
  for (const [slug, rec] of Object.entries(rt.store.items)) {
    const fullPath = path.join(rt.dir, rec.fileName);
    if (fs.existsSync(fullPath)) {
      out[slug] = toPublicInfo(rec);
    } else {
      delete rt.store.items[slug];
      dirty = true;
    }
  }
  if (dirty) saveMap(rt);
  return out;
}

function parseVttSeconds(raw: string): number {
  const parts = raw.trim().replace(',', '.').split(':');
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return Number(raw) || 0;
}

function formatVttSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const totalMs = Math.round(clamped * 1000);
  const hrs = Math.floor(totalMs / 3_600_000);
  const mins = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function applyOffsetToVtt(vttContent: string, offsetSec: number): string {
  if (!offsetSec || !Number.isFinite(offsetSec)) return vttContent;
  // Positive offsetSec shifts subtitles EARLIER (matching player formula t = videoTime + offsetSec,
  // i.e., cue originally at 15s with +3s offset appears at 12s).
  // Wait: let's keep intuitive convention:
  //   offsetSec = -2.0 -> subtitles appear 2s EARLIER (subtract 2s from cue times)
  //   offsetSec = +2.0 -> subtitles appear 2s LATER (add 2s to cue times)
  const tsLineRegex =
    /^(\d{1,2}:\d{2}(?::\d{2})?\.\d{3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?\.\d{3})(.*)$/;

  return vttContent
    .split('\n')
    .map((line) => {
      const m = tsLineRegex.exec(line.trim());
      if (!m) return line;
      const nextStart = Math.max(0, parseVttSeconds(m[1]) + offsetSec);
      const nextEnd = Math.max(nextStart + 0.1, parseVttSeconds(m[2]) + offsetSec);
      return `${formatVttSeconds(nextStart)} --> ${formatVttSeconds(nextEnd)}${m[3] || ''}`;
    })
    .join('\n');
}

export function readSubtitleFile(fileName: string): string | null {
  const clean = (fileName || '').trim();
  if (!/^[a-z0-9_][a-z0-9._-]{1,180}\.vtt$/i.test(clean) || clean.includes('..')) {
    return null;
  }
  const rt = getRuntime();
  const fullPath = path.join(rt.dir, clean);
  if (!fullPath.startsWith(rt.dir)) return null;
  try {
    if (!fs.existsSync(fullPath)) return null;
    const raw = fs.readFileSync(fullPath, 'utf8');
    const matchedRec = Object.values(rt.store.items).find((item) => item.fileName === clean);
    const offsetSec =
      matchedRec && typeof matchedRec.offsetSec === 'number' && Number.isFinite(matchedRec.offsetSec)
        ? matchedRec.offsetSec
        : 0;
    return offsetSec !== 0 ? applyOffsetToVtt(raw, offsetSec) : raw;
  } catch {
    return null;
  }
}

export function updateSubtitleOffset(slug: string, offsetSecInput: number): SubtitleRecord {
  const rt = getRuntime();
  const key = sanitizeSlugKey(slug);
  const rec = key ? rt.store.items[key] : null;
  if (!rec) {
    throw new Error('Acest film nu are o subtitrare salvată.');
  }
  const clamped = Math.max(-600, Math.min(600, Math.round(offsetSecInput * 10) / 10));
  rec.offsetSec = clamped;
  rec.updatedAt = Date.now();
  saveMap(rt);
  return rec;
}

export function deleteSubtitleRecord(slug: string): boolean {
  const rt = getRuntime();
  const key = sanitizeSlugKey(slug);
  if (!key) return false;
  const rec = rt.store.items[key];
  if (rec) {
    try {
      const fullPath = path.join(rt.dir, rec.fileName);
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    } catch {
      // ignore unlink failure
    }
    delete rt.store.items[key];
  }
  delete rt.store.notFoundCache[key];
  saveMap(rt);
  return Boolean(rec);
}

function decodeSubtitleBuffer(buf: Buffer): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le');
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.alloc(buf.length - 2);
    for (let i = 2; i + 1 < buf.length; i += 2) {
      swapped[i - 2] = buf[i + 1];
      swapped[i - 1] = buf[i];
    }
    return swapped.toString('utf16le');
  }

  let text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
  const replacementCount = (text.match(/\uFFFD/g) || []).length;

  // If invalid UTF-8 bytes exist (typical Romanian CP1250 / ISO-8859-2 .srt), decode as windows-1250
  if (replacementCount > 0) {
    try {
      text = new TextDecoder('windows-1250').decode(buf);
    } catch {
      try {
        text = new TextDecoder('iso-8859-2').decode(buf);
      } catch {
        // keep utf-8 fallback
      }
    }
  }

  // Strip UTF-8 BOM and normalize Romanian cedilla letters to modern comma-below letters
  return text
    .replace(/^\uFEFF/, '')
    .replace(/ş/g, 'ș')
    .replace(/Ş/g, 'Ș')
    .replace(/ţ/g, 'ț')
    .replace(/Ţ/g, 'Ț');
}

function normalizeTimestampToken(raw: string): string {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    const hh = parts[0].padStart(2, '0');
    const mm = parts[1].padStart(2, '0');
    const [sec, ms = '000'] = parts[2].split('.');
    return `${hh}:${mm}:${sec.padStart(2, '0')}.${ms.padEnd(3, '0').slice(0, 3)}`;
  }
  if (parts.length === 2) {
    const mm = parts[0].padStart(2, '0');
    const [sec, ms = '000'] = parts[1].split('.');
    return `00:${mm}:${sec.padStart(2, '0')}.${ms.padEnd(3, '0').slice(0, 3)}`;
  }
  return clean;
}

export function convertSubtitleBufferToVtt(buf: Buffer): string {
  if (!buf || buf.length === 0) {
    throw new Error('Fișierul de subtitrare este gol.');
  }
  if (buf.length > MAX_SUBTITLE_BYTES) {
    throw new Error('Fișierul depășește limita de 4 MB.');
  }

  const rawText = decodeSubtitleBuffer(buf);
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Fișierul de subtitrare nu conține text.');
  }
  if (/^<!doctype\s+html|^<html\b/i.test(trimmed)) {
    throw new Error('Fișierul descărcat nu este o subtitrare validă.');
  }

  const lines = trimmed.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const outLines: string[] = ['WEBVTT', ''];
  let cueCount = 0;

  const tsRegex =
    /^(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})(.*)$/;

  let i = 0;
  if (/^WEBVTT/i.test(lines[0] || '')) {
    i = 1;
  }

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i += 1;
      continue;
    }

    // Skip numeric SRT cue index if next line is a timestamp
    if (/^\d+$/.test(line) && i + 1 < lines.length && tsRegex.test(lines[i + 1].trim())) {
      i += 1;
      continue;
    }

    const match = tsRegex.exec(line);
    if (match) {
      const start = normalizeTimestampToken(match[1]);
      const end = normalizeTimestampToken(match[2]);
      const cueTextLines: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== '') {
        // Strip ASS positioning tags like {\an8} while keeping readable text
        const cleanedLine = lines[i]
          .replace(/\{\\[^}]+\}/g, '')
          .replace(/<\/?(?:font|u|s|b|i|span)[^>]*>/gi, '')
          .trim();
        if (cleanedLine) cueTextLines.push(cleanedLine);
        i += 1;
      }

      if (cueTextLines.length > 0) {
        outLines.push(`${start} --> ${end}`);
        outLines.push(...cueTextLines);
        outLines.push('');
        cueCount += 1;
      }
      continue;
    }

    i += 1;
  }

  if (cueCount === 0) {
    throw new Error('Nu s-au găsit replici valide (.srt sau .vtt) în fișier.');
  }

  return outLines.join('\n');
}

function saveVttForSlug(
  slug: string,
  vttContent: string,
  meta: {
    label: string;
    language: string;
    source: 'auto' | 'manual';
    releaseName: string;
    imdbId?: string;
  }
): SubtitleRecord {
  const rt = getRuntime();
  const cleanSlug = sanitizeSlugKey(slug);
  if (!cleanSlug) {
    throw new Error('Slug de film invalid.');
  }

  const prev = rt.store.items[cleanSlug];
  const now = Date.now();
  const fileName = `${cleanSlug}-${now}.vtt`;
  fs.mkdirSync(rt.dir, { recursive: true });
  fs.writeFileSync(path.join(rt.dir, fileName), vttContent, { encoding: 'utf8', mode: 0o644 });

  // Clean up previous subtitle file for this movie
  if (prev && prev.fileName && prev.fileName !== fileName) {
    try {
      const oldPath = path.join(rt.dir, prev.fileName);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    } catch {
      // ignore
    }
  }

  const rec: SubtitleRecord = {
    slug: cleanSlug,
    fileName,
    label: meta.label,
    language: meta.language,
    source: meta.source,
    releaseName: meta.releaseName.slice(0, 180),
    imdbId: meta.imdbId,
    updatedAt: now,
  };
  rt.store.items[cleanSlug] = rec;
  delete rt.store.notFoundCache[cleanSlug];
  saveMap(rt);
  return rec;
}

export function saveManualSubtitle(params: {
  slug: string;
  buffer: Buffer;
  filename?: string;
  language?: string;
  label?: string;
}): SubtitleRecord {
  const vtt = convertSubtitleBufferToVtt(params.buffer);
  const lang = (params.language || 'ro').trim().toLowerCase().slice(0, 8) || 'ro';
  const label =
    (params.label || '').trim().slice(0, 60) ||
    (lang === 'ro' ? 'Română' : lang === 'en' ? 'Engleză' : lang.toUpperCase());
  const releaseName = (params.filename || 'subtitrare-manuala.srt').trim().slice(0, 180);

  return saveVttForSlug(params.slug, vtt, {
    label,
    language: lang,
    source: 'manual',
    releaseName,
  });
}

function buildTitleVariants(title: string): string[] {
  const clean = (title || '').trim();
  if (!clean) return [];
  const variants = new Set<string>();

  // If title has parentheses like "Începutul (Inception)", try the original title in parentheses first
  const parenMatch = clean.match(/\(([^()]{2,80})\)/);
  if (parenMatch?.[1]) {
    const inside = parenMatch[1].replace(/\b(19|20)\d{2}\b/g, '').trim();
    if (inside.length >= 2) variants.add(inside);
  }

  const stripped = clean
    .replace(/\([^()]*\)/g, ' ')
    .replace(/\b(19|20)\d{2}\b/g, ' ')
    .replace(/\b(hd|full\s*hd|1080p|720p|4k|subtitrat|online|romana|rosub)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped.length >= 2) variants.add(stripped);
  variants.add(clean);

  return Array.from(variants);
}

async function tmdbFetchJson(apiPath: string): Promise<Record<string, unknown> | null> {
  const apiKey = (process.env.TMDB_API_KEY || '').trim();
  if (!apiKey) return null;

  const isV4Bearer = apiKey.length > 50 || apiKey.includes('.');
  const sep = apiPath.includes('?') ? '&' : '?';
  const url = isV4Bearer
    ? `https://api.themoviedb.org/3${apiPath}`
    : `https://api.themoviedb.org/3${apiPath}${sep}api_key=${encodeURIComponent(apiKey)}`;

  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        ...(isV4Bearer ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function resolveImdbViaTmdb(params: {
  title: string;
  year?: number;
  tmdbId?: string;
}): Promise<{ imdbId: string; matchedTitle: string } | null> {
  const cleanTmdbId = (params.tmdbId || '').replace(/\D/g, '');
  if (cleanTmdbId) {
    const ext = await tmdbFetchJson(`/movie/${cleanTmdbId}/external_ids`);
    const imdbId = typeof ext?.imdb_id === 'string' ? ext.imdb_id.trim() : '';
    if (/^tt\d{5,12}$/i.test(imdbId)) {
      return { imdbId, matchedTitle: params.title };
    }
  }

  const variants = buildTitleVariants(params.title);
  const year = params.year && params.year >= 1888 && params.year <= 2100 ? params.year : undefined;

  for (const query of variants) {
    const attempts = year
      ? [`/search/movie?query=${encodeURIComponent(query)}&year=${year}`, `/search/movie?query=${encodeURIComponent(query)}`]
      : [`/search/movie?query=${encodeURIComponent(query)}`];

    for (const apiPath of attempts) {
      const search = await tmdbFetchJson(apiPath);
      const results = Array.isArray(search?.results)
        ? (search.results as Array<{
            id?: number;
            title?: string;
            original_title?: string;
            release_date?: string;
            popularity?: number;
          }>)
        : [];
      if (results.length === 0) continue;

      // Pick best match (exact year match first, then highest popularity)
      const sorted = [...results].sort((a, b) => {
        const ay = Number((a.release_date || '').slice(0, 4)) || 0;
        const by = Number((b.release_date || '').slice(0, 4)) || 0;
        const aYearHit = year && ay === year ? 2 : year && Math.abs(ay - year) <= 1 ? 1 : 0;
        const bYearHit = year && by === year ? 2 : year && Math.abs(by - year) <= 1 ? 1 : 0;
        if (bYearHit !== aYearHit) return bYearHit - aYearHit;
        return (b.popularity || 0) - (a.popularity || 0);
      });

      const best = sorted[0];
      if (!best?.id) continue;

      const ext = await tmdbFetchJson(`/movie/${best.id}/external_ids`);
      const imdbId = typeof ext?.imdb_id === 'string' ? ext.imdb_id.trim() : '';
      if (/^tt\d{5,12}$/i.test(imdbId)) {
        return {
          imdbId,
          matchedTitle: best.original_title || best.title || query,
        };
      }
    }
  }

  return null;
}

async function resolveImdbViaSuggestion(params: {
  title: string;
  year?: number;
}): Promise<{ imdbId: string; matchedTitle: string } | null> {
  const variants = buildTitleVariants(params.title);
  const year = params.year && params.year >= 1888 && params.year <= 2100 ? params.year : undefined;

  for (const variant of variants) {
    const query = year ? `${variant} ${year}` : variant;
    try {
      const res = await fetch(
        `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(query)}.json`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'ZonaFilme/1.0' },
          cache: 'no-store',
          signal: AbortSignal.timeout(7_000),
        }
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        d?: Array<{ id?: string; l?: string; qid?: string; y?: number }>;
      };
      const items = (data.d || []).filter(
        (item) =>
          typeof item.id === 'string' &&
          /^tt\d{5,12}$/i.test(item.id) &&
          (!item.qid || item.qid === 'movie' || item.qid === 'tvMovie')
      );
      if (items.length === 0) continue;

      items.sort((a, b) => {
        const aHit = year && a.y === year ? 2 : year && a.y && Math.abs(a.y - year) <= 1 ? 1 : 0;
        const bHit = year && b.y === year ? 2 : year && b.y && Math.abs(b.y - year) <= 1 ? 1 : 0;
        return bHit - aHit;
      });
      const top = items[0];
      if (top?.id) {
        return { imdbId: top.id, matchedTitle: top.l || variant };
      }
    } catch {
      // try next variant
    }
  }
  return null;
}

function scoreSubtitleCandidate(item: {
  lang: string;
  releaseName: string;
  format: string;
  fpsMilli?: number;
}): number {
  let score = 0;
  const text = `${item.releaseName} ${item.format}`.toLowerCase();

  if (/^(ron|rum|ro)$/i.test(item.lang)) score += 1000;
  else if (/^(eng|en)$/i.test(item.lang)) score += 200;

  if (/web-?dl|webrip|amzn|nf\.|netflix|dsnp|hmax|atvp|bluray|bdrip|brrip|1080p|720p|2160p|remux/i.test(text)) {
    score += 120;
  } else if (/hdtv|dvdrip|dvd/i.test(text)) {
    score += 30;
  }

  if (/\b(cam|hdcam|ts|hdts|telesync|scr|screener|workprint|r5|telecine)\b/i.test(text)) {
    score -= 150;
  }
  if (/\bpal\b/i.test(text) || item.fpsMilli === 25000) {
    score -= 50;
  }
  if (item.fpsMilli === 23976 || item.fpsMilli === 24000) score += 25;
  if (/\.srt$/i.test(item.releaseName)) score += 10;

  return score;
}

export function isAllowedSubtitleDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_DOWNLOAD_HOSTS.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`)
    );
  } catch {
    return false;
  }
}

export async function searchRemoteSubtitles(params: {
  title: string;
  year?: number;
  tmdbId?: string;
}): Promise<{
  imdbId: string | null;
  matchedTitle: string | null;
  candidates: RemoteSubtitleCandidate[];
}> {
  const resolved =
    (await resolveImdbViaTmdb(params)) || (await resolveImdbViaSuggestion(params));
  if (!resolved) {
    return { imdbId: null, matchedTitle: null, candidates: [] };
  }

  try {
    const res = await fetch(
      `https://opensubtitles-v3.strem.io/subtitles/movie/${encodeURIComponent(resolved.imdbId)}.json`,
      {
        headers: { Accept: 'application/json', 'User-Agent': 'ZonaFilme/1.0' },
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (!res.ok) {
      return { imdbId: resolved.imdbId, matchedTitle: resolved.matchedTitle, candidates: [] };
    }

    const payload = (await res.json()) as {
      subtitles?: Array<{
        id?: string;
        url?: string;
        lang?: string;
        subtitleFileName?: string;
        movieReleaseName?: string;
        releaseFormat?: string;
        fpsMilli?: number;
      }>;
    };

    const rawList = Array.isArray(payload.subtitles) ? payload.subtitles : [];
    const mapped: RemoteSubtitleCandidate[] = [];

    for (const s of rawList) {
      const langRaw = (s.lang || '').trim().toLowerCase();
      const isRo = /^(ron|rum|ro)$/.test(langRaw);
      const isEn = /^(eng|en)$/.test(langRaw);
      if (!isRo && !isEn) continue;
      if (!s.url || !isAllowedSubtitleDownloadUrl(s.url)) continue;

      const releaseName = (s.subtitleFileName || s.movieReleaseName || 'subtitrare.srt').trim();
      const format = (s.releaseFormat || '').trim();
      const score = scoreSubtitleCandidate({
        lang: langRaw,
        releaseName,
        format,
        fpsMilli: s.fpsMilli,
      });

      mapped.push({
        id: String(s.id || mapped.length),
        url: s.url,
        lang: isRo ? 'ro' : 'en',
        langLabel: isRo ? 'Română' : 'Engleză',
        releaseName,
        format: format || 'SRT',
        fps: s.fpsMilli ? `${(s.fpsMilli / 1000).toFixed(3).replace(/\.?0+$/, '')} fps` : undefined,
        score,
        provider: 'OpenSubtitles',
      });
    }

    mapped.sort((a, b) => b.score - a.score);

    // Keep up to 12 Romanian + up to 5 English fallback candidates
    const roList = mapped.filter((c) => c.lang === 'ro').slice(0, 12);
    const enList = mapped.filter((c) => c.lang === 'en').slice(0, 5);

    return {
      imdbId: resolved.imdbId,
      matchedTitle: resolved.matchedTitle,
      candidates: [...roList, ...enList],
    };
  } catch {
    return { imdbId: resolved.imdbId, matchedTitle: resolved.matchedTitle, candidates: [] };
  }
}

export async function downloadAndBindRemoteSubtitle(params: {
  slug: string;
  url: string;
  language?: string;
  releaseName?: string;
  imdbId?: string;
  source?: 'auto' | 'manual';
}): Promise<SubtitleRecord> {
  if (!isAllowedSubtitleDownloadUrl(params.url)) {
    throw new Error('Sursa de descărcare a subtitrării nu este permisă.');
  }

  const res = await fetch(params.url, {
    headers: { 'User-Agent': 'ZonaFilme/1.0' },
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    throw new Error(`Descărcarea subtitrării a eșuat (HTTP ${res.status}).`);
  }

  const arrBuf = await res.arrayBuffer();
  const buf = Buffer.from(arrBuf);
  const vtt = convertSubtitleBufferToVtt(buf);

  const lang = (params.language || 'ro').trim().toLowerCase() === 'en' ? 'en' : 'ro';
  const label = lang === 'ro' ? 'Română' : 'Engleză';

  return saveVttForSlug(params.slug, vtt, {
    label,
    language: lang,
    source: params.source || 'auto',
    releaseName: params.releaseName || 'OpenSubtitles',
    imdbId: params.imdbId,
  });
}

export async function autoFetchRomanianSubtitleForMovie(params: {
  slug: string;
  title: string;
  year?: number;
  tmdbId?: string;
  force?: boolean;
}): Promise<{
  record: SubtitleRecord | null;
  status: 'existing' | 'downloaded' | 'not_found';
  imdbId?: string | null;
}> {
  const rt = getRuntime();
  const cleanSlug = sanitizeSlugKey(params.slug);
  if (!cleanSlug || !params.title.trim()) {
    return { record: null, status: 'not_found' };
  }

  const existing = getSubtitleRecord(cleanSlug);
  if (existing && !params.force) {
    return { record: existing, status: 'existing', imdbId: existing.imdbId };
  }

  if (!params.force) {
    const lastMiss = rt.store.notFoundCache[cleanSlug];
    if (lastMiss && Date.now() - lastMiss < NOT_FOUND_TTL_MS) {
      return { record: null, status: 'not_found' };
    }
  }

  const existingJob = rt.inFlight.get(cleanSlug);
  if (existingJob) {
    const rec = await existingJob;
    return { record: rec, status: rec ? 'downloaded' : 'not_found' };
  }

  const job = (async (): Promise<SubtitleRecord | null> => {
    const search = await searchRemoteSubtitles({
      title: params.title,
      year: params.year,
      tmdbId: params.tmdbId,
    });

    const roCandidates = search.candidates.filter((c) => c.lang === 'ro').slice(0, 3);
    for (const candidate of roCandidates) {
      try {
        return await downloadAndBindRemoteSubtitle({
          slug: cleanSlug,
          url: candidate.url,
          language: 'ro',
          releaseName: candidate.releaseName,
          imdbId: search.imdbId || undefined,
          source: 'auto',
        });
      } catch {
        // Try next Romanian candidate
      }
    }

    rt.store.notFoundCache[cleanSlug] = Date.now();
    saveMap(rt);
    return null;
  })();

  rt.inFlight.set(cleanSlug, job);
  try {
    const rec = await job;
    return {
      record: rec,
      status: rec ? 'downloaded' : 'not_found',
      imdbId: rec?.imdbId,
    };
  } finally {
    rt.inFlight.delete(cleanSlug);
  }
}
