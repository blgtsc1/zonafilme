'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Eye, Play, Tv } from 'lucide-react';
import {
  fetchLiveStats,
  LIVE_STATS_EVENT_NAME,
  type LiveStatsSnapshot,
} from '@/lib/liveStatsClient';

interface LiveStatsBarProps {
  initialStats?: LiveStatsSnapshot;
}

export function LiveStatsBar({ initialStats }: LiveStatsBarProps) {
  const [stats, setStats] = useState<LiveStatsSnapshot>(
    initialStats ?? {
      watchedToday: 0,
      onlineNow: 0,
      watchingNow: 0,
      watchingMovies: [],
      updatedAt: 0,
    }
  );

  useEffect(() => {
    const onBroadcast = (event: Event) => {
      const custom = event as CustomEvent<LiveStatsSnapshot>;
      if (custom.detail && typeof custom.detail.onlineNow === 'number') {
        setStats(custom.detail);
      }
    };

    window.addEventListener(LIVE_STATS_EVENT_NAME, onBroadcast);

    // Refresh quickly if no SSR initial stats, then poll every 15s while visible
    if (!initialStats) {
      void fetchLiveStats();
    }

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchLiveStats();
      }
    }, 15_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchLiveStats();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener(LIVE_STATS_EVENT_NAME, onBroadcast);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(pollTimer);
    };
  }, [initialStats]);

  return (
    <section
      aria-label="Statistici live și filme vizionate acum"
      className="border-b border-[var(--zf-border)] bg-[var(--zf-surface)]/85"
    >
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-1.5 flex flex-wrap md:flex-nowrap items-center justify-between gap-x-4 gap-y-2">
        {/* Left: 3 compact real-time metrics */}
        <div className="flex items-center flex-wrap gap-x-2.5 sm:gap-x-4 gap-y-1 text-[11px] sm:text-xs shrink-0">
          <div className="inline-flex items-center gap-1.5 text-[var(--zf-text)]">
            <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>
            <span className="font-mono tabular-nums font-bold text-emerald-500">
              {stats.onlineNow}
            </span>
            <span className="text-[var(--zf-muted)]">online</span>
          </div>

          <span aria-hidden="true" className="text-[var(--zf-border-strong)]">
            •
          </span>

          <div className="inline-flex items-center gap-1.5 text-[var(--zf-text)]">
            <Tv className="w-3.5 h-3.5 text-[var(--zf-accent-text)] shrink-0" />
            <span className="font-mono tabular-nums font-bold text-[var(--zf-accent-text)]">
              {stats.watchingNow}
            </span>
            <span className="text-[var(--zf-muted)]">
              {stats.watchingNow === 1 ? 'privește acum' : 'privesc acum'}
            </span>
          </div>

          <span aria-hidden="true" className="text-[var(--zf-border-strong)]">
            •
          </span>

          <div className="inline-flex items-center gap-1.5 text-[var(--zf-text)]">
            <Eye className="w-3.5 h-3.5 text-[var(--zf-muted)] shrink-0" />
            <span className="font-mono tabular-nums font-bold text-[var(--zf-text)]">
              {stats.watchedToday}
            </span>
            <span className="text-[var(--zf-muted)]">
              {stats.watchedToday === 1 ? 'vizionare azi' : 'vizionări azi'}
            </span>
          </div>
        </div>

        {/* Right: Live ticker of movies currently being played */}
        <div className="flex items-center gap-2 min-w-0 w-full md:w-auto md:flex-1 md:justify-end overflow-x-auto no-scrollbar">
          {stats.watchingMovies.length > 0 ? (
            <>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--zf-muted)] whitespace-nowrap shrink-0">
                Acum se vede:
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {stats.watchingMovies.map((item) => (
                  <Link
                    key={item.slug}
                    href={item.slug.startsWith('seriale/') ? `/${item.slug}` : `/film/${item.slug}`}
                    title={`Vizionează ${item.title} (${item.viewers} ${item.viewers === 1 ? 'spectator' : 'spectatori'})`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--zf-surface-2)] hover:bg-[var(--zf-surface-hover)] border border-[var(--zf-border)] hover:border-[#f5b800]/60 text-xs font-medium text-[var(--zf-text)] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-2.5 h-2.5 fill-[#f5b800] text-[#f5b800] shrink-0" />
                    <span className="max-w-[165px] sm:max-w-[210px] truncate">{item.title}</span>
                    <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--zf-accent-soft)] text-[var(--zf-accent-text)] font-mono tabular-nums text-[10px] font-bold leading-none">
                      {item.viewers}
                    </span>
                  </Link>
                ))}
              </div>
            </>
          ) : (
            <span className="text-[11px] sm:text-xs text-[var(--zf-muted)] whitespace-nowrap">
              Dă play la un film pentru a apărea live aici
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
