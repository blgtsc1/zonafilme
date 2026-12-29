'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ExternalLink,
  Flame,
  Loader2,
  Lock,
  Plus,
  Save,
  Sparkles,
  Subtitles,
  Upload,
  X,
} from 'lucide-react';
import { auth } from '@/lib/firebase';
import {
  createEmptyMovieForm,
  EROTIC_GENRE_LABEL,
  generateSlug,
  isEroticMovie,
  isValidHttpUrl,
  MOVIE_CONSTRAINTS,
  MOVIE_GENRES,
  movieToFormData,
  validateMovieForm,
  type Movie,
  type MovieFormData,
  type ValidationErrors,
} from '@/lib/movieTypes';
import type { SubtitlePublicInfo } from '@/lib/subtitleTypes';
import { PosterThumbnail } from './PosterThumbnail';

export interface MovieSubmitTmdbExtras {
  backdropUrl?: string;
  country?: string;
  audioLanguage?: string;
  releaseDate?: string;
}

export interface MovieSubmitSubtitleOptions {
  manualSubtitleFile: File | null;
  autoFetchSubtitle: boolean;
  tmdbExtras?: MovieSubmitTmdbExtras;
  autoYearPlaceholder?: boolean;
}

interface MovieFormProps {
  initialMovie?: Movie | null;
  currentSubtitle?: SubtitlePublicInfo | null;
  customCategories: string[];
  saving: boolean;
  serverError: string | null;
  onCancel: () => void;
  onAddCustomCategory: (name: string) => Promise<string | null>;
  onOpenSubtitleManager?: (movie: Movie) => void;
  onSubmit: (data: MovieFormData, subtitleOptions: MovieSubmitSubtitleOptions) => Promise<void>;
}

