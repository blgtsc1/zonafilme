export type SeriesStatus = 'publicat' | 'ciorna';

export interface EpisodeRecord {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  watchUrl: string;
  hasWatchStream?: boolean;
  watchSourceType?: 'hls' | 'video' | 'youtube' | 'embed' | 'none';
  subtitleUrl?: string;
  duration: number;
  description?: string;
  addedAt: number;
}

export interface SeriesRecord {
  id: string;
  slug: string;
  title: string;
  year: number;
  genres: string[];
  description: string;
  cast: string;
  posterUrl: string;
  backdropUrl: string;
  trailerUrl: string;
  rating: number;
  tmdbId: string;
  status: SeriesStatus;
  episodes: EpisodeRecord[];
  createdAt: number;
  updatedAt: number;
}

export interface SeriesFormInput {
  title: string;
  slug?: string;
  year?: number;
  genres?: string[];
  description?: string;
  cast?: string;
  posterUrl?: string;
  backdropUrl?: string;
  trailerUrl?: string;
  rating?: number;
  tmdbId?: string;
  status?: SeriesStatus;
}

export interface EpisodeFormInput {
  seasonNumber: number;
  episodeNumber: number;
  title?: string;
  watchUrl: string;
  subtitleUrl?: string;
  duration?: number;
  description?: string;
}

export function slugifySeriesTitle(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[șş]/gi, 's')
    .replace(/[țţ]/gi, 't')
    .replace(/[ăâ]/gi, 'a')
    .replace(/[î]/gi, 'i')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
}

export function getSeriesSeasonNumbers(episodes: EpisodeRecord[]): number[] {
  const set = new Set<number>();
  for (const ep of episodes) {
    if (Number.isFinite(ep.seasonNumber) && ep.seasonNumber > 0) {
      set.add(Math.floor(ep.seasonNumber));
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function sortEpisodes(episodes: EpisodeRecord[]): EpisodeRecord[] {
  return [...episodes].sort(
    (a, b) =>
      a.seasonNumber - b.seasonNumber ||
      a.episodeNumber - b.episodeNumber ||
      a.addedAt - b.addedAt
  );
}

export function getEpisodeSubtitleSlug(
  seriesSlug: string,
  seasonNumber: number,
  episodeNumber: number
): string {
  const clean = slugifySeriesTitle(seriesSlug) || 'serial';
  const s = Math.max(1, Math.floor(Number(seasonNumber) || 1));
  const e = Math.max(1, Math.floor(Number(episodeNumber) || 1));
  return `serial-${clean}-s${s}e${e}`;
}

export function formatSeasonEpisodeCode(seasonNumber: number, episodeNumber: number): string {
  return `S${String(seasonNumber).padStart(2, '0')}E${String(episodeNumber).padStart(2, '0')}`;
}
