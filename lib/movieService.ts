'use client';

import type { User } from 'firebase/auth';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, CONFIGURED_ADMIN_UID, db } from './firebase';
import type { Movie, MovieFormData, MovieStatus } from './movieTypes';

export interface AdminCheckResult {
  isAdmin: boolean;
  reason?: 'not-admin' | 'unverified-email';
}

interface StoredMovieDto {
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
  rating: number;
  status: MovieStatus;
  tmdbId: string;
  createdBy: string;
  createdAtIso: string;
  updatedAtIso: string;
}

function dtoToMovie(dto: StoredMovieDto): Movie {
  return {
    id: String(dto.id || ''),
    title: String(dto.title || ''),
    slug: String(dto.slug || ''),
    year: Number(dto.year || 0),
    genres: Array.isArray(dto.genres) ? dto.genres.map(String) : [],
    duration: Number(dto.duration || 0),
    description: String(dto.description || ''),
    cast: String(dto.cast || ''),
    posterUrl: String(dto.posterUrl || ''),
    trailerUrl: String(dto.trailerUrl || ''),
    watchUrl: String(dto.watchUrl || ''),
    rating: Number(dto.rating || 0),
    status: dto.status === 'publicat' ? 'publicat' : 'ciorna',
    tmdbId: String(dto.tmdbId || ''),
    createdBy: String(dto.createdBy || ''),
    createdAt: null,
    updatedAt: null,
    createdAtIso: dto.createdAtIso || '',
    updatedAtIso: dto.updatedAtIso || '',
  };
}

async function getAdminBearerToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sesiunea de administrare a expirat. Autentifică-te din nou.');
  }
  return user.getIdToken();
}

export async function checkAdminAccess(user: User): Promise<AdminCheckResult> {
  if (!user.emailVerified) {
    return { isAdmin: false, reason: 'unverified-email' };
  }

  if (CONFIGURED_ADMIN_UID && user.uid !== CONFIGURED_ADMIN_UID) {
    return { isAdmin: false, reason: 'not-admin' };
  }

  if (
    BOOTSTRAPPED_ADMIN_EMAIL &&
    user.email &&
    user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  ) {
    return { isAdmin: true };
  }

  try {
    const token = await user.getIdToken();
    const res = await fetch('/api/admin/status', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (res.ok) {
      return { isAdmin: true };
    }
    return { isAdmin: false, reason: 'not-admin' };
  } catch {
    return { isAdmin: false, reason: 'not-admin' };
  }
}

export async function fetchAllMovies(): Promise<Movie[]> {
  const token = await getAdminBearerToken();
  const res = await fetch('/api/admin/movies', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => null)) as {
    movies?: StoredMovieDto[];
    error?: string;
  } | null;
  if (!res.ok) {
    throw new Error(data?.error || 'Nu s-a putut încărca lista de filme de pe server.');
  }
  return Array.isArray(data?.movies) ? data.movies.map(dtoToMovie) : [];
}

export async function isSlugUnique(slug: string, excludeMovieId?: string): Promise<boolean> {
  const token = await getAdminBearerToken();
  const res = await fetch('/api/admin/movies', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action: 'check_slug', slug, excludeId: excludeMovieId }),
  });
  if (!res.ok) return true;
  const data = (await res.json().catch(() => null)) as { unique?: boolean } | null;
  return Boolean(data?.unique);
}

export async function createMovie(data: MovieFormData, _adminUid: string): Promise<string> {
  void _adminUid;
  const token = await getAdminBearerToken();
  const res = await fetch('/api/admin/movies', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action: 'create', data }),
  });
  const payload = (await res.json().catch(() => null)) as {
    id?: string;
    error?: string;
  } | null;
  if (!res.ok || !payload?.id) {
    throw new Error(payload?.error || 'Nu s-a putut adăuga filmul pe server.');
  }
  return payload.id;
}

export async function updateMovie(movieId: string, data: MovieFormData): Promise<void> {
  const token = await getAdminBearerToken();
  const res = await fetch('/api/admin/movies', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action: 'update', id: movieId, data }),
  });
  const payload = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) {
    throw new Error(payload?.error || 'Nu s-a putut actualiza filmul pe server.');
  }
}

export async function toggleMovieStatus(movieId: string, nextStatus: MovieStatus): Promise<void> {
  const token = await getAdminBearerToken();
  const res = await fetch('/api/admin/movies', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action: 'toggle_status', id: movieId, status: nextStatus }),
  });
  const payload = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) {
    throw new Error(payload?.error || 'Nu s-a putut modifica statusul filmului.');
  }
}

export async function deleteMovie(movieId: string): Promise<void> {
  const token = await getAdminBearerToken();
  const res = await fetch('/api/admin/movies', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action: 'delete', id: movieId }),
  });
  const payload = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) {
    throw new Error(payload?.error || 'Nu s-a putut șterge filmul.');
  }
}

export async function mergeMoviesIntoServer(movies: Movie[]): Promise<{
  added: number;
  total: number;
  movies: Movie[];
}> {
  const token = await getAdminBearerToken();
  const payloadMovies = movies.map((m) => ({
    id: m.id,
    title: m.title,
    slug: m.slug,
    year: m.year,
    genres: m.genres,
    duration: m.duration,
    description: m.description,
    cast: m.cast,
    posterUrl: m.posterUrl,
    trailerUrl: m.trailerUrl,
    watchUrl: m.watchUrl,
    rating: m.rating,
    status: m.status,
    tmdbId: m.tmdbId,
    createdBy: m.createdBy,
    createdAtIso: m.createdAt?.toDate?.()?.toISOString?.() || m.createdAtIso || '',
    updatedAtIso: m.updatedAt?.toDate?.()?.toISOString?.() || m.updatedAtIso || '',
  }));
  const res = await fetch('/api/admin/movies', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action: 'merge_import', movies: payloadMovies }),
  });
  const data = (await res.json().catch(() => null)) as {
    added?: number;
    total?: number;
    movies?: StoredMovieDto[];
    error?: string;
  } | null;
  if (!res.ok) {
    throw new Error(data?.error || 'Nu s-au putut importa filmele lipsă.');
  }
  return {
    added: Number(data?.added) || 0,
    total: Number(data?.total) || 0,
    movies: Array.isArray(data?.movies) ? data.movies.map(dtoToMovie) : [],
  };
}

/**
 * Best-effort one-time recovery from legacy Firestore (returns [] silently on 429/error).
 */
export async function tryRecoverFromFirestoreOnce(): Promise<Movie[]> {
  try {
    const q = query(collection(db, 'movies'), orderBy('updatedAt', 'desc'), limit(250));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        title: String(data.title || ''),
        slug: String(data.slug || ''),
        year: Number(data.year || 0),
        genres: Array.isArray(data.genres) ? data.genres.map(String) : [],
        duration: Number(data.duration || 0),
        description: String(data.description || ''),
        cast: String(data.cast || ''),
        posterUrl: String(data.posterUrl || ''),
        trailerUrl: String(data.trailerUrl || ''),
        watchUrl: String(data.watchUrl || ''),
        rating: Number(data.rating || 0),
        status: data.status === 'publicat' ? 'publicat' : 'ciorna',
        tmdbId: String(data.tmdbId || ''),
        createdBy: String(data.createdBy || ''),
        createdAt: data.createdAt ?? null,
        updatedAt: data.updatedAt ?? null,
        createdAtIso: data.createdAt?.toDate?.()?.toISOString?.() || '',
        updatedAtIso: data.updatedAt?.toDate?.()?.toISOString?.() || '',
      };
    });
  } catch {
    return [];
  }
}
