'use client';

import React, { useEffect, useState } from 'react';
import type { Movie } from '@/lib/movieTypes';
import { fetchPublishedMovies } from '@/lib/publicMovieService';
import { ErrorBoundary } from './ErrorBoundary';
import { MovieDetailView } from './MovieDetailView';
import { BottomNav, SiteFooter, SiteHeader } from './SiteChrome';

interface FilmPageClientProps {
  initialMovie: Movie;
  initialCatalog: Movie[];
}

export function FilmPageClient({ initialMovie, initialCatalog }: FilmPageClientProps) {
  const [movie, setMovie] = useState<Movie>(initialMovie);
  const [catalog, setCatalog] = useState<Movie[]>(initialCatalog);

  // Hydrate fresh catalog client-side if server watchUrl was cached or stale
  useEffect(() => {
    let active = true;
    fetchPublishedMovies()
      .then((list) => {
        if (!active || list.length === 0) return;
        setCatalog(list);
        const fresh = list.find(
          (m) => m.slug.toLowerCase() === initialMovie.slug.toLowerCase()
        );
        if (fresh) setMovie(fresh);
      })
      .catch(() => {
        // Keep server-rendered movie data
      });
    return () => {
      active = false;
    };
  }, [initialMovie.slug]);

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[var(--zf-bg)] text-[var(--zf-text)]">
        <SiteHeader activeNav="home" />
        <main className="flex-1 w-full max-w-[1040px] mx-auto px-4 sm:px-6 pt-5 sm:pt-7">
          <MovieDetailView movie={movie} allMovies={catalog} />
        </main>
        <SiteFooter />
        <BottomNav activeTab="home" />
      </div>
    </ErrorBoundary>
  );
}
