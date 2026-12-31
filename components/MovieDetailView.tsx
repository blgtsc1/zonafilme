'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Clock,
  Eye,
  Film,
  Flag,
  Heart,
  Loader2,
  Lock,
  Play,
  Share2,
  Star,
  ThumbsDown,
  ThumbsUp,
  X,
  Youtube,
} from 'lucide-react';
import { trackAnalyticsEvent } from '@/lib/analyticsClient';
import { sendLiveStatsAction, sendLiveStatsBeacon } from '@/lib/liveStatsClient';
import type { MovieEngagementStats, ReactionType } from '@/lib/communityTypes';
import { isEroticMovie, type Movie } from '@/lib/movieTypes';
import {
  detectWatchSourceType,
  extractYouTubeEmbedUrl,
  isSafeExternalUrl,
  type WatchSourceType,
} from '@/lib/mediaUrl';
import { formatDisplayTitle, genreToSlug } from '@/lib/genreSlug';
import {
  formatDurationRo,
  getFavoriteSlugs,
  getVisitorId,
  getWatchProgress,
  recordWatchHistory,
  saveWatchProgress,
  toggleFavoriteSlug,
} from '@/lib/userLibrary';
import { CommentsSection } from './CommentsSection';
import { HlsVideoPlayer, type ExternalSubtitleTrack } from './HlsVideoPlayer';
import { PosterThumbnail } from './PosterThumbnail';
import { useUserAuth } from './UserAuthProvider';
import {
  WATCH_NUDGE_STORAGE_KEY,
  WatchAccountNoticeBanner,
  WatchAuthPromptModal,
} from './WatchLoginGate';

