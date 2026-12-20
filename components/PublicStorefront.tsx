'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Play,
  Search,
  SlidersHorizontal,
  Star,
  X,
  Youtube,
} from 'lucide-react';
import { MOVIE_GENRES, type Movie } from '@/lib/movieTypes';

function normalizeGenreText(value: string): string {
  return value
    .replace(/[ăâĂÂ]/g, 'a')
    .replace(/[îÎ]/g, 'i')
    .replace(/[șşȘŞ]/g, 's')
    .replace(/[țţȚŢ]/g, 't')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function extractCanonicalGenres(
  rawGenres: string[],
  allowedMatchers: Array<{ genre: string; norm: string }>
): string[] {
  const matched = new Set<string>();
  for (const raw of rawGenres) {
    const norm = normalizeGenreText(raw);
    if (!norm) continue;
    for (const item of allowedMatchers) {
      if (
        norm === item.norm ||
        norm.split(/[\s,/|·•-]+/).includes(item.norm)
      ) {
        matched.add(item.genre);
      }
    }
  }
  return Array.from(matched);
}
import { fetchPublishedMovies, isSafeExternalUrl } from '@/lib/publicMovieService';
import { ErrorBoundary } from './ErrorBoundary';
import { MovieDetailView } from './MovieDetailView';
import { PosterThumbnail } from './PosterThumbnail';

type SortMode = 'recent' | 'year' | 'rating' | 'title';

function PublicStorefrontInner() {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Navigation & filter state
  const [selectedMovie, setSelectedMovie] = useState<Movie | null>(null);
  const [initialDetailTab, setInitialDetailTab] = useState<'watch' | 'trailer'>('watch');
  const [activeCategory, setActiveCategory] = useState<string>('Toate');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortMode>('recent');

  const categoriesSectionRef = useRef<HTMLElement | null>(null);

  const loadPublished = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchPublishedMovies();
      setMovies(list);
    } catch {
      setError('Nu s-au putut încărca filmele momentan. Încearcă să reîncarci pagina.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchPublishedMovies()
      .then((list) => {
        if (active) setMovies(list);
      })
      .catch(() => {
        if (active) {
          setError('Nu s-au putut încărca filmele momentan. Încearcă să reîncarci pagina.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    fetch('/api/categories', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { custom?: string[] } | null) => {
        if (active && Array.isArray(data?.custom)) {
          setCustomCategories(data.custom);
        }
      })
      .catch(() => {
        // Fallback to built-in MOVIE_GENRES
      });

    return () => {
      active = false;
    };
  }, []);

  const allowedGenreMatchers = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ genre: string; norm: string }> = [];
    for (const g of [...MOVIE_GENRES, ...customCategories]) {
      const norm = normalizeGenreText(g);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        list.push({ genre: g, norm });
      }
    }
    return list;
  }, [customCategories]);

  // Build category list strictly from populated allowed genres (standard + admin custom categories)
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const movie of movies) {
      for (const genre of extractCanonicalGenres(movie.genres, allowedGenreMatchers)) {
        counts.set(genre, (counts.get(genre) || 0) + 1);
      }
    }

    const populated = Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ro'));

    return [{ name: 'Toate', count: movies.length }, ...populated];
  }, [allowedGenreMatchers, movies]);

  // Rotating spotlight bar state
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);

  const featuredMovies = useMemo(() => {
    if (movies.length === 0) return [];
    const withPoster = movies.filter((m) => Boolean(m.posterUrl.trim()));
    const pool = withPoster.length > 0 ? withPoster : movies;
    return pool.slice(0, 10);
  }, [movies]);

  const activeHeroIndex =
    featuredMovies.length > 0 ? heroIndex % featuredMovies.length : 0;
  const featuredMovie = featuredMovies[activeHeroIndex] ?? null;

  useEffect(() => {
    if (featuredMovies.length <= 1 || heroPaused || selectedMovie) return;
    const timer = setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % featuredMovies.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [featuredMovies.length, heroPaused, selectedMovie]);

  const goToPrevHero = () => {
    if (featuredMovies.length <= 1) return;
    setHeroIndex((prev) => (prev - 1 + featuredMovies.length) % featuredMovies.length);
  };

  const goToNextHero = () => {
    if (featuredMovies.length <= 1) return;
    setHeroIndex((prev) => (prev + 1) % featuredMovies.length);
  };

  const filteredMovies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = movies.filter((movie) => {
      if (
        activeCategory !== 'Toate' &&
        !extractCanonicalGenres(movie.genres, allowedGenreMatchers).includes(activeCategory)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        movie.title.toLowerCase().includes(q) ||
        movie.cast.toLowerCase().includes(q) ||
        movie.genres.some((g) => g.toLowerCase().includes(q)) ||
        String(movie.year).includes(q)
      );
    });

    const sorted = [...list];
    if (sortBy === 'year') {
      sorted.sort((a, b) => b.year - a.year || b.rating - a.rating);
    } else if (sortBy === 'rating') {
      sorted.sort((a, b) => b.rating - a.rating || b.year - a.year);
    } else if (sortBy === 'title') {
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'ro'));
    }
    return sorted;
  }, [movies, activeCategory, allowedGenreMatchers, searchQuery, sortBy]);

  const openMovie = (movie: Movie, tab: 'watch' | 'trailer' = 'watch') => {
    setInitialDetailTab(tab);
    setSelectedMovie(movie);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToCategories = () => {
    setSelectedMovie(null);
    setTimeout(() => {
      categoriesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const resetHome = () => {
    setSelectedMovie(null);
    setActiveCategory('Toate');
    setSearchQuery('');
    setSortBy('recent');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const hasFilters = activeCategory !== 'Toate' || Boolean(searchQuery.trim());

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-zinc-100 flex flex-col">
      {/* Strict 3-zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-16 bg-[#0A0B0E]/90 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-[1360px] mx-auto h-full px-4 sm:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={resetHome}
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Film className="w-5 h-5 text-rose-500 shrink-0" />
            ZonaFilme
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Navigare principală"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-400"
          >
            <button
              type="button"
              onClick={resetHome}
              className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Acasă
            </button>
            <button
              type="button"
              onClick={scrollToCategories}
              className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Categorii
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedMovie(null);
                setSortBy('rating');
                scrollToCategories();
              }}
              className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Top Rating
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedMovie(null);
                setSortBy('year');
                scrollToCategories();
              }}
              className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Noutăți
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <Link
              href="/admin"
              className="inline-flex items-center px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#171A21] hover:bg-[#20242E] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Panou Admin
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-8 py-6 sm:py-8">
        {selectedMovie ? (
          <MovieDetailView
            key={`${selectedMovie.id}-${initialDetailTab}`}
            movie={selectedMovie}
            allMovies={movies}
            initialTab={initialDetailTab}
            onBack={() => setSelectedMovie(null)}
            onSelectMovie={(m) => openMovie(m, 'watch')}
            onSelectGenre={(genre) => {
              setSelectedMovie(null);
              setActiveCategory(genre);
              setTimeout(() => {
                categoriesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 50);
            }}
          />
        ) : (
          <div className="space-y-12 pb-16">
            {/* Compact Auto-Circulating Movie Spotlight Bar */}
            {loading ? (
              <section className="rounded-xl bg-[#111318] border border-white/[0.08] px-5 py-4 min-h-[156px] flex items-center gap-5 animate-pulse">
                <div className="w-20 h-[120px] rounded-lg bg-white/[0.06] shrink-0" />
                <div className="space-y-2.5 flex-1 max-w-lg">
                  <div className="h-3 w-24 rounded bg-white/[0.05]" />
                  <div className="h-6 w-2/3 rounded bg-white/[0.08]" />
                  <div className="h-3.5 w-full rounded bg-white/[0.05]" />
                </div>
              </section>
            ) : featuredMovie ? (
              <section
                aria-label="Filme recomandate"
                onMouseEnter={() => setHeroPaused(true)}
                onMouseLeave={() => setHeroPaused(false)}
                onFocusCapture={() => setHeroPaused(true)}
                onBlurCapture={() => setHeroPaused(false)}
                className="relative rounded-xl bg-[#111318] border border-white/[0.08] overflow-hidden"
              >
                {/* Soft atmospheric backdrop derived from active poster */}
                {featuredMovie.posterUrl && (
                  <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={featuredMovie.posterUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-20 blur-2xl scale-110 transition-opacity duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#0A0B0E]/95 via-[#0A0B0E]/85 to-[#0A0B0E]/65" />
                  </div>
                )}

                <div className="relative z-10 px-4 sm:px-6 py-4">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={featuredMovie.id}
                      initial={{ opacity: 0, x: 14 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -14 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5"
                    >
                      {/* Compact poster */}
                      <button
                        type="button"
                        onClick={() => openMovie(featuredMovie, 'watch')}
                        className="hidden sm:block w-[82px] shrink-0 rounded-lg overflow-hidden shadow-lg transition-transform duration-200 hover:scale-[1.03] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/70"
                      >
                        <PosterThumbnail
                          src={featuredMovie.posterUrl}
                          alt={featuredMovie.title}
                          size="lg"
                        />
                      </button>

                      {/* Title, metadata & short synopsis */}
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-medium text-rose-400 whitespace-nowrap">
                            Recomandare
                          </span>
                          {featuredMovies.length > 1 && (
                            <>
                              <span aria-hidden="true" className="text-zinc-600">
                                ·
                              </span>
                              <span className="font-mono tabular-nums text-zinc-500">
                                {activeHeroIndex + 1} / {featuredMovies.length}
                              </span>
                            </>
                          )}
                        </div>

                        <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-50 truncate">
                          {featuredMovie.title}
                        </h1>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
                          <span className="font-mono tabular-nums text-zinc-200">
                            {featuredMovie.year}
                          </span>
                          {featuredMovie.duration > 0 && (
                            <>
                              <span aria-hidden="true" className="text-zinc-600">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <Clock className="w-3 h-3 text-zinc-500" />
                                {featuredMovie.duration} min
                              </span>
                            </>
                          )}
                          {featuredMovie.rating > 0 && (
                            <>
                              <span aria-hidden="true" className="text-zinc-600">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-amber-400 font-medium">
                                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                {featuredMovie.rating.toFixed(1)}
                              </span>
                            </>
                          )}
                          {featuredMovie.genres.length > 0 && (
                            <>
                              <span aria-hidden="true" className="text-zinc-600">
                                ·
                              </span>
                              <span className="truncate max-w-[260px]">
                                {featuredMovie.genres.slice(0, 3).join(', ')}
                              </span>
                            </>
                          )}
                        </div>

                        {featuredMovie.description && (
                          <p className="text-xs sm:text-sm text-zinc-400 leading-snug line-clamp-1 sm:line-clamp-2 max-w-2xl">
                            {featuredMovie.description}
                          </p>
                        )}
                      </div>

                      {/* Compact actions & carousel arrows */}
                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openMovie(featuredMovie, 'watch')}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 active:bg-rose-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            Vizionează
                          </button>

                          {isSafeExternalUrl(featuredMovie.trailerUrl) && (
                            <button
                              type="button"
                              onClick={() => openMovie(featuredMovie, 'trailer')}
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-zinc-200 bg-[#171A21]/90 hover:bg-[#20242E] border border-white/[0.1] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Youtube className="w-3.5 h-3.5 text-rose-400" />
                              Trailer
                            </button>
                          )}
                        </div>

                        {featuredMovies.length > 1 && (
                          <div className="flex items-center gap-1 pl-1 border-l border-white/[0.08]">
                            <button
                              type="button"
                              onClick={goToPrevHero}
                              aria-label="Filmul anterior"
                              className="p-1.5 text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] rounded-md transition-colors cursor-pointer"
                            >
                              <ChevronLeft className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={goToNextHero}
                              aria-label="Filmul următor"
                              className="p-1.5 text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] rounded-md transition-colors cursor-pointer"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  </AnimatePresence>

                  {/* Circulating slide progress indicators */}
                  {featuredMovies.length > 1 && (
                    <div
                      role="tablist"
                      aria-label="Selectează film recomandat"
                      className="mt-3.5 flex items-center gap-1.5"
                    >
                      {featuredMovies.map((item, idx) => {
                        const isCurrent = idx === activeHeroIndex;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={isCurrent}
                            aria-label={`Arată ${item.title}`}
                            onClick={() => setHeroIndex(idx)}
                            className={`h-1 rounded-full transition-all cursor-pointer ${
                              isCurrent
                                ? 'w-7 bg-rose-500'
                                : 'w-2.5 bg-white/[0.16] hover:bg-white/[0.32]'
                            }`}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            ) : (
              /* Compact empty banner when no movies are published yet */
              <section className="rounded-xl bg-[#111318] border border-white/[0.08] px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <h1 className="font-display text-xl font-bold tracking-tight text-zinc-100">
                    Filmele tale preferate, organizate pe categorii
                  </h1>
                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                    Publică filme din panoul de administrare — ele vor circula automat în această
                    bară și vor apărea în categoriile de mai jos.
                  </p>
                </div>
                <Link
                  href="/admin"
                  className="inline-flex items-center justify-center px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Deschide Panoul Admin
                </Link>
              </section>
            )}

            {/* Categories + Search + Sort Section */}
            <section
              ref={categoriesSectionRef}
              aria-label="Categorii și catalog filme"
              className="space-y-6 scroll-mt-20"
            >
              {/* Search & sort header */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
                <div>
                  <h2 className="font-display text-xl font-semibold text-zinc-100">
                    {activeCategory === 'Toate' ? 'Toate filmele' : `Categoria: ${activeCategory}`}
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500 font-mono tabular-nums">
                    {loading
                      ? 'Se încarcă catalogul...'
                      : `${filteredMovies.length} ${filteredMovies.length === 1 ? 'film' : 'filme'}`}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <div className="relative sm:w-72">
                    <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Caută titlu, actor, an..."
                      aria-label="Caută filme"
                      className="w-full h-10 pl-10 pr-9 bg-[#111318] border border-white/[0.08] rounded-lg text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 transition-colors"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Șterge căutarea"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="relative inline-flex items-center">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-500 absolute left-3 pointer-events-none" />
                    <select
                      aria-label="Sortează filmele"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortMode)}
                      className="h-10 pl-8 pr-8 bg-[#111318] border border-white/[0.08] rounded-lg text-xs font-medium text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 cursor-pointer"
                    >
                      <option value="recent">Adăugate recent</option>
                      <option value="year">Cele mai noi (An)</option>
                      <option value="rating">Top rating</option>
                      <option value="title">Alfabetic (A–Z)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Interactive Categories Filter Strip */}
              <div
                role="tablist"
                aria-label="Categorii filme"
                className="flex flex-wrap items-center gap-2"
              >
                {categories.map((cat) => {
                  const isActive = activeCategory === cat.name;
                  return (
                    <button
                      key={cat.name}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveCategory(cat.name)}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-rose-600 border-rose-500 text-white'
                          : 'bg-[#111318] border-white/[0.08] text-zinc-300 hover:text-zinc-100 hover:border-white/[0.18]'
                      }`}
                    >
                      <span>{cat.name}</span>
                      {cat.count > 0 && (
                        <span
                          className={`font-mono tabular-nums text-[11px] ${
                            isActive ? 'text-rose-100' : 'text-zinc-500'
                          }`}
                        >
                          {cat.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Error banner */}
              {error && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-5 flex items-center justify-between gap-4">
                  <p className="text-sm text-rose-200">{error}</p>
                  <button
                    type="button"
                    onClick={loadPublished}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-500 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Reîncearcă
                  </button>
                </div>
              )}

              {/* Movie Poster Grid */}
              {loading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <div key={i} className="space-y-2.5 animate-pulse">
                      <div className="w-full aspect-[2/3] rounded-lg bg-white/[0.05]" />
                      <div className="h-4 w-3/4 rounded bg-white/[0.06]" />
                      <div className="h-3 w-1/2 rounded bg-white/[0.04]" />
                    </div>
                  ))}
                </div>
              ) : filteredMovies.length === 0 ? (
                <div className="rounded-xl bg-[#111318] border border-white/[0.08] px-6 py-16 text-center space-y-4">
                  <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#171A21] border border-white/[0.08] text-zinc-500">
                    <Film className="w-5 h-5" />
                  </div>
                  <div className="max-w-md mx-auto space-y-1">
                    <h3 className="font-display text-base font-semibold text-zinc-100">
                      {hasFilters
                        ? 'Niciun film găsit în această selecție'
                        : 'Nu există încă filme publicate'}
                    </h3>
                    <p className="text-sm text-zinc-400">
                      {hasFilters
                        ? 'Încearcă o altă categorie sau șterge termenul de căutare.'
                        : 'Publică filme din panoul Admin cu status „Publicat” pentru a le afișa vizitatorilor.'}
                    </p>
                  </div>
                  {hasFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCategory('Toate');
                        setSearchQuery('');
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-zinc-200 bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Vezi toate filmele
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-5 gap-y-7">
                  {filteredMovies.map((movie) => (
                    <article key={movie.id} className="group flex flex-col">
                      <button
                        type="button"
                        onClick={() => openMovie(movie, 'watch')}
                        className="text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/70 rounded-lg cursor-pointer"
                      >
                        <div className="relative rounded-lg overflow-hidden">
                          <div className="transition-transform duration-200 group-hover:scale-[1.03]">
                            <PosterThumbnail src={movie.posterUrl} alt={movie.title} size="lg" />
                          </div>

                          {/* Subtle hover play overlay & measured contrast scrim */}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent opacity-80 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-2.5">
                            <div className="flex justify-end">
                              {movie.rating > 0 && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/70 text-[11px] font-mono tabular-nums font-medium text-amber-400">
                                  <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                                  {movie.rating.toFixed(1)}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                              <span className="w-10 h-10 rounded-full bg-rose-600/95 text-white flex items-center justify-center shadow-lg">
                                <Play className="w-4 h-4 fill-current ml-0.5" />
                              </span>
                            </div>

                            <div className="h-2" />
                          </div>
                        </div>

                        <h3 className="mt-2.5 text-sm font-medium text-zinc-100 group-hover:text-rose-400 transition-colors line-clamp-1">
                          {movie.title}
                        </h3>

                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500 truncate">
                          <span className="font-mono tabular-nums shrink-0">{movie.year}</span>
                          {movie.genres.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{movie.genres.slice(0, 2).join(', ')}</span>
                            </>
                          )}
                        </div>
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Footer with Bidirectional Entity Graph (rel="me") & AI Indexing Links */}
      <footer className="border-t border-white/[0.08] py-6">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1.5">
            <p>© {new Date().getFullYear()} ZonaFilme. Licență MIT.</p>
            <a href="/llms.txt" className="text-zinc-400 hover:text-zinc-200 transition-colors">
              llms.txt
            </a>
            <a href="/rss.xml" className="text-zinc-400 hover:text-zinc-200 transition-colors">
              RSS
            </a>
            <a href="/sitemap.xml" className="text-zinc-400 hover:text-zinc-200 transition-colors">
              Sitemap
            </a>
          </div>
          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-x-4 gap-y-1.5">
            <a
              href="https://github.com/blgtsc1/zonafilme"
              target="_blank"
              rel="me noopener noreferrer"
              className="text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              GitHub
            </a>
            <a
              href="https://huggingface.co/zonafilme"
              target="_blank"
              rel="me noopener noreferrer"
              className="text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              Hugging Face
            </a>
            <a
              href="https://huggingface.co/spaces/zonafilme/zonafilme"
              target="_blank"
              rel="me noopener noreferrer"
              className="text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              HF Space
            </a>
            <a
              href="https://deepwiki.com/blgtsc1/zonafilme"
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              DeepWiki
            </a>
            <Link
              href="/admin"
              className="text-zinc-400 hover:text-zinc-200 transition-colors whitespace-nowrap"
            >
              Administrare catalog
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function PublicStorefront() {
  return (
    <ErrorBoundary>
      <PublicStorefrontInner />
    </ErrorBoundary>
  );
}
