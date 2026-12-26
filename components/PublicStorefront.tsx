'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Film,
  Heart,
  History,
  MessageSquarePlus,
  Search,
  Star,
} from 'lucide-react';
import type { MovieEngagementStats } from '@/lib/communityTypes';
import { MOVIE_GENRES, type Movie } from '@/lib/movieTypes';

import { getFavoriteSlugs, getWatchHistory } from '@/lib/userLibrary';
import { ErrorBoundary } from './ErrorBoundary';
import type { LiveStatsSnapshot } from '@/lib/liveStatsTypes';
import { LiveStatsBar } from './LiveStatsBar';
import { PosterThumbnail } from './PosterThumbnail';
import { BottomNav, type BottomNavTab, SiteFooter, SiteHeader } from './SiteChrome';

type SortMode = 'newest' | 'rating' | 'views' | 'likes' | 'title';
type ViewMode = 'all' | 'favorites' | 'history';

const MOVIES_PER_PAGE = 24;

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
      if (norm === item.norm || norm.split(/[\s,/|·•-]+/).includes(item.norm)) {
        matched.add(item.genre);
      }
    }
  }
  return Array.from(matched);
}

interface PublicStorefrontProps {
  initialMovies?: Movie[];
  initialLiveStats?: LiveStatsSnapshot;
}

