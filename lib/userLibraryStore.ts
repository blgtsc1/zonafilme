import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from './dataDir';

export interface StoredHistoryItem {
  slug: string;
  viewedAt: number;
}

export interface StoredWatchProgressItem {
  slug: string;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

export interface UserLibraryRecord {
  uid: string;
  email: string;
  displayName: string;
  favorites: string[];
  history: StoredHistoryItem[];
  progress: StoredWatchProgressItem[];
  updatedAt: number;
}

interface UserLibrariesFile {
  version: 1;
  users: Record<string, UserLibraryRecord>;
}

interface Runtime {
  file: string;
  data: UserLibrariesFile;
}

const g = globalThis as typeof globalThis & { __zfUserLibraries?: Runtime };

function getRuntime(): Runtime {
  if (g.__zfUserLibraries) return g.__zfUserLibraries;
  const dir = resolveDataDir();
  const file = path.join(dir, 'user-libraries.json');
  let data: UserLibrariesFile = { version: 1, users: {} };
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<UserLibrariesFile>;
      if (parsed && parsed.users && typeof parsed.users === 'object') {
        data = { version: 1, users: parsed.users };
      }
    }
  } catch {
    data = { version: 1, users: {} };
  }
  const rt: Runtime = { file, data };
  g.__zfUserLibraries = rt;
  return rt;
}

function flush(rt: Runtime): void {
  const tmp = `${rt.file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(rt.data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, rt.file);
}

function cleanSlug(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9/-]/g, '')
    .slice(0, 220);
}

export function getUserLibrary(uid: string): UserLibraryRecord {
  const rt = getRuntime();
  const existing = rt.data.users[uid];
  if (existing) {
    return {
      ...existing,
      favorites: [...(existing.favorites || [])],
      history: [...(existing.history || [])],
      progress: [...(existing.progress || [])],
    };
  }
  return {
    uid,
    email: '',
    displayName: '',
    favorites: [],
    history: [],
    progress: [],
    updatedAt: 0,
  };
}

export function mergeUserLibrary(params: {
  uid: string;
  email: string;
  displayName: string;
  favorites?: string[];
  history?: StoredHistoryItem[];
  progress?: StoredWatchProgressItem[];
  mode?: 'merge' | 'replace';
}): UserLibraryRecord {
  const rt = getRuntime();
  const existing = rt.data.users[params.uid] || {
    uid: params.uid,
    email: '',
    displayName: '',
    favorites: [],
    history: [],
    progress: [],
    updatedAt: 0,
  };

  const replace = params.mode === 'replace';

  // Favorites
  const incomingFavs = Array.isArray(params.favorites)
    ? params.favorites.map(cleanSlug).filter(Boolean)
    : [];
  const nextFavorites = replace
    ? Array.from(new Set(incomingFavs)).slice(0, 250)
    : Array.from(new Set([...incomingFavs, ...(existing.favorites || [])])).slice(0, 250);

  // History
  const historyMap = new Map<string, number>();
  if (!replace) {
    for (const h of existing.history || []) {
      const slug = cleanSlug(h?.slug);
      if (slug && Number.isFinite(h?.viewedAt)) {
        historyMap.set(slug, Math.max(historyMap.get(slug) || 0, h.viewedAt));
      }
    }
  }
  if (Array.isArray(params.history)) {
    for (const h of params.history) {
      const slug = cleanSlug(h?.slug);
      if (slug && Number.isFinite(h?.viewedAt)) {
        historyMap.set(slug, Math.max(historyMap.get(slug) || 0, h.viewedAt));
      }
    }
  }
  const nextHistory = Array.from(historyMap.entries())
    .map(([slug, viewedAt]) => ({ slug, viewedAt }))
    .sort((a, b) => b.viewedAt - a.viewedAt)
    .slice(0, 80);

  // Watch progress
  const progressMap = new Map<string, StoredWatchProgressItem>();
  if (!replace) {
    for (const p of existing.progress || []) {
      const slug = cleanSlug(p?.slug);
      if (slug && Number.isFinite(p?.currentTime) && Number.isFinite(p?.duration) && p.duration > 60) {
        progressMap.set(slug, {
          slug,
          currentTime: Math.max(0, Math.floor(p.currentTime)),
          duration: Math.floor(p.duration),
          updatedAt: Number.isFinite(p.updatedAt) ? p.updatedAt : Date.now(),
        });
      }
    }
  }
  if (Array.isArray(params.progress)) {
    for (const p of params.progress) {
      const slug = cleanSlug(p?.slug);
      if (!slug || !Number.isFinite(p?.currentTime) || !Number.isFinite(p?.duration) || p.duration <= 60) {
        continue;
      }
      const nextTime = Math.max(0, Math.floor(p.currentTime));
      const nextDur = Math.floor(p.duration);
      const nextUpdatedAt = Number.isFinite(p.updatedAt) ? p.updatedAt : Date.now();
      const prev = progressMap.get(slug);
      if (!prev || nextUpdatedAt >= prev.updatedAt) {
        if (nextTime / nextDur >= 0.95) {
          progressMap.delete(slug);
        } else {
          progressMap.set(slug, { slug, currentTime: nextTime, duration: nextDur, updatedAt: nextUpdatedAt });
        }
      }
    }
  }
  const nextProgress = Array.from(progressMap.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 40);

  const record: UserLibraryRecord = {
    uid: params.uid,
    email: params.email || existing.email || '',
    displayName: params.displayName || existing.displayName || '',
    favorites: nextFavorites,
    history: nextHistory,
    progress: nextProgress,
    updatedAt: Date.now(),
  };

  rt.data.users[params.uid] = record;
  flush(rt);
  return record;
}

export function listRegisteredUsers(): Array<{
  uid: string;
  email: string;
  displayName: string;
  favoritesCount: number;
  historyCount: number;
  progressCount: number;
  favorites: string[];
  history: StoredHistoryItem[];
  progress: StoredWatchProgressItem[];
  updatedAt: number;
}> {
  const rt = getRuntime();
  return Object.values(rt.data.users)
    .map((u) => {
      const favorites = [...(u.favorites || [])];
      const history = [...(u.history || [])].sort((a, b) => b.viewedAt - a.viewedAt);
      const progress = [...(u.progress || [])].sort((a, b) => b.updatedAt - a.updatedAt);
      return {
        uid: u.uid,
        email: u.email,
        displayName: u.displayName,
        favoritesCount: favorites.length,
        historyCount: history.length,
        progressCount: progress.length,
        favorites,
        history,
        progress,
        updatedAt: u.updatedAt || 0,
      };
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function deleteUserLibrary(uid: string): boolean {
  const key = String(uid || '').trim();
  if (!key) return false;
  const rt = getRuntime();
  if (!rt.data.users[key]) return false;
  delete rt.data.users[key];
  flush(rt);
  return true;
}
