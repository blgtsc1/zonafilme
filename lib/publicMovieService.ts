'use client';

import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import { detectWatchSourceType } from './mediaUrl';
import { type Movie } from './movieTypes';

/**
 * Fetches published movies for the public ZonaFilme storefront.
 * Strictly queries `status == 'publicat'` to align with Firestore security rules
 * and avoid composite index requirements by sorting client-side.
 */
export async function fetchPublishedMovies(): Promise<Movie[]> {
  const path = 'movies';
  try {
    const q = query(
      collection(db, path),
      where('status', '==', 'publicat'),
      limit(150)
    );
    const snapshot = await getDocs(q);

    const movies: Movie[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      const genres = Array.isArray(data.genres) ? data.genres.map(String) : [];
      return {
        id: docSnap.id,
        title: String(data.title || ''),
        slug: String(data.slug || ''),
        year: Number(data.year || 0),
        genres,
        duration: Number(data.duration || 0),
        description: String(data.description || ''),
        cast: String(data.cast || ''),
        posterUrl: String(data.posterUrl || ''),
        trailerUrl: String(data.trailerUrl || ''),
        watchUrl: '',
        hasWatchStream: Boolean(String(data.watchUrl || '').trim()),
        watchSourceType: detectWatchSourceType(String(data.watchUrl || '')),
        rating: Number(data.rating || 0),
        status: 'publicat',
        tmdbId: String(data.tmdbId || ''),
        createdBy: String(data.createdBy || ''),
        createdAt: data.createdAt ?? null,
        updatedAt: data.updatedAt ?? null,
      };
    });

    // Sort newest updated first by default
    return movies.sort((a, b) => {
      const timeA = a.updatedAt?.toMillis?.() ?? 0;
      const timeB = b.updatedAt?.toMillis?.() ?? 0;
      if (timeB !== timeA) return timeB - timeA;
      return b.year - a.year;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export {
  detectWatchSourceType,
  extractSafeOrigin,
  extractYouTubeEmbedUrl,
  isSafeExternalUrl,
  type WatchSourceType,
} from './mediaUrl';
