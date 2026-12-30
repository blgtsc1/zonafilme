'use client';

import React, { useEffect, useRef, useState } from 'react';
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

  const tickerItems = stats.watchingMovies;
  const tickerDurationSec = Math.max(16, tickerItems.length * 6);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const primaryRowRef = useRef<HTMLDivElement | null>(null);
  const [shouldMarquee, setShouldMarquee] = useState(false);

  useEffect(() => {
    const measure = () => {
      const wrap = wrapRef.current;
      const row = primaryRowRef.current;
      if (!wrap || !row || tickerItems.length < 2) {
        setShouldMarquee(false);
        return;
      }
      setShouldMarquee(row.scrollWidth > wrap.clientWidth + 4);
    };

    const rafId = window.requestAnimationFrame(measure);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && wrapRef.current) {
      ro = new ResizeObserver(measure);
      ro.observe(wrapRef.current);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [tickerItems]);

  const renderTickerCard = (
    item: LiveStatsSnapshot['watchingMovies'][number],
    keyPrefix: string,
    isClone = false
  ) => (
    <Link
      key={`${keyPrefix}-${item.slug}`}
      href={item.slug.startsWith('seriale/') ? `/${item.slug}` : `/film/${item.slug}`}
      tabIndex={isClone ? -1 : undefined}
      title={`Vizionează ${item.title} (${item.viewers} ${item.viewers === 1 ? 'spectator' : 'spectatori'})`}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--zf-surface-2)] hover:bg-[var(--zf-surface-hover)] border border-[var(--zf-border)] hover:border-[#f5b800]/60 text-[11px] font-medium text-[var(--zf-text)] transition-colors whitespace-nowrap shrink-0"
    >
      <Play className="w-2 h-2 fill-[#f5b800] text-[#f5b800] shrink-0" />
      <span className="max-w-[125px] sm:max-w-[155px] truncate">{item.title}</span>
      <span className="inline-flex items-center justify-center min-w-[15px] h-[15px] px-1 rounded-full bg-[var(--zf-accent-soft)] text-[var(--zf-accent-text)] font-mono tabular-nums text-[9px] font-bold leading-none">
        {item.viewers}
      </span>
    </Link>
  );

  return (
    <section
      aria-label="Statistici live și filme vizionate acum"
      className="border-b border-[var(--zf-border)] bg-[var(--zf-surface)]/85"
    >
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-1.5 flex flex-col md:flex-row md:items-center gap-x-4 gap-y-1.5">
        {/* Left: Fixed real-time metrics (never moves or clips) */}
        <div className="flex items-center flex-wrap gap-x-2.5 sm:gap-x-3.5 gap-y-1 text-[11px] sm:text-xs shrink-0 md:pr-4 md:border-r md:border-[var(--zf-border)]">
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

        {/* Right: News-style ticker (scrolls & clones only when items overflow container width) */}
        <div ref={wrapRef} className="flex items-center min-w-0 flex-1 overflow-hidden">
          {tickerItems.length > 0 ? (
            <div
              className={
                shouldMarquee
                  ? 'zf-ticker-wrap relative w-full overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%-16px),transparent)]'
                  : 'relative w-full overflow-hidden'
              }
              style={
                shouldMarquee
                  ? ({ '--zf-ticker-duration': `${tickerDurationSec}s` } as React.CSSProperties)
                  : undefined
              }
            >
              <div className={shouldMarquee ? 'zf-ticker-track' : 'flex items-center'}>
                <div ref={primaryRowRef} className="flex items-center gap-2 pr-2 shrink-0">
                  {tickerItems.map((item) => renderTickerCard(item, 'a'))}
                </div>
                {shouldMarquee && (
                  <div className="flex items-center gap-2 pr-2 shrink-0" aria-hidden="true">
                    {tickerItems.map((item) => renderTickerCard(item, 'b', true))}
                  </div>
                )}
              </div>
            </div>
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
