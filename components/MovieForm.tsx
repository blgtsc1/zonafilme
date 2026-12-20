'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Save,
} from 'lucide-react';
import {
  createEmptyMovieForm,
  generateSlug,
  isValidHttpUrl,
  MOVIE_CONSTRAINTS,
  MOVIE_GENRES,
  movieToFormData,
  validateMovieForm,
  type Movie,
  type MovieFormData,
  type ValidationErrors,
} from '@/lib/movieTypes';
import { auth } from '@/lib/firebase';
import { PosterThumbnail } from './PosterThumbnail';

interface MovieFormProps {
  initialMovie?: Movie | null;
  saving: boolean;
  serverError: string | null;
  onCancel: () => void;
  onSubmit: (data: MovieFormData) => Promise<void>;
}

interface TmdbPayload {
  tmdbId: string;
  title: string;
  year: number;
  genres: string[];
  duration: number;
  description: string;
  cast: string;
  posterUrl: string;
  trailerUrl: string;
  rating: number;
  error?: string;
}

export function MovieForm({
  initialMovie,
  saving,
  serverError,
  onCancel,
  onSubmit,
}: MovieFormProps) {
  const isEditing = Boolean(initialMovie);

  const [form, setForm] = useState<MovieFormData>(() =>
    initialMovie ? movieToFormData(initialMovie) : createEmptyMovieForm()
  );
  const [errors, setErrors] = useState<ValidationErrors>({});

  // TMDB import state
  const [tmdbInput, setTmdbInput] = useState(initialMovie?.tmdbId || '');
  const [tmdbLoading, setTmdbLoading] = useState(false);
  const [tmdbFeedback, setTmdbFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const computedSlug = useMemo(() => generateSlug(form.title), [form.title]);

  // Combine standard genres with any extra genre imported from TMDB so all selected items are visible
  const availableGenres = useMemo(() => {
    const set = new Set<string>(MOVIE_GENRES);
    for (const g of form.genres) {
      if (g.trim()) set.add(g.trim());
    }
    return Array.from(set);
  }, [form.genres]);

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

  const handleTmdbAutoFill = async () => {
    setTmdbFeedback(null);
    const cleaned = tmdbInput.trim();
    if (!cleaned) {
      setTmdbFeedback({
        type: 'error',
        message: 'Introdu un link TMDB (ex: https://www.themoviedb.org/movie/27205) sau un ID numeric.',
      });
      return;
    }

    setTmdbLoading(true);
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const res = await fetch(`/api/tmdb?input=${encodeURIComponent(cleaned)}`, {
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
      });
      const data = (await res.json()) as TmdbPayload;

      if (!res.ok || data.error) {
        setTmdbFeedback({
          type: 'error',
          message: data.error || 'Nu s-au putut prelua datele din TMDB.',
        });
        return;
      }

      setForm((prev) => ({
        ...prev,
        title: data.title || prev.title,
        slug: generateSlug(data.title || prev.title),
        year: data.year ? String(data.year) : prev.year,
        genres: data.genres.length > 0 ? data.genres : prev.genres,
        duration: data.duration > 0 ? String(data.duration) : prev.duration,
        description: data.description || prev.description,
        cast: data.cast || prev.cast,
        posterUrl: data.posterUrl || prev.posterUrl,
        trailerUrl: data.trailerUrl || prev.trailerUrl,
        rating: data.rating > 0 ? String(data.rating) : prev.rating,
        tmdbId: data.tmdbId || prev.tmdbId,
      }));
      setErrors({});
      setTmdbFeedback({
        type: 'success',
        message: `Datele pentru „${data.title}” au fost completate automat din TMDB. Poți edita orice câmp înainte de salvare.`,
      });
    } catch {
      setTmdbFeedback({
        type: 'error',
        message: 'Eroare de conexiune la serviciul TMDB. Încearcă din nou.',
      });
    } finally {
      setTmdbLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErrors = validateMovieForm(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    await onSubmit({
      ...form,
      slug: computedSlug,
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
            Completează manual câmpurile sau importă detaliile direct din TMDB.
          </p>
        </div>
      </div>

      {/* TMDB Auto-Fill Bar */}
      <section
        aria-label="Completare automată TMDB"
        className="bg-[#111318] border border-white/[0.08] rounded-xl p-5 space-y-3"
      >
        <div className="flex flex-col md:flex-row md:items-end gap-3">
          <div className="flex-1">
            <label
              htmlFor="tmdb-input"
              className="block text-sm font-medium text-zinc-200 mb-1.5"
            >
              Link TMDB sau ID TMDB
            </label>
            <input
              id="tmdb-input"
              type="text"
              value={tmdbInput}
              onChange={(e) => setTmdbInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleTmdbAutoFill();
                }
              }}
              disabled={tmdbLoading || saving}
              placeholder="ex: https://www.themoviedb.org/movie/27205-inception sau 27205"
              className="w-full h-10 px-3.5 bg-[#171A21] border border-white/[0.08] rounded-lg text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 focus:border-rose-500/60 transition-colors"
            />
          </div>

          <button
            type="button"
            onClick={handleTmdbAutoFill}
            disabled={tmdbLoading || saving}
            className="h-10 px-4 inline-flex items-center justify-center gap-2 text-sm font-medium text-zinc-100 bg-[#1D212B] hover:bg-[#262B38] border border-white/[0.1] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {tmdbLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Se preia din TMDB...
              </>
            ) : (
              <>
                <Download className="w-4 h-4 text-rose-400" />
                Completează automat
              </>
            )}
          </button>
        </div>

        {tmdbFeedback && (
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-lg px-3.5 py-2.5 text-sm border ${
              tmdbFeedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-200'
            }`}
          >
            {tmdbFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            )}
            <span className="leading-snug">{tmdbFeedback.message}</span>
          </div>
        )}
      </section>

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

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="movie-watch" className="block text-sm font-medium text-zinc-300">
                  Link de vizionare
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
