'use client';

import React from 'react';
import Link from 'next/link';
import { Eye, Play } from 'lucide-react';
import { isEroticMovie, type Movie } from '@/lib/movieTypes';
import { PosterThumbnail } from './PosterThumbnail';

interface MoviePosterCardProps {
  movie: Movie;
  subtitleGenres: string[];
  priority?: boolean;
  badgeOverride?: string;
  viewsCount?: number;
  compactMeta?: boolean;
  rankNumber?: number;
}

export function MoviePosterCard({
  movie,
  subtitleGenres,
  priority = false,
  badgeOverride,
  viewsCount,
  compactMeta = false,
  rankNumber,
}: MoviePosterCardProps) {
  const qualityLabel = movie.quality && movie.quality !== 'Full HD' ? movie.quality : '';
  const isAdult = isEroticMovie(movie);
  const isSeries = movie.mediaKind === 'series';
  const cardHref = movie.hrefOverride || `/film/${encodeURIComponent(movie.slug)}`;

  return (
    <article className="group flex flex-col min-w-0">
      <Link
        href={cardHref}
        className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e50914] rounded-xl"
      >
        <div className="zf-poster-card-frame relative rounded-xl overflow-hidden bg-[var(--zf-surface-2)] ring-1 ring-white/[0.06] group-hover:ring-[#e50914]/60 shadow-md group-hover:shadow-xl group-hover:shadow-black/50 transition-all duration-200">
          <div className="transition-transform duration-300 group-hover:scale-[1.04]">
            <PosterThumbnail
              src={movie.posterUrl}
              alt={movie.title}
              size="lg"
              priority={priority}
            />
          </div>

          {/* Subtle hover gradient + play pill */}
          <div className="zf-poster-card-overlay pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center">
            <span className="w-11 h-11 rounded-full bg-[#e50914]/95 text-white flex items-center justify-center shadow-xl scale-90 group-hover:scale-100 transition-transform duration-200">
              <Play className="w-5 h-5 fill-current ml-0.5" />
            </span>
          </div>

          {/* Top-left IMDb rating badge */}
          {movie.rating > 0 && (
            <span className="absolute top-2 left-2 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-black/80 backdrop-blur-sm text-amber-400 text-[11px] font-extrabold font-mono tabular-nums shadow">
              ★ {movie.rating.toFixed(1)}
            </span>
          )}

          {/* Top-right badge stack */}
          <div className="absolute top-2 right-2 flex flex-col items-end gap-1">
            {badgeOverride ? (
              <span className="px-1.5 py-0.5 rounded-md bg-[#e50914]/95 backdrop-blur-sm text-white text-[10px] font-extrabold tracking-wide uppercase shadow">
                {badgeOverride}
              </span>
            ) : isSeries ? (
              <span className="px-1.5 py-0.5 rounded-md bg-indigo-600/95 backdrop-blur-sm text-white text-[10px] font-extrabold tracking-wide uppercase shadow">
                SERIAL
              </span>
            ) : movie.isDubbed ? (
              <span className="px-1.5 py-0.5 rounded-md bg-indigo-600/95 backdrop-blur-sm text-white text-[10px] font-bold tracking-tight shadow">
                DUB RO
              </span>
            ) : movie.hasSubtitle ? (
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-600/95 backdrop-blur-sm text-white text-[10px] font-bold tracking-tight shadow">
                SUB RO
              </span>
            ) : (
              <span className="px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-sm text-zinc-200 text-[10px] font-bold tracking-tight">
                {movie.quality || 'HD'}
              </span>
            )}

            {isSeries && typeof movie.episodeCount === 'number' && movie.episodeCount > 0 ? (
              <span className="px-1.5 py-0.5 rounded bg-black/80 backdrop-blur-sm text-zinc-100 text-[9px] font-bold tracking-wider uppercase">
                {movie.episodeCount} ep.
              </span>
            ) : (
              qualityLabel &&
              (badgeOverride || movie.isDubbed || movie.hasSubtitle) && (
                <span className="px-1.5 py-0.5 rounded bg-black/80 backdrop-blur-sm text-zinc-100 text-[9px] font-bold tracking-wider uppercase">
                  {qualityLabel}
                </span>
              )
            )}
            {isAdult && badgeOverride !== '18+' && (
              <span className="px-1.5 py-0.5 rounded bg-rose-600/95 backdrop-blur-sm text-white text-[9px] font-extrabold tracking-wider uppercase shadow">
                18+
              </span>
            )}
          </div>

          {/* Bottom-left views count pill */}
          {typeof viewsCount === 'number' && viewsCount >= 0 && (
            <span
              title={`${viewsCount.toLocaleString('ro-RO')} vizualizări`}
              className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/80 backdrop-blur-sm text-zinc-100 text-[10px] font-mono font-semibold tabular-nums shadow"
            >
              <Eye className="w-3 h-3 text-[#f5b800]" />
              {viewsCount.toLocaleString('ro-RO')}
            </span>
          )}

          {/* Streamit-only Top 10 overlapping numeral */}
          {typeof rankNumber === 'number' && rankNumber >= 1 && rankNumber <= 10 && (
            <span
              aria-hidden="true"
              className="zf-streamit-only-block zf-streamit-rank pointer-events-none select-none absolute -bottom-2 right-2 z-10"
            >
              {rankNumber}
            </span>
          )}
        </div>

        <h3 className="mt-2.5 text-sm sm:text-[15px] font-bold leading-snug text-[var(--zf-text)] group-hover:text-[var(--zf-accent-text)] transition-colors line-clamp-2 min-h-[2.45rem]">
          {movie.title}
        </h3>

        <p className="mt-1 text-xs text-[var(--zf-muted)] truncate">
          {movie.year > 0 ? movie.year : ''}
          {subtitleGenres.length > 0
            ? `${movie.year > 0 ? ' · ' : ''}${subtitleGenres.join(' · ')}`
            : ''}
        </p>

        {!compactMeta && (movie.country || movie.audioLanguage) && (
          <p className="mt-0.5 text-[11px] text-[var(--zf-muted)]/80 truncate">
            {[movie.country, movie.audioLanguage].filter(Boolean).join(' · ')}
          </p>
        )}
      </Link>
    </article>
  );
}
