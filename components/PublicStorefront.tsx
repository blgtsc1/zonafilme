'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Flame,
  Heart,
  History,
  Info,
  Lock,
  MessageSquarePlus,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tv,
  X,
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
import { getTmdbImageProps } from '@/lib/mediaUrl';
import { isEroticMovie, MOVIE_GENRES, type Movie } from '@/lib/movieTypes';
import type { PremiumConfig } from '@/lib/premiumConfigTypes';
import type { SeriesRecord } from '@/lib/seriesTypes';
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
import { MoviePosterCard } from './MoviePosterCard';
import { PosterThumbnail } from './PosterThumbnail';
import { PremiumScrollModal } from './PremiumScrollModal';
import { BottomNav, type BottomNavTab, SiteFooter, SiteHeader } from './SiteChrome';
import { useUserAuth } from './UserAuthProvider';

type SortMode = 'newest' | 'popularity' | 'rating' | 'year_desc' | 'title';
type ViewMode = 'all' | 'favorites' | 'history';
type SubDubMode = 'all' | 'subtitled' | 'dubbed';

const MOVIES_PER_PAGE = 25;
const QUALITIES: readonly string[] = ['4K', 'Full HD', 'HD', 'CAM'];
const YEAR_PRESETS: ReadonlyArray<{ id: string; label: string; from: string; to: string }> = [
  { id: 'all', label: 'Toți anii', from: '', to: '' },
  { id: '2025-2026', label: '2025–2026', from: '2025', to: '2026' },
  { id: '2020-2024', label: '2020–2024', from: '2020', to: '2024' },
  { id: '2010-2019', label: '2010–2019', from: '2010', to: '2019' },
  { id: 'classic', label: '≤ 2009', from: '', to: '2009' },
];

interface SearchSuggestion {
  kind: 'movie' | 'series';
  href: string;
  slug: string;
  title: string;
  year: number;
  rating: number;
  posterUrl: string;
  genres: string[];
  hasSubtitle?: boolean;
  isDubbed?: boolean;
  episodeCount?: number;
}

interface PublicStorefrontProps {
  initialMovies?: Movie[];
  initialSeries?: SeriesRecord[];
  initialLiveStats?: LiveStatsSnapshot;
  initialStatsMap?: Record<string, MovieEngagementStats>;
  initialPremiumConfig?: PremiumConfig;
  sectionMode?: 'sfw' | 'erotic';
  initialView?: ViewMode;
  initialGenre?: string;
  initialQuery?: string;
  isGenrePage?: boolean;
}

function cleanSynopsis(text: string): string {
  return String(text || '').trim().replace(/\.{2,}$/, '.');
}

function normalizeSortParam(raw: string): SortMode {
  if (raw === 'popularity' || raw === 'views') return 'popularity';
  if (raw === 'rating' || raw === 'likes') return 'rating';
  if (raw === 'year_desc') return 'year_desc';
  if (raw === 'title') return 'title';
  return 'newest';
}

function normalizeSubParam(raw: string): SubDubMode {
  if (raw === 'subtitled' || raw === 'dubbed') return raw;
  return 'all';
}

function popularityScore(slug: string, statsMap: Record<string, MovieEngagementStats>): number {
  const st = statsMap[slug.toLowerCase()];
  if (!st) return 0;
  return (st.views || 0) * 3 + (st.likes || 0) * 5;
}

