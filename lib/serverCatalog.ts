import { detectWatchSourceType } from './mediaUrl';
import { getMovieExtrasMap, type MovieQuality } from './movieExtrasStore';
import {
  listPublishedMoviesLocal,
  mergeMoviesLocal,
  removeMovieSnapshotLocal,
  upsertMovieSnapshotLocal,
} from './moviesStore';
import type { Movie } from './movieTypes';
import { extractPrimaryWatchUrl } from './streamToken';
import { listAllSubtitleRecords } from './subtitleStore';

export const SITE_URL = (
  process.env.APP_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  'https://zonafilme.com'
)
  .trim()
  .replace(/\/+$/, '');

export const ENTITY_LINKS = {
  site: SITE_URL,
  github: 'https://github.com/blgtsc1/zonafilme',
  deepwiki: 'https://deepwiki.com/blgtsc1/zonafilme',
  hfOrg: 'https://huggingface.co/zonafilme',
  hfSpace: 'https://huggingface.co/spaces/zonafilme/zonafilme',
  hfProfile: 'https://huggingface.co/blgtsc1',
} as const;

export interface PublicMovieRecord {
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
  tmdbId: string;
  createdAtIso?: string;
  updatedAtIso: string;
  backdropUrl: string;
  hasSubtitle: boolean;
  country: string;
  audioLanguage: string;
  quality: MovieQuality;
  isDubbed: boolean;
  releaseDate: string;
}

export type CatalogMovieSnapshotInput = Omit<
  PublicMovieRecord,
  'backdropUrl' | 'hasSubtitle' | 'country' | 'audioLanguage' | 'quality' | 'isDubbed' | 'releaseDate'
> & { status?: string; createdAtIso?: string };

function computeGenresFromMovies(
  movies: PublicMovieRecord[]
): Array<{ name: string; count: number }> {
  const genreCounts = new Map<string, number>();
  for (const m of movies) {
    for (const g of m.genres) {
      if (g) genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
    }
  }
  return Array.from(genreCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ro'));
}

export function invalidatePublicCatalogCache(): void {
  // No-op: catalog is now read directly from local VPS disk (data/movies.json)
}

export function upsertCatalogMovieSnapshot(movie: CatalogMovieSnapshotInput): void {
  if (movie.status === 'ciorna') {
    removeMovieSnapshotLocal({ id: movie.id, slug: movie.slug });
    return;
  }
  upsertMovieSnapshotLocal({
    ...movie,
    status: 'publicat',
  });
}

export function removeCatalogMovieSnapshot(target: { id?: string; slug?: string }): void {
  removeMovieSnapshotLocal(target);
}

export function syncCatalogMoviesSnapshot(items: CatalogMovieSnapshotInput[]): number {
  const res = mergeMoviesLocal(
    items.map((item) => ({
      ...item,
      status: item.status === 'ciorna' ? 'ciorna' : 'publicat',
    }))
  );
  return res.total;
}

function inferQuality(m: PublicMovieRecord, explicit?: MovieQuality): MovieQuality {
  if (explicit === '4K' || explicit === 'Full HD' || explicit === 'HD' || explicit === 'CAM') {
    return explicit;
  }
  const haystack = `${m.title} ${m.watchUrl}`;
  if (/\b(4k|2160p|uhd)\b/i.test(haystack)) return '4K';
  if (/\b(cam|hdcam|hdts|telesync)\b/i.test(haystack)) return 'CAM';
  return 'Full HD';
}

function enrichWithLocalMetadata(movies: PublicMovieRecord[]): PublicMovieRecord[] {
  const extras = getMovieExtrasMap();
  const subs = listAllSubtitleRecords();
  return movies.map((m) => {
    const key = m.slug.toLowerCase();
    const extra = extras[key];
    const isDubbed =
      typeof extra?.isDubbed === 'boolean'
        ? extra.isDubbed
        : extra?.audioLanguage === 'Română' ||
          /\b(dublat|dub\s*ro)\b/i.test(`${m.title} ${m.description}`);
    const audioLanguage = extra?.audioLanguage || (isDubbed ? 'Română' : 'Engleză');
    const quality = inferQuality(m, extra?.quality);
    const releaseDate = extra?.releaseDate || (m.year > 0 ? `${m.year}-01-01` : '');
    return {
      ...m,
      backdropUrl: extra?.backdropUrl || m.backdropUrl || '',
      hasSubtitle: Boolean(subs[key]),
      country: extra?.country || '',
      audioLanguage,
      quality,
      isDubbed,
      releaseDate,
    };
  });
}

export async function fetchPublicCatalogServer(_forceRefresh = false): Promise<{
  movies: PublicMovieRecord[];
  genres: Array<{ name: string; count: number }>;
}> {
  void _forceRefresh;
  const rawMovies: PublicMovieRecord[] = listPublishedMoviesLocal().map((m) => ({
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
    tmdbId: m.tmdbId,
    createdAtIso: m.createdAtIso,
    updatedAtIso: m.updatedAtIso,
    backdropUrl: '',
    hasSubtitle: false,
    country: '',
    audioLanguage: 'Engleză',
    quality: 'Full HD',
    isDubbed: false,
    releaseDate: '',
  }));

  const movies = enrichWithLocalMetadata(rawMovies);
  return {
    movies,
    genres: computeGenresFromMovies(movies),
  };
}

export function toPublicClientMovie(record: PublicMovieRecord): Movie {
  const primaryUrl = extractPrimaryWatchUrl(record.watchUrl || '');
  const sourceType = detectWatchSourceType(primaryUrl);
  return {
    id: record.id,
    title: record.title,
    slug: record.slug,
    year: record.year,
    genres: record.genres,
    duration: record.duration,
    description: record.description,
    cast: record.cast,
    posterUrl: record.posterUrl,
    trailerUrl: record.trailerUrl,
    watchUrl: '',
    hasWatchStream: Boolean(primaryUrl) && sourceType !== 'none',
    watchSourceType: sourceType,
    rating: record.rating,
    status: 'publicat',
    tmdbId: record.tmdbId,
    createdBy: '',
    createdAt: null,
    updatedAt: null,
    backdropUrl: record.backdropUrl || '',
    hasSubtitle: Boolean(record.hasSubtitle),
    country: record.country || '',
    audioLanguage: record.audioLanguage || 'Engleză',
    quality: record.quality || 'Full HD',
    isDubbed: Boolean(record.isDubbed),
    releaseDate: record.releaseDate || '',
    createdAtIso: record.createdAtIso || '',
    updatedAtIso: record.updatedAtIso || '',
  };
}

export function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
