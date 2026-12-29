'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Clock, Layers, Play, Star, Tv } from 'lucide-react';
import { normalizeRoText, scoreMovieSearchMatch } from '@/lib/genreSlug';
import type { LiveStatsSnapshot } from '@/lib/liveStatsTypes';
import { getSeriesSeasonNumbers, type SeriesRecord } from '@/lib/seriesTypes';
import { ErrorBoundary } from './ErrorBoundary';
import { LiveStatsBar } from './LiveStatsBar';
import { PosterThumbnail } from './PosterThumbnail';
import { BottomNav, SiteFooter, SiteHeader } from './SiteChrome';

interface SeriesCatalogClientProps {
  initialSeries: SeriesRecord[];
  initialLiveStats?: LiveStatsSnapshot;
}

export function SeriesCatalogClient({
  initialSeries,
  initialLiveStats,
}: SeriesCatalogClientProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeGenre, setActiveGenre] = useState<string>('Toate');

  const availableGenres = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of initialSeries) {
      for (const g of s.genres) {
        const clean = g.trim();
        if (clean) map.set(clean, (map.get(clean) || 0) + 1);
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ro'))
      .map(([name, count]) => ({ name, count }));
  }, [initialSeries]);

  const filteredSeries = useMemo(() => {
    const q = searchQuery.trim();
    return initialSeries
      .filter((s) => {
        if (
          activeGenre !== 'Toate' &&
          !s.genres.some((g) => normalizeRoText(g) === normalizeRoText(activeGenre))
        ) {
          return false;
        }
        return true;
      })
      .map((s) => ({
        series: s,
        score: q
          ? scoreMovieSearchMatch(
              { title: s.title, slug: s.slug, cast: s.cast, genres: s.genres, year: s.year },
              q
            )
          : 1,
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) =>
        q
          ? b.score - a.score || b.series.rating - a.series.rating
          : b.series.updatedAt - a.series.updatedAt
      )
      .map((entry) => entry.series);
  }, [initialSeries, activeGenre, searchQuery]);

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[var(--zf-bg)] text-[var(--zf-text)]">
        <SiteHeader
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          activeNav="series"
        />

        <LiveStatsBar initialStats={initialLiveStats} />

        {/* Horizontal Navigation / Series Genre Pill Strip */}
        <div className="border-b border-[var(--zf-border)] bg-[var(--zf-bg)]">
          <div className="max-w-[1280px] mx-auto px-3 sm:px-6 py-2.5 sm:py-3">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <Link
                href="/"
                className="inline-flex items-center min-h-[36px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium border bg-[var(--zf-surface)] text-[var(--zf-text-soft)] border-[var(--zf-border)] hover:border-[#f5b800]/60 transition-colors whitespace-nowrap shrink-0"
              >
                Toate filmele
              </Link>
              <button
                type="button"
                onClick={() => setActiveGenre('Toate')}
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeGenre === 'Toate'
                    ? 'bg-[#f5b800] text-[#111318] border-[#f5b800]'
                    : 'bg-[var(--zf-surface)] text-[var(--zf-text)] border-[#f5b800]/50 hover:bg-[#f5b800]/10'
                }`}
              >
                <Tv className="w-3.5 h-3.5 shrink-0" />
                Seriale
              </button>
              {availableGenres.map((genre) => {
                const selected = normalizeRoText(activeGenre) === normalizeRoText(genre.name);
                return (
                  <button
                    key={genre.name}
                    type="button"
                    onClick={() => setActiveGenre(genre.name)}
                    className={`inline-flex items-center min-h-[36px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selected
                        ? 'bg-[#f5b800] text-[#111318] border-[#f5b800] font-semibold'
                        : 'bg-[var(--zf-surface)] text-[var(--zf-text-soft)] border-[var(--zf-border)] hover:border-[#f5b800]/60'
                    }`}
                  >
                    {genre.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-3 sm:px-6 pt-6 sm:pt-8 pb-10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--zf-accent-text)]">
                COLECȚIE SERIALE
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--zf-text)] mt-0.5">
                {activeGenre === 'Toate'
                  ? 'Seriale online subtitrate în română'
                  : `Seriale ${activeGenre}`}
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-[var(--zf-muted)]">
              {filteredSeries.length}{' '}
              {filteredSeries.length === 1 ? 'serial disponibil' : 'seriale disponibile'}
            </p>
          </div>

          {filteredSeries.length === 0 ? (
            <div className="rounded-2xl border border-[var(--zf-border)] bg-[var(--zf-surface)] px-6 py-14 text-center space-y-4">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[var(--zf-accent-soft)] text-[var(--zf-accent-text)]">
                <Tv className="w-7 h-7" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="font-display text-lg font-bold text-[var(--zf-text)]">
                  {searchQuery.trim()
                    ? `Niciun serial găsit pentru „${searchQuery.trim()}”`
                    : 'Momentan nu există seriale publicate'}
                </h2>
                <p className="text-sm text-[var(--zf-muted)] leading-relaxed">
                  {searchQuery.trim()
                    ? 'Încearcă un alt titlu sau șterge filtrul de căutare.'
                    : 'Revino în curând sau cere serialul tău preferat — îl adăugăm cu sezoane și episoade organizate.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                {searchQuery.trim() ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setActiveGenre('Toate');
                    }}
                    className="px-4 py-2 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-sm font-bold cursor-pointer"
                  >
                    Arată toate serialele
                  </button>
                ) : (
                  <Link
                    href="/cere-film"
                    className="px-4 py-2 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-sm font-bold"
                  >
                    Cere un serial
                  </Link>
                )}
                <Link
                  href="/"
                  className="px-4 py-2 rounded-xl border border-[var(--zf-border)] bg-[var(--zf-surface-2)] hover:border-[#f5b800]/60 text-[var(--zf-text)] text-sm font-medium"
                >
                  Înapoi la filme
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-5">
              {filteredSeries.map((item, idx) => {
                const seasonCount = getSeriesSeasonNumbers(item.episodes).length;
                const episodeCount = item.episodes.length;
                return (
                  <Link
                    key={item.id}
                    href={`/seriale/${encodeURIComponent(item.slug)}`}
                    className="group flex flex-col rounded-2xl overflow-hidden bg-[var(--zf-surface)] border border-[var(--zf-border)] hover:border-[#f5b800]/70 transition-all duration-200 hover:-translate-y-0.5 shadow-sm hover:shadow-xl"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden bg-[var(--zf-surface-2)]">
                      {item.posterUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={item.posterUrl}
                          alt={item.title}
                          width={300}
                          height={450}
                          loading={idx < 5 ? 'eager' : 'lazy'}
                          fetchPriority={idx < 5 ? 'high' : undefined}
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <PosterThumbnail alt={item.title} size="lg" />
                      )}

                      {/* Subtle gradient scrim */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/25 pointer-events-none" />

                      {/* Top badges */}
                      <div className="absolute top-2 inset-x-2 flex items-start justify-between gap-1.5">
                        {item.rating > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black/75 backdrop-blur-sm text-[#f5b800] text-[11px] font-bold font-mono tabular-nums">
                            <Star className="w-3 h-3 fill-[#f5b800]" />
                            {item.rating.toFixed(1)}
                          </span>
                        ) : (
                          <span />
                        )}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-600/90 text-white text-[10px] font-extrabold uppercase tracking-wide">
                          <Layers className="w-2.5 h-2.5" />
                          {episodeCount} EP.
                        </span>
                      </div>

                      {/* Bottom quick info */}
                      <div className="absolute bottom-2 inset-x-2 flex items-center justify-between text-[11px] font-semibold text-white/95">
                        <span>{item.year > 0 ? item.year : ''}</span>
                        {seasonCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/65 text-[10px]">
                            <Clock className="w-2.5 h-2.5" />
                            {seasonCount} {seasonCount === 1 ? 'SEZ.' : 'SEZ.'}
                          </span>
                        )}
                      </div>

                      {/* Hover play icon */}
                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                        <span className="w-12 h-12 rounded-full bg-[#f5b800] text-[#111318] flex items-center justify-center shadow-2xl">
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </span>
                      </div>
                    </div>

                    <div className="p-3 space-y-1">
                      <h2 className="font-display text-sm font-bold text-[var(--zf-text)] line-clamp-2 group-hover:text-[var(--zf-accent-text)] transition-colors">
                        {item.title}
                      </h2>
                      {item.genres.length > 0 && (
                        <p className="text-[11px] text-[var(--zf-muted)] truncate">
                          {item.genres.slice(0, 2).join(' · ')}
                        </p>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </main>

        <SiteFooter />
        <BottomNav activeTab="series" />
      </div>
    </ErrorBoundary>
  );
}
