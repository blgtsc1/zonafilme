export type LiveStatsAction =
  | 'presence'
  | 'watch_start'
  | 'watch_ping'
  | 'watch_stop'
  | 'leave';

export interface WatchingMovieItem {
  slug: string;
  title: string;
  viewers: number;
}

export interface LiveStatsSnapshot {
  watchedToday: number;
  onlineNow: number;
  watchingNow: number;
  watchingMovies: WatchingMovieItem[];
  updatedAt: number;
}
