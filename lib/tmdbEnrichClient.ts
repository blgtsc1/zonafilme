'use client';

import { updateMovie } from '@/lib/movieService';
import { generateSlug, type Movie, type MovieFormData } from '@/lib/movieTypes';

interface TmdbPayload {
  tmdbId: string;
  title: string;
  year: number;
  genres: string[];
  duration: number;
  description: string;
  cast: string;
  posterUrl: string;
  backdropUrl?: string;
  trailerUrl: string;
  rating: number;
  country?: string;
  audioLanguage?: string;
  releaseDate?: string;
}

const EN_WORDS_RE =
  /\b(the|and|with|his|her|their|from|into|when|who|that|where|story|after|must|life|world|young|while|against|finds|becomes)\b/gi;
const RO_MARKERS_RE =
  /[ăâîșțĂÂÎȘȚ]|\b(este|sunt|care|pentru|după|într-o|într-un|când|încearcă|lumea|viața|povestea|unei|unui)\b/gi;

export function isLikelyEnglishText(text?: string): boolean {
  const clean = (text || '').trim();
  if (!clean) return false;
  const enHits = (clean.match(EN_WORDS_RE) || []).length;
  const roHits = (clean.match(RO_MARKERS_RE) || []).length;
  return enHits >= 3 && roHits === 0;
}

export interface SingleTmdbEnrichResult {
  ok: true;
  tmdbId: string;
  year: number;
  rating: number;
  hasBackdrop: boolean;
  detail: string;
}

export async function enrichSingleMovieFromTmdb(
  movie: Movie,
  token: string,
  shouldStop?: () => boolean
): Promise<SingleTmdbEnrichResult> {
  const cleanTitle = movie.title.split(/\s+[–-]\s+/)[0].trim();
  const qs = movie.tmdbId
    ? `input=${encodeURIComponent(movie.tmdbId)}`
    : `query=${encodeURIComponent(cleanTitle || movie.title)}&year=${encodeURIComponent(String(movie.year || ''))}`;

  let res: Response | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    res = await fetch(`/api/tmdb?${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (res.status !== 429 || shouldStop?.() || attempt === 2) {
      break;
    }
    const raRaw = Number(res.headers.get('retry-after') || '3');
    const waitSec = Number.isFinite(raRaw) ? Math.min(10, Math.max(2, raRaw)) : 3;
    await new Promise((r) => setTimeout(r, waitSec * 1000));
  }

  if (!res) {
    throw new Error('Nu s-a putut contacta serviciul TMDB.');
  }

  if (!res.ok) {
    const errData = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(errData?.error || `Negăsit pe TMDB (HTTP ${res.status}).`);
  }

  const tmdb = (await res.json()) as TmdbPayload;
  const nextYear =
    tmdb.year >= 1888 && tmdb.year <= 2100 ? tmdb.year : movie.year || new Date().getFullYear();
  const nextGenres =
    Array.isArray(tmdb.genres) && tmdb.genres.length > 0
      ? tmdb.genres.slice(0, 10)
      : movie.genres.slice(0, 10);
  const nextPoster =
    tmdb.posterUrl && /^https?:\/\//i.test(tmdb.posterUrl)
      ? tmdb.posterUrl
      : movie.posterUrl;
  const nextSlug =
    movie.slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(movie.slug)
      ? movie.slug
      : generateSlug(movie.title);

  const formData: MovieFormData = {
    title: (movie.title || tmdb.title).slice(0, 200),
    slug: nextSlug,
    year: String(nextYear),
    genres: nextGenres,
    duration: String(
      tmdb.duration > 0 ? Math.min(tmdb.duration, 1000) : Math.max(0, movie.duration || 0)
    ),
    description: (
      !movie.description ||
      movie.description.length <= 30 ||
      isLikelyEnglishText(movie.description)
        ? tmdb.description || movie.description || ''
        : movie.description
    ).slice(0, 5000),
    cast: (tmdb.cast || movie.cast || '').slice(0, 1000),
    posterUrl: nextPoster.slice(0, 1000),
    trailerUrl: (movie.trailerUrl || tmdb.trailerUrl || '').slice(0, 1000),
    watchUrl: (movie.watchUrl || '').slice(0, 1000),
    rating: String(tmdb.rating > 0 ? tmdb.rating : movie.rating || 0),
    status: movie.status,
    tmdbId: /^\d+$/.test(String(tmdb.tmdbId || '')) ? String(tmdb.tmdbId) : movie.tmdbId || '',
  };

  await updateMovie(movie.id, formData);

  const extrasPayload: Record<string, unknown> =
    tmdb.backdropUrl || tmdb.country || tmdb.audioLanguage || tmdb.releaseDate
      ? {
          slug: nextSlug,
          ...(tmdb.backdropUrl ? { backdropUrl: tmdb.backdropUrl } : {}),
          ...(tmdb.country ? { country: tmdb.country } : {}),
          ...(tmdb.audioLanguage ? { audioLanguage: tmdb.audioLanguage } : {}),
          ...(tmdb.releaseDate ? { releaseDate: tmdb.releaseDate } : {}),
        }
      : { invalidateOnly: true };

  await fetch('/api/admin/movie-extras', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(extrasPayload),
  }).catch(() => undefined);

  const ratingLabel = tmdb.rating > 0 ? ` · ★ ${tmdb.rating}` : '';
  const extraParts = [
    tmdb.backdropUrl ? 'Backdrop' : '',
    tmdb.country ? tmdb.country : '',
    tmdb.audioLanguage ? tmdb.audioLanguage : '',
  ]
    .filter(Boolean)
    .join(', ');

  return {
    ok: true,
    tmdbId: formData.tmdbId,
    year: nextYear,
    rating: tmdb.rating || 0,
    hasBackdrop: Boolean(tmdb.backdropUrl),
    detail: `TMDB #${tmdb.tmdbId} · ${nextYear}${ratingLabel}${extraParts ? ` · ${extraParts}` : ''}`,
  };
}
