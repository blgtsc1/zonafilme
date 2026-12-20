'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  Film,
  Play,
  Star,
  Users,
  Youtube,
} from 'lucide-react';
import { trackAnalyticsEvent } from '@/lib/analyticsClient';
import type { Movie } from '@/lib/movieTypes';
import {
  detectWatchSourceType,
  extractYouTubeEmbedUrl,
  isSafeExternalUrl,
} from '@/lib/publicMovieService';
import { HlsVideoPlayer } from './HlsVideoPlayer';
import { PosterThumbnail } from './PosterThumbnail';

interface MovieDetailViewProps {
  movie: Movie;
  allMovies: Movie[];
  initialTab?: 'watch' | 'trailer';
  onBack: () => void;
  onSelectMovie: (movie: Movie) => void;
  onSelectGenre: (genre: string) => void;
}

export function MovieDetailView({
  movie,
  allMovies,
  initialTab = 'watch',
  onBack,
  onSelectMovie,
  onSelectGenre,
}: MovieDetailViewProps) {
  const youtubeEmbed = useMemo(() => extractYouTubeEmbedUrl(movie.trailerUrl), [movie.trailerUrl]);
  const watchSourceType = useMemo(() => detectWatchSourceType(movie.watchUrl), [movie.watchUrl]);
  const hasWatchUrl = watchSourceType !== 'none';
  const watchAsYoutube = useMemo(() => extractYouTubeEmbedUrl(movie.watchUrl), [movie.watchUrl]);
  const hasTrailer = Boolean(youtubeEmbed || isSafeExternalUrl(movie.trailerUrl));

  const resolvedInitialTab: 'watch' | 'trailer' =
    initialTab === 'trailer' && hasTrailer
      ? 'trailer'
      : hasWatchUrl
        ? 'watch'
        : hasTrailer
          ? 'trailer'
          : 'watch';

  const [activeTab, setActiveTab] = useState<'watch' | 'trailer'>(resolvedInitialTab);
  const trackedMovieRef = useRef<string>('');

  useEffect(() => {
    if (!movie.slug || trackedMovieRef.current === movie.slug) return;
    trackedMovieRef.current = movie.slug;
    trackAnalyticsEvent({
      type: 'movie_open',
      path: `/film/${movie.slug}`,
      movieSlug: movie.slug,
      movieTitle: movie.title,
    });
  }, [movie.slug, movie.title]);

  const handleMoviePlay = useCallback(() => {
    trackAnalyticsEvent({
      type: 'movie_play',
      path: `/film/${movie.slug}`,
      movieSlug: movie.slug,
      movieTitle: movie.title,
    });
  }, [movie.slug, movie.title]);

  const similarMovies = useMemo(() => {
    if (movie.genres.length === 0) {
      return allMovies.filter((m) => m.id !== movie.id).slice(0, 6);
    }
    const genreSet = new Set(movie.genres);
    return allMovies
      .filter((m) => m.id !== movie.id && m.genres.some((g) => genreSet.has(g)))
      .slice(0, 6);
  }, [movie, allMovies]);

  const watchEmbedSrc = watchAsYoutube || (hasWatchUrl ? movie.watchUrl.trim() : null);

  return (
    <div className="space-y-10 pb-16">
      {/* Back navigation */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          Înapoi la catalog
        </button>

        {hasWatchUrl && hasTrailer && (
          <div
            role="tablist"
            aria-label="Sursă redare"
            className="inline-flex items-center gap-1 p-1 bg-[#111318] border border-white/[0.08] rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'watch'}
              onClick={() => setActiveTab('watch')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'watch'
                  ? 'bg-rose-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              Vizionează filmul
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'trailer'}
              onClick={() => setActiveTab('trailer')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'trailer'
                  ? 'bg-[#20242E] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Youtube className="w-3.5 h-3.5" />
              Trailer
            </button>
          </div>
        )}
      </div>

      {/* Player viewport */}
      <section aria-label="Player video" className="space-y-3">
        {activeTab === 'watch' && (watchSourceType === 'hls' || watchSourceType === 'video') ? (
          <div className="border border-white/[0.08] rounded-xl overflow-hidden">
            <HlsVideoPlayer
              key={movie.watchUrl.trim()}
              src={movie.watchUrl.trim()}
              poster={movie.posterUrl}
              title={movie.title}
              sourceType={watchSourceType}
              onPlaybackStart={handleMoviePlay}
            />
          </div>
        ) : (
          <div className="w-full aspect-video bg-[#0E1015] border border-white/[0.08] rounded-xl overflow-hidden relative">
            {activeTab === 'trailer' && youtubeEmbed ? (
              <iframe
                src={youtubeEmbed}
                title={`Trailer ${movie.title}`}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            ) : activeTab === 'watch' && watchEmbedSrc ? (
              <iframe
                src={watchEmbedSrc}
                title={`Vizionează ${movie.title}`}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-xl bg-[#171A21] border border-white/[0.08] flex items-center justify-center text-zinc-500">
                  <Film className="w-5 h-5" />
                </div>
                <div className="max-w-md space-y-1">
                  <p className="font-display text-base font-semibold text-zinc-200">
                    {activeTab === 'trailer'
                      ? 'Trailer indisponibil momentan'
                      : 'Sursa de vizionare nu este disponibilă'}
                  </p>
                  <p className="text-sm text-zinc-500">
                    Adaugă linkul de vizionare (.m3u8, .mp4 sau embed) sau trailerul YouTube din
                    panoul de administrare.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Playback source info & external link */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
          <span>
            {activeTab === 'watch' && watchSourceType === 'hls'
              ? 'Player HLS (.m3u8) activ — taste: Space (Play/Pauză), ←/→ (±10s), F (Ecran complet).'
              : activeTab === 'watch' && watchSourceType === 'video'
                ? 'Player video direct — taste: Space (Play/Pauză), ←/→ (±10s), F (Ecran complet).'
                : activeTab === 'watch' && hasWatchUrl
                  ? 'Dacă player-ul embed nu se încarcă direct în pagină, poți deschide sursa într-o filă nouă.'
                  : activeTab === 'trailer' && hasTrailer
                    ? 'Redare trailer oficial YouTube.'
                    : 'Nicio sursă media configurată pentru acest film.'}
          </span>

          <div className="flex items-center gap-3">
            {hasWatchUrl && (
              <a
                href={movie.watchUrl.trim()}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleMoviePlay}
                className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-rose-400 transition-colors whitespace-nowrap"
              >
                Deschide sursa direct
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            {isSafeExternalUrl(movie.trailerUrl) && (
              <a
                href={movie.trailerUrl.trim()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-zinc-400 hover:text-zinc-200 transition-colors whitespace-nowrap"
              >
                YouTube
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </section>

      {/* Movie Metadata & Synopsis */}
      <section className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-8 border-t border-white/[0.08] pt-8">
        <div className="max-w-[200px] w-full mx-auto md:mx-0">
          <PosterThumbnail src={movie.posterUrl} alt={movie.title} size="lg" />
        </div>

        <div className="space-y-5 min-w-0">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-100 [text-wrap:balance]">
              {movie.title}
            </h1>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-zinc-400">
              <span className="font-mono tabular-nums text-zinc-200">{movie.year}</span>
              {movie.duration > 0 && (
                <>
                  <span aria-hidden="true" className="text-zinc-600">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-zinc-500" />
                    {movie.duration} min
                  </span>
                </>
              )}
              {movie.rating > 0 && (
                <>
                  <span aria-hidden="true" className="text-zinc-600">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-amber-400 font-medium">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {movie.rating.toFixed(1)} / 10
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Clickable genre filter buttons */}
          {movie.genres.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {movie.genres.map((genre) => (
                <button
                  key={genre}
                  type="button"
                  onClick={() => onSelectGenre(genre)}
                  className="px-3 py-1 text-xs font-medium text-zinc-300 bg-[#171A21] hover:bg-rose-600/20 hover:text-rose-200 border border-white/[0.08] hover:border-rose-500/40 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  {genre}
                </button>
              ))}
            </div>
          )}

          {/* Description */}
          {movie.description ? (
            <p className="text-base text-zinc-300 leading-relaxed max-w-3xl">
              {movie.description}
            </p>
          ) : (
            <p className="text-sm text-zinc-500 italic">
              Nu există încă o descriere pentru acest film.
            </p>
          )}

          {/* Cast */}
          {movie.cast && (
            <div className="border-t border-white/[0.06] pt-4">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-500 mb-1">
                <Users className="w-3.5 h-3.5" />
                <span>Distribuție</span>
              </div>
              <p className="text-sm text-zinc-300 leading-relaxed">{movie.cast}</p>
            </div>
          )}
        </div>
      </section>

      {/* Similar movies */}
      {similarMovies.length > 0 && (
        <section className="border-t border-white/[0.08] pt-8 space-y-5">
          <h2 className="font-display text-lg font-semibold text-zinc-100">
            Filme similare
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {similarMovies.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectMovie(item);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="group text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 rounded-lg cursor-pointer"
              >
                <div className="overflow-hidden rounded-lg transition-transform duration-200 group-hover:scale-[1.02]">
                  <PosterThumbnail src={item.posterUrl} alt={item.title} size="lg" />
                </div>
                <p className="mt-2.5 text-sm font-medium text-zinc-200 group-hover:text-white truncate">
                  {item.title}
                </p>
                <p className="mt-0.5 text-xs text-zinc-500 font-mono tabular-nums">
                  {item.year}
                  {item.rating > 0 ? ` · ★ ${item.rating.toFixed(1)}` : ''}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
