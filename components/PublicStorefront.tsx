'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Film,
  Heart,
  History,
  MessageCircle,
  MessageSquarePlus,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  Tv,
  X,
  Youtube,
} from 'lucide-react';
import type { MovieEngagementStats } from '@/lib/communityTypes';
import {
  extractCanonicalGenres,
  formatDisplayTitle,
  genreToSlug,
  normalizeRoText,
  scoreMovieSearchMatch,
} from '@/lib/genreSlug';
import type { LiveStatsSnapshot } from '@/lib/liveStatsTypes';
import { useChatActivity } from '@/lib/useChatActivity';
import { MOVIE_GENRES, type Movie } from '@/lib/movieTypes';
import {
  formatDurationRo,
  formatPlaybackTime,
  getContinueWatchingList,
  getFavoriteSlugs,
  getWatchHistory,
  LIBRARY_SYNCED_EVENT,
  removeWatchProgress,
  type WatchProgressItem,
} from '@/lib/userLibrary';
import { ErrorBoundary } from './ErrorBoundary';
import { LiveStatsBar } from './LiveStatsBar';
import { PosterThumbnail } from './PosterThumbnail';
import { BottomNav, type BottomNavTab, SiteFooter, SiteHeader } from './SiteChrome';

type SortMode = 'newest' | 'rating' | 'views' | 'likes' | 'title';
type ViewMode = 'all' | 'favorites' | 'history';

const MOVIES_PER_PAGE = 24;

interface PublicStorefrontProps {
  initialMovies?: Movie[];
  initialLiveStats?: LiveStatsSnapshot;
  initialStatsMap?: Record<string, MovieEngagementStats>;
  initialView?: ViewMode;
  initialGenre?: string;
  initialQuery?: string;
  isGenrePage?: boolean;
}

function cleanSynopsis(text: string): string {
  return String(text || '').trim().replace(/\.{2,}$/, '.');
}

