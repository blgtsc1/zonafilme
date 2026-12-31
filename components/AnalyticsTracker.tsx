'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { trackAnalyticsEvent } from '@/lib/analyticsClient';
import { sendLiveStatsAction, sendLiveStatsBeacon } from '@/lib/liveStatsClient';
import { useUserAuth } from './UserAuthProvider';

export function AnalyticsTracker() {
  const pathname = usePathname() || '/';
  const { user } = useUserAuth();
  const userUid = user?.uid || '';
  const lastPathRef = useRef<string>('');

  // Track initial load and route changes (skips /admin automatically)
  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin') || pathname.startsWith('/api')) {
      return;
    }
    if (lastPathRef.current === pathname) return;
    lastPathRef.current = pathname;

    // Avoid duplicate pageview on /film/[slug] where MovieSlugTracker records movie_open
    if (!pathname.startsWith('/film/')) {
      trackAnalyticsEvent({ type: 'pageview', path: pathname });
    }
  }, [pathname]);

  // Lightweight visibility-aware heartbeat for real-time Online count, identity & session duration
  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin') || pathname.startsWith('/api')) {
      return;
    }

    // Immediate live presence ping so the live stats bar & admin live monitor update right away
    void sendLiveStatsAction({ action: 'presence' });

    let beatCount = 0;
    const maxBeats = 40;
    const analyticsInterval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      beatCount += 1;
      if (beatCount > maxBeats) {
        window.clearInterval(analyticsInterval);
        return;
      }
      trackAnalyticsEvent({ type: 'heartbeat', path: pathname });
    }, 45_000);

    const presenceInterval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void sendLiveStatsAction({ action: 'presence' });
    }, 25_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void sendLiveStatsAction({ action: 'presence' });
      }
    };

    const onPageHide = () => {
      sendLiveStatsBeacon({ action: 'leave' });
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      window.clearInterval(analyticsInterval);
      window.clearInterval(presenceInterval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [pathname, userUid]);

  return null;
}

export function MovieSlugTracker({ slug, title }: { slug: string; title: string }) {
  const reportedRef = useRef<string>('');

  useEffect(() => {
    if (!slug || reportedRef.current === slug) return;
    reportedRef.current = slug;
    trackAnalyticsEvent({
      type: 'movie_open',
      path: `/film/${slug}`,
      movieSlug: slug,
      movieTitle: title,
    });
  }, [slug, title]);

  return null;
}