interface MovieDetailViewProps {
  movie: Movie;
  allMovies: Movie[];
  statsMap?: Record<string, MovieEngagementStats>;
  initialTab?: 'watch' | 'trailer';
  onSelectMovie?: (movie: Movie) => void;
  onSelectGenre?: (genre: string) => void;
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function MovieDetailView({
  movie,
  allMovies,
  statsMap,
  initialTab = 'watch',
  onSelectMovie,
  onSelectGenre,
}: MovieDetailViewProps) {
  const isAdultMovie = useMemo(() => isEroticMovie(movie), [movie]);
  const { user, loading: authLoading, openAuthModal, getIdToken } = useUserAuth();
  const [tokenNonce, setTokenNonce] = useState(0);
  const [watchAuthPromptOpen, setWatchAuthPromptOpen] = useState(false);
  const showWatchAuthModal = watchAuthPromptOpen && !user && !isAdultMovie;

  // Non-blocking centered reminder once per session for logged-out visitors
  useEffect(() => {
    if (isAdultMovie || authLoading || user) return;
    try {
      if (window.sessionStorage.getItem(WATCH_NUDGE_STORAGE_KEY) === '1') return;
    } catch {
      // ignore storage errors
    }
    const timer = window.setTimeout(() => {
      setWatchAuthPromptOpen(true);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [authLoading, isAdultMovie, user]);

  const dismissWatchAuthPrompt = useCallback(() => {
    try {
      window.sessionStorage.setItem(WATCH_NUDGE_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setWatchAuthPromptOpen(false);
  }, []);

  const [resolvedWatchState, setResolvedWatchState] = useState<{
    slug: string;
    url: string;
    sourceType: WatchSourceType;
    loading: boolean;
    error: string | null;
  }>({ slug: '', url: '', sourceType: 'none', loading: false, error: null });

  const hasPotentialStream =
    Boolean(movie.watchUrl.trim()) || movie.hasWatchStream !== false;

  useEffect(() => {
    if (movie.watchUrl.trim() || !hasPotentialStream) return;
    if (isAdultMovie && (authLoading || !user)) return;

    let active = true;
    const timerId = window.setTimeout(() => {
      if (!active) return;
      setResolvedWatchState({
        slug: movie.slug,
        url: '',
        sourceType: 'none',
        loading: true,
        error: null,
      });
      void (async () => {
        try {
          const headers: HeadersInit = {};
          if (isAdultMovie || user) {
            const token = await getIdToken();
            if (!active) return;
            if (isAdultMovie && !token) {
              setResolvedWatchState({
                slug: movie.slug,
                url: '',
                sourceType: 'none',
                loading: false,
                error: 'Autentifică-te din nou pentru a debloca redarea.',
              });
              return;
            }
            if (token) {
              headers.Authorization = `Bearer ${token}`;
            }
          }

          const res = await fetch(
            `/api/movies/watch-source?slug=${encodeURIComponent(movie.slug)}`,
            {
              headers,
              cache: 'no-store',
            }
          );
          const data = (await res.json().catch(() => null)) as
            | { ok?: boolean; watchUrl?: string; sourceType?: WatchSourceType; error?: string }
            | null;
          if (!active) return;
          if (!res.ok || !data?.watchUrl) {
            setResolvedWatchState({
              slug: movie.slug,
              url: '',
              sourceType: 'none',
              loading: false,
              error: data?.error || 'Nu s-a putut încărca sursa video.',
            });
            return;
          }
          const resolvedUrl = data.watchUrl.trim();
          const resolvedType = data.sourceType || detectWatchSourceType(resolvedUrl);
          setResolvedWatchState({
            slug: movie.slug,
            url: resolvedUrl,
            sourceType: resolvedType,
            loading: false,
            error: null,
          });
        } catch {
          if (!active) return;
          setResolvedWatchState({
            slug: movie.slug,
            url: '',
            sourceType: 'none',
            loading: false,
            error: 'Eroare de rețea la pregătirea redării.',
          });
        }
      })();
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timerId);
    };
  }, [authLoading, getIdToken, hasPotentialStream, isAdultMovie, movie.slug, movie.watchUrl, tokenNonce, user]);

  const effectiveWatchUrl = useMemo(() => {
    if (isAdultMovie && !user) return '';
    if (movie.watchUrl.trim()) return movie.watchUrl.trim();
    return resolvedWatchState.slug === movie.slug ? resolvedWatchState.url.trim() : '';
  }, [isAdultMovie, movie.slug, movie.watchUrl, resolvedWatchState, user]);

  const isLoadingWatchSource =
    !movie.watchUrl.trim() &&
    hasPotentialStream &&
    (isAdultMovie
      ? authLoading ||
        (Boolean(user) &&
          (resolvedWatchState.slug !== movie.slug || resolvedWatchState.loading))
      : resolvedWatchState.slug !== movie.slug || resolvedWatchState.loading);

  const watchUnlockError =
    resolvedWatchState.slug === movie.slug && (!isAdultMovie || Boolean(user))
      ? resolvedWatchState.error
      : null;

  const youtubeEmbed = useMemo(() => extractYouTubeEmbedUrl(movie.trailerUrl), [movie.trailerUrl]);
  const watchSourceType = useMemo(() => {
    if (effectiveWatchUrl) {
      if (resolvedWatchState.slug === movie.slug && resolvedWatchState.sourceType !== 'none') {
        return resolvedWatchState.sourceType;
      }
      return detectWatchSourceType(effectiveWatchUrl);
    }
    return movie.watchSourceType || 'none';
  }, [effectiveWatchUrl, movie.slug, movie.watchSourceType, resolvedWatchState]);
  const hasWatchUrl = hasPotentialStream && (Boolean(effectiveWatchUrl) || isLoadingWatchSource);
  const watchAsYoutube = useMemo(
    () => extractYouTubeEmbedUrl(effectiveWatchUrl),
    [effectiveWatchUrl]
  );
  const hasTrailer = Boolean(youtubeEmbed || isSafeExternalUrl(movie.trailerUrl));

  const resolvedInitialTab: 'watch' | 'trailer' =
    initialTab === 'trailer' && hasTrailer
      ? 'trailer'
      : hasWatchUrl || isAdultMovie
        ? 'watch'
        : hasTrailer
          ? 'trailer'
          : 'watch';

  const [activeTab, setActiveTab] = useState<'watch' | 'trailer'>(resolvedInitialTab);
  const [progressState, setProgressState] = useState<{
    slug: string;
    sec: number;
    ready: boolean;
  }>({ slug: '', sec: 0, ready: false });
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<
    'broken_stream' | 'subtitle_issue' | 'audio_quality' | 'wrong_movie'
  >('broken_stream');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportMessage, setReportMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const timerId = window.setTimeout(() => {
      const saved = getWatchProgress(movie.slug);
      setProgressState({
        slug: movie.slug,
        sec: saved && saved.currentTime >= 15 ? saved.currentTime : 0,
        ready: true,
      });
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [movie.slug]);

  const savedProgressSec = progressState.slug === movie.slug ? progressState.sec : 0;
  const progressReady = progressState.slug === movie.slug && progressState.ready;

  const handleProgressUpdate = useCallback(
    (cur: number, dur: number) => {
      saveWatchProgress(movie.slug, cur, dur);
    },
    [movie.slug]
  );

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reportSubmitting) return;
    setReportSubmitting(true);
    setReportMessage(null);
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: movie.slug,
          title: movie.title,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) {
        setReportMessage({ type: 'err', text: data?.error || 'Nu s-a putut trimite raportarea.' });
      } else {
        setReportMessage({ type: 'ok', text: data?.message || 'Raportare trimisă! Mulțumim.' });
        setReportDetails('');
      }
    } catch {
      setReportMessage({ type: 'err', text: 'Eroare de rețea. Încearcă din nou.' });
    } finally {
      setReportSubmitting(false);
    }
  };
  const [subtitleState, setSubtitleState] = useState<{
    slug: string;
    track: ExternalSubtitleTrack | null;
  }>({ slug: '', track: null });

  const [engagement, setEngagement] = useState<MovieEngagementStats>({
    views: 0,
    likes: 0,
    dislikes: 0,
    commentsCount: 0,
    userReaction: null,
  });
  const [reacting, setReacting] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [detectedDurationMin, setDetectedDurationMin] = useState(0);

  const trackedMovieRef = useRef<string>('');

  // Load manual subtitle if uploaded
  useEffect(() => {
    if (!movie.slug) return;
    let active = true;

    fetch(`/api/subtitles/lookup?slug=${encodeURIComponent(movie.slug)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { found?: boolean; subtitle?: ExternalSubtitleTrack | null } | null) => {
        if (!active) return;
        setSubtitleState({
          slug: movie.slug,
          track: data?.found && data.subtitle ? data.subtitle : null,
        });
      })
      .catch(() => {
        if (!active) return;
        setSubtitleState({ slug: movie.slug, track: null });
      });

    return () => {
      active = false;
    };
  }, [movie.slug]);

  // Record analytics, history, favorite status, and live view/likes stats
  useEffect(() => {
    if (!movie.slug) return;
    let active = true;
    const visitorId = getVisitorId();

    recordWatchHistory(movie.slug);
    const favs = getFavoriteSlugs();
    const rafId = window.requestAnimationFrame(() => {
      if (active) setIsFavorite(favs.includes(movie.slug.toLowerCase()));
    });

    if (trackedMovieRef.current !== movie.slug) {
      trackedMovieRef.current = movie.slug;
      trackAnalyticsEvent({
        type: 'movie_open',
        path: `/film/${movie.slug}`,
        movieSlug: movie.slug,
        movieTitle: movie.title,
      });

      fetch('/api/movies/stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'view', slug: movie.slug, visitorId }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { stats?: MovieEngagementStats } | null) => {
          if (active && data?.stats) setEngagement(data.stats);
        })
        .catch(() => {
          // fallback GET
          fetch(
            `/api/movies/stats?slug=${encodeURIComponent(movie.slug)}&visitorId=${encodeURIComponent(visitorId)}`,
            { cache: 'no-store' }
          )
            .then((res) => (res.ok ? res.json() : null))
            .then((data: { stats?: MovieEngagementStats } | null) => {
              if (active && data?.stats) setEngagement(data.stats);
            })
            .catch(() => undefined);
        });
    }

    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
    };
  }, [movie.slug, movie.title]);

  const activeExternalSubtitle =
    subtitleState.slug === movie.slug ? subtitleState.track : null;

  const isWatchingLiveRef = useRef(false);
  const watchPingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopLiveWatching = useCallback((useBeacon = false) => {
    if (watchPingTimerRef.current) {
      clearInterval(watchPingTimerRef.current);
      watchPingTimerRef.current = null;
    }
    if (!isWatchingLiveRef.current) return;
    isWatchingLiveRef.current = false;
    if (useBeacon) {
      sendLiveStatsBeacon({ action: 'watch_stop' });
    } else {
      void sendLiveStatsAction({ action: 'watch_stop' });
    }
  }, []);

  const handlePlaybackStateChange = useCallback(
    (playing: boolean) => {
      if (playing) {
        if (!isWatchingLiveRef.current) {
          isWatchingLiveRef.current = true;
          void sendLiveStatsAction({
            action: 'watch_start',
            slug: movie.slug,
            title: movie.title,
          });
        }
        if (!watchPingTimerRef.current) {
          watchPingTimerRef.current = setInterval(() => {
            if (!isWatchingLiveRef.current) return;
            void sendLiveStatsAction({
              action: 'watch_ping',
              slug: movie.slug,
              title: movie.title,
            });
          }, 20_000);
        }
      } else {
        stopLiveWatching(false);
      }
    },
    [movie.slug, movie.title, stopLiveWatching]
  );

  useEffect(() => {
    const onPageHide = () => stopLiveWatching(true);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      stopLiveWatching(false);
    };
  }, [movie.slug, stopLiveWatching]);

  const handleMoviePlay = useCallback(() => {
    trackAnalyticsEvent({
      type: 'movie_play',
      path: `/film/${movie.slug}`,
      movieSlug: movie.slug,
      movieTitle: movie.title,
    });
  }, [movie.slug, movie.title]);

  const handleReaction = async (type: ReactionType) => {
    if (reacting || !movie.slug) return;
    setReacting(true);
    try {
      const visitorId = getVisitorId();
      const res = await fetch('/api/movies/stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: type, slug: movie.slug, visitorId }),
      });
      const data = (await res.json()) as { stats?: MovieEngagementStats };
      if (res.ok && data.stats) {
        setEngagement(data.stats);
      }
    } catch {
      // ignore
    } finally {
      setReacting(false);
    }
  };

  const handleToggleFavorite = () => {
    const res = toggleFavoriteSlug(movie.slug);
    setIsFavorite(res.isFavorite);
  };

  const handleTrailerClick = () => {
    if (youtubeEmbed) {
      setActiveTab((prev) => (prev === 'trailer' && (hasWatchUrl || isAdultMovie) ? 'watch' : 'trailer'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (isSafeExternalUrl(movie.trailerUrl)) {
      window.open(movie.trailerUrl.trim(), '_blank', 'noopener,noreferrer');
      return;
    }
    const query = encodeURIComponent(`${movie.title} ${movie.year || ''} official trailer`);
    window.open(`https://www.youtube.com/results?search_query=${query}`, '_blank', 'noopener,noreferrer');
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/film/${encodeURIComponent(movie.slug)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${movie.title} — ZonaFilme`,
          text: `Vizionează ${movie.title} pe ZonaFilme`,
          url: shareUrl,
        });
        return;
      }
    } catch {
      // fallback to clipboard
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2200);
    } catch {
      // ignore
    }
  };

  const castList = useMemo(() => {
    if (!movie.cast.trim()) return [];
    return movie.cast
      .split(/[,;|]+/)
      .map((name) => name.trim())
      .filter((name) => name.length > 1)
      .slice(0, 12);
  }, [movie.cast]);

  const similarMovies = useMemo(() => {
    const others = allMovies.filter((m) => m.slug !== movie.slug);
    if (movie.genres.length === 0) return others.slice(0, 8);
    const genreSet = new Set(movie.genres.map((g) => g.toLowerCase()));
    const matched = others.filter((m) =>
      m.genres.some((g) => genreSet.has(g.toLowerCase()))
    );
    if (matched.length >= 7) return matched.slice(0, 8);
    const matchedSlugs = new Set(matched.map((m) => m.slug));
    const filler = others.filter((m) => !matchedSlugs.has(m.slug));
    return [...matched, ...filler].slice(0, 8);
  }, [movie, allMovies]);

  const primaryGenre = useMemo(
    () => movie.genres.find((g) => !isEroticMovie({ genres: [g] })) || movie.genres[0] || '',
    [movie.genres]
  );
  const primaryGenreHref = useMemo(() => {
    if (!primaryGenre) return '/';
    return isEroticMovie({ genres: [primaryGenre] })
      ? '/adult-zone'
      : `/gen/${encodeURIComponent(genreToSlug(primaryGenre))}`;
  }, [primaryGenre]);

  const nextUpMovie = similarMovies[0] ?? null;
  const moreSimilar = similarMovies.length > 1 ? similarMovies.slice(1, 7) : similarMovies;

  const handleDurationDetected = useCallback((durationSeconds: number) => {
    const mins = Math.round(durationSeconds / 60);
    if (mins > 0) setDetectedDurationMin(mins);
  }, []);

  const watchEmbedSrc = watchAsYoutube || (hasWatchUrl ? effectiveWatchUrl : null);
  const effectiveDurationMin = movie.duration > 0 ? movie.duration : detectedDurationMin;
  const formattedDuration = formatDurationRo(effectiveDurationMin);
  const cleanedDescription = useMemo(() => {
    return (movie.description || '').replace(/^\s*despre\s+film\s*[:\-–—]?\s*/i, '').trim();
  }, [movie.description]);

  return (
    <div className="space-y-7 pb-6">
      {/* Video Player Viewport */}
      <section aria-label="Player film" className="space-y-3">
        {activeTab === 'trailer' && (hasWatchUrl || isAdultMovie) && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--zf-surface)] border border-[var(--zf-border)] text-xs">
            <span className="text-[var(--zf-muted)]">Vizionezi trailerul oficial</span>
            <button
              type="button"
              onClick={() => setActiveTab('watch')}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] font-bold cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Înapoi la film
            </button>
          </div>
        )}

        {activeTab === 'watch' && isAdultMovie && !user && !authLoading ? (
          <div className="w-full aspect-video bg-[#0B0D13] border border-rose-500/35 rounded-2xl overflow-hidden relative shadow-2xl">
            {(movie.backdropUrl || movie.posterUrl) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={movie.backdropUrl || movie.posterUrl}
                alt={movie.title}
                width={1280}
                height={720}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-25 blur-xl scale-110 pointer-events-none select-none"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/75 to-black/65" />
            <div className="relative z-10 w-full h-full flex flex-col items-center justify-center p-5 sm:p-8 text-center">
              <div className="w-14 h-14 rounded-2xl bg-rose-600/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shadow-lg mb-3">
                <Lock className="w-6 h-6" />
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-600/90 text-white text-[11px] font-extrabold uppercase tracking-wider mb-2">
                Conținut 18+ · Acces restricționat
              </span>
              <h2 className="font-display text-lg sm:text-xl font-bold text-white max-w-md">
                Conectează-te pentru a reda „{movie.title}”
              </h2>
              <p className="mt-1.5 text-xs sm:text-sm text-zinc-300 max-w-md leading-relaxed">
                Filmele din secțiunea Adult Zone (18+) pot fi vizionate doar de utilizatorii autentificați. Contul este gratuit și durează câteva secunde.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#e50914] hover:bg-[#f41622] text-white text-sm font-bold shadow-lg shadow-red-950/50 transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Intră în cont și redă
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal('register')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-zinc-100 text-sm font-semibold transition-colors cursor-pointer"
                >
                  Creează cont gratuit
                </button>
              </div>
            </div>
          </div>
        ) : activeTab === 'watch' && isLoadingWatchSource ? (
          <div className="w-full aspect-video bg-[#0B0D13] border border-[var(--zf-border)] rounded-2xl overflow-hidden flex flex-col items-center justify-center gap-3 text-center p-6 shadow-2xl">
            <Loader2 className="w-8 h-8 text-[#f5b800] animate-spin" />
            <p className="text-sm font-medium text-zinc-200">
              {isAdultMovie ? 'Se deblochează redarea 18+...' : 'Se pregătește fluxul video...'}
            </p>
          </div>
        ) : activeTab === 'watch' &&
          effectiveWatchUrl &&
          (watchSourceType === 'hls' || watchSourceType === 'video') ? (
          <div className="border border-[var(--zf-border)] rounded-2xl overflow-hidden bg-black shadow-2xl">
            <HlsVideoPlayer
              key={effectiveWatchUrl}
              src={effectiveWatchUrl}
              poster={movie.posterUrl}
              backdrop={movie.backdropUrl}
              title={movie.title}
              sourceType={watchSourceType}
              externalSubtitle={activeExternalSubtitle}
              initialTimeSec={savedProgressSec}
              initialTimeReady={progressReady}
              onProgressUpdate={handleProgressUpdate}
              onPlaybackStart={handleMoviePlay}
              onPlaybackStateChange={handlePlaybackStateChange}
              onDurationDetected={handleDurationDetected}
              onReloadRequest={() => setTokenNonce((n) => n + 1)}
            />
          </div>
        ) : (
          <div className="w-full aspect-video bg-black border border-[var(--zf-border)] rounded-2xl overflow-hidden relative shadow-2xl">
            {activeTab === 'trailer' && youtubeEmbed ? (
              <iframe
                src={youtubeEmbed}
                title={`Trailer ${movie.title}`}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            ) : activeTab === 'watch' && watchEmbedSrc ? (
              <iframe
                src={watchEmbedSrc}
                title={`Vizionează ${movie.title}`}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-3 bg-[#0E1016]">
                <div className="w-12 h-12 rounded-xl bg-[#171A23] border border-white/10 flex items-center justify-center text-zinc-400">
                  <Film className="w-5 h-5" />
                </div>
                <div className="max-w-md space-y-1">
                  <p className="font-display text-base font-semibold text-zinc-100">
                    {activeTab === 'trailer'
                      ? 'Trailer indisponibil momentan'
                      : watchUnlockError || 'Sursa video este în curs de actualizare'}
                  </p>
                  <p className="text-xs text-zinc-400">
                    Poți lăsa un comentariu mai jos sau solicita filmul în secțiunea Cere un film.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
        {!isAdultMovie && !authLoading && !user && (
          <WatchAccountNoticeBanner
            onRegister={() => openAuthModal('register')}
            onLogin={() => openAuthModal('login')}
          />
        )}
      </section>

      {/* Title, Breadcrumbs, Badges & Genre Pills (SiteFilme Layout) */}
      <section className="space-y-3.5">
        {!onSelectMovie && (
          <nav
            aria-label="Breadcrumb"
            className="flex items-center flex-wrap gap-1.5 text-xs text-[var(--zf-muted)]"
          >
            <Link href="/" className="hover:text-[var(--zf-accent-text)] transition-colors">
              Acasă
            </Link>
            {primaryGenre && (
              <>
                <span aria-hidden="true">/</span>
                <Link
                  href={primaryGenreHref}
                  className="hover:text-[var(--zf-accent-text)] transition-colors"
                >
                  {primaryGenre}
                </Link>
              </>
            )}
            <span aria-hidden="true">/</span>
            <span className="text-[var(--zf-text-soft)] font-medium truncate max-w-[260px] sm:max-w-none">
              {formatDisplayTitle(movie.title, movie.year)}
            </span>
          </nav>
        )}

        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--zf-text)] [text-wrap:balance]">
          {formatDisplayTitle(movie.title, movie.year)}
        </h1>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 text-xs sm:text-sm text-[var(--zf-muted)]">
          {movie.rating > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#f5b800] text-[#111318] font-extrabold text-xs tracking-tight">
              IMDb {movie.rating.toFixed(1)}
            </span>
          )}
          {(Boolean(activeExternalSubtitle) || Boolean(movie.hasSubtitle)) && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 font-bold text-xs">
              SUB RO
            </span>
          )}
          <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-[var(--zf-border-strong)] bg-[var(--zf-surface)] text-[var(--zf-text)] font-bold text-xs">
            HD
          </span>
          {movie.year > 0 && (
            <span className="font-mono tabular-nums font-medium text-[var(--zf-text-soft)]">
              {movie.year}
            </span>
          )}
          {formattedDuration && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {formattedDuration}
              </span>
            </>
          )}
          {engagement.views > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Eye className="w-3.5 h-3.5" />
                {engagement.views.toLocaleString('ro-RO')}
              </span>
            </>
          )}
        </div>

        {/* Genre Pills */}
        {movie.genres.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {movie.genres.map((genre) =>
              onSelectGenre ? (
                <button
                  key={genre}
                  type="button"
                  onClick={() => onSelectGenre(genre)}
                  className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-[var(--zf-surface)] border border-[var(--zf-border)] text-[var(--zf-text-soft)] hover:border-[#f5b800]/60 hover:text-[#f5b800] transition-colors cursor-pointer"
                >
                  {genre}
                </button>
              ) : (
                <Link
                  key={genre}
                  href={`/gen/${encodeURIComponent(genreToSlug(genre))}`}
                  className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-[var(--zf-surface)] border border-[var(--zf-border)] text-[var(--zf-text-soft)] hover:border-[#f5b800]/60 hover:text-[var(--zf-accent-text)] transition-colors"
                >
                  {genre}
                </Link>
              )
            )}
          </div>
        )}
      </section>

      {/* 5-Column Action Bar (Îmi place, Nu-mi place, Favorite, Trailer, Distribuie) */}
      <section
        aria-label="Acțiuni film"
        className="grid grid-cols-3 sm:grid-cols-6 gap-2 py-2.5 px-2 rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)]"
      >
        <button
          type="button"
          onClick={() => handleReaction('like')}
          disabled={reacting}
          className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl transition-colors cursor-pointer ${
            engagement.userReaction === 'like'
              ? 'bg-[#f5b800]/15 text-[#f5b800]'
              : 'text-[var(--zf-text-soft)] hover:bg-[var(--zf-surface-2)]'
          }`}
        >
          <ThumbsUp className="w-4 h-4 sm:w-5 sm:h-5" />
          <span className="text-[11px] sm:text-xs font-medium text-center leading-tight">
            Îmi place {engagement.likes > 0 ? `(${engagement.likes})` : ''}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleReaction('dislike')}
          disabled={reacting}
          className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl transition-colors cursor-pointer ${
            engagement.userReaction === 'dislike'
              ? 'bg-rose-500/15 text-rose-400'
              : 'text-[var(--zf-text-soft)] hover:bg-[var(--zf-surface-2)]'
          }`}
        >
          <ThumbsDown className="w-4 h-4 sm:w-5 sm:h-5" />
          <span className="text-[11px] sm:text-xs font-medium text-center leading-tight">
            Nu-mi place {engagement.dislikes > 0 ? `(${engagement.dislikes})` : ''}
          </span>
        </button>

        <button
          type="button"
          onClick={handleToggleFavorite}
          className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl transition-colors cursor-pointer ${
            isFavorite
              ? 'bg-[#f5b800]/15 text-[#f5b800]'
              : 'text-[var(--zf-text-soft)] hover:bg-[var(--zf-surface-2)]'
          }`}
        >
          <Heart className={`w-4 h-4 sm:w-5 sm:h-5 ${isFavorite ? 'fill-[#f5b800]' : ''}`} />
          <span className="text-[11px] sm:text-xs font-medium text-center leading-tight">
            {isFavorite ? 'Salvat' : 'Favorite'}
          </span>
        </button>

        <button
          type="button"
          onClick={handleTrailerClick}
          className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'trailer'
              ? 'bg-[#f5b800]/15 text-[#f5b800]'
              : 'text-[var(--zf-text-soft)] hover:bg-[var(--zf-surface-2)]'
          }`}
        >
          <Youtube className="w-4 h-4 sm:w-5 sm:h-5" />
          <span className="text-[11px] sm:text-xs font-medium text-center leading-tight">
            Trailer
          </span>
        </button>

        <button
          type="button"
          onClick={handleShare}
          className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl transition-colors cursor-pointer ${
            copiedShare
              ? 'bg-emerald-500/15 text-emerald-400'
              : 'text-[var(--zf-text-soft)] hover:bg-[var(--zf-surface-2)]'
          }`}
        >
          {copiedShare ? (
            <Check className="w-4 h-4 sm:w-5 sm:h-5" />
          ) : (
            <Share2 className="w-4 h-4 sm:w-5 sm:h-5" />
          )}
          <span className="text-[11px] sm:text-xs font-medium text-center leading-tight">
            {copiedShare ? 'Copiat!' : 'Distribuie'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setReportOpen((v) => !v);
            setReportMessage(null);
          }}
          className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl transition-colors cursor-pointer ${
            reportOpen
              ? 'bg-rose-500/15 text-rose-400'
              : 'text-[var(--zf-text-soft)] hover:bg-[var(--zf-surface-2)]'
          }`}
        >
          <Flag className="w-4 h-4 sm:w-5 sm:h-5" />
          <span className="text-[11px] sm:text-xs font-medium text-center leading-tight">
            Raportează
          </span>
        </button>
      </section>

      {/* Inline 2-click Problem Report Panel */}
      {reportOpen && (
        <section
          aria-label="Raportează o problemă"
          className="rounded-2xl bg-[var(--zf-surface)] border border-rose-500/30 p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[var(--zf-text)] inline-flex items-center gap-2">
              <Flag className="w-4 h-4 text-rose-400" />
              Raportează o problemă cu acest film
            </p>
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              aria-label="Închide formularul"
              className="p-1 text-[var(--zf-muted)] hover:text-[var(--zf-text)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmitReport} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  { id: 'broken_stream', label: 'Nu pornește filmul / eroare' },
                  { id: 'subtitle_issue', label: 'Subtitrare lipsă / desincronizată' },
                  { id: 'audio_quality', label: 'Sunet sau calitate slabă' },
                  { id: 'wrong_movie', label: 'Alt film / detalii greșite' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setReportReason(opt.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border text-left transition-colors cursor-pointer ${
                    reportReason === opt.id
                      ? 'bg-rose-500/15 border-rose-500/50 text-rose-400'
                      : 'bg-[var(--zf-surface-2)] border-[var(--zf-border)] text-[var(--zf-text-soft)] hover:border-[var(--zf-border-strong)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              maxLength={300}
              placeholder="Detalii opționale (ex: se oprește la minutul 12)..."
              className="w-full h-10 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs sm:text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-rose-400"
            />

            {reportMessage && (
              <p
                className={`text-xs font-semibold ${
                  reportMessage.type === 'ok' ? 'text-emerald-500' : 'text-rose-400'
                }`}
              >
                {reportMessage.text}
              </p>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--zf-muted)] hover:text-[var(--zf-text)] cursor-pointer"
              >
                Anulează
              </button>
              <button
                type="submit"
                disabled={reportSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {reportSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Trimite raportarea
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Despre film Card (Synopsis + Metadata Grid + Cast Avatars) */}
      <section className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] p-5 sm:p-6 space-y-5">
        <h2 className="font-display text-base sm:text-lg font-bold text-[var(--zf-text)]">
          Despre film
        </h2>

        {cleanedDescription ? (
          <p className="text-sm sm:text-base text-[var(--zf-text-soft)] leading-relaxed">
            {cleanedDescription.replace(/\.{2,}$/, '.')}
          </p>
        ) : (
          <p className="text-sm text-[var(--zf-muted)] italic">
            Nu există încă o descriere detaliată pentru acest film.
          </p>
        )}

        <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[var(--zf-border)] text-xs sm:text-sm">
          <div>
            <p className="text-[var(--zf-muted)] text-xs">Nota IMDb</p>
            <p className="font-semibold text-[var(--zf-text)] mt-0.5">
              {movie.rating > 0 ? `${movie.rating.toFixed(1)} / 10` : 'N/A'}
            </p>
          </div>
          <div>
            <p className="text-[var(--zf-muted)] text-xs">An lansare</p>
            <p className="font-semibold text-[var(--zf-text)] mt-0.5">{movie.year || 'N/A'}</p>
          </div>
          <div>
            <p className="text-[var(--zf-muted)] text-xs">Durată</p>
            <p className="font-semibold text-[var(--zf-text)] mt-0.5">
              {formattedDuration || 'N/A'}
            </p>
          </div>
        </div>

        {/* Actori horizontal circular avatars */}
        {castList.length > 0 && (
          <div className="pt-3 border-t border-[var(--zf-border)] space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--zf-muted)]">
              Actori
            </h3>
            <div className="flex items-start gap-4 overflow-x-auto no-scrollbar pb-1">
              {castList.map((actor) => (
                <div
                  key={actor}
                  className="flex flex-col items-center gap-1.5 w-20 shrink-0 text-center"
                >
                  <div className="w-12 h-12 rounded-full bg-[var(--zf-surface-2)] border-2 border-[#f5b800]/50 flex items-center justify-center text-xs font-bold text-[#f5b800]">
                    {getInitials(actor)}
                  </div>
                  <span className="text-[11px] leading-tight text-[var(--zf-text-soft)] line-clamp-2">
                    {actor}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Urmează Card */}
      {nextUpMovie && (
        <section className="space-y-3">
          <h2 className="font-display text-base sm:text-lg font-bold text-[var(--zf-text)]">
            Urmează
          </h2>
          <div className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] p-3.5 sm:p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-14 shrink-0">
                <PosterThumbnail src={nextUpMovie.posterUrl} alt={nextUpMovie.title} size="sm" />
              </div>
              <div className="min-w-0 space-y-1">
                <p className="font-display text-sm sm:text-base font-bold text-[var(--zf-text)] truncate">
                  {nextUpMovie.title}
                </p>
                <p className="text-xs text-[var(--zf-muted)] flex items-center gap-1.5">
                  <span>{nextUpMovie.year}</span>
                  {nextUpMovie.rating > 0 && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-0.5 text-[#f5b800] font-semibold">
                        <Star className="w-3 h-3 fill-[#f5b800]" />
                        {nextUpMovie.rating.toFixed(1)}
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>

            {onSelectMovie ? (
              <button
                type="button"
                onClick={() => onSelectMovie(nextUpMovie)}
                className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#f5b800] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Vezi filmul
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <Link
                href={`/film/${encodeURIComponent(nextUpMovie.slug)}`}
                className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#f5b800] hover:underline whitespace-nowrap shrink-0"
              >
                Vezi filmul
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>
        </section>
      )}

      {/* Filme asemănătoare */}
      {moreSimilar.length > 0 && (
        <section aria-label="Filme asemănătoare și recomandate" className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base sm:text-lg font-bold text-[var(--zf-text)]">
              Filme asemănătoare
            </h2>
            {!onSelectMovie && primaryGenre && (
              <Link
                href={primaryGenreHref}
                className="inline-flex items-center gap-1 text-xs font-bold text-[var(--zf-accent-text)] hover:underline whitespace-nowrap"
              >
                Vezi toate din {primaryGenre}
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3.5">
            {moreSimilar.map((item) => {
              const itemViews = statsMap?.[item.slug.toLowerCase()]?.views ?? 0;
              const cardBody = (
                <>
                  <div className="relative rounded-xl overflow-hidden transition-transform duration-200 group-hover:scale-[1.03]">
                    <PosterThumbnail src={item.posterUrl} alt={item.title} size="lg" />
                    {item.rating > 0 && (
                      <span className="absolute top-2 left-2 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/80 text-[#f5b800] text-[11px] font-bold">
                        ★ {item.rating.toFixed(1)}
                      </span>
                    )}
                    <span
                      title={`${itemViews.toLocaleString('ro-RO')} vizualizări`}
                      className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/80 backdrop-blur-sm text-zinc-100 text-[10px] font-mono font-semibold tabular-nums shadow"
                    >
                      <Eye className="w-3 h-3 text-[#f5b800]" />
                      {itemViews.toLocaleString('ro-RO')}
                    </span>
                  </div>
                  <p className="mt-2 text-xs sm:text-sm font-semibold text-[var(--zf-text)] group-hover:text-[#f5b800] transition-colors truncate">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-[var(--zf-muted)]">
                    {item.year}
                    {item.rating > 0 ? ` · ★ ${item.rating.toFixed(1)}` : ''}
                  </p>
                </>
              );

              return onSelectMovie ? (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectMovie(item)}
                  className="group text-left cursor-pointer"
                >
                  {cardBody}
                </button>
              ) : (
                <Link
                  key={item.id}
                  href={`/film/${encodeURIComponent(item.slug)}`}
                  className="group block"
                >
                  {cardBody}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Visitor Comments Section */}
      <CommentsSection movieSlug={movie.slug} movieTitle={movie.title} />

      <WatchAuthPromptModal
        open={showWatchAuthModal}
        title={movie.title}
        onClose={dismissWatchAuthPrompt}
        onLogin={() => openAuthModal('login')}
        onRegister={() => openAuthModal('register')}
      />
    </div>
  );
}