export function MovieForm({
  initialMovie,
  currentSubtitle,
  customCategories,
  saving,
  serverError,
  onCancel,
  onAddCustomCategory,
  onOpenSubtitleManager,
  onSubmit,
}: MovieFormProps) {
  const isEditing = Boolean(initialMovie);

  const [form, setForm] = useState<MovieFormData>(() =>
    initialMovie ? movieToFormData(initialMovie) : createEmptyMovieForm()
  );
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [manualSubtitleFile, setManualSubtitleFile] = useState<File | null>(null);
  const [autoFetchSubtitle, setAutoFetchSubtitle] = useState<boolean>(!isEditing && !currentSubtitle);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);
  const [tmdbInput, setTmdbInput] = useState(() => initialMovie?.tmdbId || '');
  const [tmdbLoading, setTmdbLoading] = useState(false);
  const [tmdbStatus, setTmdbStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [tmdbExtras, setTmdbExtras] = useState<MovieSubmitTmdbExtras | undefined>(undefined);

  const isEroticSelected = useMemo(() => isEroticMovie({ genres: form.genres }), [form.genres]);

  const computedSlug = useMemo(() => generateSlug(form.title), [form.title]);

  // Combine standard genres + admin custom categories + any genres already attached to this movie
  const availableGenres = useMemo(() => {
    const set = new Set<string>(MOVIE_GENRES);
    for (const c of customCategories) {
      if (c.trim()) set.add(c.trim());
    }
    for (const g of form.genres) {
      if (g.trim()) set.add(g.trim());
    }
    return Array.from(set);
  }, [customCategories, form.genres]);

  const handleQuickAddCategory = async () => {
    const clean = newCategoryInput.trim();
    if (clean.length < 2) return;
    setAddingCategory(true);
    try {
      const savedName = await onAddCustomCategory(clean);
      if (savedName) {
        setNewCategoryInput('');
        setForm((prev) => {
          if (prev.genres.includes(savedName)) return prev;
          if (prev.genres.length >= MOVIE_CONSTRAINTS.GENRES_MAX) return prev;
          return { ...prev, genres: [...prev.genres, savedName] };
        });
      }
    } finally {
      setAddingCategory(false);
    }
  };

  const updateField = <K extends keyof MovieFormData>(key: K, value: MovieFormData[K]) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'title' && typeof value === 'string') {
        next.slug = generateSlug(value);
      }
      return next;
    });
    if (key in errors) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const toggleGenre = (genre: string) => {
    setForm((prev) => {
      const exists = prev.genres.includes(genre);
      if (exists) {
        return { ...prev, genres: prev.genres.filter((g) => g !== genre) };
      }
      if (prev.genres.length >= MOVIE_CONSTRAINTS.GENRES_MAX) {
        setErrors((e) => ({
          ...e,
          genres: `Poți selecta cel mult ${MOVIE_CONSTRAINTS.GENRES_MAX} genuri.`,
        }));
        return prev;
      }
      setErrors((e) => ({ ...e, genres: undefined }));
      return { ...prev, genres: [...prev.genres, genre] };
    });
  };

  const handleToggleErotic = () => {
    setForm((prev) => {
      const hasErotic = isEroticMovie({ genres: prev.genres });
      if (hasErotic) {
        return {
          ...prev,
          genres: prev.genres.filter((g) => !isEroticMovie({ genres: [g] })),
        };
      }
      const nextGenres = [EROTIC_GENRE_LABEL, ...prev.genres].slice(
        0,
        MOVIE_CONSTRAINTS.GENRES_MAX
      );
      return { ...prev, genres: nextGenres };
    });
    setErrors((e) => ({ ...e, genres: undefined }));
  };

  const handleFetchTmdb = async () => {
    const rawInput = tmdbInput.trim();
    const rawTitle = form.title.trim();
    if (!rawInput && rawTitle.length < 2) {
      setTmdbStatus({
        type: 'err',
        text: 'Introdu ID-ul / linkul TMDB sau scrie titlul filmului pentru căutare.',
      });
      return;
    }

    setTmdbLoading(true);
    setTmdbStatus(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setTmdbStatus({ type: 'err', text: 'Sesiune expirată. Reautentifică-te.' });
        return;
      }

      const params = new URLSearchParams();
      const looksLikeIdOrUrl = /^\d+$/.test(rawInput) || /themoviedb\.org/i.test(rawInput);
      if (rawInput && looksLikeIdOrUrl) {
        params.set('input', rawInput);
      } else {
        params.set('query', rawInput || rawTitle);
        if (/^\d{4}$/.test(form.year.trim())) {
          params.set('year', form.year.trim());
        }
      }
      if (isEroticSelected) {
        params.set('includeAdult', '1');
      }

      const res = await fetch(`/api/tmdb?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        tmdbId?: string;
        imdbId?: string;
        isAdult?: boolean;
        title?: string;
        year?: number;
        genres?: string[];
        duration?: number;
        description?: string;
        cast?: string;
        posterUrl?: string;
        backdropUrl?: string;
        trailerUrl?: string;
        rating?: number;
        country?: string;
        audioLanguage?: string;
        releaseDate?: string;
      } | null;

      if (!res.ok || !data || data.error) {
        setTmdbStatus({
          type: 'err',
          text: data?.error || 'Nu s-au putut prelua datele din TMDB.',
        });
        return;
      }

      const keepErotic = isEroticSelected || Boolean(data.isAdult);
      setForm((prev) => {
        const nextTitle = (data.title || prev.title).slice(0, MOVIE_CONSTRAINTS.TITLE_MAX);
        const rawGenres = Array.isArray(data.genres) && data.genres.length > 0 ? data.genres : prev.genres;
        const mergedGenres = keepErotic
          ? Array.from(new Set([EROTIC_GENRE_LABEL, ...rawGenres])).slice(
              0,
              MOVIE_CONSTRAINTS.GENRES_MAX
            )
          : rawGenres.slice(0, MOVIE_CONSTRAINTS.GENRES_MAX);
        return {
          ...prev,
          title: nextTitle,
          slug: generateSlug(nextTitle),
          year: data.year ? String(data.year) : prev.year,
          genres: mergedGenres,
          duration:
            typeof data.duration === 'number' && data.duration > 0
              ? String(data.duration)
              : prev.duration,
          description: (data.description || prev.description).slice(
            0,
            MOVIE_CONSTRAINTS.DESCRIPTION_MAX
          ),
          cast: (data.cast || prev.cast).slice(0, MOVIE_CONSTRAINTS.CAST_MAX),
          posterUrl: (data.posterUrl || prev.posterUrl).slice(0, MOVIE_CONSTRAINTS.URL_MAX),
          trailerUrl: (data.trailerUrl || prev.trailerUrl).slice(0, MOVIE_CONSTRAINTS.URL_MAX),
          rating:
            typeof data.rating === 'number' && data.rating > 0
              ? String(data.rating)
              : prev.rating,
          tmdbId: data.tmdbId || prev.tmdbId,
        };
      });

      if (data.tmdbId) setTmdbInput(data.tmdbId);
      setTmdbExtras({
        backdropUrl: data.backdropUrl || undefined,
        country: data.country || undefined,
        audioLanguage: data.audioLanguage || undefined,
        releaseDate: data.releaseDate || undefined,
      });
      setErrors({});
      setTmdbStatus({
        type: 'ok',
        text: `Importat TMDB #${data.tmdbId || ''}${data.imdbId ? ` (${data.imdbId})` : ''}${data.rating ? ` · IMDb ${data.rating}` : ''}${keepErotic ? ' · Marcat 18+' : ''}`,
      });
    } catch {
      setTmdbStatus({ type: 'err', text: 'Eroare de rețea la conectarea cu TMDB.' });
    } finally {
      setTmdbLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasMissingYear = !form.year.trim();
    const effectiveForm: MovieFormData = {
      ...form,
      year: hasMissingYear ? String(new Date().getFullYear()) : form.year,
      slug: computedSlug,
    };
    const validationErrors = validateMovieForm(effectiveForm);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    await onSubmit(effectiveForm, {
      manualSubtitleFile,
      autoFetchSubtitle,
      tmdbExtras,
      autoYearPlaceholder: hasMissingYear,
    });
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-5">
        <div>
          <h2 className="font-display text-xl font-semibold text-zinc-100">
            {isEditing ? `Editează „${initialMovie?.title}”` : 'Adaugă film nou'}
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Completează titlul, linkul video (.m3u8 / .mp4 / embed) și detaliile filmului.
          </p>
        </div>
      </div>

      {/* Server-side or uniqueness save error */}
      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3.5 text-sm text-rose-200"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span className="leading-snug">{serverError}</span>
        </div>
      )}

      {/* Main Movie Form */}
      <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column: primary movie details */}
        <div className="lg:col-span-2 bg-[#111318] border border-white/[0.08] rounded-xl p-6 space-y-5">
          {/* Quick TMDB / IMDb Autofill Bar */}
          <div className="rounded-xl bg-[#161922] border border-amber-500/25 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                <Sparkles className="w-3.5 h-3.5" />
                Import automat TMDB / IMDb (inclusiv 18+)
              </span>
              {form.tmdbId && (
                <span className="text-[11px] font-mono text-zinc-400">
                  TMDB #{form.tmdbId}
                </span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={tmdbInput}
                onChange={(e) => setTmdbInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleFetchTmdb();
                  }
                }}
                placeholder="Titlu film, ID numeric sau link TMDB (ex: 575264)"
                className="flex-1 h-9 px-3 bg-[#0E1016] border border-white/[0.1] rounded-lg text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
              />
              <button
                type="button"
                disabled={tmdbLoading}
                onClick={() => void handleFetchTmdb()}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {tmdbLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Se caută...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    Importă TMDB
                  </>
                )}
              </button>
            </div>
            {tmdbStatus && (
              <p
                className={`text-xs ${
                  tmdbStatus.type === 'ok' ? 'text-emerald-300' : 'text-rose-400'
                }`}
              >
                {tmdbStatus.text}
              </p>
            )}
          </div>

          {/* 1-Click Erotic 18+ Section Toggle */}
          <label
            className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
              isEroticSelected
                ? 'bg-rose-600/15 border-rose-500/50'
                : 'bg-[#171A21]/70 border-white/[0.08] hover:border-rose-500/35'
            }`}
          >
            <input
              type="checkbox"
              checked={isEroticSelected}
              onChange={handleToggleErotic}
              className="mt-0.5 accent-rose-600 shrink-0"
            />
            <span className="min-w-0 space-y-0.5">
              <span className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-zinc-100">
                <Flame className="w-3.5 h-3.5 text-rose-400" />
                Film Erotic (18+ — necesită cont pentru redare)
                {isEroticSelected && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                    <Lock className="w-2.5 h-2.5" />
                    18+
                  </span>
                )}
              </span>
              <span className="block text-[11px] text-zinc-400 leading-snug">
                Apare exclusiv în secțiunea Adult Zone (/adult-zone) și cere cont gratuit la Play. Informațiile IMDb/TMDB și subtitrarea se preiau automat.
              </span>
            </span>
          </label>

          {/* Title & Auto Slug */}
          <div className="space-y-2">
            <label htmlFor="movie-title" className="block text-sm font-medium text-zinc-200">
              Titlu <span className="text-rose-400">*</span>
            </label>
            <input
              id="movie-title"
              type="text"
              required
              maxLength={MOVIE_CONSTRAINTS.TITLE_MAX}
              value={form.title}
              onChange={(e) => updateField('title', e.target.value)}
              placeholder="ex: Începutul (Inception)"
              className={`w-full h-10 px-3.5 bg-[#171A21] border rounded-lg text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 transition-colors ${
                errors.title ? 'border-rose-500/60' : 'border-white/[0.08]'
              }`}
            />
            {errors.title && <p className="text-xs text-rose-400">{errors.title}</p>}
            {errors.slug && <p className="text-xs text-rose-400">{errors.slug}</p>}
            <p className="text-xs text-zinc-500 flex items-center gap-1.5">
              <span>Slug generat automat:</span>
              <code className="font-mono text-zinc-300">
                {computedSlug || 'se-genereaza-din-titlu'}
              </code>
            </p>
          </div>

          {/* Primary Watch URL right below Title */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="movie-watch" className="block text-sm font-medium text-zinc-200">
                Link de vizionare (.m3u8 / .mp4 / embed)
              </label>
              {form.watchUrl.trim() && isValidHttpUrl(form.watchUrl) && (
                <a
                  href={form.watchUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  Testează
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <input
              id="movie-watch"
              type="url"
              maxLength={MOVIE_CONSTRAINTS.URL_MAX}
              value={form.watchUrl}
              onChange={(e) => updateField('watchUrl', e.target.value)}
              placeholder="https://exemplu.vip/139141/139141.m3u8"
              className={`w-full h-10 px-3.5 bg-[#171A21] border rounded-lg text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 transition-colors ${
                errors.watchUrl ? 'border-rose-500/60' : 'border-white/[0.08]'
              }`}
            />
            <p className="mt-1.5 text-xs text-zinc-500">
              Suportă direct fluxuri HLS (.m3u8), fișiere video (.mp4 / .webm) sau linkuri embed.
            </p>
            {errors.watchUrl && <p className="mt-1 text-xs text-rose-400">{errors.watchUrl}</p>}
          </div>

          {/* Year, Duration, Rating row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="movie-year" className="block text-sm font-medium text-zinc-200 mb-1.5">
                An <span className="text-rose-400">*</span>
              </label>
              <input
                id="movie-year"
                type="number"
                required
                min={MOVIE_CONSTRAINTS.YEAR_MIN}
                max={MOVIE_CONSTRAINTS.YEAR_MAX}
                value={form.year}
                onChange={(e) => updateField('year', e.target.value)}
                placeholder="2024"
                className={`w-full h-10 px-3.5 bg-[#171A21] border rounded-lg text-sm font-mono tabular-nums text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 transition-colors ${
                  errors.year ? 'border-rose-500/60' : 'border-white/[0.08]'
                }`}
              />
              {errors.year && <p className="mt-1 text-xs text-rose-400">{errors.year}</p>}
            </div>

            <div>
              <label
                htmlFor="movie-duration"
                className="block text-sm font-medium text-zinc-200 mb-1.5"
              >
                Durată (minute)
              </label>
              <input
                id="movie-duration"
                type="number"
                min={0}
                max={MOVIE_CONSTRAINTS.DURATION_MAX}
                value={form.duration}
                onChange={(e) => updateField('duration', e.target.value)}
                placeholder="148"
                className={`w-full h-10 px-3.5 bg-[#171A21] border rounded-lg text-sm font-mono tabular-nums text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 transition-colors ${
                  errors.duration ? 'border-rose-500/60' : 'border-white/[0.08]'
                }`}
              />
              {errors.duration && <p className="mt-1 text-xs text-rose-400">{errors.duration}</p>}
            </div>

            <div>
              <label
                htmlFor="movie-rating"
                className="block text-sm font-medium text-zinc-200 mb-1.5"
              >
                Rating (0–10)
              </label>
              <input
                id="movie-rating"
                type="number"
                step="0.1"
                min={0}
                max={10}
                value={form.rating}
                onChange={(e) => updateField('rating', e.target.value)}
                placeholder="8.5"
                className={`w-full h-10 px-3.5 bg-[#171A21] border rounded-lg text-sm font-mono tabular-nums text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 transition-colors ${
                  errors.rating ? 'border-rose-500/60' : 'border-white/[0.08]'
                }`}
              />
              {errors.rating && <p className="mt-1 text-xs text-rose-400">{errors.rating}</p>}
            </div>
          </div>

          {/* Multi-select Genres */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="block text-sm font-medium text-zinc-200">
                Genuri (multi-select)
              </span>
              <span className="text-xs font-mono tabular-nums text-zinc-500">
                {form.genres.length} / {MOVIE_CONSTRAINTS.GENRES_MAX} selectate
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {availableGenres.map((genre) => {
                const selected = form.genres.includes(genre);
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => toggleGenre(genre)}
                    aria-pressed={selected}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                      selected
                        ? 'bg-rose-600/20 border-rose-500/50 text-rose-200'
                        : 'bg-[#171A21] border-white/[0.08] text-zinc-400 hover:text-zinc-200 hover:border-white/[0.16]'
                    }`}
                  >
                    {selected && <Check className="w-3 h-3 text-rose-400" />}
                    {genre}
                  </button>
                );
              })}
            </div>

            {/* Inline quick-add custom category / genre */}
            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                maxLength={40}
                value={newCategoryInput}
                onChange={(e) => setNewCategoryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleQuickAddCategory();
                  }
                }}
                placeholder="Adaugă categorie / gen nou (ex: Desene, Crăciun)..."
                className="flex-1 h-9 px-3 bg-[#171A21] border border-white/[0.08] rounded-lg text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60"
              />
              <button
                type="button"
                disabled={addingCategory || newCategoryInput.trim().length < 2}
                onClick={() => void handleQuickAddCategory()}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-zinc-100 bg-[#20242E] hover:bg-rose-600 border border-white/[0.1] hover:border-rose-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {addingCategory ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                Adaugă gen
              </button>
            </div>
            {errors.genres && <p className="text-xs text-rose-400">{errors.genres}</p>}
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="movie-description" className="block text-sm font-medium text-zinc-200">
                Descriere
              </label>
              <span className="text-xs font-mono tabular-nums text-zinc-500">
                {form.description.length} / {MOVIE_CONSTRAINTS.DESCRIPTION_MAX}
              </span>
            </div>
            <textarea
              id="movie-description"
              rows={4}
              maxLength={MOVIE_CONSTRAINTS.DESCRIPTION_MAX}
              value={form.description}
              onChange={(e) => updateField('description', e.target.value)}
              placeholder="Sinopsisul filmului..."
              className={`w-full px-3.5 py-2.5 bg-[#171A21] border rounded-lg text-sm text-zinc-100 placeholder:text-zinc-500 leading-relaxed focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 transition-colors resize-y ${
                errors.description ? 'border-rose-500/60' : 'border-white/[0.08]'
              }`}
            />
            {errors.description && <p className="text-xs text-rose-400">{errors.description}</p>}
          </div>

          {/* Cast */}
          <div className="space-y-1.5">
            <label htmlFor="movie-cast" className="block text-sm font-medium text-zinc-200">
              Distribuție
            </label>
            <input
              id="movie-cast"
              type="text"
              maxLength={MOVIE_CONSTRAINTS.CAST_MAX}
              value={form.cast}
              onChange={(e) => updateField('cast', e.target.value)}
              placeholder="Leonardo DiCaprio, Joseph Gordon-Levitt, Elliot Page"
              className={`w-full h-10 px-3.5 bg-[#171A21] border rounded-lg text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 transition-colors ${
                errors.cast ? 'border-rose-500/60' : 'border-white/[0.08]'
              }`}
            />
            {errors.cast && <p className="text-xs text-rose-400">{errors.cast}</p>}
          </div>

          {/* Links section */}
          <div className="border-t border-white/[0.08] pt-5 space-y-4">
            <h3 className="text-sm font-semibold text-zinc-200">Linkuri media</h3>

            <div>
              <label
                htmlFor="movie-poster"
                className="block text-sm font-medium text-zinc-300 mb-1.5"
              >
                Poster (URL)
              </label>
              <input
                id="movie-poster"
                type="url"
                maxLength={MOVIE_CONSTRAINTS.URL_MAX}
                value={form.posterUrl}
                onChange={(e) => updateField('posterUrl', e.target.value)}
                placeholder="https://image.tmdb.org/t/p/w500/..."
                className={`w-full h-10 px-3.5 bg-[#171A21] border rounded-lg text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 transition-colors ${
                  errors.posterUrl ? 'border-rose-500/60' : 'border-white/[0.08]'
                }`}
              />
              {errors.posterUrl && <p className="mt-1 text-xs text-rose-400">{errors.posterUrl}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="movie-trailer"
                  className="block text-sm font-medium text-zinc-300"
                >
                  Link trailer YouTube
                </label>
                {form.trailerUrl.trim() && isValidHttpUrl(form.trailerUrl) && (
                  <a
                    href={form.trailerUrl.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
                  >
                    Deschide
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <input
                id="movie-trailer"
                type="url"
                maxLength={MOVIE_CONSTRAINTS.URL_MAX}
                value={form.trailerUrl}
                onChange={(e) => updateField('trailerUrl', e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className={`w-full h-10 px-3.5 bg-[#171A21] border rounded-lg text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 transition-colors ${
                  errors.trailerUrl ? 'border-rose-500/60' : 'border-white/[0.08]'
                }`}
              />
              {errors.trailerUrl && (
                <p className="mt-1 text-xs text-rose-400">{errors.trailerUrl}</p>
              )}
            </div>
          </div>
        </div>

        {/* Right column: Status, Poster preview, Submit actions */}
        <div className="space-y-6">
          <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-5 space-y-5">
            {/* Status selector */}
            <div className="space-y-2">
              <span className="block text-sm font-medium text-zinc-200">Status publicare</span>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#171A21] border border-white/[0.08] rounded-lg">
                <button
                  type="button"
                  onClick={() => updateField('status', 'publicat')}
                  className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    form.status === 'publicat'
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  Publicat
                </button>
                <button
                  type="button"
                  onClick={() => updateField('status', 'ciorna')}
                  className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    form.status === 'ciorna'
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  Ciornă
                </button>
              </div>
              <p className="text-xs text-zinc-500 leading-relaxed">
                {form.status === 'publicat'
                  ? 'Filmul va fi vizibil public în interogările Firestore cu status „publicat”.'
                  : 'Ciorna este vizibilă doar în panoul de administrare.'}
              </p>
            </div>

            {/* Subtitle section (Manual .srt / .vtt only) */}
            <div className="space-y-3 border-t border-white/[0.08] pt-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-zinc-200 flex items-center gap-1.5">
                  <Subtitles className="w-4 h-4 text-rose-400" />
                  Subtitrare (.srt / .vtt)
                </span>
                {currentSubtitle && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                    <CheckCircle2 className="w-3 h-3" />
                    {currentSubtitle.label}
                  </span>
                )}
              </div>

              {currentSubtitle && !manualSubtitleFile && (
                <p
                  className="text-xs font-mono text-zinc-400 truncate"
                  title={currentSubtitle.releaseName}
                >
                  Activă: {currentSubtitle.releaseName}
                </p>
              )}

              {!manualSubtitleFile && (
                <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#171A21]/80 border border-white/[0.08] cursor-pointer hover:border-rose-500/40 transition-colors">
                  <input
                    type="checkbox"
                    checked={autoFetchSubtitle}
                    onChange={(e) => setAutoFetchSubtitle(e.target.checked)}
                    className="mt-0.5 accent-rose-500 shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-zinc-200 leading-tight">
                      Caută și atașează automat subtitrare RO de pe net
                    </span>
                    <span className="block text-[10px] text-zinc-500 leading-tight mt-0.5">
                      Caută în OpenSubtitles & SubDL după TMDB/IMDb; dacă nu există RO, traduce automat din EN.
                    </span>
                  </span>
                </label>
              )}

              {manualSubtitleFile ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200">
                  <span className="truncate">{manualSubtitleFile.name}</span>
                  <button
                    type="button"
                    onClick={() => setManualSubtitleFile(null)}
                    aria-label="Elimină fișierul"
                    className="text-emerald-300 hover:text-white cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <label className="flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-dashed border-white/[0.15] hover:border-rose-500/50 bg-[#171A21]/70 text-xs text-zinc-300 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5 text-rose-400" />
                  <span>
                    {currentSubtitle ? 'Încarcă altă subtitrare (.srt / .vtt)' : 'Încarcă subtitrare (.srt / .vtt)'}
                  </span>
                  <input
                    type="file"
                    accept=".srt,.vtt,text/vtt,application/x-subrip,text/plain"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setManualSubtitleFile(f);
                    }}
                    className="sr-only"
                  />
                </label>
              )}

              {isEditing && initialMovie && onOpenSubtitleManager && currentSubtitle && (
                <button
                  type="button"
                  onClick={() => onOpenSubtitleManager(initialMovie)}
                  className="w-full h-8 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium text-zinc-300 bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] rounded-lg transition-colors cursor-pointer"
                >
                  <Subtitles className="w-3.5 h-3.5 text-zinc-400" />
                  Sincronizează / Șterge subtitrarea
                </button>
              )}
            </div>

            {/* Live poster preview */}
            <div className="space-y-2 border-t border-white/[0.08] pt-5">
              <span className="block text-sm font-medium text-zinc-200">Previzualizare poster</span>
              <div className="max-w-[220px] mx-auto">
                <PosterThumbnail
                  src={form.posterUrl}
                  alt={form.title || 'Previzualizare poster'}
                  size="lg"
                />
              </div>
            </div>

            {/* Action buttons */}
            <div className="border-t border-white/[0.08] pt-5 flex flex-col gap-2.5">
              <button
                type="submit"
                disabled={saving}
                className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 active:bg-rose-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Se salvează...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    {isEditing ? 'Salvează modificările' : 'Salvează filmul'}
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onCancel}
                disabled={saving}
                className="w-full h-10 px-4 text-sm font-medium text-zinc-300 bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                Anulează
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
