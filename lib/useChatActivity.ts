'use client';

import { useEffect, useState } from 'react';

const LAST_SEEN_KEY = 'zf_chat_last_seen_at';
const CHAT_SEEN_EVENT = 'zf:chat-seen';

export interface ChatActivityState {
  totalCount: number;
  unreadCount: number;
  latestAt: number;
  hasPulse: boolean;
}

function getLastSeenAt(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const val = Number(localStorage.getItem(LAST_SEEN_KEY) || '0');
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

export function markChatSeen(latestTimestamp?: number): void {
  if (typeof window === 'undefined') return;
  const ts = Math.max(Date.now(), latestTimestamp || 0);
  try {
    localStorage.setItem(LAST_SEEN_KEY, String(ts));
  } catch {
    // ignore storage errors
  }
  try {
    window.dispatchEvent(new CustomEvent(CHAT_SEEN_EVENT, { detail: ts }));
  } catch {
    // ignore
  }
}

export function useChatActivity(): ChatActivityState {
  const [state, setState] = useState<ChatActivityState>({
    totalCount: 0,
    unreadCount: 0,
    latestAt: 0,
    hasPulse: false,
  });

  useEffect(() => {
    let active = true;
    let lastRecent: number[] = [];
    let lastTotal = 0;
    let lastLatest = 0;

    const recompute = () => {
      if (!active) return;
      const seenAt = getLastSeenAt();
      const unread = lastRecent.filter((ts) => ts > seenAt).length;
      setState({
        totalCount: lastTotal,
        unreadCount: unread,
        latestAt: lastLatest,
        hasPulse: unread > 0,
      });
    };

    const fetchSummary = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      fetch('/api/chat?summary=1', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (
            data: { count?: number; latestAt?: number; recentTimestamps?: number[] } | null
          ) => {
            if (!active || !data) return;
            lastTotal = Math.max(0, Number(data.count) || 0);
            lastLatest = Math.max(0, Number(data.latestAt) || 0);
            lastRecent = Array.isArray(data.recentTimestamps)
              ? data.recentTimestamps.filter((n) => typeof n === 'number' && n > 0)
              : lastLatest > 0
                ? [lastLatest]
                : [];
            recompute();
          }
        )
        .catch(() => undefined);
    };

    fetchSummary();
    const interval = window.setInterval(fetchSummary, 20_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') fetchSummary();
    };
    const onSeen = () => recompute();

    document.addEventListener('visibilitychange', onVis);
    window.addEventListener(CHAT_SEEN_EVENT, onSeen);

    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener(CHAT_SEEN_EVENT, onSeen);
    };
  }, []);

  return state;
}