function PublicStorefrontInner({ initialMovies, initialLiveStats }: PublicStorefrontProps) {
  const hasInitialMovies = Array.isArray(initialMovies) && initialMovies.length > 0;
  const [movies, setMovies] = useState<Movie[]>(initialMovies ?? []);
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [statsMap, setStatsMap] = useState<Record<string, MovieEngagementStats>>({});
  const [loading, setLoading] = useState(!hasInitialMovies);
  const [error, setError] = useState<string | null>(null);

  // Active applied filters
  const [viewMode, setViewMode] = useState<ViewMode>('all');
  const [activeGenre, setActiveGenre] = useState<string>('Toate');
  const [activeYear, setActiveYear] = useState<string>('all');
  const [activeMinRating, setActiveMinRating] = useState<string>('0');
  const [activeSort, setActiveSort] = useState<SortMode>('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  // Draft controls in "Filtre filme" card (SiteFilme Aplică / Resetează UX)
  const [draftGenre, setDraftGenre] = useState<string>('Toate');
  const [draftYear, setDraftYear] = useState<string>('all');
  const [draftMinRating, setDraftMinRating] = useState<string>('0');
  const [draftSort, setDraftSort] = useState<SortMode>('newest');

  // Local visitor lists
  const [favoriteSlugs, setFavoriteSlugs] = useState<string[]>([]);
  const [historySlugs, setHistorySlugs] = useState<string[]>([]);

  const catalogRef = useRef<HTMLElement | null>(null);
  const topSectionRef = useRef<HTMLElement | null>(null);
  const genresSectionRef = useRef<HTMLElement | null>(null);

  // Sync URL query params + localStorage lists on mount
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setFavoriteSlugs(getFavoriteSlugs());
      setHistorySlugs(getWatchHistory().map((h) => h.slug));

      const params = new URLSearchParams(window.location.search);
      const qParam = params.get('q') || '';
      const genParam = params.get('gen') || '';
      const viewParam = params.get('view') || '';

      if (qParam) setSearchQuery(qParam);
      if (genParam) {
        setActiveGenre(genParam);
        setDraftGenre(genParam);
      }
      if (viewParam === 'favorites') setViewMode('favorites');
      else if (viewParam === 'history') setViewMode('history');
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { fetchPublishedMovies } = await import('@/lib/publicMovieService');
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

    if (!hasInitialMovies) {
      import('@/lib/publicMovieService')
        .then(({ fetchPublishedMovies }) => fetchPublishedMovies())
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
    }

    fetch('/api/categories', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { custom?: string[] } | null) => {
        if (active && Array.isArray(data?.custom)) {
          setCustomCategories(data.custom);
        }
      })
      .catch(() => undefined);

    fetch('/api/movies/stats', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { stats?: Record<string, MovieEngagementStats> } | null) => {
        if (active && data?.stats) {
          setStatsMap(data.stats);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [hasInitialMovies]);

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

  const populatedGenres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const movie of movies) {
      for (const genre of extractCanonicalGenres(movie.genres, allowedGenreMatchers)) {
        counts.set(genre, (counts.get(genre) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ro'));
  }, [allowedGenreMatchers, movies]);

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    for (const m of movies) {
      if (m.year >= 1900 && m.year <= 2100) years.add(m.year);
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [movies]);

  const filteredMovies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const minRating = Number(activeMinRating) || 0;
    const favSet = new Set(favoriteSlugs);
    const historyIndex = new Map<string, number>();
    historySlugs.forEach((slug, idx) => historyIndex.set(slug, idx));

    const list = movies.filter((movie) => {
      const slugKey = movie.slug.toLowerCase();
      if (viewMode === 'favorites' && !favSet.has(slugKey)) return false;
      if (viewMode === 'history' && !historyIndex.has(slugKey)) return false;

      if (activeGenre !== 'Toate') {
        const movieGenres = extractCanonicalGenres(movie.genres, allowedGenreMatchers);
        const targetNorm = normalizeGenreText(activeGenre);
        if (!movieGenres.some((g) => normalizeGenreText(g) === targetNorm)) {
          return false;
        }
      }

      if (activeYear !== 'all' && String(movie.year) !== activeYear) {
        return false;
      }

      if (minRating > 0 && movie.rating < minRating) {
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
    if (viewMode === 'history' && activeSort === 'newest') {
      sorted.sort(
        (a, b) =>
          (historyIndex.get(a.slug.toLowerCase()) ?? 999) -
          (historyIndex.get(b.slug.toLowerCase()) ?? 999)
      );
      return sorted;
    }

    if (activeSort === 'rating') {
      sorted.sort((a, b) => b.rating - a.rating || b.year - a.year);
    } else if (activeSort === 'views') {
      sorted.sort(
        (a, b) =>
          (statsMap[b.slug.toLowerCase()]?.views || 0) -
            (statsMap[a.slug.toLowerCase()]?.views || 0) || b.rating - a.rating
      );
    } else if (activeSort === 'likes') {
      sorted.sort(
        (a, b) =>
          (statsMap[b.slug.toLowerCase()]?.likes || 0) -
            (statsMap[a.slug.toLowerCase()]?.likes || 0) || b.rating - a.rating
      );
    } else if (activeSort === 'title') {
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'ro'));
    }
    return sorted;
  }, [
    movies,
    searchQuery,
    activeMinRating,
    favoriteSlugs,
    historySlugs,
    viewMode,
    activeGenre,
    allowedGenreMatchers,
    activeYear,
    activeSort,
    statsMap,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredMovies.length / MOVIES_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedMovies = useMemo(() => {
    const start = (safePage - 1) * MOVIES_PER_PAGE;
    return filteredMovies.slice(start, start + MOVIES_PER_PAGE);
  }, [filteredMovies, safePage]);

  const mostViewedTop = useMemo(() => {
    return [...movies]
      .sort(
        (a, b) =>
          (statsMap[b.slug.toLowerCase()]?.views || 0) -
            (statsMap[a.slug.toLowerCase()]?.views || 0) ||
          b.rating - a.rating ||
          b.year - a.year
      )
      .slice(0, 5);
  }, [movies, statsMap]);

  const mostLikedTop = useMemo(() => {
    return [...movies]
      .sort(
        (a, b) =>
          (statsMap[b.slug.toLowerCase()]?.likes || 0) -
            (statsMap[a.slug.toLowerCase()]?.likes || 0) ||
          b.rating - a.rating ||
          b.year - a.year
      )
      .slice(0, 5);
  }, [movies, statsMap]);

  const applyFilterCard = (e: React.FormEvent) => {
    e.preventDefault();
    setViewMode('all');
    setActiveGenre(draftGenre);
    setActiveYear(draftYear);
    setActiveMinRating(draftMinRating);
    setActiveSort(draftSort);
    setCurrentPage(1);
  };

  const resetAllFilters = () => {
    setViewMode('all');
    setActiveGenre('Toate');
    setActiveYear('all');
    setActiveMinRating('0');
    setActiveSort('newest');
    setDraftGenre('Toate');
    setDraftYear('all');
    setDraftMinRating('0');
    setDraftSort('newest');
    setSearchQuery('');
    setCurrentPage(1);
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState(null, '', '/');
    }
  };

  const selectGenreQuick = (genre: string) => {
    setViewMode('all');
    setActiveGenre(genre);
    setDraftGenre(genre);
    setCurrentPage(1);
    catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleBottomTab = (tab: 'home' | 'genres' | 'top' | 'favorites' | 'history') => {
    if (tab === 'home') {
      resetAllFilters();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (tab === 'genres') {
      genresSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (tab === 'top') {
      topSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (tab === 'favorites') {
      setFavoriteSlugs(getFavoriteSlugs());
      setViewMode('favorites');
      setCurrentPage(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (tab === 'history') {
      setHistorySlugs(getWatchHistory().map((h) => h.slug));
      setViewMode('history');
      setCurrentPage(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const activeNavTab: BottomNavTab =
    viewMode === 'favorites' ? 'favorites' : viewMode === 'history' ? 'history' : 'home';

  const hasActiveFilters =
    viewMode !== 'all' ||
    activeGenre !== 'Toate' ||
    activeYear !== 'all' ||
    activeMinRating !== '0' ||
    Boolean(searchQuery.trim());

  const pageHeading =
    viewMode === 'favorites'
      ? { eyebrow: 'COLECȚIA TA', title: 'Filme salvate la Favorite' }
      : viewMode === 'history'
        ? { eyebrow: 'VIZIONATE RECENT', title: 'Istoric vizionări' }
        : activeGenre !== 'Toate'
          ? { eyebrow: 'CATEGORIE', title: `Filme ${activeGenre} subtitrate în română` }
          : { eyebrow: 'FILME NOI', title: 'Filme online subtitrate în română' };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--zf-bg)] text-[var(--zf-text)]">
      <SiteHeader
        searchQuery={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          setCurrentPage(1);
        }}
        onResetHome={resetAllFilters}
        activeNav={activeNavTab}
      />

      {/* Live Stats & Active Watching Bar (placed between Header and Genre Strip) */}
      <LiveStatsBar initialStats={initialLiveStats} />

      {/* Top Horizontal Genre Pill Strip (SiteFilme style) */}
      {populatedGenres.length > 0 && (
        <div className="border-b border-[var(--zf-border)] bg-[var(--zf-bg)]">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-3">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => selectGenreQuick('Toate')}
                className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'all' && activeGenre === 'Toate'
                    ? 'bg-[#f5b800] text-[#111318] border-[#f5b800]'
                    : 'bg-[var(--zf-surface)] text-[var(--zf-text-soft)] border-[var(--zf-border)] hover:border-[#f5b800]/60'
                }`}
              >
                Toate
              </button>
              {populatedGenres.map((genre) => {
                const isSelected =
                  viewMode === 'all' &&
                  normalizeGenreText(activeGenre) === normalizeGenreText(genre.name);
                return (
                  <button
                    key={genre.name}
                    type="button"
                    onClick={() => selectGenreQuick(genre.name)}
                    className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-[#f5b800] text-[#111318] border-[#f5b800] font-semibold'
                        : 'bg-[var(--zf-surface)] text-[var(--zf-text-soft)] border-[var(--zf-border)] hover:border-[#f5b800]/60'
                    }`}
                  >
                    {genre.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-10">
        {/* Compact Heading Banner + Filtre Filme Card */}
        <section ref={catalogRef} className="space-y-5 scroll-mt-20">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <p className="text-[11px] sm:text-xs font-extrabold tracking-widest uppercase text-[#f5b800]">
                {pageHeading.eyebrow}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--zf-text)]">
                {pageHeading.title}
              </h1>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs sm:text-sm font-mono tabular-nums text-[var(--zf-muted)]">
                {loading
                  ? 'Se încarcă...'
                  : `${filteredMovies.length} ${filteredMovies.length === 1 ? 'film' : 'filme'}`}
              </span>

              <Link
                href="/cere-film"
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--zf-surface)] border border-[#f5b800]/40 text-xs font-bold text-[#f5b800] hover:bg-[#f5b800] hover:text-[#111318] transition-colors"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                Cere un film
              </Link>
            </div>
          </div>

          {/* 2x2 Filtre filme Card (exact SiteFilme layout) */}
          {viewMode === 'all' && (
            <form
              onSubmit={applyFilterCard}
              className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] p-4 sm:p-5 space-y-4"
            >
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--zf-muted)]">Gen</span>
                  <select
                    value={draftGenre}
                    onChange={(e) => setDraftGenre(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm font-medium text-[var(--zf-text)] focus:outline-none focus:border-[#f5b800] cursor-pointer"
                  >
                    <option value="Toate">Toate genurile</option>
                    {populatedGenres.map((g) => (
                      <option key={g.name} value={g.name}>
                        {g.name} ({g.count})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--zf-muted)]">An</span>
                  <select
                    value={draftYear}
                    onChange={(e) => setDraftYear(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm font-medium text-[var(--zf-text)] focus:outline-none focus:border-[#f5b800] cursor-pointer"
                  >
                    <option value="all">Toți anii</option>
                    {availableYears.map((y) => (
                      <option key={y} value={String(y)}>
                        {y}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--zf-muted)]">IMDb minim</span>
                  <select
                    value={draftMinRating}
                    onChange={(e) => setDraftMinRating(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm font-medium text-[var(--zf-text)] focus:outline-none focus:border-[#f5b800] cursor-pointer"
                  >
                    <option value="0">Orice notă</option>
                    <option value="6">IMDb 6+</option>
                    <option value="7">IMDb 7+</option>
                    <option value="8">IMDb 8+</option>
                    <option value="9">IMDb 9+</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--zf-muted)]">Ordonează</span>
                  <select
                    value={draftSort}
                    onChange={(e) => setDraftSort(e.target.value as SortMode)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm font-medium text-[var(--zf-text)] focus:outline-none focus:border-[#f5b800] cursor-pointer"
                  >
                    <option value="newest">Cele mai noi</option>
                    <option value="rating">IMDb descrescător</option>
                    <option value="views">Cele mai vizionate</option>
                    <option value="likes">Cele mai apreciate</option>
                    <option value="title">Titlu A–Z</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="submit"
                  className="h-11 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-sm font-extrabold transition-colors cursor-pointer"
                >
                  Aplică
                </button>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="h-11 rounded-xl bg-[var(--zf-surface-2)] hover:bg-[var(--zf-surface-hover)] border border-[var(--zf-border)] text-sm font-bold text-[var(--zf-text)] transition-colors cursor-pointer"
                >
                  Resetează
                </button>
              </div>
            </form>
          )}

          {/* Active search pill indicator */}
          {searchQuery.trim() && (
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[var(--zf-surface)] border border-[var(--zf-border)] text-xs sm:text-sm">
              <span className="inline-flex items-center gap-2 text-[var(--zf-muted)]">
                <Search className="w-4 h-4 text-[#f5b800]" />
                Rezultate pentru{' '}
                <strong className="text-[var(--zf-text)]">„{searchQuery.trim()}”</strong>
              </span>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs font-bold text-[#f5b800] hover:underline cursor-pointer"
              >
                Șterge căutarea
              </button>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 flex items-center justify-between gap-4">
              <p className="text-sm text-rose-300">{error}</p>
              <button
                type="button"
                onClick={loadCatalog}
                className="px-3.5 py-2 rounded-lg bg-[#f5b800] text-[#111318] text-xs font-bold cursor-pointer"
              >
                Reîncearcă
              </button>
            </div>
          )}

          {/* Movie Grid */}
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="space-y-2 animate-pulse">
                  <div className="w-full aspect-[2/3] rounded-xl bg-[var(--zf-surface-2)]" />
                  <div className="h-4 w-3/4 rounded bg-[var(--zf-surface-2)]" />
                  <div className="h-3 w-1/2 rounded bg-[var(--zf-surface)]" />
                </div>
              ))}
            </div>
          ) : paginatedMovies.length === 0 ? (
            <div className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] px-6 py-14 text-center space-y-4">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-[#f5b800]">
                {viewMode === 'favorites' ? (
                  <Heart className="w-5 h-5" />
                ) : viewMode === 'history' ? (
                  <History className="w-5 h-5" />
                ) : (
                  <Film className="w-5 h-5" />
                )}
              </div>
              <div className="max-w-md mx-auto space-y-1.5">
                <h2 className="font-display text-base sm:text-lg font-bold text-[var(--zf-text)]">
                  {viewMode === 'favorites'
                    ? 'Nu ai adăugat încă filme la Favorite'
                    : viewMode === 'history'
                      ? 'Nu ai vizionat încă niciun film'
                      : 'Nu am găsit niciun film în această selecție'}
                </h2>
                <p className="text-xs sm:text-sm text-[var(--zf-muted)]">
                  {viewMode === 'favorites'
                    ? 'Apasă butonul Favorite de pe pagina oricărui film pentru a-l păstra aici.'
                    : viewMode === 'history'
                      ? 'Filmele pe care le deschizi vor apărea automat în istoricul tău local.'
                      : 'Poți reseta filtrele sau ne poți cere filmul dorit și îl adăugăm pe site!'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="px-4 py-2 rounded-xl bg-[var(--zf-surface-2)] hover:bg-[var(--zf-surface-hover)] border border-[var(--zf-border)] text-xs sm:text-sm font-bold text-[var(--zf-text)] cursor-pointer"
                  >
                    Vezi toate filmele
                  </button>
                )}
                <Link
                  href={
                    searchQuery.trim()
                      ? `/cere-film?titlu=${encodeURIComponent(searchQuery.trim())}`
                      : '/cere-film'
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-xs sm:text-sm font-extrabold transition-colors"
                >
                  <MessageSquarePlus className="w-4 h-4" />
                  {searchQuery.trim()
                    ? `Cere filmul „${searchQuery.trim()}”`
                    : 'Cere un film'}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-4 gap-y-6 sm:gap-x-5 sm:gap-y-7">
                {paginatedMovies.map((movie) => {
                  const cleanGenres = extractCanonicalGenres(movie.genres, allowedGenreMatchers);
                  const subtitleGenres =
                    cleanGenres.length > 0 ? cleanGenres.slice(0, 2) : movie.genres.slice(0, 2);

                  return (
                    <article key={movie.id} className="group flex flex-col">
                      <Link
                        href={`/film/${encodeURIComponent(movie.slug)}`}
                        className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5b800] rounded-xl"
                      >
                        <div className="relative rounded-xl overflow-hidden bg-[var(--zf-surface-2)]">
                          <div className="transition-transform duration-200 group-hover:scale-[1.03]">
                            <PosterThumbnail src={movie.posterUrl} alt={movie.title} size="lg" />
                          </div>

                          {/* Top-left Gold IMDb Badge (SiteFilme style) */}
                          {movie.rating > 0 && (
                            <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/80 backdrop-blur-sm text-[#f5b800] text-[11px] font-extrabold font-mono tabular-nums">
                              ★ {movie.rating.toFixed(1)}
                            </span>
                          )}

                          {/* Top-right Quality Badge */}
                          <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-black/80 backdrop-blur-sm text-white text-[10px] font-bold tracking-tight">
                            1080p
                          </span>
                        </div>

                        <h2 className="mt-2 text-sm font-bold text-[var(--zf-text)] group-hover:text-[#f5b800] transition-colors line-clamp-1">
                          {movie.title}
                        </h2>

                        <p className="mt-0.5 text-xs text-[var(--zf-muted)] truncate">
                          {movie.year > 0 ? movie.year : ''}
                          {subtitleGenres.length > 0
                            ? `${movie.year > 0 ? ' · ' : ''}${subtitleGenres.join(' · ')}`
                            : ''}
                        </p>
                      </Link>
                    </article>
                  );
                })}
              </div>

              {/* Circular Gold Pagination (SiteFilme style) */}
              {totalPages > 1 && (
                <div
                  aria-label="Paginare catalog"
                  className="pt-4 flex items-center justify-center gap-2 flex-wrap"
                >
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => {
                      setCurrentPage((p) => Math.max(1, p - 1));
                      catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    aria-label="Pagina anterioară"
                    className="w-10 h-10 rounded-full bg-[var(--zf-surface)] border border-[var(--zf-border)] flex items-center justify-center text-[var(--zf-text)] hover:border-[#f5b800] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                    <button
                      key={page}
                      type="button"
                      onClick={() => {
                        setCurrentPage(page);
                        catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className={`w-10 h-10 rounded-full text-sm font-bold transition-colors cursor-pointer ${
                        page === safePage
                          ? 'bg-[#f5b800] text-[#111318]'
                          : 'bg-[var(--zf-surface)] border border-[var(--zf-border)] text-[var(--zf-text-soft)] hover:border-[#f5b800]'
                      }`}
                    >
                      {page}
                    </button>
                  ))}

                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => {
                      setCurrentPage((p) => Math.min(totalPages, p + 1));
                      catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    aria-label="Pagina următoare"
                    className="w-10 h-10 rounded-full bg-[var(--zf-surface)] border border-[var(--zf-border)] flex items-center justify-center text-[var(--zf-text)] hover:border-[#f5b800] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* Top Rankings: Cele mai vizionate + Cele mai apreciate */}
        {!loading && movies.length > 0 && (
          <section
            id="top"
            ref={topSectionRef}
            aria-label="Topuri filme"
            className="grid grid-cols-1 lg:grid-cols-2 gap-6 scroll-mt-20"
          >
            {/* Cele mai vizionate */}
            <div className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base sm:text-lg font-extrabold text-[var(--zf-text)]">
                  Cele mai vizionate
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('all');
                    setActiveSort('views');
                    setDraftSort('views');
                    setCurrentPage(1);
                    catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="text-xs font-bold text-[#f5b800] hover:underline cursor-pointer"
                >
                  Vezi tot
                </button>
              </div>

              <ol className="divide-y divide-[var(--zf-border)]">
                {mostViewedTop.map((movie, idx) => {
                  const views = statsMap[movie.slug.toLowerCase()]?.views || 0;
                  return (
                    <li key={movie.id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link
                        href={`/film/${encodeURIComponent(movie.slug)}`}
                        className="group flex items-center gap-3.5"
                      >
                        <span className="w-6 text-center font-display text-lg font-extrabold text-[#f5b800] shrink-0">
                          {idx + 1}
                        </span>
                        <div className="w-11 shrink-0">
                          <PosterThumbnail src={movie.posterUrl} alt={movie.title} size="sm" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-[var(--zf-text)] group-hover:text-[#f5b800] transition-colors truncate">
                            {movie.title}
                          </p>
                          <p className="text-xs text-[var(--zf-muted)] truncate">
                            {movie.year}
                            {movie.genres.length > 0 ? ` · ${movie.genres[0]}` : ''}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-[var(--zf-muted)] shrink-0">
                          <Eye className="w-3.5 h-3.5 text-[#f5b800]" />
                          {views.toLocaleString('ro-RO')} viz.
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* Cele mai apreciate */}
            <div className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base sm:text-lg font-extrabold text-[var(--zf-text)]">
                  Cele mai apreciate
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('all');
                    setActiveSort('likes');
                    setDraftSort('likes');
                    setCurrentPage(1);
                    catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="text-xs font-bold text-[#f5b800] hover:underline cursor-pointer"
                >
                  Vezi tot
                </button>
              </div>

              <ol className="divide-y divide-[var(--zf-border)]">
                {mostLikedTop.map((movie, idx) => {
                  const likes = statsMap[movie.slug.toLowerCase()]?.likes || 0;
                  return (
                    <li key={movie.id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link
                        href={`/film/${encodeURIComponent(movie.slug)}`}
                        className="group flex items-center gap-3.5"
                      >
                        <span className="w-6 text-center font-display text-lg font-extrabold text-[#f5b800] shrink-0">
                          {idx + 1}
                        </span>
                        <div className="w-11 shrink-0">
                          <PosterThumbnail src={movie.posterUrl} alt={movie.title} size="sm" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-[var(--zf-text)] group-hover:text-[#f5b800] transition-colors truncate">
                            {movie.title}
                          </p>
                          <p className="text-xs text-[var(--zf-muted)] truncate">
                            {movie.year}
                            {movie.genres.length > 0 ? ` · ${movie.genres[0]}` : ''}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-[var(--zf-muted)] shrink-0">
                          {likes > 0 ? (
                            <>
                              <Heart className="w-3.5 h-3.5 text-[#f5b800] fill-[#f5b800]" />
                              {likes}
                            </>
                          ) : movie.rating > 0 ? (
                            <>
                              <Star className="w-3.5 h-3.5 text-[#f5b800] fill-[#f5b800]" />
                              {movie.rating.toFixed(1)}
                            </>
                          ) : (
                            '—'
                          )}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>
        )}

        {/* Explorează genurile Grid (SiteFilme style) */}
        {populatedGenres.length > 0 && (
          <section
            id="genuri"
            ref={genresSectionRef}
            aria-label="Explorează genurile"
            className="space-y-4 scroll-mt-20"
          >
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-[var(--zf-text)]">
              Explorează genurile
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {populatedGenres.map((genre) => (
                <button
                  key={genre.name}
                  type="button"
                  onClick={() => selectGenreQuick(genre.name)}
                  className="flex items-center justify-between gap-2 px-4 py-3.5 rounded-xl bg-[var(--zf-surface)] border border-[var(--zf-border)] hover:border-[#f5b800]/60 transition-colors text-left cursor-pointer group"
                >
                  <span className="text-sm font-bold text-[var(--zf-text)] group-hover:text-[#f5b800] transition-colors truncate">
                    {genre.name}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[var(--zf-surface-2)] text-xs font-mono tabular-nums text-[var(--zf-muted)] shrink-0">
                    {genre.count}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Compact "Cere un film" CTA Banner */}
        <section className="rounded-2xl bg-[var(--zf-surface)] border border-[#f5b800]/30 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#f5b800]">
              Nu găsești un film?
            </p>
            <h2 className="font-display text-lg font-bold text-[var(--zf-text)]">
              Cere un film și îl adăugăm în catalog
            </h2>
            <p className="text-xs sm:text-sm text-[var(--zf-muted)]">
              Trimite titlul filmului dorit sau votează cererile altor vizitatori.
            </p>
          </div>
          <Link
            href="/cere-film"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-sm font-extrabold transition-colors whitespace-nowrap shrink-0"
          >
            <MessageSquarePlus className="w-4 h-4" />
            Cere un film
          </Link>
        </section>
      </main>

      <SiteFooter />
      <BottomNav activeTab={activeNavTab} onSelectTab={handleBottomTab} />
    </div>
  );
}

export function PublicStorefront(props: PublicStorefrontProps) {
  return (
    <ErrorBoundary>
      <PublicStorefrontInner {...props} />
    </ErrorBoundary>
  );
}
