import type { Timestamp } from 'firebase/firestore';

export type MovieStatus = 'publicat' | 'ciorna';

export interface Movie {
  id: string;
  title: string;
  slug: string;
  year: number;
  genres: string[];
  duration: number;
  description: string;
  cast: string;
  posterUrl: string;
  trailerUrl: string;
  watchUrl: string;
  hasWatchStream?: boolean;
  watchSourceType?: 'hls' | 'video' | 'youtube' | 'embed' | 'none';
  rating: number;
  status: MovieStatus;
  tmdbId: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  backdropUrl?: string;
  hasSubtitle?: boolean;
  country?: string;
  audioLanguage?: string;
  quality?: '4K' | 'Full HD' | 'HD' | 'CAM';
  isDubbed?: boolean;
  releaseDate?: string;
  createdAtIso?: string;
  updatedAtIso?: string;
  mediaKind?: 'movie' | 'series';
  hrefOverride?: string;
  episodeCount?: number;
}

export interface MovieFormData {
  title: string;
  slug: string;
  year: string;
  genres: string[];
  duration: string;
  description: string;
  cast: string;
  posterUrl: string;
  trailerUrl: string;
  watchUrl: string;
  rating: string;
  status: MovieStatus;
  tmdbId: string;
}

export interface ValidationErrors {
  title?: string;
  slug?: string;
  year?: string;
  genres?: string;
  duration?: string;
  description?: string;
  cast?: string;
  posterUrl?: string;
  trailerUrl?: string;
  watchUrl?: string;
  rating?: string;
}

export const EROTIC_GENRE_LABEL = 'Erotic 18+';

export function isEroticMovie(movie?: { genres?: string[] } | null): boolean {
  if (!movie || !Array.isArray(movie.genres)) return false;
  return movie.genres.some((genre) => {
    const normalized = String(genre || '')
      .trim()
      .toLowerCase();
    return (
      normalized === 'erotic 18+' ||
      normalized === 'erotic' ||
      normalized === 'erotice' ||
      normalized === 'adult' ||
      normalized === '18+'
    );
  });
}

export const MOVIE_GENRES: readonly string[] = [
  'Acțiune',
  'Aventură',
  'Animație',
  'Comedie',
  'Crimă',
  'Documentar',
  'Dramă',
  'Erotic 18+',
  'Familie',
  'Fantezie',
  'Istoric',
  'Horror',
  'Muzical',
  'Mister',
  'Romantic',
  'SF',
  'Thriller',
  'Război',
  'Western',
] as const;

// Limits synchronized verbatim with firebase-blueprint.json & firestore.rules
export const MOVIE_CONSTRAINTS = {
  TITLE_MAX: 200,
  SLUG_MAX: 220,
  SLUG_PATTERN: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  YEAR_MIN: 1888,
  YEAR_MAX: 2100,
  GENRES_MAX: 10,
  DURATION_MIN: 0,
  DURATION_MAX: 1000,
  DESCRIPTION_MAX: 5000,
  CAST_MAX: 1000,
  URL_MAX: 1000,
  URL_PATTERN: /^https?:\/\/.+/,
  RATING_MIN: 0,
  RATING_MAX: 10,
  TMDB_ID_MAX: 32,
  TMDB_ID_PATTERN: /^[0-9]*$/,
} as const;

export function generateSlug(title: string): string {
  const transliterated = title
    .replace(/[ăâĂÂ]/g, 'a')
    .replace(/[îÎ]/g, 'i')
    .replace(/[șşȘŞ]/g, 's')
    .replace(/[țţȚŢ]/g, 't')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  return transliterated
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MOVIE_CONSTRAINTS.SLUG_MAX)
    .replace(/-+$/g, '');
}

