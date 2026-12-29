'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  Captions,
  ExternalLink,
  Eye,
  EyeOff,
  Layers,
  ListPlus,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Tv,
  Upload,
} from 'lucide-react';
import { MOVIE_GENRES } from '@/lib/movieTypes';
import {
  formatSeasonEpisodeCode,
  getEpisodeSubtitleSlug,
  getSeriesSeasonNumbers,
  slugifySeriesTitle,
  type EpisodeRecord,
  type SeriesRecord,
  type SeriesStatus,
} from '@/lib/seriesTypes';
import type { SubtitlePublicInfo } from '@/lib/subtitleTypes';
import { PosterThumbnail } from './PosterThumbnail';
import { SubtitleManagerModal, readFileAsBase64 } from './SubtitleManagerModal';

interface AdminSeriesPanelProps {
  user: User;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onCountChange?: (count: number) => void;
}

type PanelView = 'list' | 'form' | 'episodes';

interface SeriesDraft {
  id?: string;
  title: string;
  slug: string;
  year: string;
  rating: string;
  genres: string[];
  description: string;
  cast: string;
  posterUrl: string;
  backdropUrl: string;
  trailerUrl: string;
  tmdbId: string;
  status: SeriesStatus;
}

function emptyDraft(): SeriesDraft {
  return {
    title: '',
    slug: '',
    year: String(new Date().getFullYear()),
    rating: '',
    genres: [],
    description: '',
    cast: '',
    posterUrl: '',
    backdropUrl: '',
    trailerUrl: '',
    tmdbId: '',
    status: 'publicat',
  };
}

function seriesToDraft(s: SeriesRecord): SeriesDraft {
  return {
    id: s.id,
    title: s.title,
    slug: s.slug,
    year: s.year ? String(s.year) : String(new Date().getFullYear()),
    rating: s.rating ? String(s.rating) : '',
    genres: [...s.genres],
    description: s.description || '',
    cast: s.cast || '',
    posterUrl: s.posterUrl || '',
    backdropUrl: s.backdropUrl || '',
    trailerUrl: s.trailerUrl || '',
    tmdbId: s.tmdbId || '',
    status: s.status,
  };
}

