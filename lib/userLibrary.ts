'use client';

const VISITOR_KEY = 'zf_visitor_id';
const THEME_KEY = 'zf_theme';
const FAVORITES_KEY = 'zf_favorites';
const HISTORY_KEY = 'zf_history';
const COMMENTER_KEY = 'zf_commenter';

export interface HistoryItem {
  slug: string;
  viewedAt: number;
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

export function getStoredTheme(): 'dark' | 'light' {
  if (typeof window === 'undefined') return 'dark';
  try {
    const val = localStorage.getItem(THEME_KEY);
    return val === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(theme: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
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
  } catch {
    // ignore
  }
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