export function isValidHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true; // optional field
  if (trimmed.length > MOVIE_CONSTRAINTS.URL_MAX) return false;
  if (!MOVIE_CONSTRAINTS.URL_PATTERN.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function createEmptyMovieForm(): MovieFormData {
  return {
    title: '',
    slug: '',
    year: '',
    genres: [],
    duration: '',
    description: '',
    cast: '',
    posterUrl: '',
    trailerUrl: '',
    watchUrl: '',
    rating: '',
    status: 'ciorna',
    tmdbId: '',
  };
}

export function movieToFormData(movie: Movie): MovieFormData {
  return {
    title: movie.title,
    slug: movie.slug,
    year: String(movie.year),
    genres: [...movie.genres],
    duration: movie.duration > 0 ? String(movie.duration) : '',
    description: movie.description,
    cast: movie.cast,
    posterUrl: movie.posterUrl,
    trailerUrl: movie.trailerUrl,
    watchUrl: movie.watchUrl,
    rating: movie.rating > 0 ? String(movie.rating) : '',
    status: movie.status,
    tmdbId: movie.tmdbId || '',
  };
}

export function validateMovieForm(data: MovieFormData): ValidationErrors {
  const errors: ValidationErrors = {};

  const title = data.title.trim();
  if (!title) {
    errors.title = 'Titlul filmului este obligatoriu.';
  } else if (title.length > MOVIE_CONSTRAINTS.TITLE_MAX) {
    errors.title = `Titlul poate avea cel mult ${MOVIE_CONSTRAINTS.TITLE_MAX} de caractere.`;
  }

  const slug = generateSlug(title);
  if (title && (!slug || !MOVIE_CONSTRAINTS.SLUG_PATTERN.test(slug))) {
    errors.slug = 'Nu s-a putut genera un slug valid din titlu. Folosește cel puțin o literă sau cifră.';
  }

  const yearStr = data.year.trim();
  if (!yearStr) {
    errors.year = 'Anul lansării este obligatoriu.';
  } else if (!/^\d{4}$/.test(yearStr)) {
    errors.year = 'Introdu un an valid format din 4 cifre (ex: 2024).';
  } else {
    const yearNum = Number(yearStr);
    if (yearNum < MOVIE_CONSTRAINTS.YEAR_MIN || yearNum > MOVIE_CONSTRAINTS.YEAR_MAX) {
      errors.year = `Anul trebuie să fie între ${MOVIE_CONSTRAINTS.YEAR_MIN} și ${MOVIE_CONSTRAINTS.YEAR_MAX}.`;
    }
  }

  if (data.genres.length > MOVIE_CONSTRAINTS.GENRES_MAX) {
    errors.genres = `Poți selecta cel mult ${MOVIE_CONSTRAINTS.GENRES_MAX} genuri.`;
  }

  if (data.duration.trim()) {
    const dur = Number(data.duration);
    if (!Number.isInteger(dur) || dur < MOVIE_CONSTRAINTS.DURATION_MIN || dur > MOVIE_CONSTRAINTS.DURATION_MAX) {
      errors.duration = `Durata trebuie să fie un număr întreg între ${MOVIE_CONSTRAINTS.DURATION_MIN} și ${MOVIE_CONSTRAINTS.DURATION_MAX} minute.`;
    }
  }

  if (data.description.trim().length > MOVIE_CONSTRAINTS.DESCRIPTION_MAX) {
    errors.description = `Descrierea poate avea maxim ${MOVIE_CONSTRAINTS.DESCRIPTION_MAX} de caractere.`;
  }

  if (data.cast.trim().length > MOVIE_CONSTRAINTS.CAST_MAX) {
    errors.cast = `Distribuția poate avea maxim ${MOVIE_CONSTRAINTS.CAST_MAX} de caractere.`;
  }

  if (data.posterUrl.trim() && !isValidHttpUrl(data.posterUrl)) {
    errors.posterUrl = 'Introdu un URL valid care începe cu http:// sau https://.';
  }

  if (data.trailerUrl.trim() && !isValidHttpUrl(data.trailerUrl)) {
    errors.trailerUrl = 'Introdu un link URL valid (ex: https://www.youtube.com/watch?v=...).';
  }

  if (data.watchUrl.trim() && !isValidHttpUrl(data.watchUrl)) {
    errors.watchUrl = 'Introdu un link de vizionare valid care începe cu http:// sau https://.';
  }

  if (data.rating.trim()) {
    const rating = Number(data.rating.replace(',', '.'));
    if (Number.isNaN(rating) || rating < MOVIE_CONSTRAINTS.RATING_MIN || rating > MOVIE_CONSTRAINTS.RATING_MAX) {
      errors.rating = 'Rating-ul trebuie să fie un număr între 0 și 10.';
    }
  }

  return errors;
}