function PublicStorefrontInner({
  initialMovies,
  initialLiveStats,
  initialStatsMap,
  initialView = 'all',
  initialGenre = 'Toate',
  initialQuery = '',
  isGenrePage = false,
}: PublicStorefrontProps) {
  const searchParams = useSearchParams();
  const chatActivity = useChatActivity();
  const hasInitialMovies = Array.isArray(initialMovies) && initialMovies.length > 0;

  const [movies, setMovies] = useState<Movie[]>(() =>
    (initialMovies ?? []).map((m) => ({ ...m, title: formatDisplayTitle(m.title, m.year) }))
  );
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [statsMap, setStatsMap] = useState<Record<string, MovieEngagementStats>>(initialStatsMap ?? {});
  const [loading, setLoading] = useState(!hasInitialMovies);
  const [error, setError] = useState<string | null>(null);

  // Active applied filters (initialized from SSR props so /?view=favorites never flashes full catalog!)
  const [viewMode, setViewMode] = useState<ViewMode>(initialView);
  const [activeGenre, setActiveGenre] = useState<string>(initialGenre);
  const [activeYear, setActiveYear] = useState<string>('all');
  const [activeMinRating, setActiveMinRating] = useState<string>('0');
  const [activeSort, setActiveSort] = useState<SortMode>('newest');
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [currentPage, setCurrentPage] = useState(1);

  // Draft controls in "Filtre filme" card
  const [draftGenre, setDraftGenre] = useState<string>(initialGenre);
  const [draftYear, setDraftYear] = useState<string>('all');
  const [draftMinRating, setDraftMinRating] = useState<string>('0');
  const [draftSort, setDraftSort] = useState<SortMode>('newest');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Local visitor lists
  const [favoriteSlugs, setFavoriteSlugs] = useState<string[]>([]);
  const [historySlugs, setHistorySlugs] = useState<string[]>([]);
  const [continueList, setContinueList] = useState<WatchProgressItem[]>([]);

  const catalogRef = useRef<HTMLElement | null>(null);
  const topSectionRef = useRef<HTMLElement | null>(null);
  const genresSectionRef = useRef<HTMLElement | null>(null);

  const urlViewParam = searchParams.get('view') || '';
  const urlGenParam = searchParams.get('gen') || '';
  const urlQParam = searchParams.get('q') || '';

  // React immediately whenever Next.js SPA navigation changes query params (fixes Favorite <-> Istoric!)
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setFavoriteSlugs(getFavoriteSlugs());
      setHistorySlugs(getWatchHistory().map((h) => h.slug));
      setContinueList(getContinueWatchingList());

      if (!isGenrePage) {
        const nextView: ViewMode =
          urlViewParam === 'favorites'
            ? 'favorites'
            : urlViewParam === 'history'
              ? 'history'
              : 'all';
        setViewMode(nextView);

        const nextGenre = urlGenParam || 'Toate';
        setActiveGenre(nextGenre);
        setDraftGenre(nextGenre);

        setSearchQuery(urlQParam);
        setCurrentPage(1);
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [urlViewParam, urlGenParam, urlQParam, isGenrePage]);

  // Sync URL cleanly when user types search or applies filters on /
  const syncUrlParams = useCallback(
    (next: { view?: ViewMode; gen?: string; q?: string }) => {
      if (isGenrePage || typeof window === 'undefined') return;
      const params = new URLSearchParams();
      if (next.view && next.view !== 'all') params.set('view', next.view);
      if (next.gen && next.gen !== 'Toate') params.set('gen', next.gen);
      if (next.q && next.q.trim()) params.set('q', next.q.trim());
      const qs = params.toString();
      const target = qs ? `/?${qs}` : '/';
      if (`${window.location.pathname}${window.location.search}` !== target) {
        window.history.replaceState(null, '', target);
      }
    },
    [isGenrePage]
  );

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

    const refreshStats = () => {
      fetch('/api/movies/stats', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { stats?: Record<string, MovieEngagementStats> } | null) => {
          if (active && data?.stats) {
            setStatsMap(data.stats);
          }
        })
        .catch(() => undefined);
    };
    refreshStats();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshStats();
    };
    const onLibSynced = () => {
      setFavoriteSlugs(getFavoriteSlugs());
      setHistorySlugs(getWatchHistory().map((h) => h.slug));
      setContinueList(getContinueWatchingList());
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener(LIBRARY_SYNCED_EVENT, onLibSynced);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(LIBRARY_SYNCED_EVENT, onLibSynced);
    };
  }, [hasInitialMovies]);

  const allowedGenreMatchers = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ genre: string; norm: string }> = [];
    for (const g of [...MOVIE_GENRES, ...customCategories]) {
      const norm = normalizeRoText(g);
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

  // Featured movie for the compact cinema Hero banner
  const featuredMovie = useMemo(() => {
    if (movies.length === 0) return null;
    const withBackdrop = movies.filter((m) => Boolean(m.backdropUrl));
    const pool = withBackdrop.length > 0 ? withBackdrop : movies.filter((m) => Boolean(m.posterUrl));
    if (pool.length === 0) return movies[0];
    const rated = pool.filter((m) => m.rating >= 6.5);
    if (rated.length > 0) return rated[0];
    return pool[0];
  }, [movies]);

  // Matched Continue Watching items
  const continueWatchingItems = useMemo(() => {
    if (continueList.length === 0 || movies.length === 0) return [];
    const bySlug = new Map<string, Movie>();
    for (const m of movies) bySlug.set(m.slug.toLowerCase(), m);
    return continueList
      .map((progress) => {
        const movie = bySlug.get(progress.slug.toLowerCase());
        if (!movie) return null;
        return { progress, movie };
      })
      .filter((x): x is { progress: WatchProgressItem; movie: Movie } => x !== null)
      .slice(0, 6);
  }, [continueList, movies]);

  const filteredMovies = useMemo(() => {
    const q = searchQuery.trim();
    const minRating = Number(activeMinRating) || 0;
    const favSet = new Set(favoriteSlugs);
    const historyIndex = new Map<string, number>();
    historySlugs.forEach((slug, idx) => historyIndex.set(slug, idx));

    const scoreMap = new Map<string, number>();

    const list = movies.filter((movie) => {
      const slugKey = movie.slug.toLowerCase();
      if (viewMode === 'favorites' && !favSet.has(slugKey)) return false;
      if (viewMode === 'history' && !historyIndex.has(slugKey)) return false;

      if (activeGenre !== 'Toate') {
        const movieGenres = extractCanonicalGenres(movie.genres, allowedGenreMatchers);
        const targetNorm = normalizeRoText(activeGenre);
        if (!movieGenres.some((g) => normalizeRoText(g) === targetNorm)) {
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
      const score = scoreMovieSearchMatch(movie, q);
      if (score <= 0) return false;
      scoreMap.set(movie.id, score);
      return true;
    });

    const sorted = [...list];
    if (q) {
      sorted.sort(
        (a, b) =>
          (scoreMap.get(b.id) || 0) - (scoreMap.get(a.id) || 0) ||
          b.rating - a.rating ||
          b.year - a.year
      );
      return sorted;
    }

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
    setMobileFiltersOpen(false);
    syncUrlParams({ view: 'all', gen: draftGenre, q: searchQuery });
  };

  const resetAllFilters = () => {
    setViewMode('all');
    setActiveGenre(isGenrePage ? initialGenre : 'Toate');
    setActiveYear('all');
    setActiveMinRating('0');
    setActiveSort('newest');
    setDraftGenre(isGenrePage ? initialGenre : 'Toate');
    setDraftYear('all');
    setDraftMinRating('0');
    setDraftSort('newest');
    setSearchQuery('');
    setCurrentPage(1);
    if (!isGenrePage && typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState(null, '', '/');
    }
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
      syncUrlParams({ view: 'favorites' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (tab === 'history') {
      setHistorySlugs(getWatchHistory().map((h) => h.slug));
      setViewMode('history');
      setCurrentPage(1);
      syncUrlParams({ view: 'history' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const activeNavTab: BottomNavTab =
    viewMode === 'favorites'
      ? 'favorites'
      : viewMode === 'history'
        ? 'history'
        : isGenrePage
          ? 'genres'
          : 'home';

  const activeFilterCount =
    (activeGenre !== 'Toate' && !isGenrePage ? 1 : 0) +
    (activeYear !== 'all' ? 1 : 0) +
    (activeMinRating !== '0' ? 1 : 0) +
    (activeSort !== 'newest' ? 1 : 0);

  const hasActiveFilters =
    viewMode !== 'all' ||
    activeGenre !== 'Toate' ||
    activeYear !== 'all' ||
    activeMinRating !== '0' ||
    Boolean(searchQuery.trim());

  const showHero =
    viewMode === 'all' &&
    activeGenre === 'Toate' &&
    !searchQuery.trim() &&
    !isGenrePage &&
    Boolean(featuredMovie);

  const showContinueWatching =
    viewMode === 'all' &&
    activeGenre === 'Toate' &&
    !searchQuery.trim() &&
    !isGenrePage &&
    continueWatchingItems.length > 0;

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
          syncUrlParams({ view: viewMode, gen: activeGenre, q: val });
        }}
        onResetHome={isGenrePage ? undefined : resetAllFilters}
        activeNav={activeNavTab}
      />

      {/* Live Stats & Active Watching Bar */}
      <LiveStatsBar initialStats={initialLiveStats} />

      {/* Top Horizontal Genre Pill Strip (Real SEO Links to /gen/[slug]) */}
      {populatedGenres.length > 0 && (
        <div className="border-b border-[var(--zf-border)] bg-[var(--zf-bg)]">
          <div className="max-w-[1280px] mx-auto px-3 sm:px-6 py-2.5 sm:py-3">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <Link
                href="/"
                className={`inline-flex items-center min-h-[36px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'all' && activeGenre === 'Toate'
                    ? 'bg-[#f5b800] text-[#111318] border-[#f5b800]'
                    : 'bg-[var(--zf-surface)] text-[var(--zf-text-soft)] border-[var(--zf-border)] hover:border-[#f5b800]/60'
                }`}
              >
                Toate
              </Link>
              <Link
                href="/seriale"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap shrink-0 bg-[var(--zf-accent-soft)] text-[var(--zf-accent-text)] border-[#f5b800]/50 hover:bg-[#f5b800] hover:text-[#111318]"
              >
                <Tv className="w-3.5 h-3.5 shrink-0" />
                Seriale
              </Link>
              <Link
                href="/chat"
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-4 py-1.5 rounded-full text-xs sm:text-sm border transition-colors whitespace-nowrap shrink-0 ${
                  chatActivity.hasPulse
                    ? 'zf-chat-pulse font-bold'
                    : 'font-medium bg-[var(--zf-surface)] text-[var(--zf-text-soft)] border-[var(--zf-border)] hover:border-[#f5b800]/60'
                }`}
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Chat</span>
                {chatActivity.hasPulse && (
                  <span className="inline-flex items-center gap-1 ml-0.5">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
                    </span>
                    <span className="text-[10px] font-mono font-extrabold tabular-nums leading-none">
                      {chatActivity.unreadCount > 9 ? '9+' : chatActivity.unreadCount}
                    </span>
                  </span>
                )}
              </Link>
              {populatedGenres.map((genre) => {
                const isSelected =
                  viewMode === 'all' &&
                  normalizeRoText(activeGenre) === normalizeRoText(genre.name);
                return (
                  <Link
                    key={genre.name}
                    href={`/gen/${encodeURIComponent(genreToSlug(genre.name))}`}
                    className={`inline-flex items-center min-h-[36px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-[#f5b800] text-[#111318] border-[#f5b800] font-semibold'
                        : 'bg-[var(--zf-surface)] text-[var(--zf-text-soft)] border-[var(--zf-border)] hover:border-[#f5b800]/60'
                    }`}
                  >
                    {genre.name}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-8 sm:space-y-10">
        {/* Compact Cinema Hero / Featured Movie Banner */}
        {showHero && featuredMovie && (
          <section
            aria-label="Film recomandat"
            className="relative rounded-2xl overflow-hidden border border-[var(--zf-border)] bg-[#0c0e14] min-h-[220px] sm:min-h-[280px] flex items-end"
          >
            {(featuredMovie.backdropUrl || featuredMovie.posterUrl) && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={featuredMovie.backdropUrl || featuredMovie.posterUrl}
                alt={featuredMovie.title}
                referrerPolicy="no-referrer"
                className={`absolute inset-0 w-full h-full object-cover ${
                  featuredMovie.backdropUrl
                    ? 'opacity-70'
                    : 'opacity-40 blur-md scale-110'
                }`}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#090b10] via-[#090b10]/70 to-[#090b10]/20" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#090b10]/95 via-[#090b10]/60 to-transparent" />

            <div className="relative z-10 w-full p-5 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-2 max-w-2xl">
                <div className="flex items-center flex-wrap gap-2 text-[11px] font-bold">
                  <span className="uppercase tracking-widest text-[#f5b800]">Recomandat</span>
                  {featuredMovie.rating > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#f5b800] text-[#111318] font-mono tabular-nums">
                      ★ {featuredMovie.rating.toFixed(1)}
                    </span>
                  )}
                  {featuredMovie.hasSubtitle && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
                      SUB RO
                    </span>
                  )}
                  {featuredMovie.year > 0 && (
                    <span className="text-zinc-300 font-mono">{featuredMovie.year}</span>
                  )}
                  {featuredMovie.duration > 0 && (
                    <span className="inline-flex items-center gap-1 text-zinc-300">
                      <Clock className="w-3 h-3" />
                      {formatDurationRo(featuredMovie.duration)}
                    </span>
                  )}
                </div>

                <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                  {featuredMovie.title}
                </h2>

                {featuredMovie.description && (
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed line-clamp-2 max-w-xl">
                    {cleanSynopsis(featuredMovie.description)}
                  </p>
                )}

                <div className="pt-1 flex items-center flex-wrap gap-2.5">
                  <Link
                    href={`/film/${encodeURIComponent(featuredMovie.slug)}`}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-xs sm:text-sm font-extrabold transition-colors shadow-lg"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Vizionează acum
                  </Link>
                  {featuredMovie.trailerUrl && (
                    <Link
                      href={`/film/${encodeURIComponent(featuredMovie.slug)}`}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 backdrop-blur-sm border border-white/15 text-white text-xs sm:text-sm font-semibold transition-colors"
                    >
                      <Youtube className="w-4 h-4 text-[#f5b800]" />
                      Detalii & Trailer
                    </Link>
                  )}
                </div>
              </div>

              {featuredMovie.posterUrl && (
                <Link
                  href={`/film/${encodeURIComponent(featuredMovie.slug)}`}
                  className="hidden md:block w-[112px] shrink-0 rounded-xl overflow-hidden border border-white/20 shadow-2xl hover:scale-[1.03] transition-transform"
                >
                  <PosterThumbnail src={featuredMovie.posterUrl} alt={featuredMovie.title} size="lg" priority />
                </Link>
              )}
            </div>
          </section>
        )}

        {/* Continue Watching Row */}
        {showContinueWatching && (
          <section aria-label="Continuă vizionarea" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base sm:text-lg font-extrabold text-[var(--zf-text)] inline-flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-[var(--zf-accent-text)]" />
                Continuă de unde ai rămas
              </h2>
            </div>

            <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1">
              {continueWatchingItems.map(({ movie, progress }) => {
                const pct = Math.min(99, Math.max(2, Math.round((progress.currentTime / progress.duration) * 100)));
                return (
                  <div
                    key={movie.slug}
                    className="group relative w-[240px] sm:w-[270px] shrink-0 rounded-xl overflow-hidden bg-[var(--zf-surface)] border border-[var(--zf-border)] hover:border-[#f5b800]/60 transition-colors"
                  >
                    <Link
                      href={`/film/${encodeURIComponent(movie.slug)}`}
                      className="block"
                    >
                      <div className="relative aspect-video bg-[#0c0e14] overflow-hidden">
                        {(movie.backdropUrl || movie.posterUrl) && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={movie.backdropUrl || movie.posterUrl}
                            alt={movie.title}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-300"
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                        <span className="absolute inset-0 flex items-center justify-center">
                          <span className="w-10 h-10 rounded-full bg-[#f5b800]/95 text-[#111318] flex items-center justify-center shadow-lg">
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </span>
                        </span>
                        <span className="absolute bottom-2 left-2.5 text-[11px] font-mono font-bold text-white bg-black/70 px-1.5 py-0.5 rounded">
                          {formatPlaybackTime(progress.currentTime)} / {formatPlaybackTime(progress.duration)}
                        </span>
                        <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                          <div className="h-full bg-[#f5b800]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <div className="p-2.5">
                        <p className="text-xs sm:text-sm font-bold text-[var(--zf-text)] truncate group-hover:text-[var(--zf-accent-text)]">
                          {movie.title}
                        </p>
                      </div>
                    </Link>

                    <button
                      type="button"
                      onClick={() => setContinueList(removeWatchProgress(movie.slug))}
                      aria-label={`Elimină ${movie.title} din Continuă vizionarea`}
                      title="Elimină"
                      className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 hover:bg-black/90 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Catalog Heading + Collapsible Mobile Filters */}
        <section ref={catalogRef} className="space-y-4 sm:space-y-5 scroll-mt-36">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <p className="text-[11px] sm:text-xs font-extrabold tracking-widest uppercase text-[var(--zf-accent-text)]">
                {pageHeading.eyebrow}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--zf-text)]">
                {pageHeading.title}
              </h1>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="text-xs sm:text-sm font-mono tabular-nums text-[var(--zf-muted)]">
                {loading
                  ? 'Se încarcă...'
                  : `${filteredMovies.length} ${filteredMovies.length === 1 ? 'film' : 'filme'}`}
              </span>

              {viewMode === 'all' && (
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen((v) => !v)}
                  className="md:hidden inline-flex items-center gap-1.5 px-3 h-9 rounded-xl bg-[var(--zf-surface)] border border-[var(--zf-border)] text-xs font-bold text-[var(--zf-text)] cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--zf-accent-text)]" />
                  Filtre{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${mobileFiltersOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              )}
            </div>
          </div>

          {/* 2x2 Filtre filme Card (collapsed on mobile by default so posters show above the fold!) */}
          {viewMode === 'all' && (
            <form
              onSubmit={applyFilterCard}
              className={`rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] p-4 sm:p-5 space-y-4 ${
                mobileFiltersOpen ? 'block' : 'hidden md:block'
              }`}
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
                <Search className="w-4 h-4 text-[var(--zf-accent-text)]" />
                Rezultate pentru{' '}
                <strong className="text-[var(--zf-text)]">„{searchQuery.trim()}”</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  syncUrlParams({ view: viewMode, gen: activeGenre, q: '' });
                }}
                className="text-xs font-bold text-[var(--zf-accent-text)] hover:underline cursor-pointer"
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
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-[var(--zf-accent-text)]">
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
                    ? 'Apasă butonul Favorite pe pagina unui film pentru a-l salva aici.'
                    : viewMode === 'history'
                      ? 'Filmele deschise vor apărea automat aici.'
                      : 'Încearcă să resetezi filtrele sau să ceri adăugarea filmului dorit.'}
                </p>
              </div>
              <div className="flex items-center justify-center gap-3 flex-wrap">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="px-4 py-2 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs sm:text-sm font-bold text-[var(--zf-text)] hover:border-[#f5b800] cursor-pointer"
                  >
                    Vezi toate filmele
                  </button>
                )}
                <Link
                  href={viewMode === 'favorites' || viewMode === 'history' ? '/' : '/cere-film'}
                  className="px-4 py-2 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-xs sm:text-sm font-extrabold"
                >
                  {viewMode === 'favorites' || viewMode === 'history'
                    ? 'Explorează filme'
                    : 'Cere un film'}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-3.5 gap-y-6 sm:gap-x-5 sm:gap-y-7">
                {paginatedMovies.map((movie, idx) => {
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
                            <PosterThumbnail
                              src={movie.posterUrl}
                              alt={movie.title}
                              size="lg"
                              priority={idx < 6}
                            />
                          </div>

                          {/* Top-left Gold IMDb Badge (only when populated) */}
                          {movie.rating > 0 && (
                            <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/80 backdrop-blur-sm text-[#f5b800] text-[11px] font-extrabold font-mono tabular-nums">
                              ★ {movie.rating.toFixed(1)}
                            </span>
                          )}

                          {/* Top-right REAL subtitle / HD badge */}
                          {movie.hasSubtitle ? (
                            <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-emerald-600/90 backdrop-blur-sm text-white text-[10px] font-bold tracking-tight">
                              SUB RO
                            </span>
                          ) : (
                            <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-sm text-zinc-200 text-[10px] font-bold tracking-tight">
                              HD
                            </span>
                          )}
                        </div>

                        <h2 className="mt-2 text-sm font-bold text-[var(--zf-text)] group-hover:text-[var(--zf-accent-text)] transition-colors line-clamp-1">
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

              {/* Circular Gold Pagination */}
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

        {/* Top Rankings */}
        {!loading && movies.length > 0 && (
          <section
            id="top"
            ref={topSectionRef}
            aria-label="Topuri filme"
            className="grid grid-cols-1 lg:grid-cols-2 gap-6 scroll-mt-24"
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
                  className="text-xs font-bold text-[var(--zf-accent-text)] hover:underline cursor-pointer"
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
                        <span className="w-6 text-center font-display text-lg font-extrabold text-[var(--zf-accent-text)] shrink-0">
                          {idx + 1}
                        </span>
                        <div className="w-11 shrink-0">
                          <PosterThumbnail src={movie.posterUrl} alt={movie.title} size="sm" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-[var(--zf-text)] group-hover:text-[var(--zf-accent-text)] transition-colors truncate">
                            {movie.title}
                          </p>
                          <p className="text-xs text-[var(--zf-muted)] truncate">
                            {movie.year}
                            {movie.genres.length > 0 ? ` · ${movie.genres[0]}` : ''}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-[var(--zf-muted)] shrink-0">
                          <Eye className="w-3.5 h-3.5 text-[var(--zf-accent-text)]" />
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
                  className="text-xs font-bold text-[var(--zf-accent-text)] hover:underline cursor-pointer"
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
                        <span className="w-6 text-center font-display text-lg font-extrabold text-[var(--zf-accent-text)] shrink-0">
                          {idx + 1}
                        </span>
                        <div className="w-11 shrink-0">
                          <PosterThumbnail src={movie.posterUrl} alt={movie.title} size="sm" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-[var(--zf-text)] group-hover:text-[var(--zf-accent-text)] transition-colors truncate">
                            {movie.title}
                          </p>
                          <p className="text-xs text-[var(--zf-muted)] truncate">
                            {movie.year}
                            {movie.genres.length > 0 ? ` · ${movie.genres[0]}` : ''}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-[var(--zf-muted)] shrink-0">
                          {likes > 0 || movie.rating <= 0 ? (
                            <>
                              <Heart className={`w-3.5 h-3.5 ${likes > 0 ? 'text-[var(--zf-accent-text)] fill-current' : 'text-[var(--zf-muted)]'}`} />
                              {likes}
                            </>
                          ) : (
                            <>
                              <Star className="w-3.5 h-3.5 text-[var(--zf-accent-text)] fill-current" />
                              {movie.rating.toFixed(1)}
                            </>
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

        {/* Explorează genurile Grid (SEO Links to /gen/[slug]) */}
        {populatedGenres.length > 0 && (
          <section
            id="genuri"
            ref={genresSectionRef}
            aria-label="Explorează genurile"
            className="space-y-4 scroll-mt-24"
          >
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-[var(--zf-text)]">
              Explorează genurile
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {populatedGenres.map((genre) => (
                <Link
                  key={genre.name}
                  href={`/gen/${encodeURIComponent(genreToSlug(genre.name))}`}
                  className="flex items-center justify-between gap-2 px-4 py-3.5 rounded-xl bg-[var(--zf-surface)] border border-[var(--zf-border)] hover:border-[#f5b800]/60 transition-colors text-left group"
                >
                  <span className="text-sm font-bold text-[var(--zf-text)] group-hover:text-[var(--zf-accent-text)] transition-colors truncate">
                    {genre.name}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[var(--zf-surface-2)] text-xs font-mono tabular-nums text-[var(--zf-muted)] shrink-0">
                    {genre.count}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Compact "Cere un film" CTA Banner */}
        <section className="rounded-2xl bg-[var(--zf-surface)] border border-[#f5b800]/30 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--zf-accent-text)]">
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
      <Suspense fallback={<div className="min-h-screen bg-[var(--zf-bg)]" />}>
        <PublicStorefrontInner {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}
