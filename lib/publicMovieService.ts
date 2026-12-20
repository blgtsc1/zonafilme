'use client';

import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import type { Movie } from './movieTypes';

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

export function extractYouTubeEmbedUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    let videoId: string | null = null;
    if (host === 'youtu.be') {
      videoId = parsed.pathname.slice(1).split('/')[0] || null;
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        videoId = parsed.searchParams.get('v');
      } else if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.replace('/embed/', '').split('/')[0] || null;
      } else if (parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.replace('/shorts/', '').split('/')[0] || null;
      }
    }

    if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
    }
    return null;
  } catch {
    return null;
  }
}

export function isSafeExternalUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export type WatchSourceType = 'hls' | 'video' | 'youtube' | 'embed' | 'none';

export function detectWatchSourceType(url: string): WatchSourceType {
  const trimmed = url.trim();
  if (!trimmed || !isSafeExternalUrl(trimmed)) return 'none';

  if (extractYouTubeEmbedUrl(trimmed)) {
    return 'youtube';
  }

  try {
    const parsed = new URL(trimmed);
    const pathname = parsed.pathname.toLowerCase();
    const fullLower = trimmed.toLowerCase();

    if (
      pathname.endsWith('.m3u8') ||
      pathname.includes('.m3u8') ||
      fullLower.includes('format=m3u8') ||
      fullLower.includes('.m3u8?')
    ) {
      return 'hls';
    }

    if (
      pathname.endsWith('.mp4') ||
      pathname.endsWith('.webm') ||
      pathname.endsWith('.ogg') ||
      pathname.endsWith('.mov') ||
      pathname.endsWith('.m4v')
    ) {
      return 'video';
    }

    return 'embed';
  } catch {
    return 'none';
  }
}