export function AdminSeriesPanel({ user, onNotify, onCountChange }: AdminSeriesPanelProps) {
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [view, setView] = useState<PanelView>('list');

  // Create / Edit Series state
  const [draft, setDraft] = useState<SeriesDraft>(emptyDraft);
  const [slugTouched, setSlugTouched] = useState(false);
  const [tmdbInput, setTmdbInput] = useState('');
  const [tmdbLoading, setTmdbLoading] = useState(false);
  const [savingSeries, setSavingSeries] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Episode manager state
  const [activeSeriesId, setActiveSeriesId] = useState<string>('');
  const [episodeSeasonFilter, setEpisodeSeasonFilter] = useState<'all' | number>('all');
  const [epSeason, setEpSeason] = useState('1');
  const [epNumber, setEpNumber] = useState('1');
  const [epTitle, setEpTitle] = useState('');
  const [epUrl, setEpUrl] = useState('');
  const [epDuration, setEpDuration] = useState('');
  const [epSubFile, setEpSubFile] = useState<File | null>(null);
  const [autoFetchEpSub, setAutoFetchEpSub] = useState(true);
  const [savingEp, setSavingEp] = useState(false);
  const [editingEpId, setEditingEpId] = useState<string | null>(null);
  const epSubInputRef = useRef<HTMLInputElement | null>(null);

  // Bulk add episodes state
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkSeason, setBulkSeason] = useState('1');
  const [bulkStartEp, setBulkStartEp] = useState('1');
  const [bulkUrlsText, setBulkUrlsText] = useState('');
  const [bulkAutoFetchSubs, setBulkAutoFetchSubs] = useState(true);
  const [bulkSaving, setBulkSaving] = useState(false);

  // Quick subtitle & TMDB enrichment states
  const [uploadingSubEpId, setUploadingSubEpId] = useState<string | null>(null);
  const [autoSubEpId, setAutoSubEpId] = useState<string | null>(null);
  const [bulkSubProgress, setBulkSubProgress] = useState<string | null>(null);
  const [enrichingSeriesId, setEnrichingSeriesId] = useState<string | null>(null);
  const [bulkTmdbProgress, setBulkTmdbProgress] = useState<string | null>(null);
  const [fetchingEpTmdbForm, setFetchingEpTmdbForm] = useState(false);
  const [tmdbEpId, setTmdbEpId] = useState<string | null>(null);
  const [bulkEpTmdbProgress, setBulkEpTmdbProgress] = useState<string | null>(null);
  const [subtitlesMap, setSubtitlesMap] = useState<Record<string, SubtitlePublicInfo>>({});
  const [subModalEpisode, setSubModalEpisode] = useState<EpisodeRecord | null>(null);

  const authHeaders = useCallback(async () => {
    const token = await user.getIdToken();
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  }, [user]);

  const applyServerList = useCallback(
    (list: SeriesRecord[]) => {
      setSeriesList(list);
      onCountChange?.(list.length);
    },
    [onCountChange]
  );

  const loadSeries = useCallback(async () => {
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/series', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = (await res.json()) as { series?: SeriesRecord[]; error?: string };
      if (!res.ok) {
        onNotify('error', data.error || 'Nu s-a putut încărca lista de seriale.');
        return;
      }
      if (Array.isArray(data.series)) {
        applyServerList(data.series);
      }
      const subRes = await fetch('/api/admin/subtitles', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      }).catch(() => null);
      if (subRes && subRes.ok) {
        const subData = (await subRes.json()) as { subtitles?: Record<string, SubtitlePublicInfo> };
        if (subData.subtitles && typeof subData.subtitles === 'object') {
          setSubtitlesMap(subData.subtitles);
        }
      }
    } catch {
      onNotify('error', 'Eroare de rețea la încărcarea serialelor.');
    } finally {
      setLoading(false);
    }
  }, [user, onNotify, applyServerList]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadSeries();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadSeries]);

  const activeSeries = useMemo(
    () => seriesList.find((s) => s.id === activeSeriesId) || null,
    [seriesList, activeSeriesId]
  );

  const filteredSeries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return seriesList;
    return seriesList.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.genres.some((g) => g.toLowerCase().includes(q))
    );
  }, [seriesList, search]);

  const suggestNextEpisode = useCallback((series: SeriesRecord, seasonNum: number): number => {
    const inSeason = series.episodes.filter((ep) => ep.seasonNumber === seasonNum);
    if (inSeason.length === 0) return 1;
    return Math.max(...inSeason.map((ep) => ep.episodeNumber)) + 1;
  }, []);

  const openEpisodesWorkspace = useCallback(
    (series: SeriesRecord) => {
      const seasons = getSeriesSeasonNumbers(series.episodes);
      const lastSeason = seasons.length > 0 ? seasons[seasons.length - 1] : 1;
      const nextEp = suggestNextEpisode(series, lastSeason);
      setActiveSeriesId(series.id);
      setEpisodeSeasonFilter('all');
      setEpSeason(String(lastSeason));
      setEpNumber(String(nextEp));
      setEpTitle('');
      setEpUrl('');
      setEpDuration('');
      setEpSubFile(null);
      setEditingEpId(null);
      setBulkSeason(String(lastSeason));
      setBulkStartEp(String(nextEp));
      setBulkUrlsText('');
      setBulkOpen(false);
      setView('episodes');
    },
    [suggestNextEpisode]
  );

  const handleTmdbImport = async () => {
    const raw = tmdbInput.trim() || draft.title.trim();
    if (!raw) {
      onNotify('error', 'Introdu numele serialului, un ID sau un link TMDB.');
      return;
    }

    setTmdbLoading(true);
    try {
      const token = await user.getIdToken();
      const isIdOrUrl = /^\d+$/.test(raw) || raw.includes('themoviedb.org');
      const params = new URLSearchParams({ mediaType: 'tv' });
      if (isIdOrUrl) {
        params.set('input', raw);
      } else {
        params.set('query', raw);
      }

      const res = await fetch(`/api/tmdb?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        tmdbId?: string;
        title?: string;
        year?: number;
        genres?: string[];
        description?: string;
        cast?: string;
        posterUrl?: string;
        backdropUrl?: string;
        trailerUrl?: string;
        rating?: number;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Nu s-a găsit serialul pe TMDB.');
        return;
      }

      const importedTitle = data.title || draft.title;
      setDraft((prev) => ({
        ...prev,
        title: importedTitle,
        slug: slugTouched && prev.slug ? prev.slug : slugifySeriesTitle(importedTitle),
        year: data.year ? String(data.year) : prev.year,
        rating: data.rating ? String(data.rating) : prev.rating,
        genres: Array.isArray(data.genres) && data.genres.length > 0 ? data.genres : prev.genres,
        description: data.description || prev.description,
        cast: data.cast || prev.cast,
        posterUrl: data.posterUrl || prev.posterUrl,
        backdropUrl: data.backdropUrl || prev.backdropUrl,
        trailerUrl: data.trailerUrl || prev.trailerUrl,
        tmdbId: data.tmdbId || prev.tmdbId,
      }));
      onNotify('success', `Datele pentru „${importedTitle}” au fost importate din TMDB.`);
    } catch {
      onNotify('error', 'Eroare la conectarea cu TMDB.');
    } finally {
      setTmdbLoading(false);
    }
  };

  const toggleGenre = (genre: string) => {
    setDraft((prev) => ({
      ...prev,
      genres: prev.genres.includes(genre)
        ? prev.genres.filter((g) => g !== genre)
        : [...prev.genres, genre],
    }));
  };

  const fetchTmdbTvData = useCallback(
    async (
      queryOrId: string,
      opts?: { year?: number; season?: number; episode?: number }
    ): Promise<{
      tmdbId?: string;
      imdbId?: string;
      title?: string;
      year?: number;
      genres?: string[];
      description?: string;
      cast?: string;
      posterUrl?: string;
      backdropUrl?: string;
      trailerUrl?: string;
      rating?: number;
      episodeTitle?: string;
      episodeDuration?: number;
    } | null> => {
      const raw = queryOrId.trim();
      if (!raw) return null;
      try {
        const token = await user.getIdToken();
        const isIdOrUrl = /^\d+$/.test(raw) || raw.includes('themoviedb.org');
        const params = new URLSearchParams({ mediaType: 'tv' });
        if (isIdOrUrl) params.set('input', raw);
        else params.set('query', raw);
        if (opts?.year && opts.year > 1900) params.set('year', String(opts.year));
        if (opts?.season && opts.season > 0) params.set('season', String(opts.season));
        if (opts?.episode && opts.episode > 0) params.set('episode', String(opts.episode));

        const res = await fetch(`/api/tmdb?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!res.ok) return null;
        return (await res.json()) as {
          tmdbId?: string;
          imdbId?: string;
          title?: string;
          year?: number;
          genres?: string[];
          description?: string;
          cast?: string;
          posterUrl?: string;
          backdropUrl?: string;
          trailerUrl?: string;
          rating?: number;
          episodeTitle?: string;
          episodeDuration?: number;
        };
      } catch {
        return null;
      }
    },
    [user]
  );

  const autoFetchEpisodeSubtitle = useCallback(
    async (
      series: SeriesRecord,
      seasonNum: number,
      episodeNum: number
    ): Promise<{ url: string; providerLabel: string; translated: boolean } | null> => {
      try {
        const headers = await authHeaders();
        const subSlug = getEpisodeSubtitleSlug(series.slug, seasonNum, episodeNum);
        const res = await fetch('/api/admin/subtitles', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'auto_fetch',
            slug: subSlug,
            tmdbId: series.tmdbId || '',
            title: series.title,
            year: series.year || undefined,
            mediaType: 'tv',
            seasonNumber: seasonNum,
            episodeNumber: episodeNum,
            allowTranslateFallback: true,
          }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as {
          found?: boolean;
          subtitle?: SubtitlePublicInfo | null;
          providerLabel?: string;
          translated?: boolean;
        };
        if (data.found && data.subtitle?.url) {
          const savedSub = data.subtitle;
          setSubtitlesMap((prev) => ({ ...prev, [subSlug]: savedSub }));
          return {
            url: savedSub.url,
            providerLabel: data.providerLabel || 'online',
            translated: Boolean(data.translated),
          };
        }
        return null;
      } catch {
        return null;
      }
    },
    [authHeaders]
  );

  const handleEnrichSingleSeriesTmdb = async (series: SeriesRecord) => {
    setEnrichingSeriesId(series.id);
    try {
      const data = await fetchTmdbTvData(series.tmdbId || series.title, { year: series.year });
      if (!data) {
        onNotify('error', `Nu s-au găsit date TMDB pentru serialul „${series.title}”.`);
        return;
      }
      const headers = await authHeaders();
      const res = await fetch('/api/admin/series', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'updateSeries',
          id: series.id,
          title: series.title || data.title,
          slug: series.slug,
          year: data.year || series.year,
          rating: data.rating && data.rating > 0 ? data.rating : series.rating,
          genres: Array.isArray(data.genres) && data.genres.length > 0 ? data.genres : series.genres,
          description: data.description || series.description,
          cast: data.cast || series.cast,
          posterUrl: data.posterUrl || series.posterUrl,
          backdropUrl: data.backdropUrl || series.backdropUrl,
          trailerUrl: series.trailerUrl || data.trailerUrl || '',
          tmdbId: data.tmdbId || series.tmdbId || '',
          status: series.status,
        }),
      });
      const saved = (await res.json()) as { series?: SeriesRecord[]; error?: string };
      if (!res.ok) {
        onNotify('error', saved.error || 'Nu s-au putut salva datele TMDB.');
        return;
      }
      if (Array.isArray(saved.series)) applyServerList(saved.series);
      onNotify(
        'success',
        `TMDB actualizat pentru „${series.title}”${data.rating ? ` · ★ ${data.rating}` : ''}${data.year ? ` (${data.year})` : ''}.`
      );
    } finally {
      setEnrichingSeriesId(null);
    }
  };

  const handleBulkEnrichSeriesTmdb = async () => {
    const targets = seriesList.filter(
      (s) => !s.rating || !s.posterUrl || !s.description || !s.tmdbId || !s.cast
    );
    if (targets.length === 0) {
      onNotify('success', 'Toate serialele au deja informațiile TMDB / IMDb completate.');
      return;
    }
    let updated = 0;
    let failed = 0;
    try {
      const headers = await authHeaders();
      for (let i = 0; i < targets.length; i++) {
        const s = targets[i];
        setBulkTmdbProgress(`${i + 1}/${targets.length}`);
        const data = await fetchTmdbTvData(s.tmdbId || s.title, { year: s.year });
        if (!data) {
          failed += 1;
          continue;
        }
        const res = await fetch('/api/admin/series', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'updateSeries',
            id: s.id,
            title: s.title || data.title,
            slug: s.slug,
            year: data.year || s.year,
            rating: data.rating && data.rating > 0 ? data.rating : s.rating,
            genres: Array.isArray(data.genres) && data.genres.length > 0 ? data.genres : s.genres,
            description: data.description || s.description,
            cast: data.cast || s.cast,
            posterUrl: data.posterUrl || s.posterUrl,
            backdropUrl: data.backdropUrl || s.backdropUrl,
            trailerUrl: s.trailerUrl || data.trailerUrl || '',
            tmdbId: data.tmdbId || s.tmdbId || '',
            status: s.status,
          }),
        });
        const saved = (await res.json().catch(() => null)) as { series?: SeriesRecord[] } | null;
        if (res.ok && Array.isArray(saved?.series)) {
          applyServerList(saved.series);
          updated += 1;
        } else {
          failed += 1;
        }
        await new Promise((r) => setTimeout(r, 300));
      }
      onNotify(
        'success',
        `TMDB Seriale: ${updated} actualizate${failed > 0 ? `, ${failed} negăsite` : ''}.`
      );
    } finally {
      setBulkTmdbProgress(null);
    }
  };

  const handleSaveSeries = async (e: React.FormEvent, goToEpisodesAfter = false) => {
    e.preventDefault();
    if (!draft.title.trim()) {
      onNotify('error', 'Titlul serialului este obligatoriu.');
      return;
    }

    setSavingSeries(true);
    try {
      // Auto-enrich missing IMDb/TMDB info on save if user didn't click Importă din TMDB manually
      let finalDraft = { ...draft };
      let autoEnrichedNote = '';
      const missingCoreTmdb =
        !finalDraft.posterUrl.trim() ||
        !finalDraft.description.trim() ||
        !finalDraft.rating.trim() ||
        !finalDraft.tmdbId.trim();
      if (missingCoreTmdb) {
        const autoTmdb = await fetchTmdbTvData(finalDraft.tmdbId.trim() || finalDraft.title.trim());
        if (autoTmdb) {
          finalDraft = {
            ...finalDraft,
            year:
              finalDraft.year && Number(finalDraft.year) !== new Date().getFullYear()
                ? finalDraft.year
                : autoTmdb.year
                  ? String(autoTmdb.year)
                  : finalDraft.year,
            rating:
              finalDraft.rating.trim() || (autoTmdb.rating ? String(autoTmdb.rating) : ''),
            genres:
              finalDraft.genres.length > 0
                ? finalDraft.genres
                : Array.isArray(autoTmdb.genres)
                  ? autoTmdb.genres
                  : [],
            description: finalDraft.description.trim() || autoTmdb.description || '',
            cast: finalDraft.cast.trim() || autoTmdb.cast || '',
            posterUrl: finalDraft.posterUrl.trim() || autoTmdb.posterUrl || '',
            backdropUrl: finalDraft.backdropUrl.trim() || autoTmdb.backdropUrl || '',
            trailerUrl: finalDraft.trailerUrl.trim() || autoTmdb.trailerUrl || '',
            tmdbId: finalDraft.tmdbId.trim() || autoTmdb.tmdbId || '',
          };
          autoEnrichedNote = ' (+ info TMDB/IMDb completate automat)';
        }
      }

      const headers = await authHeaders();
      const action = finalDraft.id ? 'updateSeries' : 'createSeries';
      const res = await fetch('/api/admin/series', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action,
          id: finalDraft.id,
          title: finalDraft.title.trim(),
          slug: finalDraft.slug.trim() || slugifySeriesTitle(finalDraft.title),
          year: Number(finalDraft.year) || new Date().getFullYear(),
          rating: finalDraft.rating ? Number(finalDraft.rating) : 0,
          genres: finalDraft.genres,
          description: finalDraft.description.trim(),
          cast: finalDraft.cast.trim(),
          posterUrl: finalDraft.posterUrl.trim(),
          backdropUrl: finalDraft.backdropUrl.trim(),
          trailerUrl: finalDraft.trailerUrl.trim(),
          tmdbId: finalDraft.tmdbId.trim(),
          status: finalDraft.status,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        item?: SeriesRecord;
        series?: SeriesRecord[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Nu s-a putut salva serialul.');
        return;
      }
      if (Array.isArray(data.series)) applyServerList(data.series);
      onNotify('success', (data.message || 'Serialul a fost salvat.') + autoEnrichedNote);

      if (goToEpisodesAfter && data.item) {
        openEpisodesWorkspace(data.item);
      } else {
        setView('list');
      }
    } catch {
      onNotify('error', 'Eroare de rețea la salvarea serialului.');
    } finally {
      setSavingSeries(false);
    }
  };

  const handleToggleStatus = async (series: SeriesRecord) => {
    const nextStatus: SeriesStatus = series.status === 'publicat' ? 'ciorna' : 'publicat';
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/admin/series', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'toggleStatus', id: series.id, status: nextStatus }),
      });
      const data = (await res.json()) as {
        series?: SeriesRecord[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Nu s-a putut schimba statusul.');
        return;
      }
      if (Array.isArray(data.series)) applyServerList(data.series);
      if (data.message) onNotify('success', data.message);
    } catch {
      onNotify('error', 'Eroare la actualizarea statusului.');
    }
  };

  const handleDeleteSeries = async (id: string) => {
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/admin/series', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'deleteSeries', id }),
      });
      const data = (await res.json()) as {
        series?: SeriesRecord[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Nu s-a putut șterge serialul.');
        return;
      }
      if (Array.isArray(data.series)) applyServerList(data.series);
      setConfirmDeleteId(null);
      if (activeSeriesId === id) {
        setActiveSeriesId('');
        setView('list');
      }
      onNotify('success', data.message || 'Serialul a fost șters.');
    } catch {
      onNotify('error', 'Eroare la ștergerea serialului.');
    }
  };

  const uploadSubtitleForEpisode = async (
    series: SeriesRecord,
    seasonNum: number,
    episodeNum: number,
    file: File
  ): Promise<string | null> => {
    try {
      const headers = await authHeaders();
      const contentBase64 = await readFileAsBase64(file);
      const subSlug = getEpisodeSubtitleSlug(series.slug, seasonNum, episodeNum);
      const res = await fetch('/api/admin/subtitles', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'upload',
          slug: subSlug,
          filename: file.name,
          language: 'ro',
          contentBase64,
        }),
      });
      const data = (await res.json()) as { subtitle?: SubtitlePublicInfo; error?: string };
      if (!res.ok || !data.subtitle?.url) {
        onNotify('error', data.error || 'Nu s-a putut încărca subtitrarea.');
        return null;
      }
      const savedSub = data.subtitle;
      setSubtitlesMap((prev) => ({ ...prev, [subSlug]: savedSub }));
      return savedSub.url;
    } catch {
      onNotify('error', 'Eroare la încărcarea subtitrării.');
      return null;
    }
  };

  const handleSaveEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSeries) return;
    if (!epUrl.trim()) {
      onNotify('error', 'Introdu linkul video (.m3u8 / .mp4 / embed) al episodului.');
      return;
    }

    const sNum = Math.max(1, Number(epSeason) || 1);
    const eNum = Math.max(1, Number(epNumber) || 1);

    setSavingEp(true);
    try {
      let uploadedSubUrl: string | undefined;
      let subNote = '';
      if (epSubFile) {
        const resUrl = await uploadSubtitleForEpisode(activeSeries, sNum, eNum, epSubFile);
        if (resUrl) {
          uploadedSubUrl = resUrl;
          subNote = ' Subtitrarea a fost atașată.';
        }
      } else if (autoFetchEpSub) {
        const autoSub = await autoFetchEpisodeSubtitle(activeSeries, sNum, eNum);
        if (autoSub) {
          uploadedSubUrl = autoSub.url;
          subNote = ` Subtitrare RO atașată automat (${autoSub.providerLabel}).`;
        } else {
          subNote = ' (Nu s-a găsit subtitrare online — o poți încărca manual cu butonul SUB.)';
        }
      }

      // Auto-fill episode title & duration from TMDB if left blank
      let resolvedEpTitle = epTitle.trim();
      let resolvedEpDuration = epDuration ? Number(epDuration) : 0;
      if (!resolvedEpTitle || !resolvedEpDuration) {
        const epTmdb = await fetchTmdbTvData(activeSeries.tmdbId || activeSeries.title, {
          year: activeSeries.year,
          season: sNum,
          episode: eNum,
        });
        if (epTmdb) {
          if (!resolvedEpTitle && epTmdb.episodeTitle) resolvedEpTitle = epTmdb.episodeTitle;
          if (!resolvedEpDuration && epTmdb.episodeDuration) {
            resolvedEpDuration = epTmdb.episodeDuration;
          }
        }
      }

      const headers = await authHeaders();
      const action = editingEpId ? 'updateEpisode' : 'addEpisode';
      const res = await fetch('/api/admin/series', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action,
          seriesId: activeSeries.id,
          ...(editingEpId ? { episodeId: editingEpId } : {}),
          seasonNumber: sNum,
          episodeNumber: eNum,
          title: resolvedEpTitle,
          watchUrl: epUrl.trim(),
          duration: resolvedEpDuration,
          ...(uploadedSubUrl ? { subtitleUrl: uploadedSubUrl } : {}),
        }),
      });
      const data = (await res.json()) as {
        item?: SeriesRecord;
        series?: SeriesRecord[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Nu s-a putut salva episodul.');
        return;
      }
      if (Array.isArray(data.series)) applyServerList(data.series);

      const updatedSeries = data.item || activeSeries;
      const nextNum = suggestNextEpisode(updatedSeries, sNum);
      setEpNumber(String(nextNum));
      setEpTitle('');
      setEpUrl('');
      setEpDuration('');
      setEpSubFile(null);
      setEditingEpId(null);
      if (epSubInputRef.current) epSubInputRef.current.value = '';
      onNotify('success', (data.message || 'Episod salvat.') + subNote);
    } catch {
      onNotify('error', 'Eroare de rețea la salvarea episodului.');
    } finally {
      setSavingEp(false);
    }
  };

  const handleAutoSubForEpisode = async (ep: EpisodeRecord) => {
    if (!activeSeries) return;
    setAutoSubEpId(ep.id);
    try {
      const autoSub = await autoFetchEpisodeSubtitle(
        activeSeries,
        ep.seasonNumber,
        ep.episodeNumber
      );
      if (!autoSub) {
        onNotify(
          'error',
          `Nu s-a găsit subtitrare online pentru ${formatSeasonEpisodeCode(
            ep.seasonNumber,
            ep.episodeNumber
          )}.`
        );
        return;
      }
      const headers = await authHeaders();
      const res = await fetch('/api/admin/series', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'updateEpisode',
          seriesId: activeSeries.id,
          episodeId: ep.id,
          subtitleUrl: autoSub.url,
        }),
      });
      const data = (await res.json()) as { series?: SeriesRecord[] };
      if (res.ok && Array.isArray(data.series)) {
        applyServerList(data.series);
        onNotify(
          'success',
          `Subtitrare RO atașată automat pentru ${formatSeasonEpisodeCode(
            ep.seasonNumber,
            ep.episodeNumber
          )} (${autoSub.providerLabel}).`
        );
      }
    } finally {
      setAutoSubEpId(null);
    }
  };

  const handleBulkAutoSubtitles = async (targetSeries?: SeriesRecord, onlyEpisodes?: EpisodeRecord[]) => {
    const seriesObj = targetSeries || activeSeries;
    if (!seriesObj) return;
    const targets = (onlyEpisodes || seriesObj.episodes).filter((ep) => !ep.subtitleUrl);
    if (targets.length === 0) {
      onNotify('success', 'Toate episoadele acestui serial au deja subtitrări atașate.');
      return;
    }

    let foundCount = 0;
    try {
      const headers = await authHeaders();
      for (let i = 0; i < targets.length; i++) {
        const ep = targets[i];
        setBulkSubProgress(
          `${formatSeasonEpisodeCode(ep.seasonNumber, ep.episodeNumber)} (${i + 1}/${targets.length})`
        );
        const autoSub = await autoFetchEpisodeSubtitle(
          seriesObj,
          ep.seasonNumber,
          ep.episodeNumber
        );
        if (autoSub) {
          const res = await fetch('/api/admin/series', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              action: 'updateEpisode',
              seriesId: seriesObj.id,
              episodeId: ep.id,
              subtitleUrl: autoSub.url,
            }),
          });
          const data = (await res.json().catch(() => null)) as { series?: SeriesRecord[] } | null;
          if (res.ok && Array.isArray(data?.series)) {
            applyServerList(data.series);
            foundCount += 1;
          }
        }
        await new Promise((r) => setTimeout(r, 350));
      }
      onNotify(
        foundCount > 0 ? 'success' : 'error',
        foundCount > 0
          ? `Subtitrări auto finalizate: ${foundCount}/${targets.length} episoade cu subtitrare RO atașată.`
          : `Nu s-au găsit subtitrări online pentru cele ${targets.length} episoade verificate.`
      );
    } finally {
      setBulkSubProgress(null);
    }
  };

  const handleFetchTmdbForEpisodeForm = async () => {
    if (!activeSeries) return;
    const sNum = Math.max(1, Number(epSeason) || 1);
    const eNum = Math.max(1, Number(epNumber) || 1);
    const code = formatSeasonEpisodeCode(sNum, eNum);
    setFetchingEpTmdbForm(true);
    try {
      const data = await fetchTmdbTvData(activeSeries.tmdbId || activeSeries.title, {
        year: activeSeries.year,
        season: sNum,
        episode: eNum,
      });
      if (!data) {
        onNotify('error', `Nu s-au găsit date TMDB pentru „${activeSeries.title}” (${code}).`);
        return;
      }
      const foundTitle = data.episodeTitle?.trim() || '';
      const foundDur =
        typeof data.episodeDuration === 'number' && data.episodeDuration > 0
          ? data.episodeDuration
          : 0;
      if (!foundTitle && !foundDur) {
        onNotify(
          'error',
          `Serialul „${activeSeries.title}” există pe TMDB, dar episodul ${code} nu are încă titlu sau durată publicate.`
        );
        return;
      }
      if (foundTitle) setEpTitle(foundTitle);
      if (foundDur > 0) setEpDuration(String(foundDur));
      onNotify(
        'success',
        `TMDB ${code}: ${foundTitle ? `„${foundTitle}”` : 'titlu neschimbat'}${foundDur > 0 ? ` · ${foundDur} min` : ''}.`
      );
    } finally {
      setFetchingEpTmdbForm(false);
    }
  };

  const handleTmdbForSingleEpisode = async (ep: EpisodeRecord) => {
    if (!activeSeries) return;
    const code = formatSeasonEpisodeCode(ep.seasonNumber, ep.episodeNumber);
    setTmdbEpId(ep.id);
    try {
      const data = await fetchTmdbTvData(activeSeries.tmdbId || activeSeries.title, {
        year: activeSeries.year,
        season: ep.seasonNumber,
        episode: ep.episodeNumber,
      });
      if (!data) {
        onNotify('error', `Nu s-au găsit date TMDB pentru „${activeSeries.title}” (${code}).`);
        return;
      }
      const foundTitle = data.episodeTitle?.trim() || '';
      const foundDur =
        typeof data.episodeDuration === 'number' && data.episodeDuration > 0
          ? data.episodeDuration
          : 0;
      if (!foundTitle && !foundDur) {
        onNotify(
          'error',
          `Serialul există pe TMDB, dar episodul ${code} nu are încă titlu sau durată publicate.`
        );
        return;
      }
      const headers = await authHeaders();
      const res = await fetch('/api/admin/series', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'updateEpisode',
          seriesId: activeSeries.id,
          episodeId: ep.id,
          ...(foundTitle ? { title: foundTitle } : {}),
          ...(foundDur > 0 ? { duration: foundDur } : {}),
        }),
      });
      const saved = (await res.json()) as { series?: SeriesRecord[]; error?: string };
      if (!res.ok) {
        onNotify('error', saved.error || `Nu s-a putut actualiza episodul ${code}.`);
        return;
      }
      if (Array.isArray(saved.series)) applyServerList(saved.series);
      if (editingEpId === ep.id) {
        if (foundTitle) setEpTitle(foundTitle);
        if (foundDur > 0) setEpDuration(String(foundDur));
      }
      onNotify(
        'success',
        `TMDB actualizat pentru ${code}${foundTitle ? `: „${foundTitle}”` : ''}${foundDur > 0 ? ` · ${foundDur} min` : ''}.`
      );
    } finally {
      setTmdbEpId(null);
    }
  };

  const handleBulkTmdbForEpisodes = async () => {
    if (!activeSeries) return;
    let resolvedTmdbId = activeSeries.tmdbId || '';
    let resolvedYear = activeSeries.year;
    let seriesUpdated = false;
    let updatedCount = 0;

    try {
      const headers = await authHeaders();
      if (
        !activeSeries.tmdbId ||
        !activeSeries.rating ||
        !activeSeries.posterUrl ||
        !activeSeries.description
      ) {
        setBulkEpTmdbProgress('serial...');
        const seriesTmdb = await fetchTmdbTvData(activeSeries.tmdbId || activeSeries.title, {
          year: activeSeries.year,
        });
        if (seriesTmdb) {
          resolvedTmdbId = seriesTmdb.tmdbId || resolvedTmdbId;
          resolvedYear = seriesTmdb.year || resolvedYear;
          const sRes = await fetch('/api/admin/series', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              action: 'updateSeries',
              id: activeSeries.id,
              title: activeSeries.title || seriesTmdb.title,
              slug: activeSeries.slug,
              year: seriesTmdb.year || activeSeries.year,
              rating:
                seriesTmdb.rating && seriesTmdb.rating > 0
                  ? seriesTmdb.rating
                  : activeSeries.rating,
              genres:
                Array.isArray(seriesTmdb.genres) && seriesTmdb.genres.length > 0
                  ? seriesTmdb.genres
                  : activeSeries.genres,
              description: seriesTmdb.description || activeSeries.description,
              cast: seriesTmdb.cast || activeSeries.cast,
              posterUrl: seriesTmdb.posterUrl || activeSeries.posterUrl,
              backdropUrl: seriesTmdb.backdropUrl || activeSeries.backdropUrl,
              trailerUrl: activeSeries.trailerUrl || seriesTmdb.trailerUrl || '',
              tmdbId: seriesTmdb.tmdbId || activeSeries.tmdbId || '',
              status: activeSeries.status,
            }),
          });
          const sData = (await sRes.json().catch(() => null)) as {
            series?: SeriesRecord[];
          } | null;
          if (sRes.ok && Array.isArray(sData?.series)) {
            applyServerList(sData.series);
            seriesUpdated = true;
          }
        }
      }

      const episodes = activeSeries.episodes;
      for (let i = 0; i < episodes.length; i++) {
        const ep = episodes[i];
        const code = formatSeasonEpisodeCode(ep.seasonNumber, ep.episodeNumber);
        setBulkEpTmdbProgress(`${code} (${i + 1}/${episodes.length})`);
        const epTmdb = await fetchTmdbTvData(resolvedTmdbId || activeSeries.title, {
          year: resolvedYear,
          season: ep.seasonNumber,
          episode: ep.episodeNumber,
        });
        const foundTitle = epTmdb?.episodeTitle?.trim() || '';
        const foundDur =
          typeof epTmdb?.episodeDuration === 'number' && epTmdb.episodeDuration > 0
            ? epTmdb.episodeDuration
            : 0;
        if (foundTitle || foundDur > 0) {
          const eRes = await fetch('/api/admin/series', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              action: 'updateEpisode',
              seriesId: activeSeries.id,
              episodeId: ep.id,
              ...(foundTitle ? { title: foundTitle } : {}),
              ...(foundDur > 0 ? { duration: foundDur } : {}),
            }),
          });
          const eData = (await eRes.json().catch(() => null)) as {
            series?: SeriesRecord[];
          } | null;
          if (eRes.ok && Array.isArray(eData?.series)) {
            applyServerList(eData.series);
            updatedCount += 1;
          }
        }
        await new Promise((r) => setTimeout(r, 250));
      }

      if (updatedCount > 0 || seriesUpdated) {
        onNotify(
          'success',
          `TMDB actualizat: ${updatedCount}/${episodes.length} episoade completate${seriesUpdated ? ' + detalii serial actualizate' : ''}.`
        );
      } else {
        onNotify(
          'error',
          `TMDB nu are încă detalii (titlu/durată) pentru episoadele serialului „${activeSeries.title}”.`
        );
      }
    } finally {
      setBulkEpTmdbProgress(null);
    }
  };

  const handleBulkAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSeries) return;
    const urls = bulkUrlsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /^https?:\/\//i.test(line));
    if (urls.length === 0) {
      onNotify('error', 'Lipește cel puțin un link video valid (câte unul pe linie).');
      return;
    }

    setBulkSaving(true);
    try {
      const headers = await authHeaders();
      const sNum = Math.max(1, Number(bulkSeason) || 1);
      const startNum = Math.max(1, Number(bulkStartEp) || 1);
      const res = await fetch('/api/admin/series', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'bulkAddEpisodes',
          seriesId: activeSeries.id,
          seasonNumber: sNum,
          startEpisodeNumber: startNum,
          urls,
        }),
      });
      const data = (await res.json()) as {
        item?: SeriesRecord;
        series?: SeriesRecord[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Nu s-au putut adăuga episoadele.');
        return;
      }
      if (Array.isArray(data.series)) applyServerList(data.series);
      const updated = data.item || activeSeries;
      const nextNum = suggestNextEpisode(updated, sNum);
      setEpSeason(String(sNum));
      setEpNumber(String(nextNum));
      setBulkStartEp(String(nextNum));
      setBulkUrlsText('');
      setBulkOpen(false);
      onNotify('success', data.message || `${urls.length} episoade adăugate.`);

      if (bulkAutoFetchSubs && data.item) {
        const addedEpisodes = data.item.episodes.filter(
          (ep) =>
            ep.seasonNumber === sNum &&
            ep.episodeNumber >= startNum &&
            ep.episodeNumber < startNum + urls.length &&
            !ep.subtitleUrl
        );
        if (addedEpisodes.length > 0) {
          void handleBulkAutoSubtitles(data.item, addedEpisodes);
        }
      }
    } catch {
      onNotify('error', 'Eroare la adăugarea multiplă.');
    } finally {
      setBulkSaving(false);
    }
  };

  const handleEpisodeSubtitleModalUpdated = async (
    subSlug: string,
    subtitle: SubtitlePublicInfo | null
  ) => {
    setSubtitlesMap((prev) => {
      const next = { ...prev };
      if (subtitle) next[subSlug] = subtitle;
      else delete next[subSlug];
      return next;
    });
    if (!activeSeries || !subModalEpisode) return;
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/admin/series', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'updateEpisode',
          seriesId: activeSeries.id,
          episodeId: subModalEpisode.id,
          subtitleUrl: subtitle?.url || '',
        }),
      });
      const data = (await res.json().catch(() => null)) as { series?: SeriesRecord[] } | null;
      if (res.ok && Array.isArray(data?.series)) {
        applyServerList(data.series);
      }
    } catch {
      // non-fatal; lookup API will still resolve by slug
    }
  };

  const handleQuickSubUpload = async (ep: EpisodeRecord, file: File) => {
    if (!activeSeries) return;
    setUploadingSubEpId(ep.id);
    try {
      const subUrl = await uploadSubtitleForEpisode(
        activeSeries,
        ep.seasonNumber,
        ep.episodeNumber,
        file
      );
      if (!subUrl) return;
      const headers = await authHeaders();
      const res = await fetch('/api/admin/series', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'updateEpisode',
          seriesId: activeSeries.id,
          episodeId: ep.id,
          subtitleUrl: subUrl,
        }),
      });
      const data = (await res.json()) as { series?: SeriesRecord[] };
      if (res.ok && Array.isArray(data.series)) {
        applyServerList(data.series);
        onNotify(
          'success',
          `Subtitrarea a fost atașată pentru ${formatSeasonEpisodeCode(
            ep.seasonNumber,
            ep.episodeNumber
          )}.`
        );
      }
    } finally {
      setUploadingSubEpId(null);
    }
  };

  const handleDeleteEpisode = async (episodeId: string) => {
    if (!activeSeries) return;
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/admin/series', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'deleteEpisode',
          seriesId: activeSeries.id,
          episodeId,
        }),
      });
      const data = (await res.json()) as {
        series?: SeriesRecord[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Nu s-a putut șterge episodul.');
        return;
      }
      if (Array.isArray(data.series)) applyServerList(data.series);
      if (editingEpId === episodeId) {
        setEditingEpId(null);
        setEpTitle('');
        setEpUrl('');
        setEpDuration('');
      }
      onNotify('success', data.message || 'Episodul a fost șters.');
    } catch {
      onNotify('error', 'Eroare la ștergerea episodului.');
    }
  };

  // === VIEW 1: SERIES LIST ===
  if (view === 'list') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-zinc-100 flex items-center gap-2">
              <Tv className="w-5 h-5 text-amber-400" />
              Seriale & Episoade
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              Fiecare serial are propria pagină cu sezoane, episoade, player HLS și subtitrări.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={Boolean(bulkTmdbProgress) || seriesList.length === 0}
              onClick={handleBulkEnrichSeriesTmdb}
              title="Completează automat notă IMDb, poster HD, descriere RO și actori din TMDB pentru serialele incomplete"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {bulkTmdbProgress ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {bulkTmdbProgress ? `TMDB ${bulkTmdbProgress}...` : 'TMDB Auto'}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(emptyDraft());
                setSlugTouched(false);
                setTmdbInput('');
                setView('form');
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              Adaugă serial nou
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Caută un serial după titlu sau gen..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#111318] border border-white/[0.08] text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/60"
          />
        </div>

        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-sm text-zinc-400">
            <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
            Se încarcă serialele...
          </div>
        ) : filteredSeries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#111318] px-6 py-14 text-center space-y-3">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-amber-500/10 text-amber-400">
              <Tv className="w-6 h-6" />
            </div>
            <p className="font-display font-bold text-zinc-100">
              {search.trim() ? 'Niciun serial găsit.' : 'Nu ai adăugat încă niciun serial.'}
            </p>
            <p className="text-xs text-zinc-400 max-w-sm mx-auto">
              Apasă „Adaugă serial nou” și importă automat posterul, descrierea și distribuția din
              TMDB, apoi adaugă episoadele unul câte unul sau toate deodată.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredSeries.map((s) => {
              const seasons = getSeriesSeasonNumbers(s.episodes);
              return (
                <div
                  key={s.id}
                  className="rounded-xl bg-[#111318] border border-white/[0.08] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-4"
                >
                  <div className="flex items-center gap-3.5 flex-1 min-w-0">
                    <div className="w-12 h-[72px] rounded-lg overflow-hidden bg-[#171A21] border border-white/[0.08] shrink-0">
                      {s.posterUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={s.posterUrl}
                          alt={s.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <PosterThumbnail alt={s.title} size="sm" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-sm sm:text-base font-bold text-zinc-100 truncate">
                          {s.title}
                        </h3>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            s.status === 'publicat'
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              : 'bg-zinc-500/15 text-zinc-400 border border-zinc-500/30'
                          }`}
                        >
                          {s.status === 'publicat' ? 'Publicat' : 'Ciornă'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                        <span>{s.year}</span>
                        {s.rating > 0 && (
                          <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                            <Star className="w-3 h-3 fill-current" />
                            {s.rating.toFixed(1)}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-zinc-300 font-medium">
                          <Layers className="w-3 h-3" />
                          {seasons.length} {seasons.length === 1 ? 'sezon' : 'sezoane'} ·{' '}
                          {s.episodes.length} {s.episodes.length === 1 ? 'episod' : 'episoade'}
                        </span>
                      </div>

                      {s.genres.length > 0 && (
                        <p className="text-[11px] text-zinc-500 truncate">
                          {s.genres.join(', ')}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={enrichingSeriesId === s.id}
                      onClick={() => void handleEnrichSingleSeriesTmdb(s)}
                      title="Actualizează informațiile IMDb / TMDB (notă, poster, sinopsis RO, actori, trailer)"
                      className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {enrichingSeriesId === s.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      TMDB
                    </button>

                    <button
                      type="button"
                      onClick={() => openEpisodesWorkspace(s)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      Episoade ({s.episodes.length})
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDraft(seriesToDraft(s));
                        setSlugTouched(true);
                        setTmdbInput(s.tmdbId || s.title);
                        setView('form');
                      }}
                      title="Editează serial"
                      className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] text-zinc-200 text-xs font-medium cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Editează
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleStatus(s)}
                      title={s.status === 'publicat' ? 'Ascunde (ciornă)' : 'Publică'}
                      className="p-2 rounded-lg bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] text-zinc-300 cursor-pointer"
                    >
                      {s.status === 'publicat' ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {s.status === 'publicat' && (
                      <Link
                        href={`/seriale/${encodeURIComponent(s.slug)}`}
                        target="_blank"
                        title="Vezi pe site"
                        className="p-2 rounded-lg bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] text-zinc-300"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Link>
                    )}

                    {confirmDeleteId === s.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteSeries(s.id)}
                          className="px-2.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                        >
                          Confirmă
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-zinc-300 text-xs cursor-pointer"
                        >
                          Nu
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(s.id)}
                        title="Șterge serial"
                        className="p-2 rounded-lg bg-[#171A21] hover:bg-rose-600/20 border border-white/[0.08] text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // === VIEW 2: CREATE / EDIT SERIES FORM ===
  if (view === 'form') {
    return (
      <div className="space-y-6 max-w-3xl">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setView('list')}
            className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Înapoi la seriale
          </button>
        </div>

        {/* TMDB TV Auto-Fill */}
        <div className="rounded-xl bg-[#111318] border border-amber-500/30 p-4 space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Import automat din TMDB (Seriale TV)
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={tmdbInput}
              onChange={(e) => setTmdbInput(e.target.value)}
              placeholder="Ex: Breaking Bad, 1396 sau link themoviedb.org/tv/1396"
              className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/60"
            />
            <button
              type="button"
              onClick={handleTmdbImport}
              disabled={tmdbLoading}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold disabled:opacity-60 cursor-pointer shrink-0"
            >
              {tmdbLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Importă din TMDB
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => handleSaveSeries(e, false)}
          className="rounded-2xl bg-[#111318] border border-white/[0.08] p-5 sm:p-6 space-y-5"
        >
          <h2 className="font-display text-lg font-bold text-zinc-100">
            {draft.id ? `Editează serial: ${draft.title}` : 'Adaugă serial nou'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-xs font-semibold text-zinc-300">Titlu serial *</span>
              <input
                type="text"
                required
                value={draft.title}
                onChange={(e) => {
                  const title = e.target.value;
                  setDraft((prev) => ({
                    ...prev,
                    title,
                    slug: slugTouched ? prev.slug : slugifySeriesTitle(title),
                  }));
                }}
                placeholder="Ex: Las Fierbinți / Stranger Things"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100 focus:outline-none focus:border-amber-500/60"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-zinc-300">Slug URL (/seriale/...)</span>
              <input
                type="text"
                value={draft.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setDraft((prev) => ({ ...prev, slug: e.target.value }));
                }}
                placeholder="stranger-things"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100 font-mono focus:outline-none focus:border-amber-500/60"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="text-xs font-semibold text-zinc-300">An apariție</span>
                <input
                  type="number"
                  min={1900}
                  max={2100}
                  value={draft.year}
                  onChange={(e) => setDraft((prev) => ({ ...prev, year: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100 focus:outline-none focus:border-amber-500/60"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-semibold text-zinc-300">Notă IMDb</span>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={10}
                  value={draft.rating}
                  onChange={(e) => setDraft((prev) => ({ ...prev, rating: e.target.value }))}
                  placeholder="8.5"
                  className="w-full px-3 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100 focus:outline-none focus:border-amber-500/60"
                />
              </label>
            </div>

            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-xs font-semibold text-zinc-300">Descriere (română)</span>
              <textarea
                rows={4}
                value={draft.description}
                onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Sinopsisul serialului..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100 focus:outline-none focus:border-amber-500/60"
              />
            </label>

            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-xs font-semibold text-zinc-300">Actori / Distribuție</span>
              <input
                type="text"
                value={draft.cast}
                onChange={(e) => setDraft((prev) => ({ ...prev, cast: e.target.value }))}
                placeholder="Bryan Cranston, Aaron Paul, ..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100 focus:outline-none focus:border-amber-500/60"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-zinc-300">Link Poster</span>
              <input
                type="url"
                value={draft.posterUrl}
                onChange={(e) => setDraft((prev) => ({ ...prev, posterUrl: e.target.value }))}
                placeholder="https://image.tmdb.org/..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100 focus:outline-none focus:border-amber-500/60"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-zinc-300">Link Backdrop (opțional)</span>
              <input
                type="url"
                value={draft.backdropUrl}
                onChange={(e) => setDraft((prev) => ({ ...prev, backdropUrl: e.target.value }))}
                placeholder="https://image.tmdb.org/..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100 focus:outline-none focus:border-amber-500/60"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-zinc-300">Trailer YouTube (opțional)</span>
              <input
                type="url"
                value={draft.trailerUrl}
                onChange={(e) => setDraft((prev) => ({ ...prev, trailerUrl: e.target.value }))}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100 focus:outline-none focus:border-amber-500/60"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-zinc-300">Status</span>
              <select
                value={draft.status}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    status: e.target.value === 'ciorna' ? 'ciorna' : 'publicat',
                  }))
                }
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100 focus:outline-none focus:border-amber-500/60"
              >
                <option value="publicat">Publicat (vizibil pe site)</option>
                <option value="ciorna">Ciornă (ascuns)</option>
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-zinc-300">Genuri</span>
            <div className="flex flex-wrap gap-1.5">
              {MOVIE_GENRES.map((genre) => {
                const selected = draft.genres.includes(genre);
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => toggleGenre(genre)}
                    className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-amber-500 text-zinc-950 border-amber-500 font-bold'
                        : 'bg-[#171A21] text-zinc-400 border-white/[0.08] hover:text-zinc-200'
                    }`}
                  >
                    {genre}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => setView('list')}
              className="px-4 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-zinc-300 text-sm font-medium cursor-pointer"
            >
              Anulează
            </button>
            <button
              type="button"
              disabled={savingSeries}
              onClick={(e) => handleSaveSeries(e, true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold disabled:opacity-60 cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              Salvează & Adaugă episoade
            </button>
            <button
              type="submit"
              disabled={savingSeries}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold disabled:opacity-60 cursor-pointer"
            >
              {savingSeries && <Loader2 className="w-4 h-4 animate-spin" />}
              Salvează serialul
            </button>
          </div>
        </form>
      </div>
    );
  }

  // === VIEW 3: EPISODES WORKSPACE FOR ONE SERIES ===
  if (!activeSeries) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setView('list')}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-zinc-100 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Înapoi la seriale
        </button>
        <p className="text-sm text-zinc-400">Serialul selectat nu mai există.</p>
      </div>
    );
  }

  const seasons = getSeriesSeasonNumbers(activeSeries.episodes);
  const visibleEpisodes =
    episodeSeasonFilter === 'all'
      ? activeSeries.episodes
      : activeSeries.episodes.filter((ep) => ep.seasonNumber === episodeSeasonFilter);
  const parsedBulkCount = bulkUrlsText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^https?:\/\//i.test(l)).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setView('list')}
            className="p-2 rounded-lg bg-[#111318] border border-white/[0.08] text-zinc-300 hover:text-white cursor-pointer shrink-0"
            aria-label="Înapoi la seriale"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              Episoade serial
            </p>
            <h2 className="font-display text-lg sm:text-xl font-bold text-zinc-100 truncate">
              {activeSeries.title}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={Boolean(bulkEpTmdbProgress) || Boolean(bulkSubProgress)}
            onClick={() => void handleBulkTmdbForEpisodes()}
            title="Actualizează informațiile serialului și completează automat titlul și durata fiecărui episod din TMDB"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {bulkEpTmdbProgress ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {bulkEpTmdbProgress ? `TMDB ${bulkEpTmdbProgress}` : 'TMDB Episoade'}
          </button>
          <button
            type="button"
            disabled={Boolean(bulkSubProgress) || Boolean(bulkEpTmdbProgress) || activeSeries.episodes.length === 0}
            onClick={() => void handleBulkAutoSubtitles()}
            title="Caută și atașează automat subtitrări RO online (OpenSubtitles / SubDL + traducere EN→RO) pentru toate episoadele fără subtitrare"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {bulkSubProgress ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {bulkSubProgress ? `Auto SUB ${bulkSubProgress}` : 'Subtitrări Auto'}
          </button>
          <button
            type="button"
            onClick={() => setBulkOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.1] text-zinc-200 text-xs font-semibold cursor-pointer"
          >
            <ListPlus className="w-4 h-4 text-amber-400" />
            {bulkOpen ? 'Ascunde import rapid' : 'Adaugă mai multe rapid'}
          </button>
          <Link
            href={`/seriale/${encodeURIComponent(activeSeries.slug)}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600/20 border border-emerald-500/35 text-emerald-300 text-xs font-semibold hover:bg-emerald-600/30"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Deschide pagina
          </Link>
        </div>
      </div>

      {/* Bulk Add Box */}
      {bulkOpen && (
        <form
          onSubmit={handleBulkAdd}
          className="rounded-2xl bg-[#111318] border border-amber-500/35 p-5 space-y-4"
        >
          <div>
            <h3 className="font-display text-sm font-bold text-amber-400 flex items-center gap-2">
              <ListPlus className="w-4 h-4" />
              Adăugare rapidă (un link video pe linie)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Lipește linkurile episoadelor (`.m3u8`, `.mp4` sau embed) — fiecare linie devine un
              episod numerotat automat.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="text-xs text-zinc-300">Sezon</span>
              <input
                type="number"
                min={1}
                max={99}
                value={bulkSeason}
                onChange={(e) => setBulkSeason(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-zinc-300">Începe de la episodul</span>
              <input
                type="number"
                min={1}
                max={9999}
                value={bulkStartEp}
                onChange={(e) => setBulkStartEp(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
              />
            </label>
          </div>
          <textarea
            rows={5}
            value={bulkUrlsText}
            onChange={(e) => setBulkUrlsText(e.target.value)}
            placeholder={`https://exemplu.com/s1e1.m3u8\nhttps://exemplu.com/s1e2.m3u8\nhttps://exemplu.com/s1e3.m3u8`}
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-xs font-mono text-zinc-100 focus:outline-none focus:border-amber-500/60"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkAutoFetchSubs}
                onChange={(e) => setBulkAutoFetchSubs(e.target.checked)}
                className="rounded border-white/20 accent-amber-500"
              />
              <span>Caută automat subtitrare RO online pentru episoadele adăugate</span>
            </label>
            <button
              type="submit"
              disabled={bulkSaving || parsedBulkCount === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {bulkSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Adaugă toate ({parsedBulkCount})
            </button>
          </div>
        </form>
      )}

      {/* Single Episode Form */}
      <form
        onSubmit={handleSaveEpisode}
        className="rounded-2xl bg-[#111318] border border-white/[0.08] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-zinc-100">
            {editingEpId ? 'Editează episod' : 'Adaugă episod'}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={fetchingEpTmdbForm}
              onClick={() => void handleFetchTmdbForEpisodeForm()}
              title="Preia automat titlul și durata episodului curent din TMDB"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {fetchingEpTmdbForm ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              TMDB{' '}
              {formatSeasonEpisodeCode(
                Math.max(1, Number(epSeason) || 1),
                Math.max(1, Number(epNumber) || 1)
              )}
            </button>
            {editingEpId && (
              <button
                type="button"
                onClick={() => {
                  setEditingEpId(null);
                  setEpTitle('');
                  setEpUrl('');
                  setEpDuration('');
                  setEpSubFile(null);
                  setEpNumber(String(suggestNextEpisode(activeSeries, Number(epSeason) || 1)));
                }}
                className="text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                Anulează editarea
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
          <label className="space-y-1">
            <span className="text-xs text-zinc-300">Sezon</span>
            <input
              type="number"
              min={1}
              max={99}
              required
              value={epSeason}
              onChange={(e) => {
                const nextS = e.target.value;
                setEpSeason(nextS);
                if (!editingEpId) {
                  setEpNumber(String(suggestNextEpisode(activeSeries, Number(nextS) || 1)));
                }
              }}
              className="w-full px-3 py-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
            />
          </label>

          <label className="space-y-1">
            <span className="text-xs text-zinc-300">Episod</span>
            <input
              type="number"
              min={1}
              max={9999}
              required
              value={epNumber}
              onChange={(e) => setEpNumber(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
            />
          </label>

          <label className="space-y-1 col-span-2 sm:col-span-3">
            <span className="text-xs text-zinc-300">Titlu episod (opțional)</span>
            <input
              type="text"
              value={epTitle}
              onChange={(e) => setEpTitle(e.target.value)}
              placeholder="Ex: Pilot"
              className="w-full px-3 py-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
            />
          </label>

          <label className="space-y-1 col-span-2 sm:col-span-1">
            <span className="text-xs text-zinc-300">Durată (min)</span>
            <input
              type="number"
              min={0}
              max={1000}
              value={epDuration}
              onChange={(e) => setEpDuration(e.target.value)}
              placeholder="45"
              className="w-full px-3 py-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
            />
          </label>

          <label className="space-y-1 col-span-2 sm:col-span-4">
            <span className="text-xs text-zinc-300">Link video (.m3u8 / .mp4 / embed) *</span>
            <input
              type="url"
              required
              value={epUrl}
              onChange={(e) => setEpUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100 font-mono"
            />
          </label>

          <label className="space-y-1 col-span-2 sm:col-span-2">
            <span className="text-xs text-zinc-300">Subtitrare .srt/.vtt (opțional)</span>
            <input
              ref={epSubInputRef}
              type="file"
              accept=".srt,.vtt"
              onChange={(e) => setEpSubFile(e.target.files?.[0] || null)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-xs text-zinc-300 file:mr-2 file:px-2 file:py-1 file:rounded file:border-0 file:bg-amber-500 file:text-zinc-950 file:text-[11px] file:font-bold"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoFetchEpSub}
              disabled={Boolean(epSubFile)}
              onChange={(e) => setAutoFetchEpSub(e.target.checked)}
              className="rounded border-white/20 accent-amber-500"
            />
            <span>
              Caută automat subtitrare RO online + titlu/durată TMDB (dacă nu încarci fișier manual)
            </span>
          </label>
          <button
            type="submit"
            disabled={savingEp}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold disabled:opacity-60 cursor-pointer"
          >
            {savingEp ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            {editingEpId ? 'Salvează modificările' : 'Adaugă episodul'}
          </button>
        </div>
      </form>

      {/* Season Filter & Episode List */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setEpisodeSeasonFilter('all')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap cursor-pointer ${
              episodeSeasonFilter === 'all'
                ? 'bg-amber-500 text-zinc-950 border-amber-500'
                : 'bg-[#111318] text-zinc-400 border-white/[0.08]'
            }`}
          >
            Toate ({activeSeries.episodes.length})
          </button>
          {seasons.map((sNum) => {
            const count = activeSeries.episodes.filter((ep) => ep.seasonNumber === sNum).length;
            return (
              <button
                key={sNum}
                type="button"
                onClick={() => setEpisodeSeasonFilter(sNum)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap cursor-pointer ${
                  episodeSeasonFilter === sNum
                    ? 'bg-amber-500 text-zinc-950 border-amber-500'
                    : 'bg-[#111318] text-zinc-400 border-white/[0.08]'
                }`}
              >
                Sezonul {sNum} ({count})
              </button>
            );
          })}
        </div>

        {visibleEpisodes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#111318] p-8 text-center text-xs text-zinc-400">
            Nu există episoade adăugate încă pentru acest serial.
          </div>
        ) : (
          <div className="space-y-2">
            {visibleEpisodes.map((ep) => {
              const epSubSlug = getEpisodeSubtitleSlug(
                activeSeries.slug,
                ep.seasonNumber,
                ep.episodeNumber
              );
              const epSubInfo = subtitlesMap[epSubSlug] || null;
              const normalizedUrl = ep.watchUrl.trim();
              const isDuplicateUrl =
                normalizedUrl.length > 0 &&
                activeSeries.episodes.filter((other) => other.watchUrl.trim() === normalizedUrl)
                  .length > 1;
              return (
              <div
                key={ep.id}
                className="rounded-xl bg-[#111318] border border-white/[0.08] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 font-mono text-xs font-bold shrink-0">
                    {formatSeasonEpisodeCode(ep.seasonNumber, ep.episodeNumber)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-zinc-100 truncate">
                        {ep.title || `Episodul ${ep.episodeNumber}`}
                      </p>
                      {ep.duration ? (
                        <span className="text-[11px] text-zinc-400 shrink-0">
                          {ep.duration} min
                        </span>
                      ) : null}
                      {(ep.subtitleUrl || epSubInfo) && (
                        <span
                          title={epSubInfo?.releaseName || 'Subtitrare RO atașată'}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold shrink-0"
                        >
                          <Captions className="w-3 h-3" />
                          RO
                          {epSubInfo?.offsetSec
                            ? ` (${epSubInfo.offsetSec > 0 ? `+${epSubInfo.offsetSec}` : epSubInfo.offsetSec}s)`
                            : ''}
                        </span>
                      )}
                      {isDuplicateUrl && (
                        <span
                          title="Atenție: acest link video este identic cu al altui episod din acest serial!"
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold shrink-0"
                        >
                          <AlertTriangle className="w-3 h-3" />
                          Link duplicat
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-mono text-zinc-500 truncate">{ep.watchUrl}</p>
                    {epSubInfo?.releaseName && (
                      <p className="text-[10px] font-mono text-emerald-400/75 truncate">
                        SUB: {epSubInfo.releaseName}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={tmdbEpId === ep.id || Boolean(bulkEpTmdbProgress)}
                    onClick={() => void handleTmdbForSingleEpisode(ep)}
                    title="Completează automat titlul și durata acestui episod din TMDB"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {tmdbEpId === ep.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    TMDB
                  </button>
                  <button
                    type="button"
                    disabled={autoSubEpId === ep.id || Boolean(bulkSubProgress)}
                    onClick={() => void handleAutoSubForEpisode(ep)}
                    title="Caută și atașează automat subtitrare RO online pentru acest episod"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {autoSubEpId === ep.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    Auto SUB
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubModalEpisode(ep)}
                    title="Deschide managerul de subtitrări (alegi altă variantă online, sincronizezi decalajul sau încarci .srt)"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-xs font-semibold cursor-pointer"
                  >
                    <Captions className="w-3.5 h-3.5" />
                    Manager SUB
                  </button>
                  <label
                    title="Încarcă rapid fișier .srt/.vtt din calculator"
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] text-zinc-300 text-xs cursor-pointer"
                  >
                    {uploadingSubEpId === ep.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <input
                      type="file"
                      accept=".srt,.vtt"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleQuickSubUpload(ep, file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEpId(ep.id);
                      setEpSeason(String(ep.seasonNumber));
                      setEpNumber(String(ep.episodeNumber));
                      setEpTitle(ep.title || '');
                      setEpUrl(ep.watchUrl);
                      setEpDuration(ep.duration ? String(ep.duration) : '');
                      setEpSubFile(null);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="p-2 rounded-lg bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] text-zinc-300 cursor-pointer"
                    title="Editează episod"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteEpisode(ep.id)}
                    className="p-2 rounded-lg bg-[#171A21] hover:bg-rose-600/20 border border-white/[0.08] text-rose-400 cursor-pointer"
                    title="Șterge episod"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>

      {subModalEpisode && activeSeries && (() => {
        const epSubSlug = getEpisodeSubtitleSlug(
          activeSeries.slug,
          subModalEpisode.seasonNumber,
          subModalEpisode.episodeNumber
        );
        const modalTarget = {
          slug: activeSeries.slug,
          title: activeSeries.title,
          year: activeSeries.year,
          tmdbId: activeSeries.tmdbId,
        };
        return (
          <SubtitleManagerModal
            key={`${epSubSlug}:${subtitlesMap[epSubSlug]?.updatedAt || 0}`}
            movie={modalTarget}
            currentSubtitle={subtitlesMap[epSubSlug] || null}
            mediaType="tv"
            seasonNumber={subModalEpisode.seasonNumber}
            episodeNumber={subModalEpisode.episodeNumber}
            subtitleSlug={epSubSlug}
            onClose={() => setSubModalEpisode(null)}
            onSubtitleUpdated={(slug, sub) => void handleEpisodeSubtitleModalUpdated(slug, sub)}
            onNotify={onNotify}
          />
        );
      })()}
    </div>
  );
}
