'use client';

import React from 'react';
import type { MovieEngagementStats } from '@/lib/communityTypes';
import type { LiveStatsSnapshot } from '@/lib/liveStatsTypes';
import type { Movie } from '@/lib/movieTypes';
import { ErrorBoundary } from './ErrorBoundary';
import { LiveStatsBar } from './LiveStatsBar';
import { MovieDetailView } from './MovieDetailView';
import { BottomNav, SiteFooter, SiteHeader } from './SiteChrome';

interface FilmPageClientProps {
  initialMovie: Movie;
  initialCatalog: Movie[];
  initialLiveStats?: LiveStatsSnapshot;
  initialStatsMap?: Record<string, MovieEngagementStats>;
}

export function FilmPageClient({
  initialMovie,
  initialCatalog,
  initialLiveStats,
  initialStatsMap,
}: FilmPageClientProps) {
  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[var(--zf-bg)] text-[var(--zf-text)]">
        <SiteHeader activeNav="home" />
        <LiveStatsBar initialStats={initialLiveStats} />
        <main className="flex-1 w-full max-w-[1040px] mx-auto px-4 sm:px-6 pt-5 sm:pt-7">
          <MovieDetailView
            movie={initialMovie}
            allMovies={initialCatalog}
            statsMap={initialStatsMap}
          />
        </main>
        <SiteFooter />
        <BottomNav activeTab="none" />
      </div>
    </ErrorBoundary>
  );
}
