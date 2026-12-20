'use client';

export type ClientAnalyticsEventType = 'pageview' | 'movie_open' | 'movie_play' | 'heartbeat';

const VISITOR_STORAGE_KEY = 'zf_vid_v1';
const SESSION_STORAGE_KEY = 'zf_sid_v1';

function generateRandomId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
    }
  } catch {
    // fallback below
  }
  const rand = Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `${prefix}_${rand.slice(0, 24)}`;
}

function getOrCreateVisitorId(): string {
  try {
    const existing = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (existing && existing.length >= 10) return existing;
    const created = generateRandomId('v');
    window.localStorage.setItem(VISITOR_STORAGE_KEY, created);
    return created;
  } catch {
    return generateRandomId('v');
  }
}

function getOrCreateSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && existing.length >= 10) return existing;
    const created = generateRandomId('s');
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, created);
    return created;
  } catch {
    return generateRandomId('s');
  }
}

function getClientTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
}

export function trackAnalyticsEvent(params: {
  type: ClientAnalyticsEventType;
  path?: string;
  movieSlug?: string;
  movieTitle?: string;
}): void {
  if (typeof window === 'undefined') return;

  const currentPath = params.path || window.location.pathname || '/';
  if (currentPath.startsWith('/admin') || currentPath.startsWith('/api')) {
    return;
  }

  const payload = {
    type: params.type,
    path: currentPath,
    visitorId: getOrCreateVisitorId(),
    sessionId: getOrCreateSessionId(),
    referrer: document.referrer || '',
    screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
    language: navigator.language || '',
    timezone: getClientTimezone(),
    webdriver: Boolean((navigator as Navigator & { webdriver?: boolean }).webdriver),
    movieSlug: params.movieSlug || undefined,
    movieTitle: params.movieTitle || undefined,
  };

  try {
    void fetch('/api/analytics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
      credentials: 'omit',
    }).catch(() => {
      // Never impact UX if analytics fails
    });
  } catch {
    // Ignore
  }
}
