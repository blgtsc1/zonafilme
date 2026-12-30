'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  Loader2,
  Play,
  Share2,
  Star,
  Tv,
  Youtube,
} from 'lucide-react';
import { sendLiveStatsAction, sendLiveStatsBeacon } from '@/lib/liveStatsClient';
import type { LiveStatsSnapshot } from '@/lib/liveStatsTypes';
import {
  detectWatchSourceType,
  extractYouTubeEmbedUrl,
  type WatchSourceType,
} from '@/lib/mediaUrl';
import {
  formatSeasonEpisodeCode,
  getEpisodeSubtitleSlug,
  getSeriesSeasonNumbers,
  type EpisodeRecord,
  type SeriesRecord,
} from '@/lib/seriesTypes';
import type { SubtitlePublicInfo } from '@/lib/subtitleTypes';
import { recordWatchHistory } from '@/lib/userLibrary';
import { CommentsSection } from './CommentsSection';
import { ErrorBoundary } from './ErrorBoundary';
import { HlsVideoPlayer } from './HlsVideoPlayer';
import { LiveStatsBar } from './LiveStatsBar';
import { PosterThumbnail } from './PosterThumbnail';
import { BottomNav, SiteFooter, SiteHeader } from './SiteChrome';
import { useUserAuth } from './UserAuthProvider';
import { WatchAuthPromptModal, WatchPlayerPreviewGate } from './WatchLoginGate';

interface SeriesDetailClientProps {
  series: SeriesRecord;
  otherSeries: SeriesRecord[];
  initialLiveStats?: LiveStatsSnapshot;
  initialSeason?: number;
  initialEpisode?: number;
}

const PROGRESS_STORAGE_KEY = 'zf_series_progress_v1';

interface SavedSeriesProgress {
  seasonNumber: number;
  episodeNumber: number;
  timeSec: number;
  watchedKeys: string[];
  updatedAt: number;
}

