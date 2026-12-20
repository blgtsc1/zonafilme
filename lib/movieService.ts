'use client';

import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { BOOTSTRAPPED_ADMIN_EMAIL, CONFIGURED_ADMIN_UID, db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import {
  generateSlug,
  MOVIE_CONSTRAINTS,
  type Movie,
  type MovieFormData,
  type MovieStatus,
} from './movieTypes';

export interface AdminCheckResult {
  isAdmin: boolean;
  reason?: 'not-admin' | 'unverified-email';
}

export async function checkAdminAccess(user: User): Promise<AdminCheckResult> {
  if (!user.emailVerified) {
    return { isAdmin: false, reason: 'unverified-email' };
  }

  // If explicit NEXT_PUBLIC_ADMIN_UID is configured, enforce exact UID match first
  if (CONFIGURED_ADMIN_UID && user.uid !== CONFIGURED_ADMIN_UID) {
    return { isAdmin: false, reason: 'not-admin' };
  }

  // Bootstrapped admin email configured via NEXT_PUBLIC_ADMIN_EMAIL
  if (
    BOOTSTRAPPED_ADMIN_EMAIL &&
    user.email &&
    user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  ) {
    return { isAdmin: true };
  }

  // Check Firestore /admins/{uid} document
  const adminDocPath = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    if (snap.exists()) {
      return { isAdmin: true };
    }
    return { isAdmin: false, reason: 'not-admin' };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, adminDocPath);
  }
}

export async function fetchAllMovies(): Promise<Movie[]> {
  const path = 'movies';
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(200));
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
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function isSlugUnique(slug: string, excludeMovieId?: string): Promise<boolean> {
  const path = 'movies';
  try {
    const q = query(collection(db, path), where('slug', '==', slug), limit(2));
    const snapshot = await getDocs(q);
    if (snapshot.empty) return true;
    return snapshot.docs.every((d) => d.id === excludeMovieId);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function buildSanitizedMovieFields(data: MovieFormData) {
  const title = data.title.trim().slice(0, MOVIE_CONSTRAINTS.TITLE_MAX);
  const slug = generateSlug(title);
  const year = Math.min(
    MOVIE_CONSTRAINTS.YEAR_MAX,
    Math.max(MOVIE_CONSTRAINTS.YEAR_MIN, Math.trunc(Number(data.year)))
  );
  const genres = Array.from(
    new Set(data.genres.map((g) => g.trim().slice(0, 40)).filter(Boolean))
  ).slice(0, MOVIE_CONSTRAINTS.GENRES_MAX);

  const rawDuration = data.duration.trim() ? Math.trunc(Number(data.duration)) : 0;
  const duration = Math.min(
    MOVIE_CONSTRAINTS.DURATION_MAX,
    Math.max(MOVIE_CONSTRAINTS.DURATION_MIN, Number.isNaN(rawDuration) ? 0 : rawDuration)
  );

  const rawRating = data.rating.trim() ? Number(data.rating.replace(',', '.')) : 0;
  const rating = Number.isNaN(rawRating)
    ? 0
    : Math.round(
        Math.min(MOVIE_CONSTRAINTS.RATING_MAX, Math.max(MOVIE_CONSTRAINTS.RATING_MIN, rawRating)) *
          10
      ) / 10;

  const cleanTmdbId = data.tmdbId.replace(/\D/g, '').slice(0, MOVIE_CONSTRAINTS.TMDB_ID_MAX);

  return {
    title,
    slug,
    year,
    genres,
    duration,
    description: data.description.trim().slice(0, MOVIE_CONSTRAINTS.DESCRIPTION_MAX),
    cast: data.cast.trim().slice(0, MOVIE_CONSTRAINTS.CAST_MAX),
    posterUrl: data.posterUrl.trim().slice(0, MOVIE_CONSTRAINTS.URL_MAX),
    trailerUrl: data.trailerUrl.trim().slice(0, MOVIE_CONSTRAINTS.URL_MAX),
    watchUrl: data.watchUrl.trim().slice(0, MOVIE_CONSTRAINTS.URL_MAX),
    rating,
    status: (data.status === 'publicat' ? 'publicat' : 'ciorna') as MovieStatus,
    tmdbId: cleanTmdbId,
  };
}

export async function createMovie(data: MovieFormData, adminUid: string): Promise<string> {
  const sanitized = buildSanitizedMovieFields(data);

  const unique = await isSlugUnique(sanitized.slug);
  if (!unique) {
    throw new Error(
      `Există deja un film cu slug-ul „${sanitized.slug}”. Modifică titlul pentru a genera un slug unic.`
    );
  }

  const path = 'movies';
  try {
    const docRef = await addDoc(collection(db, path), {
      ...sanitized,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMovie(movieId: string, data: MovieFormData): Promise<void> {
  const sanitized = buildSanitizedMovieFields(data);

  const unique = await isSlugUnique(sanitized.slug, movieId);
  if (!unique) {
    throw new Error(
      `Există deja un alt film cu slug-ul „${sanitized.slug}”. Modifică titlul pentru a păstra un slug unic.`
    );
  }

  const path = `movies/${movieId}`;
  try {
    await updateDoc(doc(db, 'movies', movieId), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleMovieStatus(movieId: string, nextStatus: MovieStatus): Promise<void> {
  const path = `movies/${movieId}`;
  try {
    await updateDoc(doc(db, 'movies', movieId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMovie(movieId: string): Promise<void> {
  const path = `movies/${movieId}`;
  try {
    await deleteDoc(doc(db, 'movies', movieId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
