'use client';

import React from 'react';
import type { Movie } from '@/lib/movieTypes';
import { ErrorBoundary } from './ErrorBoundary';
import { MovieDetailView } from './MovieDetailView';
import { BottomNav, SiteFooter, SiteHeader } from './SiteChrome';

interface FilmPageClientProps {
  initialMovie: Movie;
  initialCatalog: Movie[];
}

export function FilmPageClient({ initialMovie, initialCatalog }: FilmPageClientProps) {
  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[var(--zf-bg)] text-[var(--zf-text)]">
        <SiteHeader activeNav="home" />
        <main className="flex-1 w-full max-w-[1040px] mx-auto px-4 sm:px-6 pt-5 sm:pt-7">
          <MovieDetailView movie={initialMovie} allMovies={initialCatalog} />
        </main>
        <SiteFooter />
        <BottomNav activeTab="home" />
      </div>
    </ErrorBoundary>
  );
}