function readAllSeriesProgress(): Record<string, SavedSeriesProgress> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SavedSeriesProgress>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveSeriesProgress(slug: string, next: SavedSeriesProgress): void {
  if (typeof window === 'undefined') return;
  try {
    const all = readAllSeriesProgress();
    all[slug.toLowerCase()] = next;
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

function episodeKey(seasonNumber: number, episodeNumber: number): string {
  return `s${seasonNumber}e${episodeNumber}`;
}

export function SeriesDetailClient({
  series,
  otherSeries,
  initialLiveStats,
  initialSeason,
  initialEpisode,
}: SeriesDetailClientProps) {
  const playerSectionRef = useRef<HTMLElement | null>(null);
  const lastSavedAtRef = useRef<number>(0);
  const { user, loading: authLoading, openAuthModal, getIdToken } = useUserAuth();
  const [watchAuthPromptOpen, setWatchAuthPromptOpen] = useState(false);
  const showWatchAuthModal = watchAuthPromptOpen && !user;

  const seasons = useMemo(() => getSeriesSeasonNumbers(series.episodes), [series.episodes]);

  const initialPick = useMemo(() => {
    if (series.episodes.length === 0) return null;
    if (initialSeason && initialEpisode) {
      const exact = series.episodes.find(
        (ep) => ep.seasonNumber === initialSeason && ep.episodeNumber === initialEpisode
      );
      if (exact) return exact;
    }
    if (initialSeason) {
      const inSeason = series.episodes.find((ep) => ep.seasonNumber === initialSeason);
      if (inSeason) return inSeason;
    }
    return series.episodes[0];
  }, [series.episodes, initialSeason, initialEpisode]);

  const [selectedSeason, setSelectedSeason] = useState<number>(
    initialPick?.seasonNumber || seasons[0] || 1
  );
  const [activeEpisodeId, setActiveEpisodeId] = useState<string>(initialPick?.id || '');
  const [activeTab, setActiveTab] = useState<'watch' | 'trailer'>(
    series.episodes.length > 0 ? 'watch' : 'trailer'
  );
  const [watchedKeys, setWatchedKeys] = useState<string[]>([]);
  const [savedTimeSec, setSavedTimeSec] = useState<number>(0);
  const [progressReady, setProgressReady] = useState<boolean>(false);
  const [externalSubtitle, setExternalSubtitle] = useState<SubtitlePublicInfo | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [sourceNonce, setSourceNonce] = useState(0);
  const [episodeSourceState, setEpisodeSourceState] = useState<{
    epId: string;
    url: string;
    sourceType: WatchSourceType;
    loading: boolean;
    error: string | null;
  }>({ epId: '', url: '', sourceType: 'none', loading: false, error: null });

  const activeEpisodeIndex = useMemo(
    () => series.episodes.findIndex((ep) => ep.id === activeEpisodeId),
    [series.episodes, activeEpisodeId]
  );

  const activeEpisode: EpisodeRecord | null =
    activeEpisodeIndex >= 0 ? series.episodes[activeEpisodeIndex] : series.episodes[0] || null;
  const prevEpisode = activeEpisodeIndex > 0 ? series.episodes[activeEpisodeIndex - 1] : null;
  const nextEpisode =
    activeEpisodeIndex >= 0 && activeEpisodeIndex < series.episodes.length - 1
      ? series.episodes[activeEpisodeIndex + 1]
      : null;

  const episodesInSelectedSeason = useMemo(
    () => series.episodes.filter((ep) => ep.seasonNumber === selectedSeason),
    [series.episodes, selectedSeason]
  );

  // Restore saved progress on client mount if URL didn't force ?s=&e=
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = readAllSeriesProgress()[series.slug.toLowerCase()];
      if (saved) {
        setWatchedKeys(Array.isArray(saved.watchedKeys) ? saved.watchedKeys : []);
        if (!initialSeason && !initialEpisode) {
          const target = series.episodes.find(
            (ep) =>
              ep.seasonNumber === saved.seasonNumber && ep.episodeNumber === saved.episodeNumber
          );
          if (target) {
            setActiveEpisodeId(target.id);
            setSelectedSeason(target.seasonNumber);
            setSavedTimeSec(saved.timeSec > 10 ? saved.timeSec : 0);
          }
        }
      }
      setProgressReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [series.slug, series.episodes, initialSeason, initialEpisode]);

  // Fetch per-episode subtitle automatically (lookup first for offsetSec & label, fallback to ep.subtitleUrl)
  useEffect(() => {
    let active = true;
    const clearTimer = window.setTimeout(() => {
      if (active) setExternalSubtitle(null);
    }, 0);
    if (!activeEpisode) {
      return () => {
        active = false;
        window.clearTimeout(clearTimer);
      };
    }

    const subSlug = getEpisodeSubtitleSlug(
      series.slug,
      activeEpisode.seasonNumber,
      activeEpisode.episodeNumber
    );
    fetch(`/api/subtitles/lookup?slug=${encodeURIComponent(subSlug)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { found?: boolean; subtitle?: SubtitlePublicInfo | null } | null) => {
        if (!active) return;
        window.clearTimeout(clearTimer);
        if (data?.found && data.subtitle) {
          setExternalSubtitle(data.subtitle);
        } else if (activeEpisode.subtitleUrl) {
          setExternalSubtitle({
            slug: subSlug,
            url: activeEpisode.subtitleUrl,
            language: 'ro',
            label: 'Română',
            source: 'manual',
            releaseName: '',
            offsetSec: 0,
            updatedAt: series.updatedAt,
          });
        } else {
          setExternalSubtitle(null);
        }
      })
      .catch(() => {
        if (!active) return;
        window.clearTimeout(clearTimer);
        if (activeEpisode.subtitleUrl) {
          setExternalSubtitle({
            slug: subSlug,
            url: activeEpisode.subtitleUrl,
            language: 'ro',
            label: 'Română',
            source: 'manual',
            releaseName: '',
            offsetSec: 0,
            updatedAt: series.updatedAt,
          });
        }
      });

    return () => {
      active = false;
      window.clearTimeout(clearTimer);
    };
  }, [activeEpisode, series.slug, series.updatedAt]);

  // Cleanup live-stats watching marker on unmount
  useEffect(() => {
    return () => {
      sendLiveStatsBeacon({
        action: 'watch_stop',
        slug: `seriale/${series.slug}`,
      });
    };
  }, [series.slug]);

  const selectEpisode = useCallback(
    (ep: EpisodeRecord, scrollToPlayer = true) => {
      setActiveEpisodeId(ep.id);
      setSelectedSeason(ep.seasonNumber);
      setActiveTab('watch');
      setSavedTimeSec(0);

      const key = episodeKey(ep.seasonNumber, ep.episodeNumber);
      setWatchedKeys((prev) => {
        const next = prev.includes(key) ? prev : [...prev, key];
        saveSeriesProgress(series.slug, {
          seasonNumber: ep.seasonNumber,
          episodeNumber: ep.episodeNumber,
          timeSec: 0,
          watchedKeys: next,
          updatedAt: Date.now(),
        });
        return next;
      });

      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('s', String(ep.seasonNumber));
        url.searchParams.set('e', String(ep.episodeNumber));
        window.history.replaceState(null, '', url.pathname + url.search);
      }

      if (scrollToPlayer && playerSectionRef.current) {
        playerSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }

      if (!user && !authLoading) {
        setWatchAuthPromptOpen(true);
      }
    },
    [authLoading, series.slug, user]
  );

  const handleProgressUpdate = useCallback(
    (timeSec: number, _durationSec: number) => {
      if (!activeEpisode || timeSec < 5) return;
      const now = Date.now();
      if (now - lastSavedAtRef.current < 5000) return;
      lastSavedAtRef.current = now;

      const key = episodeKey(activeEpisode.seasonNumber, activeEpisode.episodeNumber);
      setWatchedKeys((prev) => {
        const next = prev.includes(key) ? prev : [...prev, key];
        saveSeriesProgress(series.slug, {
          seasonNumber: activeEpisode.seasonNumber,
          episodeNumber: activeEpisode.episodeNumber,
          timeSec,
          watchedKeys: next,
          updatedAt: now,
        });
        return next;
      });
    },
    [activeEpisode, series.slug]
  );

  const handlePlaybackStart = useCallback(() => {
    if (!activeEpisode) return;
    recordWatchHistory(
      `seriale/${series.slug}/s${activeEpisode.seasonNumber}e${activeEpisode.episodeNumber}`
    );
    void sendLiveStatsAction({
      action: 'watch_start',
      slug: `seriale/${series.slug}`,
      title: `${series.title} · ${formatSeasonEpisodeCode(
        activeEpisode.seasonNumber,
        activeEpisode.episodeNumber
      )}`,
    });
  }, [activeEpisode, series.slug, series.title]);

  const handlePlaybackStateChange = useCallback(
    (playing: boolean) => {
      if (!activeEpisode) return;
      void sendLiveStatsAction({
        action: playing ? 'watch_ping' : 'watch_stop',
        slug: `seriale/${series.slug}`,
        title: `${series.title} · ${formatSeasonEpisodeCode(
          activeEpisode.seasonNumber,
          activeEpisode.episodeNumber
        )}`,
      });
    },
    [activeEpisode, series.slug, series.title]
  );

  const handleShare = async () => {
    const shareUrl =
      typeof window !== 'undefined'
        ? window.location.href
        : `https://zonafilme.com/seriale/${series.slug}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: series.title, url: shareUrl });
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2500);
    } catch {
      // ignore cancel
    }
  };

  // Resolve short-lived encrypted stream URL for the active episode (requires free account)
  useEffect(() => {
    if (!activeEpisode) return;
    if (activeEpisode.watchUrl.trim()) return;
    if (activeEpisode.hasWatchStream === false) return;
    if (authLoading || !user) return;

    let active = true;
    const epId = activeEpisode.id;
    const timerId = window.setTimeout(() => {
      if (!active) return;
      setEpisodeSourceState({
        epId,
        url: '',
        sourceType: 'none',
        loading: true,
        error: null,
      });
      void (async () => {
        try {
          const token = await getIdToken();
          if (!active) return;
          if (!token) {
            setEpisodeSourceState({
              epId,
              url: '',
              sourceType: 'none',
              loading: false,
              error: 'Autentifică-te cu un cont gratuit pentru a viziona.',
            });
            return;
          }
          const res = await fetch(
            `/api/movies/watch-source?kind=series&slug=${encodeURIComponent(series.slug)}&ep=${encodeURIComponent(epId)}`,
            {
              headers: { Authorization: `Bearer ${token}` },
              cache: 'no-store',
            }
          );
          const data = (await res.json().catch(() => null)) as
            | { ok?: boolean; watchUrl?: string; sourceType?: WatchSourceType; error?: string }
            | null;
          if (!active) return;
          if (res.status === 401) {
            setEpisodeSourceState({
              epId,
              url: '',
              sourceType: 'none',
              loading: false,
              error: 'Autentifică-te cu un cont gratuit pentru a viziona.',
            });
            return;
          }
          if (!res.ok || !data?.watchUrl) {
            setEpisodeSourceState({
              epId,
              url: '',
              sourceType: 'none',
              loading: false,
              error: data?.error || 'Nu s-a putut încărca sursa episodului.',
            });
            return;
          }
          const resolvedUrl = data.watchUrl.trim();
          const resolvedType = data.sourceType || detectWatchSourceType(resolvedUrl);
          setEpisodeSourceState({
            epId,
            url: resolvedUrl,
            sourceType: resolvedType,
            loading: false,
            error: null,
          });
        } catch {
          if (!active) return;
          setEpisodeSourceState({
            epId,
            url: '',
            sourceType: 'none',
            loading: false,
            error: 'Eroare de rețea la pregătirea episodului.',
          });
        }
      })();
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timerId);
    };
  }, [activeEpisode, authLoading, getIdToken, series.slug, sourceNonce, user]);

  const effectiveEpisodeUrl =
    activeEpisode && user
      ? activeEpisode.watchUrl.trim() ||
        (episodeSourceState.epId === activeEpisode.id ? episodeSourceState.url.trim() : '')
      : '';
  const isEpisodeSourceLoading = Boolean(
    activeEpisode &&
      !activeEpisode.watchUrl.trim() &&
      activeEpisode.hasWatchStream !== false &&
      (authLoading ||
        (Boolean(user) &&
          (episodeSourceState.epId !== activeEpisode.id || episodeSourceState.loading)))
  );
  const watchSourceType: WatchSourceType = activeEpisode
    ? effectiveEpisodeUrl
      ? episodeSourceState.epId === activeEpisode.id && episodeSourceState.sourceType !== 'none'
        ? episodeSourceState.sourceType
        : detectWatchSourceType(effectiveEpisodeUrl)
      : activeEpisode.watchSourceType || 'none'
    : 'none';
  const youtubeTrailerEmbed = extractYouTubeEmbedUrl(series.trailerUrl);
  const currentEpisodeCode = activeEpisode
    ? formatSeasonEpisodeCode(activeEpisode.seasonNumber, activeEpisode.episodeNumber)
    : '';

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[var(--zf-bg)] text-[var(--zf-text)]">
        <SiteHeader activeNav="series" />
        <LiveStatsBar initialStats={initialLiveStats} />

        <main className="flex-1 w-full max-w-[1120px] mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-10 space-y-6">
          {/* Breadcrumb */}
          <div className="flex items-center gap-2 text-xs sm:text-sm text-[var(--zf-muted)]">
            <Link
              href="/seriale"
              className="inline-flex items-center gap-1 hover:text-[var(--zf-accent-text)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Seriale
            </Link>
            <span>/</span>
            <span className="text-[var(--zf-text)] font-medium truncate">{series.title}</span>
          </div>

          {/* Player Viewport */}
          <section ref={playerSectionRef} aria-label="Player serial" className="space-y-3 scroll-mt-20">
            {activeTab === 'trailer' && activeEpisode && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--zf-surface)] border border-[var(--zf-border)] text-xs">
                <span className="text-[var(--zf-muted)]">Vizionezi trailerul serialului</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('watch')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] font-bold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Înapoi la {currentEpisodeCode}
                </button>
              </div>
            )}

            {activeTab === 'watch' && activeEpisode && !user && !authLoading ? (
              <WatchPlayerPreviewGate
                title={`${series.title} · ${currentEpisodeCode}`}
                poster={series.posterUrl}
                backdrop={series.backdropUrl}
                onRequestWatch={() => setWatchAuthPromptOpen(true)}
              />
            ) : activeTab === 'watch' && activeEpisode && isEpisodeSourceLoading ? (
              <div className="w-full aspect-video bg-[#0B0D13] border border-[var(--zf-border)] rounded-2xl overflow-hidden flex flex-col items-center justify-center gap-3 text-center p-6 shadow-2xl">
                <Loader2 className="w-8 h-8 text-[#f5b800] animate-spin" />
                <p className="text-sm font-medium text-zinc-200">
                  Se pregătește episodul {currentEpisodeCode}...
                </p>
              </div>
            ) : activeTab === 'watch' &&
            activeEpisode &&
            effectiveEpisodeUrl &&
            (watchSourceType === 'hls' || watchSourceType === 'video') ? (
              <div className="border border-[var(--zf-border)] rounded-2xl overflow-hidden bg-black shadow-2xl">
                <HlsVideoPlayer
                  key={`${activeEpisode.id}:${effectiveEpisodeUrl}`}
                  src={effectiveEpisodeUrl}
                  poster={series.posterUrl}
                  backdrop={series.backdropUrl}
                  title={`${series.title} ${currentEpisodeCode}`}
                  sourceType={watchSourceType}
                  externalSubtitle={externalSubtitle}
                  initialTimeSec={savedTimeSec}
                  initialTimeReady={progressReady}
                  onProgressUpdate={handleProgressUpdate}
                  onPlaybackStart={handlePlaybackStart}
                  onPlaybackStateChange={handlePlaybackStateChange}
                  onReloadRequest={() => setSourceNonce((n) => n + 1)}
                />
              </div>
            ) : (
              <div className="w-full aspect-video bg-black border border-[var(--zf-border)] rounded-2xl overflow-hidden relative shadow-2xl">
                {activeTab === 'trailer' && youtubeTrailerEmbed ? (
                  <iframe
                    src={youtubeTrailerEmbed}
                    title={`Trailer ${series.title}`}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : activeTab === 'watch' &&
                  activeEpisode &&
                  effectiveEpisodeUrl &&
                  watchSourceType === 'embed' ? (
                  <iframe
                    key={activeEpisode.id}
                    src={effectiveEpisodeUrl}
                    title={`${series.title} ${currentEpisodeCode}`}
                    className="w-full h-full border-0"
                    allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="no-referrer"
                  />
                ) : activeTab === 'watch' &&
                  activeEpisode &&
                  effectiveEpisodeUrl &&
                  watchSourceType === 'youtube' ? (
                  <iframe
                    key={activeEpisode.id}
                    src={extractYouTubeEmbedUrl(effectiveEpisodeUrl) || effectiveEpisodeUrl}
                    title={`${series.title} ${currentEpisodeCode}`}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-2">
                    <Tv className="w-10 h-10 text-zinc-500" />
                    <p className="font-display font-bold text-zinc-100">
                      {episodeSourceState.epId === activeEpisode?.id && episodeSourceState.error
                        ? episodeSourceState.error
                        : 'Momentan nu există episoade adăugate'}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {episodeSourceState.epId === activeEpisode?.id && episodeSourceState.error
                        ? 'Reîncearcă peste câteva momente sau alege alt episod.'
                        : 'Episoadele pentru acest serial vor fi disponibile în curând.'}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Active Episode Control Bar */}
            {activeEpisode && (
              <div className="rounded-2xl border border-[var(--zf-border)] bg-[var(--zf-surface)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--zf-accent-text)]">
                    Acum redai · Sezonul {activeEpisode.seasonNumber} · Episodul{' '}
                    {activeEpisode.episodeNumber}
                  </p>
                  <p className="text-sm font-semibold text-[var(--zf-text)] truncate mt-0.5">
                    {activeEpisode.title || `Episodul ${activeEpisode.episodeNumber}`}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!prevEpisode}
                    onClick={() => prevEpisode && selectEpisode(prevEpisode)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold border border-[var(--zf-border)] bg-[var(--zf-surface-2)] text-[var(--zf-text)] hover:border-[#f5b800]/60 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Anterior
                  </button>
                  <button
                    type="button"
                    disabled={!nextEpisode}
                    onClick={() => nextEpisode && selectEpisode(nextEpisode)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    Următorul
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Seasons & Episodes Selector Card */}
          <section
            aria-label="Sezoane și episoade"
            className="rounded-2xl border border-[var(--zf-border)] bg-[var(--zf-surface)] p-4 sm:p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[var(--zf-accent-text)]" />
                <h2 className="font-display text-base sm:text-lg font-bold text-[var(--zf-text)]">
                  Sezoane și episoade
                </h2>
                <span className="text-xs text-[var(--zf-muted)]">
                  ({series.episodes.length}{' '}
                  {series.episodes.length === 1 ? 'episod' : 'episoade'})
                </span>
              </div>
            </div>

            {seasons.length === 0 ? (
              <p className="text-sm text-[var(--zf-muted)]">
                Încă nu au fost adăugate episoade la acest serial.
              </p>
            ) : (
              <>
                {/* Season Tabs */}
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  {seasons.map((seasonNum) => {
                    const count = series.episodes.filter((ep) => ep.seasonNumber === seasonNum).length;
                    const active = seasonNum === selectedSeason;
                    return (
                      <button
                        key={seasonNum}
                        type="button"
                        onClick={() => setSelectedSeason(seasonNum)}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[#f5b800] text-[#111318] border-[#f5b800]'
                            : 'bg-[var(--zf-surface-2)] text-[var(--zf-text-soft)] border-[var(--zf-border)] hover:border-[#f5b800]/60'
                        }`}
                      >
                        Sezonul {seasonNum}
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            active ? 'text-[#111318]/80' : 'text-[var(--zf-muted)]'
                          }`}
                        >
                          ({count})
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Episode Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {episodesInSelectedSeason.map((ep) => {
                    const isCurrent = activeEpisode?.id === ep.id;
                    const isWatched = watchedKeys.includes(
                      episodeKey(ep.seasonNumber, ep.episodeNumber)
                    );
                    return (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() => selectEpisode(ep)}
                        className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          isCurrent
                            ? 'bg-[var(--zf-accent-soft)] border-[#f5b800] shadow-sm'
                            : 'bg-[var(--zf-surface-2)] border-[var(--zf-border)] hover:border-[#f5b800]/60'
                        }`}
                      >
                        <span
                          className={`w-11 h-11 rounded-lg flex items-center justify-center font-mono text-xs font-extrabold shrink-0 ${
                            isCurrent
                              ? 'bg-[#f5b800] text-[#111318]'
                              : 'bg-[var(--zf-surface)] text-[var(--zf-text)] border border-[var(--zf-border)]'
                          }`}
                        >
                          E{ep.episodeNumber}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-semibold truncate ${
                              isCurrent ? 'text-[var(--zf-accent-text)]' : 'text-[var(--zf-text)]'
                            }`}
                          >
                            {ep.title || `Episodul ${ep.episodeNumber}`}
                          </p>
                          <div className="flex items-center gap-2 text-[11px] text-[var(--zf-muted)] mt-0.5">
                            <span>{formatSeasonEpisodeCode(ep.seasonNumber, ep.episodeNumber)}</span>
                            {ep.duration > 0 && (
                              <span className="inline-flex items-center gap-0.5">
                                <Clock className="w-3 h-3" />
                                {ep.duration} min
                              </span>
                            )}
                            {isWatched && !isCurrent && (
                              <span className="inline-flex items-center gap-0.5 text-emerald-500 font-medium">
                                <CheckCircle2 className="w-3 h-3" />
                                Văzut
                              </span>
                            )}
                          </div>
                        </div>
                        {isCurrent && (
                          <Play className="w-4 h-4 text-[var(--zf-accent-text)] fill-current shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          {/* Series Metadata & Synopsis */}
          <section className="rounded-2xl border border-[var(--zf-border)] bg-[var(--zf-surface)] p-4 sm:p-6">
            <div className="flex flex-col sm:flex-row gap-5">
              <div className="w-32 sm:w-40 aspect-[2/3] rounded-xl overflow-hidden bg-[var(--zf-surface-2)] border border-[var(--zf-border)] shrink-0 mx-auto sm:mx-0">
                {series.posterUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={series.posterUrl}
                    alt={series.title}
                    width={300}
                    height={450}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <PosterThumbnail alt={series.title} size="lg" />
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-3">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[var(--zf-accent-soft)] text-[var(--zf-accent-text)] text-[10px] font-extrabold uppercase tracking-wider">
                      SERIAL
                    </span>
                    {series.rating > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#f5b800] text-[#111318] text-xs font-extrabold font-mono tabular-nums">
                        <Star className="w-3 h-3 fill-current" />
                        IMDb {series.rating.toFixed(1)}
                      </span>
                    )}
                    {series.year > 0 && (
                      <span className="text-xs font-semibold text-[var(--zf-muted)]">
                        {series.year}
                      </span>
                    )}
                    <span className="text-xs text-[var(--zf-muted)]">
                      {seasons.length} {seasons.length === 1 ? 'sezon' : 'sezoane'} ·{' '}
                      {series.episodes.length}{' '}
                      {series.episodes.length === 1 ? 'episod' : 'episoade'}
                    </span>
                  </div>

                  <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--zf-text)]">
                    {series.title}
                  </h1>
                </div>

                {series.genres.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {series.genres.map((g) => (
                      <span
                        key={g}
                        className="px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-[var(--zf-text-soft)]"
                      >
                        {g}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {youtubeTrailerEmbed && (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTab((prev) => (prev === 'trailer' ? 'watch' : 'trailer'))
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-[var(--zf-border)] bg-[var(--zf-surface-2)] hover:border-rose-500/60 text-[var(--zf-text)] cursor-pointer transition-colors"
                    >
                      <Youtube className="w-4 h-4 text-rose-500" />
                      {activeTab === 'trailer' ? 'Înapoi la episod' : 'Trailer'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleShare}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-[var(--zf-border)] bg-[var(--zf-surface-2)] hover:border-[#f5b800]/60 text-[var(--zf-text)] cursor-pointer transition-colors"
                  >
                    <Share2 className="w-4 h-4" />
                    {copiedShare ? 'Link copiat!' : 'Distribuie'}
                  </button>
                </div>

                {series.description && (
                  <div className="pt-2 space-y-1">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--zf-muted)]">
                      Despre serial
                    </h2>
                    <p className="text-sm text-[var(--zf-text-soft)] leading-relaxed">
                      {series.description}
                    </p>
                  </div>
                )}

                {series.cast && (
                  <div className="pt-1 space-y-1">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--zf-muted)]">
                      Distribuție
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--zf-muted)]">{series.cast}</p>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Comments */}
          <CommentsSection
            movieSlug={`seriale-${series.slug}`}
            movieTitle={series.title}
          />

          {/* Other Series */}
          {otherSeries.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-lg font-bold text-[var(--zf-text)]">
                Alte seriale
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 sm:gap-4">
                {otherSeries.slice(0, 5).map((item) => (
                  <Link
                    key={item.id}
                    href={`/seriale/${encodeURIComponent(item.slug)}`}
                    className="group flex flex-col rounded-xl overflow-hidden bg-[var(--zf-surface)] border border-[var(--zf-border)] hover:border-[#f5b800]/70 transition-colors"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden bg-[var(--zf-surface-2)]">
                      {item.posterUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={item.posterUrl}
                          alt={item.title}
                          width={300}
                          height={450}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <PosterThumbnail alt={item.title} size="lg" />
                      )}
                    </div>
                    <div className="p-2.5">
                      <p className="text-xs font-bold text-[var(--zf-text)] truncate group-hover:text-[var(--zf-accent-text)]">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[var(--zf-muted)]">
                        {item.episodes.length} ep.
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </main>

        <SiteFooter />
        <BottomNav activeTab="series" />

        <WatchAuthPromptModal
          open={showWatchAuthModal}
          title={activeEpisode ? `${series.title} ${currentEpisodeCode}` : series.title}
          mediaType="series"
          onClose={() => setWatchAuthPromptOpen(false)}
          onLogin={() => openAuthModal('login')}
          onRegister={() => openAuthModal('register')}
        />
      </div>
    </ErrorBoundary>
  );
}
