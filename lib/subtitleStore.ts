import fs from 'node:fs';
import path from 'node:path';
import type { SubtitlePublicInfo } from './subtitleTypes';

export type { SubtitlePublicInfo };

export interface SubtitleRecord {
  slug: string;
  fileName: string;
  label: string;
  language: string;
  source: 'manual' | 'auto';
  releaseName: string;
  offsetSec?: number;
  updatedAt: number;
}

interface SubtitleMapStore {
  version: 1;
  items: Record<string, SubtitleRecord>;
}

interface SubtitleRuntime {
  dir: string;
  mapFile: string;
  store: SubtitleMapStore;
}

const MAX_SUBTITLE_BYTES = 4 * 1024 * 1024;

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
  let store: SubtitleMapStore = { version: 1, items: {} };

  try {
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(mapFile)) {
      const parsed = JSON.parse(fs.readFileSync(mapFile, 'utf8')) as Partial<SubtitleMapStore>;
      if (parsed && parsed.items && typeof parsed.items === 'object') {
        store = {
          version: 1,
          items: parsed.items,
        };
      }
    }
  } catch {
    // start with empty map
  }

  const rt: SubtitleRuntime = {
    dir,
    mapFile,
    store,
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
    source: rec.source === 'auto' ? 'auto' : 'manual',
    releaseName: rec.releaseName,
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
    saveMap(rt);
  }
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
    throw new Error('Fișierul încărcat nu este o subtitrare validă.');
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

export function saveManualSubtitle(params: {
  slug: string;
  buffer: Buffer;
  filename?: string;
  language?: string;
  label?: string;
  source?: 'manual' | 'auto';
}): SubtitleRecord {
  const rt = getRuntime();
  const cleanSlug = sanitizeSlugKey(params.slug);
  if (!cleanSlug) {
    throw new Error('Slug de film invalid.');
  }

  const vtt = convertSubtitleBufferToVtt(params.buffer);
  const lang = (params.language || 'ro').trim().toLowerCase().slice(0, 8) || 'ro';
  const label =
    (params.label || '').trim().slice(0, 60) ||
    (lang === 'ro' ? 'Română' : lang === 'en' ? 'Engleză' : lang.toUpperCase());
  const releaseName = (params.filename || 'subtitrare.srt').trim().slice(0, 180);

  const prev = rt.store.items[cleanSlug];
  const now = Date.now();
  const fileName = `${cleanSlug}-${now}.vtt`;
  fs.mkdirSync(rt.dir, { recursive: true });
  fs.writeFileSync(path.join(rt.dir, fileName), vtt, { encoding: 'utf8', mode: 0o644 });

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
    label,
    language: lang,
    source: params.source === 'auto' ? 'auto' : 'manual',
    releaseName,
    offsetSec: 0,
    updatedAt: now,
  };
  rt.store.items[cleanSlug] = rec;
  saveMap(rt);
  return rec;
}
