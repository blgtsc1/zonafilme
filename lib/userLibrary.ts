'use client';

const VISITOR_KEY = 'zf_visitor_id';
const THEME_KEY = 'zf_theme';
const FAVORITES_KEY = 'zf_favorites';
const HISTORY_KEY = 'zf_history';
const PROGRESS_KEY = 'zf_watch_progress_v1';
const COMMENTER_KEY = 'zf_commenter';

export type SiteTheme = 'dark' | 'netflix' | 'streamit' | 'light';
export const THEME_CHANGE_EVENT = 'zf:theme-change';
export const LIBRARY_CHANGED_EVENT = 'zf:library-changed';
export const LIBRARY_SYNCED_EVENT = 'zf:library-synced';

function emitLibraryChanged(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(LIBRARY_CHANGED_EVENT));
  } catch {
    // ignore
  }
}

export interface HistoryItem {
  slug: string;
  viewedAt: number;
}

export interface WatchProgressItem {
  slug: string;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

export function getVisitorId(): string {
  if (typeof window === 'undefined') return '';
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id || id.length < 8) {
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().replace(/-/g, '')
          : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
      id = `v_${rand.slice(0, 24)}`;
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

export function getStoredTheme(): SiteTheme {
  if (typeof window === 'undefined') return 'netflix';
  try {
    const domTheme = document.documentElement?.dataset?.theme;
    if (domTheme === 'light' || domTheme === 'netflix' || domTheme === 'streamit' || domTheme === 'dark') {
      return domTheme;
    }
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'light' || val === 'netflix' || val === 'streamit' || val === 'dark') return val;
    return 'netflix';
  } catch {
    return 'netflix';
  }
}

export function applyTheme(theme: SiteTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  if (theme === 'light') {
    root.classList.remove('dark');
    root.classList.add('light');
  } else {
    root.classList.remove('light');
    root.classList.add('dark');
  }
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore storage errors
  }
  try {
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: theme }));
  } catch {
    // ignore
  }
}

export function replaceLocalLibrary(data: {
  favorites: string[];
  history: HistoryItem[];
  progress: WatchProgressItem[];
}): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(data.favorites || []));
    localStorage.setItem(HISTORY_KEY, JSON.stringify(data.history || []));
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(data.progress || []));
  } catch {
    // ignore
  }
}

export function getFavoriteSlugs(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean);
  } catch {
    return [];
  }
}

export function toggleFavoriteSlug(slug: string): { isFavorite: boolean; list: string[] } {
  const key = slug.trim().toLowerCase();
  if (!key || typeof window === 'undefined') {
    return { isFavorite: false, list: [] };
  }
  const current = getFavoriteSlugs();
  const exists = current.includes(key);
  const next = exists ? current.filter((s) => s !== key) : [key, ...current].slice(0, 200);
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  emitLibraryChanged();
  return { isFavorite: !exists, list: next };
}

export function getWatchHistory(): HistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is HistoryItem =>
          Boolean(item) && typeof item.slug === 'string' && typeof item.viewedAt === 'number'
      )
      .slice(0, 60);
  } catch {
    return [];
  }
}

export function recordWatchHistory(slug: string): void {
  const key = slug.trim().toLowerCase();
  if (!key || typeof window === 'undefined') return;
  const current = getWatchHistory().filter((item) => item.slug !== key);
  const next: HistoryItem[] = [{ slug: key, viewedAt: Date.now() }, ...current].slice(0, 60);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    emitLibraryChanged();
  } catch {
    // ignore
  }
}

export function getContinueWatchingList(): WatchProgressItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is WatchProgressItem =>
          Boolean(item) &&
          typeof item.slug === 'string' &&
          typeof item.currentTime === 'number' &&
          typeof item.duration === 'number' &&
          item.duration > 60 &&
          item.currentTime >= 15 &&
          item.currentTime / item.duration < 0.95
      )
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 24);
  } catch {
    return [];
  }
}

export function getWatchProgress(slug: string): WatchProgressItem | null {
  const key = slug.trim().toLowerCase();
  if (!key) return null;
  return getContinueWatchingList().find((item) => item.slug === key) ?? null;
}

export function saveWatchProgress(slug: string, currentTime: number, duration: number): void {
  const key = slug.trim().toLowerCase();
  if (!key || typeof window === 'undefined') return;
  if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration < 60) return;

  const existing = getContinueWatchingList().filter((item) => item.slug !== key);
  if (currentTime / duration >= 0.95) {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(existing));
    } catch {
      // ignore
    }
    return;
  }

  if (currentTime < 15) return;

  const next: WatchProgressItem[] = [
    {
      slug: key,
      currentTime: Math.floor(currentTime),
      duration: Math.floor(duration),
      updatedAt: Date.now(),
    },
    ...existing,
  ].slice(0, 24);

  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
    emitLibraryChanged();
  } catch {
    // ignore
  }
}

export function removeWatchProgress(slug: string): WatchProgressItem[] {
  const key = slug.trim().toLowerCase();
  if (!key || typeof window === 'undefined') return [];
  const next = getContinueWatchingList().filter((item) => item.slug !== key);
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
    emitLibraryChanged();
  } catch {
    // ignore
  }
  return next;
}

export function formatPlaybackTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getSavedCommenter(): { author: string; email: string } {
  if (typeof window === 'undefined') return { author: '', email: '' };
  try {
    const parsed = JSON.parse(localStorage.getItem(COMMENTER_KEY) || '{}') as {
      author?: string;
      email?: string;
    };
    return {
      author: typeof parsed.author === 'string' ? parsed.author : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
    };
  } catch {
    return { author: '', email: '' };
  }
}

export function saveCommenter(author: string, email: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      COMMENTER_KEY,
      JSON.stringify({ author: author.trim().slice(0, 50), email: email.trim().slice(0, 120) })
    );
  } catch {
    // ignore
  }
}

export function formatDurationRo(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h <= 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

export function formatDateRo(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('ro-RO', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString('ro-RO');
  }
}