function MovieRowSection({
  id,
  eyebrow,
  title,
  icon,
  movies,
  allowedGenreMatchers,
  statsMap,
  badgeFn,
  showViews = false,
  showTopRank = false,
  onViewAll,
  viewAllLabel = 'Vezi tot',
}: {
  id: string;
  eyebrow: string;
  title: string;
  icon: React.ReactNode;
  movies: Movie[];
  allowedGenreMatchers: Array<{ genre: string; norm: string }>;
  statsMap: Record<string, MovieEngagementStats>;
  badgeFn?: (movie: Movie) => string | undefined;
  showViews?: boolean;
  showTopRank?: boolean;
  onViewAll?: () => void;
  viewAllLabel?: string;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  if (movies.length === 0) return null;

  const scrollByDir = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.round(el.clientWidth * 0.78), behavior: 'smooth' });
  };

  return (
    <section id={id} aria-label={title} className="space-y-3.5 sm:space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <p className="text-[10px] sm:text-[11px] font-extrabold tracking-widest uppercase text-[var(--zf-accent-text)] inline-flex items-center gap-1.5">
            {icon}
            {eyebrow}
          </p>
          <h2 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[var(--zf-text)] truncate">
            {title}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-1">
            <button
              type="button"
              onClick={() => scrollByDir(-1)}
              aria-label={`Derulează stânga în ${title}`}
              className="zf-carousel-arrow w-8 h-8 rounded-full bg-[var(--zf-surface)] border border-[var(--zf-border)] hover:border-[var(--zf-gold)] flex items-center justify-center text-[var(--zf-text-soft)] hover:text-[var(--zf-text)] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollByDir(1)}
              aria-label={`Derulează dreapta în ${title}`}
              className="zf-carousel-arrow w-8 h-8 rounded-full bg-[var(--zf-surface)] border border-[var(--zf-border)] hover:border-[var(--zf-gold)] flex items-center justify-center text-[var(--zf-text-soft)] hover:text-[var(--zf-text)] transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          {onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="zf-view-all-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[var(--zf-surface)] hover:bg-[var(--zf-surface-2)] border border-[var(--zf-border)] hover:border-[var(--zf-gold)] text-xs font-bold text-[var(--zf-text-soft)] hover:text-[var(--zf-accent-text)] transition-colors cursor-pointer whitespace-nowrap"
            >
              {viewAllLabel}
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="flex items-stretch gap-3.5 sm:gap-5 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory"
      >
        {movies.map((movie, idx) => {
          const cleanGenres = extractCanonicalGenres(movie.genres, allowedGenreMatchers);
          const subtitleGenres =
            cleanGenres.length > 0 ? cleanGenres.slice(0, 2) : movie.genres.slice(0, 2);
          const views = statsMap[movie.slug.toLowerCase()]?.views || 0;
          return (
            <div key={`${id}-${movie.id}`} className="w-[168px] sm:w-[200px] lg:w-[220px] shrink-0 snap-start">
              <MoviePosterCard
                movie={movie}
                subtitleGenres={subtitleGenres}
                badgeOverride={badgeFn ? badgeFn(movie) : undefined}
                viewsCount={movie.mediaKind === 'series' ? (views > 0 ? views : undefined) : views}
                rankNumber={showTopRank ? idx + 1 : undefined}
                compactMeta
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}

function PublicStorefrontInner({
  initialMovies,
  initialSeries,
  initialLiveStats,
  initialStatsMap,
  initialPremiumConfig,
  sectionMode = 'sfw',
  initialView = 'all',
  initialGenre = 'Toate',
  initialQuery = '',
  isGenrePage = false,
}: PublicStorefrontProps) {
  const isEroticSection = sectionMode === 'erotic';
  const { user, loading: authLoading, openAuthModal } = useUserAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const hasInitialMovies = Array.isArray(initialMovies) && initialMovies.length > 0;
  const hasInitialSeries = Array.isArray(initialSeries);

  const [allMovies, setAllMovies] = useState<Movie[]>(() =>
    (initialMovies ?? []).map((m) => ({ ...m, title: formatDisplayTitle(m.title, m.year) }))
  );
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>(() => initialSeries ?? []);
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [statsMap, setStatsMap] = useState<Record<string, MovieEngagementStats>>(initialStatsMap ?? {});
  const [loading, setLoading] = useState(!hasInitialMovies);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>(initialView);

  const movies = useMemo(() => {
    if (isEroticSection) {
      return allMovies.filter((m) => isEroticMovie(m));
    }
    if (viewMode === 'favorites' || viewMode === 'history') {
      return allMovies;
    }
    return allMovies.filter((m) => !isEroticMovie(m));
  }, [allMovies, isEroticSection, viewMode]);
  const [activeGenre, setActiveGenre] = useState<string>(initialGenre);
  const [activeSubDub, setActiveSubDub] = useState<SubDubMode>(() =>
    normalizeSubParam(searchParams.get('sub') || '')
  );
  const [activeAudioLang, setActiveAudioLang] = useState<string>(
    () => (searchParams.get('lang') || 'all').trim() || 'all'
  );
  const [activeQuality, setActiveQuality] = useState<string>(
    () => (searchParams.get('qual') || 'all').trim() || 'all'
  );
  const [activeCountry, setActiveCountry] = useState<string>(
    () => (searchParams.get('country') || 'all').trim() || 'all'
  );
  const [activeYearFrom, setActiveYearFrom] = useState<string>(
    () => (searchParams.get('y1') || '').trim()
  );
  const [activeYearTo, setActiveYearTo] = useState<string>(
    () => (searchParams.get('y2') || '').trim()
  );
  const [activeMinRating, setActiveMinRating] = useState<string>(
    () => (searchParams.get('min') || '0').trim() || '0'
  );
  const [activeSort, setActiveSort] = useState<SortMode>(() =>
    normalizeSortParam(searchParams.get('sort') || '')
  );
  const [searchQuery, setSearchQuery] = useState<string>(initialQuery);
  const [currentPage, setCurrentPage] = useState(1);

  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);

  const [catalogSuggestOpen, setCatalogSuggestOpen] = useState(false);
  const [seriesSuggestState, setSeriesSuggestState] = useState<{
    query: string;
    items: SearchSuggestion[];
  }>({ query: '', items: [] });
  const catalogSearchWrapRef = useRef<HTMLDivElement | null>(null);

  const [favoriteSlugs, setFavoriteSlugs] = useState<string[]>([]);
  const [historySlugs, setHistorySlugs] = useState<string[]>([]);
  const [continueList, setContinueList] = useState<WatchProgressItem[]>([]);

  const catalogRef = useRef<HTMLElement | null>(null);
  const topSectionRef = useRef<HTMLElement | null>(null);
  const genresSectionRef = useRef<HTMLElement | null>(null);

  const syncUrlParams = useCallback(
    (overrides?: Partial<{
      view: ViewMode;
      gen: string;
      q: string;
      sub: SubDubMode;
      lang: string;
      qual: string;
      country: string;
      y1: string;
      y2: string;
      min: string;
      sort: SortMode;
    }>) => {
      if (typeof window === 'undefined') return;
      const next = {
        view: overrides?.view ?? viewMode,
        gen: overrides?.gen ?? activeGenre,
        q: overrides?.q ?? searchQuery,
        sub: overrides?.sub ?? activeSubDub,
        lang: overrides?.lang ?? activeAudioLang,
        qual: overrides?.qual ?? activeQuality,
        country: overrides?.country ?? activeCountry,
        y1: overrides?.y1 ?? activeYearFrom,
        y2: overrides?.y2 ?? activeYearTo,
        min: overrides?.min ?? activeMinRating,
        sort: overrides?.sort ?? activeSort,
      };
      const params = new URLSearchParams();
      if (next.view !== 'all') params.set('view', next.view);
      if (!isGenrePage && next.gen && next.gen !== 'Toate') params.set('gen', next.gen);
      if (next.q.trim()) params.set('q', next.q.trim());
      if (next.sub !== 'all') params.set('sub', next.sub);
      if (next.lang !== 'all') params.set('lang', next.lang);
      if (next.qual !== 'all') params.set('qual', next.qual);
      if (next.country !== 'all') params.set('country', next.country);
      if (next.y1) params.set('y1', next.y1);
      if (next.y2) params.set('y2', next.y2);
      if (next.min !== '0') params.set('min', next.min);
      if (next.sort !== 'newest') params.set('sort', next.sort);
      const qs = params.toString();
      const target = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
      window.history.replaceState(null, '', target);
    },
    [
      activeAudioLang,
      activeCountry,
      activeGenre,
      activeMinRating,
      activeQuality,
      activeSort,
      activeSubDub,
      activeYearFrom,
      activeYearTo,
      isGenrePage,
      searchQuery,
      viewMode,
    ]
  );

  const urlViewParam = searchParams.get('view') || '';
  const urlGenParam = searchParams.get('gen') || '';
  const urlQParam = searchParams.get('q') || '';
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      if (urlViewParam === 'favorites') {
        setFavoriteSlugs(getFavoriteSlugs());
        setViewMode('favorites');
      } else if (urlViewParam === 'history') {
        setHistorySlugs(getWatchHistory().map((h) => h.slug));
        setViewMode('history');
      } else {
        setViewMode('all');
      }
      if (!isGenrePage) {
        setActiveGenre(urlGenParam.trim() || 'Toate');
      }
      if (urlQParam) {
        setSearchQuery(urlQParam.trim());
      }
      const spSub = normalizeSubParam(searchParams.get('sub') || '');
      if (spSub !== 'all') setActiveSubDub(spSub);
      const spLang = (searchParams.get('lang') || '').trim();
      if (spLang) setActiveAudioLang(spLang);
      const spQual = (searchParams.get('qual') || '').trim();
      if (spQual) setActiveQuality(spQual);
      const spCountry = (searchParams.get('country') || '').trim();
      if (spCountry) setActiveCountry(spCountry);
      const spY1 = (searchParams.get('y1') || '').trim();
      if (spY1) setActiveYearFrom(spY1);
      const spY2 = (searchParams.get('y2') || '').trim();
      if (spY2) setActiveYearTo(spY2);
      const spMin = (searchParams.get('min') || '').trim();
      if (spMin) setActiveMinRating(spMin);
      const spSort = normalizeSortParam(searchParams.get('sort') || '');
      if (spSort !== 'newest') setActiveSort(spSort);
    });
    return () => window.cancelAnimationFrame(id);
  }, [isGenrePage, searchParams, urlGenParam, urlQParam, urlViewParam]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/movies/catalog', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as { movies?: Movie[] } | null;
      const list = Array.isArray(data?.movies) ? data.movies : [];
      if (list.length > 0) {
        setAllMovies(list.map((m) => ({ ...m, title: formatDisplayTitle(m.title, m.year) })));
        return;
      }
      const { fetchPublishedMovies } = await import('@/lib/publicMovieService');
      const fallback = await fetchPublishedMovies();
      setAllMovies(fallback.map((m) => ({ ...m, title: formatDisplayTitle(m.title, m.year) })));
    } catch {
      setError('Nu s-au putut încărca filmele momentan. Încearcă să reîncarci pagina.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const libTimer = window.setTimeout(() => {
      if (!active) return;
      setFavoriteSlugs(getFavoriteSlugs());
      setHistorySlugs(getWatchHistory().map((h) => h.slug));
      setContinueList(getContinueWatchingList());
    }, 0);

    if (!hasInitialMovies) {
      fetch('/api/movies/catalog', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then(async (data: { movies?: Movie[] } | null) => {
          if (!active) return;
          if (Array.isArray(data?.movies) && data.movies.length > 0) {
            setAllMovies(data.movies.map((m) => ({ ...m, title: formatDisplayTitle(m.title, m.year) })));
            return;
          }
          const { fetchPublishedMovies } = await import('@/lib/publicMovieService');
          const list = await fetchPublishedMovies();
          if (active) setAllMovies(list.map((m) => ({ ...m, title: formatDisplayTitle(m.title, m.year) })));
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

    if (!hasInitialSeries) {
      fetch('/api/series', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { series?: SeriesRecord[] } | null) => {
          if (active && Array.isArray(data?.series)) setSeriesList(data.series);
        })
        .catch(() => undefined);
    }

    fetch('/api/categories', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { custom?: string[] } | null) => {
        if (active && Array.isArray(data?.custom)) setCustomCategories(data.custom);
      })
      .catch(() => undefined);

    const refreshStats = () => {
      fetch('/api/movies/stats', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { stats?: Record<string, MovieEngagementStats> } | null) => {
          if (active && data?.stats) setStatsMap(data.stats);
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
      window.clearTimeout(libTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(LIBRARY_SYNCED_EVENT, onLibSynced);
    };
  }, [hasInitialMovies, hasInitialSeries]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (catalogSearchWrapRef.current && !catalogSearchWrapRef.current.contains(e.target as Node)) {
        setCatalogSuggestOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCatalogSuggestOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      fetch(`/api/movies/search?q=${encodeURIComponent(q)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { results?: SearchSuggestion[] } | null) => {
          if (active && Array.isArray(d?.results)) {
            setSeriesSuggestState({
              query: q,
              items: d.results.filter((item) => item.kind === 'series').slice(0, 3),
            });
          }
        })
        .catch(() => undefined);
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  const seriesSuggestions = useMemo(() => {
    const q = searchQuery.trim();
    if (q.length < 2 || seriesSuggestState.query !== q) return [];
    return seriesSuggestState.items;
  }, [searchQuery, seriesSuggestState]);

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

  const populatedLanguages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of movies) {
      const lang = (m.audioLanguage || 'Engleză').trim();
      if (lang) counts.set(lang, (counts.get(lang) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ro'));
  }, [movies]);

  const populatedCountries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of movies) {
      const c = (m.country || '').trim();
      if (c) counts.set(c, (counts.get(c) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ro'));
  }, [movies]);

  const qualityCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of movies) {
      const q = (m.quality || 'Full HD').trim();
      counts.set(q, (counts.get(q) || 0) + 1);
    }
    return counts;
  }, [movies]);

  const subDubCounts = useMemo(() => {
    let subtitled = 0;
    let dubbed = 0;
    for (const m of movies) {
      if (m.hasSubtitle) subtitled += 1;
      if (m.isDubbed) dubbed += 1;
    }
    return { subtitled, dubbed };
  }, [movies]);

  const featuredMovies = useMemo(() => {
    if (movies.length === 0) return [];
    const withBackdrop = movies.filter((m) => Boolean(m.backdropUrl));
    const pool = withBackdrop.length > 0 ? withBackdrop : movies.filter((m) => Boolean(m.posterUrl));
    const base = pool.length > 0 ? pool : movies;
    return [...base]
      .sort(
        (a, b) =>
          popularityScore(b.slug, statsMap) - popularityScore(a.slug, statsMap) ||
          b.rating - a.rating ||
          b.year - a.year
      )
      .slice(0, 5);
  }, [movies, statsMap]);

  const safeHeroIndex = featuredMovies.length > 0 ? heroIndex % featuredMovies.length : 0;
  const activeHeroMovie = featuredMovies[safeHeroIndex] || null;

  useEffect(() => {
    if (featuredMovies.length <= 1 || heroPaused) return;
    const timer = window.setInterval(() => {
      setHeroIndex((idx) => (idx + 1) % featuredMovies.length);
    }, 9000);
    return () => window.clearInterval(timer);
  }, [featuredMovies.length, heroPaused]);

  const instantSuggestions = useMemo<SearchSuggestion[]>(() => {
    const q = searchQuery.trim();
    if (q.length < 2) return [];
    const movieMatches: SearchSuggestion[] = movies
      .map((m) => ({ movie: m, score: scoreMovieSearchMatch(m, q) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || b.movie.rating - a.movie.rating || b.movie.year - a.movie.year)
      .slice(0, 6)
      .map(({ movie: m }) => ({
        kind: 'movie',
        href: `/film/${encodeURIComponent(m.slug)}`,
        slug: m.slug,
        title: m.title,
        year: m.year,
        rating: m.rating,
        posterUrl: m.posterUrl,
        genres: extractCanonicalGenres(m.genres, allowedGenreMatchers).slice(0, 2),
        hasSubtitle: m.hasSubtitle,
        isDubbed: m.isDubbed,
      }));
    return [...(isEroticSection ? [] : seriesSuggestions), ...movieMatches].slice(0, 7);
  }, [allowedGenreMatchers, isEroticSection, movies, searchQuery, seriesSuggestions]);

  const recentSeriesCards = useMemo<Movie[]>(() => {
    if (isEroticSection) return [];
    return seriesList
      .filter((s) => !isEroticMovie({ genres: s.genres }))
      .map((s) => {
        const latestEpTs = s.episodes.reduce(
          (max, ep) => Math.max(max, Number(ep.addedAt) || 0),
          0
        );
        const addedTs = Math.max(Number(s.createdAt) || 0, latestEpTs) || (Number(s.updatedAt) || 0);
        const bestTs = Math.max(
          Number(s.updatedAt) || 0,
          Number(s.createdAt) || 0,
          latestEpTs
        );
        return {
          id: `series-${s.id}`,
          title: formatDisplayTitle(s.title, s.year),
          slug: s.slug,
          year: s.year,
          genres: s.genres,
          duration: 0,
          description: s.description,
          cast: s.cast,
          posterUrl: s.posterUrl,
          trailerUrl: s.trailerUrl,
          watchUrl: '',
          rating: s.rating,
          status: 'publicat',
          tmdbId: s.tmdbId,
          createdBy: '',
          createdAt: null,
          updatedAt: null,
          backdropUrl: s.backdropUrl || '',
          hasSubtitle: false,
          country: '',
          audioLanguage: '',
          quality: 'Full HD',
          isDubbed: false,
          releaseDate: '',
          createdAtIso: addedTs > 0 ? new Date(addedTs).toISOString() : '',
          updatedAtIso: bestTs > 0 ? new Date(bestTs).toISOString() : '',
          mediaKind: 'series',
          hrefOverride: `/seriale/${encodeURIComponent(s.slug)}`,
          episodeCount: s.episodes.length,
        };
      });
  }, [isEroticSection, seriesList]);

  const recentlyAddedMovies = useMemo(() => {
    return [...movies, ...recentSeriesCards]
      .sort((a, b) => {
        const aIso = a.createdAtIso || a.updatedAtIso;
        const bIso = b.createdAtIso || b.updatedAtIso;
        const ta = aIso ? Date.parse(aIso) : 0;
        const tb = bIso ? Date.parse(bIso) : 0;
        return tb - ta || b.year - a.year;
      })
      .slice(0, 14);
  }, [movies, recentSeriesCards]);

  const popularWeekMovies = useMemo(() => {
    return [...movies]
      .sort(
        (a, b) =>
          popularityScore(b.slug, statsMap) - popularityScore(a.slug, statsMap) ||
          b.rating - a.rating ||
          b.year - a.year
      )
      .slice(0, 12);
  }, [movies, statsMap]);

  const topRatedMovies = useMemo(() => {
    return [...movies]
      .sort(
        (a, b) =>
          b.rating - a.rating ||
          (statsMap[b.slug.toLowerCase()]?.likes || 0) -
            (statsMap[a.slug.toLowerCase()]?.likes || 0) ||
          b.year - a.year
      )
      .slice(0, 12);
  }, [movies, statsMap]);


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
    const yearFromNum = activeYearFrom ? Number(activeYearFrom) : 0;
    const yearToNum = activeYearTo ? Number(activeYearTo) : 0;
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
        if (!movieGenres.some((g) => normalizeRoText(g) === targetNorm)) return false;
      }

      if (activeSubDub === 'subtitled' && !movie.hasSubtitle) return false;
      if (activeSubDub === 'dubbed' && !movie.isDubbed) return false;

      if (activeAudioLang !== 'all' && (movie.audioLanguage || 'Engleză') !== activeAudioLang) return false;
      if (activeQuality !== 'all' && (movie.quality || 'Full HD') !== activeQuality) return false;
      if (activeCountry !== 'all' && (movie.country || '') !== activeCountry) return false;

      if (yearFromNum > 0 && movie.year < yearFromNum) return false;
      if (yearToNum > 0 && movie.year > yearToNum) return false;
      if (minRating > 0 && movie.rating < minRating) return false;

      if (!q) return true;
      const score = scoreMovieSearchMatch(movie, q);
      if (score <= 0) return false;
      scoreMap.set(movie.id, score);
      return true;
    });

    const sorted = [...list];
    if (q && activeSort === 'newest') {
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

    if (activeSort === 'popularity') {
      sorted.sort(
        (a, b) =>
          popularityScore(b.slug, statsMap) - popularityScore(a.slug, statsMap) ||
          b.rating - a.rating ||
          b.year - a.year
      );
    } else if (activeSort === 'rating') {
      sorted.sort(
        (a, b) =>
          b.rating - a.rating ||
          (statsMap[b.slug.toLowerCase()]?.likes || 0) -
            (statsMap[a.slug.toLowerCase()]?.likes || 0) ||
          b.year - a.year
      );
    } else if (activeSort === 'year_desc') {
      sorted.sort(
        (a, b) =>
          b.year - a.year ||
          (b.releaseDate || '').localeCompare(a.releaseDate || '') ||
          b.rating - a.rating
      );
    } else if (activeSort === 'title') {
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'ro'));
    } else {
      sorted.sort((a, b) => {
        const aIso = a.createdAtIso || a.updatedAtIso;
        const bIso = b.createdAtIso || b.updatedAtIso;
        const ta = aIso ? Date.parse(aIso) : 0;
        const tb = bIso ? Date.parse(bIso) : 0;
        return tb - ta || b.year - a.year;
      });
    }
    return sorted;
  }, [
    movies, searchQuery, activeMinRating, activeYearFrom, activeYearTo,
    activeSubDub, activeAudioLang, activeQuality, activeCountry,
    favoriteSlugs, historySlugs, viewMode, activeGenre, allowedGenreMatchers,
    activeSort, statsMap,
  ]);

  const alternativeSuggestions = useMemo(() => {
    if (filteredMovies.length > 0 || movies.length === 0) return [];
    const targetGenreNorm = activeGenre !== 'Toate' ? normalizeRoText(activeGenre) : '';
    const q = searchQuery.trim();
    const scored = movies.map((m) => {
      let score = 0;
      if (targetGenreNorm) {
        const mGenres = extractCanonicalGenres(m.genres, allowedGenreMatchers);
        if (mGenres.some((g) => normalizeRoText(g) === targetGenreNorm)) score += 30;
      }
      if (activeYearFrom && m.year >= Number(activeYearFrom)) score += 5;
      if (activeYearTo && m.year <= Number(activeYearTo)) score += 5;
      if (activeCountry !== 'all' && m.country === activeCountry) score += 8;
      if (q) score += scoreMovieSearchMatch(m, q);
      score += m.rating;
      score += Math.min(10, popularityScore(m.slug, statsMap) / 50);
      return { movie: m, score };
    });
    return scored
      .sort((a, b) => b.score - a.score || b.movie.rating - a.movie.rating)
      .slice(0, 5)
      .map((x) => x.movie);
  }, [
    activeCountry, activeGenre, activeYearFrom, activeYearTo,
    allowedGenreMatchers, filteredMovies.length, movies, searchQuery, statsMap,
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

  const setGenreCumulative = (nextGenre: string) => {
    setActiveGenre(nextGenre);
    setCurrentPage(1);
    syncUrlParams({ gen: nextGenre });
  };
  const setSubDubCumulative = (next: SubDubMode) => {
    setActiveSubDub(next);
    setCurrentPage(1);
    syncUrlParams({ sub: next });
  };
  const setAudioLangCumulative = (next: string) => {
    setActiveAudioLang(next);
    setCurrentPage(1);
    syncUrlParams({ lang: next });
  };
  const setQualityCumulative = (next: string) => {
    setActiveQuality(next);
    setCurrentPage(1);
    syncUrlParams({ qual: next });
  };
  const setCountryCumulative = (next: string) => {
    setActiveCountry(next);
    setCurrentPage(1);
    syncUrlParams({ country: next });
  };
  const setYearRangeCumulative = (from: string, to: string) => {
    let f = from;
    let t = to;
    if (f && t && Number(f) > Number(t)) {
      const tmp = f;
      f = t;
      t = tmp;
    }
    setActiveYearFrom(f);
    setActiveYearTo(t);
    setCurrentPage(1);
    syncUrlParams({ y1: f, y2: t });
  };
  const setMinRatingCumulative = (next: string) => {
    setActiveMinRating(next);
    setCurrentPage(1);
    syncUrlParams({ min: next });
  };
  const setSortCumulative = (next: SortMode) => {
    setActiveSort(next);
    setCurrentPage(1);
    syncUrlParams({ sort: next });
  };
  const setSearchCumulative = (next: string) => {
    setSearchQuery(next);
    setCurrentPage(1);
    syncUrlParams({ q: next });
  };

  const resetAllFilters = () => {
    const baseGenre = isGenrePage ? initialGenre : 'Toate';
    setViewMode('all');
    setActiveGenre(baseGenre);
    setActiveSubDub('all');
    setActiveAudioLang('all');
    setActiveQuality('all');
    setActiveCountry('all');
    setActiveYearFrom('');
    setActiveYearTo('');
    setActiveMinRating('0');
    setActiveSort('newest');
    setSearchQuery('');
    setCurrentPage(1);
    setCatalogSuggestOpen(false);
    if (typeof window !== 'undefined') {
      if (window.location.search) {
        window.history.replaceState(null, '', window.location.pathname);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const jumpToCatalogWithSort = (nextSort: SortMode, extra?: { y1?: string; y2?: string }) => {
    setViewMode('all');
    setActiveSort(nextSort);
    if (extra?.y1 !== undefined || extra?.y2 !== undefined) {
      setYearRangeCumulative(extra.y1 ?? activeYearFrom, extra.y2 ?? activeYearTo);
    } else {
      syncUrlParams({ view: 'all', sort: nextSort });
    }
    setCurrentPage(1);
    catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleBottomTab = (tab: 'home' | 'genres' | 'top' | 'favorites' | 'history') => {
    if (tab === 'home') {
      if (isEroticSection || isGenrePage) {
        router.push('/');
        return;
      }
      resetAllFilters();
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
    isEroticSection
      ? 'erotic'
      : viewMode === 'favorites'
        ? 'favorites'
        : viewMode === 'history'
          ? 'history'
          : isGenrePage
            ? 'genres'
            : 'home';

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];
    if (searchQuery.trim()) {
      chips.push({ key: 'q', label: `Căutare: „${searchQuery.trim()}”`, onRemove: () => setSearchCumulative('') });
    }
    if (activeGenre !== 'Toate' && !isGenrePage) {
      chips.push({ key: 'gen', label: `Gen: ${activeGenre}`, onRemove: () => setGenreCumulative('Toate') });
    }
    if (activeSubDub === 'subtitled') {
      chips.push({ key: 'sub', label: 'Subtitrat RO', onRemove: () => setSubDubCumulative('all') });
    } else if (activeSubDub === 'dubbed') {
      chips.push({ key: 'sub', label: 'Dublat RO', onRemove: () => setSubDubCumulative('all') });
    }
    if (activeAudioLang !== 'all') {
      chips.push({ key: 'lang', label: `Audio: ${activeAudioLang}`, onRemove: () => setAudioLangCumulative('all') });
    }
    if (activeQuality !== 'all') {
      chips.push({ key: 'qual', label: `Calitate: ${activeQuality}`, onRemove: () => setQualityCumulative('all') });
    }
    if (activeCountry !== 'all') {
      chips.push({ key: 'country', label: `Țară: ${activeCountry}`, onRemove: () => setCountryCumulative('all') });
    }
    if (activeYearFrom || activeYearTo) {
      const label =
        activeYearFrom && activeYearTo
          ? activeYearFrom === activeYearTo
            ? `An: ${activeYearFrom}`
            : `Ani: ${activeYearFrom}–${activeYearTo}`
          : activeYearFrom
            ? `De la: ${activeYearFrom}`
            : `Până în: ${activeYearTo}`;
      chips.push({ key: 'years', label, onRemove: () => setYearRangeCumulative('', '') });
    }
    if (activeMinRating !== '0') {
      chips.push({ key: 'min', label: `IMDb ${activeMinRating}+`, onRemove: () => setMinRatingCumulative('0') });
    }
    if (activeSort !== 'newest') {
      const sortLabel =
        activeSort === 'popularity'
          ? 'Sortare: Popularitate'
          : activeSort === 'rating'
            ? 'Sortare: Rating IMDb'
            : activeSort === 'year_desc'
              ? 'Sortare: An lansare'
              : 'Sortare: Titlu A–Z';
      chips.push({ key: 'sort', label: sortLabel, onRemove: () => setSortCumulative('newest') });
    }
    return chips;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeAudioLang, activeCountry, activeGenre, activeMinRating, activeQuality,
    activeSort, activeSubDub, activeYearFrom, activeYearTo, isGenrePage, searchQuery,
  ]);

  const hasActiveFilters =
    viewMode !== 'all' ||
    activeGenre !== 'Toate' ||
    activeSubDub !== 'all' ||
    activeAudioLang !== 'all' ||
    activeQuality !== 'all' ||
    activeCountry !== 'all' ||
    Boolean(activeYearFrom) ||
    Boolean(activeYearTo) ||
    activeMinRating !== '0' ||
    Boolean(searchQuery.trim());

  const showCleanHomeShowcase =
    viewMode === 'all' &&
    !hasActiveFilters &&
    activeSort === 'newest' &&
    !isGenrePage &&
    !isEroticSection &&
    movies.length > 0;

  const showHero = showCleanHomeShowcase && Boolean(activeHeroMovie);
  const showContinueWatching = showCleanHomeShowcase && continueWatchingItems.length > 0;

  const pageHeading =
    viewMode === 'favorites'
      ? { eyebrow: 'COLECȚIA TA', title: 'Filme salvate la Favorite' }
      : viewMode === 'history'
        ? { eyebrow: 'VIZIONATE RECENT', title: 'Istoric vizionări' }
        : isEroticSection && activeGenre === 'Toate'
          ? { eyebrow: 'ADULT ZONE · 18+ · ACCES CU CONT', title: 'Adult Zone (18+)' }
          : activeGenre !== 'Toate'
            ? { eyebrow: 'CATEGORIE', title: `Filme ${activeGenre} subtitrate în română` }
            : { eyebrow: 'CATALOG COMPLET', title: 'Descoperă și filtrează filme' };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--zf-bg)] text-[var(--zf-text)]">
      <SiteHeader
        searchQuery={searchQuery}
        onSearchChange={setSearchCumulative}
        onResetHome={isGenrePage || isEroticSection ? undefined : resetAllFilters}
        activeNav={activeNavTab}
      />

      <LiveStatsBar initialStats={initialLiveStats} />

      <main className="flex-1 w-full max-w-[1360px] mx-auto px-3 sm:px-6 pt-3 sm:pt-5 pb-24 md:pb-12 space-y-8 sm:space-y-10">
        {isEroticSection && (
          <section className="rounded-2xl border border-rose-500/35 bg-gradient-to-r from-[#1A0D13] via-[#13151C] to-[#11131A] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xl">
            <div className="space-y-1.5 max-w-2xl">
              <div className="inline-flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-extrabold uppercase tracking-wider">
                  <Lock className="w-3 h-3" />
                  Adult Zone · 18+
                </span>
                <span className="text-xs font-medium text-rose-200/80">
                  Acces restricționat · Doar cu cont gratuit
                </span>
              </div>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                Poți răsfoi descrierile și ratingurile fără cont, însă redarea video din Adult Zone (18+) este disponibilă exclusiv utilizatorilor autentificați.
              </p>
            </div>
            {!authLoading && (
              user ? (
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-bold text-emerald-300 whitespace-nowrap shrink-0">
                  Cont activ · Redare deblocată
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openAuthModal('login')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#e50914] hover:bg-[#f41622] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Intră în cont
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthModal('register')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-zinc-100 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Creează cont gratuit
                  </button>
                </div>
              )
            )}
          </section>
        )}

        {showHero && activeHeroMovie && (
          <section
            aria-label="Film reprezentativ"
            onMouseEnter={() => setHeroPaused(true)}
            onMouseLeave={() => setHeroPaused(false)}
            className="zf-hero-banner relative rounded-2xl sm:rounded-3xl overflow-hidden border border-white/10 bg-[#0b0b0b] min-h-[380px] sm:min-h-[430px] lg:min-h-[460px] flex items-end shadow-2xl shadow-black/60"
          >
            {(activeHeroMovie.backdropUrl || activeHeroMovie.posterUrl) && (
              (() => {
                const heroImg = getTmdbImageProps(
                  activeHeroMovie.backdropUrl || activeHeroMovie.posterUrl,
                  activeHeroMovie.backdropUrl ? 'backdrop' : 'poster_lg'
                );
                return (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    key={activeHeroMovie.id}
                    src={heroImg.src || activeHeroMovie.backdropUrl || activeHeroMovie.posterUrl}
                    srcSet={heroImg.srcSet}
                    sizes={heroImg.sizes}
                    alt={activeHeroMovie.title}
                    width={1280}
                    height={720}
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
                      activeHeroMovie.backdropUrl ? 'opacity-85' : 'opacity-45 blur-md scale-110'
                    }`}
                  />
                );
              })()
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/60 to-black/20" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#141414]/95 via-[#141414]/65 to-transparent" />

            {featuredMovies.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setHeroIndex((idx) => (idx - 1 + featuredMovies.length) % featuredMovies.length)
                  }
                  aria-label="Film recomandat anterior"
                  className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/50 hover:bg-black/80 border border-white/15 text-white items-center justify-center backdrop-blur-sm transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setHeroIndex((idx) => (idx + 1) % featuredMovies.length)}
                  aria-label="Următorul film recomandat"
                  className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/50 hover:bg-black/80 border border-white/15 text-white items-center justify-center backdrop-blur-sm transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            <div className="relative z-10 w-full p-5 sm:p-8 lg:p-10 flex flex-col md:flex-row md:items-end justify-between gap-5">
              <div className="space-y-3 max-w-2xl">
                <div className="flex items-center flex-wrap gap-2 text-[11px] font-bold">
                  <span className="px-2 py-0.5 rounded bg-[#e50914] text-white uppercase tracking-widest text-[10px] font-extrabold">
                    Recomandat
                  </span>
                  {activeHeroMovie.rating > 0 && (
                    <>
                      <span className="zf-streamit-hide inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black/70 border border-amber-400/40 text-amber-400 font-mono tabular-nums">
                        ★ {activeHeroMovie.rating.toFixed(1)}
                      </span>
                      <span className="zf-streamit-only zf-streamit-imdb-chip">
                        <span className="text-white font-mono tabular-nums text-xs">
                          {activeHeroMovie.rating.toFixed(1)}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-[3px] bg-[#ecba12] text-black text-[10px] font-black tracking-tight leading-none">
                          IMDb
                        </span>
                      </span>
                    </>
                  )}
                  {activeHeroMovie.isDubbed ? (
                    <span className="px-2 py-0.5 rounded bg-indigo-600/85 text-white">DUB RO</span>
                  ) : activeHeroMovie.hasSubtitle ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-600/85 text-white">SUB RO</span>
                  ) : null}
                  {activeHeroMovie.quality && (
                    <span className="px-2 py-0.5 rounded bg-white/15 border border-white/20 text-zinc-100 uppercase tracking-wider text-[10px]">
                      {activeHeroMovie.quality}
                    </span>
                  )}
                  {activeHeroMovie.year > 0 && (
                    <span className="text-zinc-200 font-mono">{activeHeroMovie.year}</span>
                  )}
                  {activeHeroMovie.duration > 0 && (
                    <span className="inline-flex items-center gap-1 text-zinc-200">
                      <Clock className="w-3 h-3" />
                      {formatDurationRo(activeHeroMovie.duration)}
                    </span>
                  )}
                </div>

                <h1 className="zf-hero-title font-display text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white [text-wrap:balance] drop-shadow">
                  {activeHeroMovie.title}
                </h1>

                {activeHeroMovie.genres.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {extractCanonicalGenres(activeHeroMovie.genres, allowedGenreMatchers)
                      .slice(0, 3)
                      .map((g) => (
                        <span
                          key={g}
                          className="px-2.5 py-0.5 rounded-full bg-white/10 backdrop-blur-sm border border-white/15 text-[11px] font-medium text-zinc-200"
                        >
                          {g}
                        </span>
                      ))}
                    {activeHeroMovie.country && (
                      <span className="text-xs text-zinc-300 ml-1">• {activeHeroMovie.country}</span>
                    )}
                  </div>
                )}

                {activeHeroMovie.description && (
                  <p className="text-xs sm:text-sm lg:text-[15px] text-zinc-200/90 leading-relaxed line-clamp-2 sm:line-clamp-3 max-w-xl">
                    {cleanSynopsis(activeHeroMovie.description)}
                  </p>
                )}

                <div className="pt-1.5 flex items-center flex-wrap gap-3.5 sm:gap-4">
                  <Link
                    href={`/film/${encodeURIComponent(activeHeroMovie.slug)}`}
                    className="zf-hero-cta inline-flex items-center gap-2 min-h-[44px] px-5 sm:px-6 py-2.5 sm:py-3 rounded-xl bg-[var(--zf-gold)] hover:bg-[var(--zf-gold-hover)] text-[var(--zf-gold-text)] text-xs sm:text-sm font-extrabold transition-colors shadow-xl"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Vizionează acum
                  </Link>
                  <Link
                    href={`/film/${encodeURIComponent(activeHeroMovie.slug)}#despre`}
                    className="zf-hero-cta-secondary inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 sm:py-3 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/20 text-white text-xs sm:text-sm font-bold transition-colors"
                  >
                    <Info className="w-4 h-4" />
                    Vezi detalii
                  </Link>
                </div>
              </div>

              {activeHeroMovie.posterUrl && (
                <Link
                  href={`/film/${encodeURIComponent(activeHeroMovie.slug)}`}
                  className="zf-streamit-hide hidden md:block w-[132px] lg:w-[152px] shrink-0 rounded-xl overflow-hidden border border-white/25 shadow-2xl hover:scale-[1.03] transition-transform"
                >
                  <PosterThumbnail src={activeHeroMovie.posterUrl} alt={activeHeroMovie.title} size="lg" />
                </Link>
              )}

              {/* Streamit-only bottom-right 16:9 thumbnail switcher strip */}
              {featuredMovies.length > 1 && (
                <div className="hidden md:block shrink-0">
                  <div className="zf-streamit-only items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setHeroIndex((idx) => (idx - 1 + featuredMovies.length) % featuredMovies.length)
                    }
                    aria-label="Slide anterior"
                    className="w-7 h-7 rounded-full border border-white/30 bg-black/55 hover:bg-[#e50914] hover:border-[#e50914] text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-2">
                    {featuredMovies.slice(0, 4).map((m, idx) => {
                      const thumbUrl = m.backdropUrl || m.posterUrl;
                      const isActive = idx === safeHeroIndex;
                      return (
                        <button
                          key={`thumb-${m.id}`}
                          type="button"
                          onClick={() => setHeroIndex(idx)}
                          aria-label={`Selectează ${m.title}`}
                          className={`relative w-24 lg:w-28 aspect-video rounded-[4px] overflow-hidden border-2 transition-all cursor-pointer shrink-0 ${
                            isActive
                              ? 'border-white opacity-100 scale-[1.03]'
                              : 'border-white/15 opacity-60 hover:opacity-90'
                          }`}
                        >
                          {thumbUrl && (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={thumbUrl}
                              alt={m.title}
                              width={160}
                              height={90}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setHeroIndex((idx) => (idx + 1) % featuredMovies.length)}
                    aria-label="Slide următor"
                    className="w-7 h-7 rounded-full border border-white/30 bg-black/55 hover:bg-[#e50914] hover:border-[#e50914] text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  </div>
                </div>
              )}
            </div>

            {featuredMovies.length > 1 && (
              <div className="zf-streamit-hide zf-streamit-dots-keep-mobile absolute bottom-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1">
                {featuredMovies.map((m, idx) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-label={`Afișează filmul recomandat ${idx + 1}: ${m.title}`}
                    onClick={() => setHeroIndex(idx)}
                    className="w-7 h-7 flex items-center justify-center cursor-pointer focus:outline-none"
                  >
                    <span
                      className={`h-1.5 rounded-full ${
                        idx === safeHeroIndex
                          ? 'w-5 bg-[#d80712]'
                          : 'w-2 bg-white/60 hover:bg-white/90'
                      }`}
                    />
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {showContinueWatching && (
          <section aria-label="Continuă vizionarea" className="space-y-3">
            <h2 className="font-display text-base sm:text-lg font-extrabold text-[var(--zf-text)] inline-flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-[var(--zf-accent-text)]" />
              Continuă de unde ai rămas
            </h2>
            <div className="flex items-stretch gap-3.5 overflow-x-auto no-scrollbar pb-1">
              {continueWatchingItems.map(({ movie, progress }) => {
                const pct = Math.min(99, Math.max(2, Math.round((progress.currentTime / progress.duration) * 100)));
                return (
                  <div
                    key={movie.slug}
                    className="group relative w-[240px] sm:w-[275px] shrink-0 rounded-xl overflow-hidden bg-[var(--zf-surface)] border border-[var(--zf-border)] hover:border-[var(--zf-gold)] transition-colors"
                  >
                    <Link href={`/film/${encodeURIComponent(movie.slug)}`} className="block">
                      <div className="relative aspect-video bg-[#0c0e14] overflow-hidden">
                        {(movie.backdropUrl || movie.posterUrl) && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={
                              getTmdbImageProps(
                                movie.backdropUrl || movie.posterUrl,
                                movie.backdropUrl ? 'backdrop' : 'poster_lg'
                              ).src ||
                              movie.backdropUrl ||
                              movie.posterUrl
                            }
                            srcSet={
                              getTmdbImageProps(
                                movie.backdropUrl || movie.posterUrl,
                                movie.backdropUrl ? 'backdrop' : 'poster_lg'
                              ).srcSet
                            }
                            sizes="(max-width: 640px) 240px, 275px"
                            alt={movie.title}
                            width={480}
                            height={270}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-300"
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                        <span className="absolute inset-0 flex items-center justify-center">
                          <span className="w-10 h-10 rounded-full bg-[var(--zf-gold)] text-[var(--zf-gold-text)] flex items-center justify-center shadow-lg">
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </span>
                        </span>
                        <span className="absolute bottom-2 left-2.5 text-[11px] font-mono font-bold text-white bg-black/70 px-1.5 py-0.5 rounded">
                          {formatPlaybackTime(progress.currentTime)} / {formatPlaybackTime(progress.duration)}
                        </span>
                        <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                          <div className="h-full bg-[#e50914]" style={{ width: `${pct}%` }} />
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

        {showCleanHomeShowcase && (
          <div className="space-y-8 sm:space-y-10">
            <MovieRowSection
              id="adaugate-recent"
              eyebrow="NOUTĂȚI"
              title="Adăugate recent"
              icon={<Sparkles className="w-3.5 h-3.5" />}
              movies={recentlyAddedMovies}
              allowedGenreMatchers={allowedGenreMatchers}
              statsMap={statsMap}
              onViewAll={() => jumpToCatalogWithSort('newest')}
            />
            <MovieRowSection
              id="populare-saptamana"
              eyebrow="TRENDING"
              title="Populare săptămâna aceasta"
              icon={<Flame className="w-3.5 h-3.5" />}
              movies={popularWeekMovies}
              allowedGenreMatchers={allowedGenreMatchers}
              statsMap={statsMap}
              showViews
              showTopRank
              onViewAll={() => jumpToCatalogWithSort('popularity')}
            />
            <MovieRowSection
              id="cele-mai-apreciate"
              eyebrow="TOP IMDb"
              title="Cele mai apreciate"
              icon={<Star className="w-3.5 h-3.5 fill-current" />}
              movies={topRatedMovies}
              allowedGenreMatchers={allowedGenreMatchers}
              statsMap={statsMap}
              onViewAll={() => jumpToCatalogWithSort('rating')}
            />
          </div>
        )}

        <section id="catalog" ref={catalogRef} className="space-y-4 sm:space-y-5 scroll-mt-24 pt-2">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <p className="text-[11px] sm:text-xs font-extrabold tracking-widest uppercase text-[var(--zf-accent-text)]">
                {pageHeading.eyebrow}
              </p>
              {showHero ? (
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--zf-text)]">
                  {pageHeading.title}
                </h2>
              ) : (
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--zf-text)]">
                  {pageHeading.title}
                </h1>
              )}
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
                  Filtre{activeFilterChips.length > 0 ? ` (${activeFilterChips.length})` : ''}
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${mobileFiltersOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              )}
            </div>
          </div>

          {viewMode === 'all' && (
            <div className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] p-4 sm:p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                <div ref={catalogSearchWrapRef} className="relative flex-1 min-w-0">
                  <div className="relative flex items-center">
                    <Search className="w-4 h-4 text-[var(--zf-muted)] absolute left-3.5 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onFocus={() => {
                        if (searchQuery.trim().length >= 2) setCatalogSuggestOpen(true);
                      }}
                      onChange={(e) => {
                        setSearchCumulative(e.target.value);
                        setCatalogSuggestOpen(e.target.value.trim().length >= 2);
                      }}
                      placeholder="Caută rapid un film, actor, gen sau an..."
                      aria-label="Caută în catalogul de filme"
                      className="w-full h-11 pl-10 pr-9 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] focus:border-[var(--zf-gold)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none transition-colors"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchCumulative('');
                          setCatalogSuggestOpen(false);
                        }}
                        aria-label="Șterge căutarea"
                        className="absolute right-2.5 p-1 rounded-full text-[var(--zf-muted)] hover:text-[var(--zf-text)] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {catalogSuggestOpen && searchQuery.trim().length >= 2 && (
                    <div
                      role="listbox"
                      aria-label="Sugestii rapide de căutare"
                      className="absolute left-0 right-0 mt-2 rounded-2xl border border-[var(--zf-border-strong)] bg-[var(--zf-surface)] shadow-2xl shadow-black/70 overflow-hidden z-40"
                    >
                      {instantSuggestions.length > 0 ? (
                        <ul className="divide-y divide-[var(--zf-border)] max-h-[380px] overflow-y-auto">
                          {instantSuggestions.map((item) => (
                            <li key={`${item.kind}-${item.slug}`}>
                              <Link
                                href={item.href}
                                onClick={() => setCatalogSuggestOpen(false)}
                                className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-[var(--zf-surface-2)] transition-colors"
                              >
                                <div className="w-10 h-14 rounded-lg overflow-hidden bg-[var(--zf-surface-2)] shrink-0">
                                  <PosterThumbnail src={item.posterUrl} alt={item.title} size="sm" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-bold text-[var(--zf-text)] truncate">
                                    {item.title}
                                  </p>
                                  <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-[var(--zf-muted)] mt-0.5">
                                    {item.kind === 'series' && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#e50914]/20 text-[#ff6b72] font-bold text-[10px]">
                                        <Tv className="w-2.5 h-2.5" />
                                        Serial
                                      </span>
                                    )}
                                    {item.year > 0 && <span className="font-mono">{item.year}</span>}
                                    {item.rating > 0 && (
                                      <span className="text-amber-400 font-mono font-bold">
                                        ★ {item.rating.toFixed(1)}
                                      </span>
                                    )}
                                    {item.genres.length > 0 && (
                                      <span className="truncate">{item.genres.join(' · ')}</span>
                                    )}
                                    {item.isDubbed ? (
                                      <span className="px-1 py-0.5 rounded bg-indigo-600/80 text-white text-[9px] font-bold">
                                        DUB RO
                                      </span>
                                    ) : item.hasSubtitle ? (
                                      <span className="px-1 py-0.5 rounded bg-emerald-600/80 text-white text-[9px] font-bold">
                                        SUB RO
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div className="p-4 text-center text-xs text-[var(--zf-muted)]">
                          Nicio sugestie instantanee pentru „{searchQuery.trim()}”. Vezi sugestiile alternative mai jos.
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                  {YEAR_PRESETS.map((preset) => {
                    const selected = activeYearFrom === preset.from && activeYearTo === preset.to;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setYearRangeCumulative(preset.from, preset.to)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          selected
                            ? 'bg-[var(--zf-gold)] text-[var(--zf-gold-text)] border-[var(--zf-gold)]'
                            : 'bg-[var(--zf-surface-2)] text-[var(--zf-text-soft)] border-[var(--zf-border)] hover:border-[var(--zf-gold)]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {!isGenrePage && populatedGenres.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    onClick={() => setGenreCumulative('Toate')}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeGenre === 'Toate'
                        ? 'bg-[var(--zf-gold)] text-[var(--zf-gold-text)] border-[var(--zf-gold)]'
                        : 'bg-[var(--zf-surface-2)] text-[var(--zf-text-soft)] border-[var(--zf-border)] hover:border-[var(--zf-gold)]'
                    }`}
                  >
                    Toate genurile
                  </button>
                  {populatedGenres.map((g) => {
                    const selected = normalizeRoText(activeGenre) === normalizeRoText(g.name);
                    return (
                      <button
                        key={g.name}
                        type="button"
                        onClick={() => setGenreCumulative(selected ? 'Toate' : g.name)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          selected
                            ? 'bg-[var(--zf-gold)] text-[var(--zf-gold-text)] border-[var(--zf-gold)]'
                            : 'bg-[var(--zf-surface-2)] text-[var(--zf-text-soft)] border-[var(--zf-border)] hover:border-[var(--zf-gold)]'
                        }`}
                      >
                        {g.name}
                      </button>
                    );
                  })}
                </div>
              )}

              <div
                className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-8 gap-2.5 sm:gap-3 pt-1 ${
                  mobileFiltersOpen ? 'grid' : 'hidden md:grid'
                }`}
              >
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--zf-muted)]">Gen</span>
                  <select
                    aria-label="Filtru gen"
                    value={activeGenre}
                    onChange={(e) => setGenreCumulative(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs font-medium text-[var(--zf-text)] focus:outline-none focus:border-[var(--zf-gold)] cursor-pointer"
                  >
                    <option value="Toate">Toate genurile</option>
                    {populatedGenres.map((g) => (
                      <option key={g.name} value={g.name}>
                        {g.name} ({g.count})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--zf-muted)]">Sub / Dub</span>
                  <select
                    aria-label="Filtru subtitrare sau dublaj"
                    value={activeSubDub}
                    onChange={(e) => setSubDubCumulative(normalizeSubParam(e.target.value))}
                    className="w-full h-10 px-2.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs font-medium text-[var(--zf-text)] focus:outline-none focus:border-[var(--zf-gold)] cursor-pointer"
                  >
                    <option value="all">Toate</option>
                    <option value="subtitled">Subtitrat RO ({subDubCounts.subtitled})</option>
                    <option value="dubbed">Dublat RO ({subDubCounts.dubbed})</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--zf-muted)]">Limbă audio</span>
                  <select
                    aria-label="Filtru limbă audio"
                    value={activeAudioLang}
                    onChange={(e) => setAudioLangCumulative(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs font-medium text-[var(--zf-text)] focus:outline-none focus:border-[var(--zf-gold)] cursor-pointer"
                  >
                    <option value="all">Toate limbile</option>
                    {populatedLanguages.map((l) => (
                      <option key={l.name} value={l.name}>
                        {l.name} ({l.count})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--zf-muted)]">Calitate</span>
                  <select
                    aria-label="Filtru calitate"
                    value={activeQuality}
                    onChange={(e) => setQualityCumulative(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs font-medium text-[var(--zf-text)] focus:outline-none focus:border-[var(--zf-gold)] cursor-pointer"
                  >
                    <option value="all">Toate</option>
                    {QUALITIES.map((q) => (
                      <option key={q} value={q}>
                        {q} ({qualityCounts.get(q) || 0})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--zf-muted)]">Țară</span>
                  <select
                    aria-label="Filtru țară"
                    value={activeCountry}
                    onChange={(e) => setCountryCumulative(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs font-medium text-[var(--zf-text)] focus:outline-none focus:border-[var(--zf-gold)] cursor-pointer"
                  >
                    <option value="all">Toate țările</option>
                    {populatedCountries.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name} ({c.count})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--zf-muted)]">An de la</span>
                  <select
                    aria-label="An lansare de la"
                    value={activeYearFrom}
                    onChange={(e) => setYearRangeCumulative(e.target.value, activeYearTo)}
                    className="w-full h-10 px-2.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs font-medium text-[var(--zf-text)] focus:outline-none focus:border-[var(--zf-gold)] cursor-pointer"
                  >
                    <option value="">Oricare</option>
                    {availableYears.map((y) => (
                      <option key={y} value={String(y)}>
                        {y}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--zf-muted)]">An până la</span>
                  <select
                    aria-label="An lansare până la"
                    value={activeYearTo}
                    onChange={(e) => setYearRangeCumulative(activeYearFrom, e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs font-medium text-[var(--zf-text)] focus:outline-none focus:border-[var(--zf-gold)] cursor-pointer"
                  >
                    <option value="">Oricare</option>
                    {availableYears.map((y) => (
                      <option key={y} value={String(y)}>
                        {y}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--zf-muted)]">IMDb minim</span>
                  <select
                    aria-label="Filtru rating IMDb minim"
                    value={activeMinRating}
                    onChange={(e) => setMinRatingCumulative(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs font-medium text-[var(--zf-text)] focus:outline-none focus:border-[var(--zf-gold)] cursor-pointer"
                  >
                    <option value="0">Orice notă</option>
                    <option value="6">IMDb 6+</option>
                    <option value="7">IMDb 7+</option>
                    <option value="8">IMDb 8+</option>
                    <option value="9">IMDb 9+</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--zf-border)]">
                <div className="flex items-center flex-wrap gap-1.5 min-w-0 flex-1">
                  {activeFilterChips.length > 0 ? (
                    <>
                      {activeFilterChips.map((chip) => (
                        <button
                          key={chip.key}
                          type="button"
                          onClick={chip.onRemove}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--zf-accent-soft)] border border-[var(--zf-gold)]/50 text-[var(--zf-text)] text-xs font-semibold hover:bg-[var(--zf-surface-2)] transition-colors cursor-pointer"
                        >
                          <span>{chip.label}</span>
                          <X className="w-3 h-3 text-[var(--zf-accent-text)]" />
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={resetAllFilters}
                        className="text-xs font-bold text-[var(--zf-accent-text)] hover:underline px-1.5 cursor-pointer"
                      >
                        Resetează toate
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-[var(--zf-muted)]">
                      Combină liber oricâte filtre — se aplică instant fără să se reseteze între ele.
                    </span>
                  )}
                </div>

                <label className="inline-flex items-center gap-2 shrink-0">
                  <span className="text-xs font-medium text-[var(--zf-muted)] whitespace-nowrap">
                    Sortare:
                  </span>
                  <select
                    aria-label="Sortare rezultate"
                    value={activeSort}
                    onChange={(e) => setSortCumulative(normalizeSortParam(e.target.value))}
                    className="h-9 px-3 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs font-bold text-[var(--zf-text)] focus:outline-none focus:border-[var(--zf-gold)] cursor-pointer"
                  >
                    <option value="newest">Data adăugării</option>
                    <option value="popularity">Popularitate</option>
                    <option value="rating">Rating IMDb</option>
                    <option value="year_desc">An lansare</option>
                    <option value="title">Titlu A–Z</option>
                  </select>
                </label>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 flex items-center justify-between gap-4">
              <p className="text-sm text-rose-300">{error}</p>
              <button
                type="button"
                onClick={loadCatalog}
                className="px-3.5 py-2 rounded-lg bg-[var(--zf-gold)] text-[var(--zf-gold-text)] text-xs font-bold cursor-pointer"
              >
                Reîncearcă
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-4 gap-y-6 sm:gap-x-6 sm:gap-y-8">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="space-y-2.5 animate-pulse">
                  <div className="w-full aspect-[2/3] rounded-xl bg-[var(--zf-surface-2)]" />
                  <div className="h-4 w-4/5 rounded bg-[var(--zf-surface-2)]" />
                  <div className="h-3 w-1/2 rounded bg-[var(--zf-surface)]" />
                </div>
              ))}
            </div>
          ) : paginatedMovies.length === 0 ? (
            <div className="space-y-8">
              <div className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] px-6 py-12 text-center space-y-4">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-[var(--zf-accent-text)]">
                  {viewMode === 'favorites' ? (
                    <Heart className="w-5 h-5" />
                  ) : viewMode === 'history' ? (
                    <History className="w-5 h-5" />
                  ) : (
                    <Film className="w-5 h-5" />
                  )}
                </div>
                <div className="max-w-lg mx-auto space-y-1.5">
                  <h2 className="font-display text-base sm:text-lg font-bold text-[var(--zf-text)]">
                    {viewMode === 'favorites'
                      ? 'Nu ai adăugat încă filme la Favorite'
                      : viewMode === 'history'
                        ? 'Nu ai vizionat încă niciun film'
                        : 'Niciun film nu corespunde combinației tale de filtre'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--zf-muted)]">
                    {viewMode === 'favorites'
                      ? 'Apasă butonul Favorite pe pagina unui film pentru a-l salva aici.'
                      : viewMode === 'history'
                        ? 'Filmele deschise vor apărea automat aici.'
                        : activeFilterChips.length > 0
                          ? `Filtre active: ${activeFilterChips.map((c) => c.label).join(' · ')}. Elimină unul dintre criterii sau cere filmul dorit.`
                          : 'Încearcă să resetezi filtrele sau să ceri adăugarea filmului dorit.'}
                  </p>
                </div>
                <div className="flex items-center justify-center gap-3 flex-wrap">
                  {(hasActiveFilters || activeSort !== 'newest') && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="px-4 py-2 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs sm:text-sm font-bold text-[var(--zf-text)] hover:border-[var(--zf-gold)] cursor-pointer"
                    >
                      Resetează toate filtrele
                    </button>
                  )}
                  <Link
                    href={viewMode === 'favorites' || viewMode === 'history' ? '/' : '/cere-film'}
                    className="px-4 py-2 rounded-xl bg-[var(--zf-gold)] hover:bg-[var(--zf-gold-hover)] text-[var(--zf-gold-text)] text-xs sm:text-sm font-extrabold"
                  >
                    {viewMode === 'favorites' || viewMode === 'history'
                      ? 'Explorează filme'
                      : 'Cere un film'}
                  </Link>
                </div>
              </div>

              {alternativeSuggestions.length > 0 && (
                <div className="space-y-4">
                  <div className="space-y-0.5">
                    <p className="text-[11px] font-extrabold uppercase tracking-widest text-[var(--zf-accent-text)]">
                      RECOMANDĂRI
                    </p>
                    <h3 className="font-display text-lg sm:text-xl font-extrabold text-[var(--zf-text)]">
                      Sugestii alternative pentru tine
                    </h3>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-4 gap-y-6 sm:gap-x-6">
                    {alternativeSuggestions.map((movie) => {
                      const cleanGenres = extractCanonicalGenres(movie.genres, allowedGenreMatchers);
                      return (
                        <MoviePosterCard
                          key={`alt-${movie.id}`}
                          movie={movie}
                          subtitleGenres={cleanGenres.length > 0 ? cleanGenres.slice(0, 2) : movie.genres.slice(0, 2)}
                          viewsCount={statsMap[movie.slug.toLowerCase()]?.views ?? 0}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-4 gap-y-6 sm:gap-x-6 sm:gap-y-8">
                {paginatedMovies.map((movie, idx) => {
                  const cleanGenres = extractCanonicalGenres(movie.genres, allowedGenreMatchers);
                  const subtitleGenres =
                    cleanGenres.length > 0 ? cleanGenres.slice(0, 2) : movie.genres.slice(0, 2);
                  return (
                    <MoviePosterCard
                      key={movie.id}
                      movie={movie}
                      subtitleGenres={subtitleGenres}
                      priority={idx < 5 && !showHero}
                      viewsCount={statsMap[movie.slug.toLowerCase()]?.views ?? 0}
                    />
                  );
                })}
              </div>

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
                    className="w-10 h-10 rounded-full bg-[var(--zf-surface)] border border-[var(--zf-border)] flex items-center justify-center text-[var(--zf-text)] hover:border-[var(--zf-gold)] disabled:opacity-40 cursor-pointer"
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
                          ? 'bg-[var(--zf-gold)] text-[var(--zf-gold-text)]'
                          : 'bg-[var(--zf-surface)] border border-[var(--zf-border)] text-[var(--zf-text-soft)] hover:border-[var(--zf-gold)]'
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
                    className="w-10 h-10 rounded-full bg-[var(--zf-surface)] border border-[var(--zf-border)] flex items-center justify-center text-[var(--zf-text)] hover:border-[var(--zf-gold)] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {!loading && movies.length > 0 && (
          <section
            id="top"
            ref={topSectionRef}
            aria-label="Top filme"
            className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 scroll-mt-24"
          >
            <div className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] p-5 space-y-4">
              <div className="space-y-0.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--zf-accent-text)]">
                  TOP 5
                </p>
                <h2 className="font-display text-lg font-extrabold text-[var(--zf-text)]">
                  Cele mai vizionate
                </h2>
              </div>
              <ol className="divide-y divide-[var(--zf-border)]">
                {mostViewedTop.map((movie, idx) => {
                  const views = statsMap[movie.slug.toLowerCase()]?.views || 0;
                  return (
                    <li key={`views-${movie.id}`}>
                      <Link
                        href={`/film/${encodeURIComponent(movie.slug)}`}
                        className="py-2.5 flex items-center gap-3 group"
                      >
                        <span className="w-6 text-base font-extrabold font-mono text-[var(--zf-accent-text)] shrink-0">
                          {idx + 1}
                        </span>
                        <div className="w-10 h-14 rounded-lg overflow-hidden bg-[var(--zf-surface-2)] shrink-0">
                          <PosterThumbnail src={movie.posterUrl} alt={movie.title} size="sm" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-[var(--zf-text)] truncate group-hover:text-[var(--zf-accent-text)] transition-colors">
                            {movie.title}
                          </p>
                          <p className="text-xs text-[var(--zf-muted)] truncate">
                            {movie.year}
                            {movie.genres.length > 0 ? ` · ${movie.genres[0]}` : ''}
                          </p>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-[var(--zf-muted)] shrink-0">
                          {views} viz.
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] p-5 space-y-4">
              <div className="space-y-0.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--zf-accent-text)]">
                  TOP 5
                </p>
                <h2 className="font-display text-lg font-extrabold text-[var(--zf-text)]">
                  Top voturi & IMDb
                </h2>
              </div>
              <ol className="divide-y divide-[var(--zf-border)]">
                {mostLikedTop.map((movie, idx) => {
                  const likes = statsMap[movie.slug.toLowerCase()]?.likes || 0;
                  return (
                    <li key={`likes-${movie.id}`}>
                      <Link
                        href={`/film/${encodeURIComponent(movie.slug)}`}
                        className="py-2.5 flex items-center gap-3 group"
                      >
                        <span className="w-6 text-base font-extrabold font-mono text-[var(--zf-accent-text)] shrink-0">
                          {idx + 1}
                        </span>
                        <div className="w-10 h-14 rounded-lg overflow-hidden bg-[var(--zf-surface-2)] shrink-0">
                          <PosterThumbnail src={movie.posterUrl} alt={movie.title} size="sm" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-[var(--zf-text)] truncate group-hover:text-[var(--zf-accent-text)] transition-colors">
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
                  className="flex items-center justify-between gap-2 px-4 py-3.5 rounded-xl bg-[var(--zf-surface)] border border-[var(--zf-border)] hover:border-[var(--zf-gold)] transition-colors text-left group"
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

        <section className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-gold)]/30 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[var(--zf-gold)] hover:bg-[var(--zf-gold-hover)] text-[var(--zf-gold-text)] text-sm font-extrabold transition-colors whitespace-nowrap shrink-0"
          >
            <MessageSquarePlus className="w-4 h-4" />
            Cere un film
          </Link>
        </section>
      </main>

      {initialPremiumConfig && (
        <PremiumScrollModal
          config={initialPremiumConfig}
          isHomeDefaultView={
            sectionMode === 'sfw' &&
            !isGenrePage &&
            viewMode === 'all' &&
            !searchQuery.trim() &&
            activeGenre === 'Toate'
          }
        />
      )}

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
