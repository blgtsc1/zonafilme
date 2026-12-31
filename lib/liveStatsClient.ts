'use client';

import { auth } from './firebase';
import type { LiveStatsAction, LiveStatsSnapshot } from './liveStatsTypes';

export type { LiveStatsAction, LiveStatsSnapshot };
export const LIVE_STATS_EVENT_NAME = 'zf:live-stats';

const VISITOR_STORAGE_KEY = 'zf_vid_v1';
const SESSION_STORAGE_KEY = 'zf_sid_v1';

function generateRandomId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
    }
  } catch {
    // fallback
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

function broadcastSnapshot(snapshot: LiveStatsSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent<LiveStatsSnapshot>(LIVE_STATS_EVENT_NAME, { detail: snapshot }));
  } catch {
    // ignore
  }
}

export async function fetchLiveStats(): Promise<LiveStatsSnapshot | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await fetch('/api/live-stats', {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as LiveStatsSnapshot;
    if (typeof data?.onlineNow === 'number') {
      broadcastSnapshot(data);
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function sendLiveStatsAction(params: {
  action: LiveStatsAction;
  slug?: string;
  title?: string;
}): Promise<LiveStatsSnapshot | null> {
  if (typeof window === 'undefined') return null;
  const pathname = window.location.pathname || '/';
  if (pathname.startsWith('/admin') || pathname.startsWith('/api')) {
    return null;
  }

  let bearerToken: string | null = null;
  try {
    if (auth.currentUser) {
      bearerToken = await auth.currentUser.getIdToken();
    }
  } catch {
    bearerToken = null;
  }

  const payload = {
    action: params.action,
    visitorId: getOrCreateVisitorId(),
    sessionId: getOrCreateSessionId(),
    slug: params.slug || undefined,
    title: params.title || undefined,
    path: pathname,
    authChecked: true,
    webdriver: Boolean((navigator as Navigator & { webdriver?: boolean }).webdriver),
  };

  try {
    const res = await fetch('/api/live-stats', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
      },
      body: JSON.stringify(payload),
      keepalive: true,
      credentials: 'omit',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as LiveStatsSnapshot;
    if (typeof data?.onlineNow === 'number') {
      broadcastSnapshot(data);
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

export function sendLiveStatsBeacon(params: {
  action: LiveStatsAction;
  slug?: string;
  title?: string;
}): void {
  if (typeof window === 'undefined') return;
  const pathname = window.location.pathname || '/';
  if (pathname.startsWith('/admin') || pathname.startsWith('/api')) {
    return;
  }

  const payload = JSON.stringify({
    action: params.action,
    visitorId: getOrCreateVisitorId(),
    sessionId: getOrCreateSessionId(),
    slug: params.slug || undefined,
    title: params.title || undefined,
    path: pathname,
    webdriver: Boolean((navigator as Navigator & { webdriver?: boolean }).webdriver),
  });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' });
      navigator.sendBeacon('/api/live-stats', blob);
      return;
    }
  } catch {
    // fallback below
  }

  try {
    void fetch('/api/live-stats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
      credentials: 'omit',
    }).catch(() => undefined);
  } catch {
    // ignore
  }
}
