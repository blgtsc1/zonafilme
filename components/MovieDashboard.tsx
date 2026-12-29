'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Film,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Search,
  Star,
  Subtitles,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import type { Movie, MovieStatus } from '@/lib/movieTypes';
import type { SubtitlePublicInfo } from '@/lib/subtitleTypes';
import { PosterThumbnail } from './PosterThumbnail';

type StatusFilter = 'toate' | MovieStatus;

interface MovieDashboardProps {
  movies: Movie[];
  subtitlesMap: Record<string, SubtitlePublicInfo>;
  loading: boolean;
  syncingSilTv: boolean;
  syncSilTvLabel?: string;
  togglingId: string | null;
  enrichingId: string | null;
  onRefresh: () => void;
  onSyncSilTv: () => void;
  onOpenTmdbEnricher: () => void;
  onEnrichSingleMovie: (movie: Movie) => void;
  onManageSubtitle: (movie: Movie) => void;
  onAddNew: () => void;
  onEdit: (movie: Movie) => void;
  onToggleStatus: (movie: Movie) => void;
  onRequestDelete: (movie: Movie) => void;
}

export function MovieDashboard({
  movies,
  subtitlesMap,
  loading,
  syncingSilTv,
  syncSilTvLabel,
  togglingId,
  enrichingId,
  onRefresh,
  onSyncSilTv,
  onOpenTmdbEnricher,
  onEnrichSingleMovie,
  onManageSubtitle,
  onAddNew,
  onEdit,
  onToggleStatus,
  onRequestDelete,
}: MovieDashboardProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('toate');

  const counts = useMemo(() => {
    let published = 0;
    let draft = 0;
    for (const m of movies) {
      if (m.status === 'publicat') published++;
      else draft++;
    }
    return { total: movies.length, published, draft };
  }, [movies]);

  const filteredMovies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return movies.filter((movie) => {
      if (statusFilter !== 'toate' && movie.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        movie.title.toLowerCase().includes(q) ||
        movie.slug.toLowerCase().includes(q) ||
        String(movie.year).includes(q)
      );
    });
  }, [movies, searchQuery, statusFilter]);

  const hasActiveFilters = Boolean(searchQuery.trim()) || statusFilter !== 'toate';

  return (
    <div className="space-y-6">
      {/* Compact typographic metrics strip */}
      <div className="grid grid-cols-3 gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <p className="text-xs text-zinc-500">Total filme</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-zinc-100">
            {loading ? '—' : counts.total}
          </p>
        </div>
        <div className="border-l border-white/[0.06] pl-4">
          <p className="text-xs text-zinc-500">Publicate</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-emerald-400">
            {loading ? '—' : counts.published}
          </p>
        </div>
        <div className="border-l border-white/[0.06] pl-4">
          <p className="text-xs text-zinc-500">Ciorne</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-amber-400">
            {loading ? '—' : counts.draft}
          </p>
        </div>
      </div>

      {/* Search & status filter toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Caută film după titlu..."
            aria-label="Caută film după titlu"
            className="w-full h-10 pl-10 pr-9 bg-[#111318] border border-white/[0.08] rounded-lg text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 focus:border-rose-500/60 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Șterge căutarea"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
          <div
            role="group"
            aria-label="Filtru status"
            className="inline-flex items-center gap-1 p-1 bg-[#111318] border border-white/[0.08] rounded-lg"
          >
            {(
              [
                { value: 'toate', label: 'Toate' },
                { value: 'publicat', label: 'Publicate' },
                { value: 'ciorna', label: 'Ciorne' },
              ] as const
            ).map((item) => {
              const active = statusFilter === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setStatusFilter(item.value)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#20242E] text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenTmdbEnricher}
            disabled={loading || movies.length === 0}
            title="Completează automat an, notă IMDb, poster HD și backdrop din TMDB"
            className="h-10 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">TMDB auto</span>
          </button>

          <button
            type="button"
            onClick={onSyncSilTv}
            disabled={loading || syncingSilTv || movies.length === 0}
            title="Trimite toate filmele și subtitrările din ZonaFilme către siltv.eu"
            className="h-10 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {syncingSilTv ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
            ) : (
              <Tv className="w-3.5 h-3.5 text-sky-400" />
            )}
            <span>
              {syncingSilTv
                ? `Sincronizare${syncSilTvLabel ? ` ${syncSilTvLabel}` : ''}...`
                : 'Sincronizează pe SilTV'}
            </span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="Reîncarcă lista de filme"
            className="h-10 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 bg-[#111318] hover:bg-[#171A21] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Reîncarcă</span>
          </button>
        </div>
      </div>

      {/* Movie list table */}
      <div className="bg-[#111318] border border-white/[0.08] rounded-xl overflow-hidden">
        {loading ? (
          <div className="divide-y divide-white/[0.06]">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 px-5 py-3.5 animate-pulse"
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div className="w-10 h-[60px] rounded-md bg-white/[0.05] shrink-0" />
                  <div className="space-y-2 flex-1 max-w-xs">
                    <div className="h-4 w-3/4 rounded bg-white/[0.06]" />
                    <div className="h-3 w-1/2 rounded bg-white/[0.04]" />
                  </div>
                </div>
                <div className="hidden md:block h-4 w-12 rounded bg-white/[0.05]" />
                <div className="hidden sm:block h-4 w-20 rounded bg-white/[0.05]" />
                <div className="h-8 w-44 rounded bg-white/[0.05]" />
              </div>
            ))}
          </div>
        ) : filteredMovies.length === 0 ? (
          <div className="px-6 py-16 text-center space-y-4">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#171A21] border border-white/[0.08] text-zinc-500">
              <Film className="w-5 h-5" />
            </div>
            <div className="max-w-sm mx-auto space-y-1">
              <h3 className="font-display text-base font-semibold text-zinc-100">
                {hasActiveFilters
                  ? 'Niciun film nu corespunde filtrelor'
                  : 'Catalogul ZonaFilme este gol'}
              </h3>
              <p className="text-sm text-zinc-400">
                {hasActiveFilters
                  ? 'Încearcă un alt termen de căutare sau resetează filtrul de status.'
                  : 'Adaugă primul film manual sau importă rapid detaliile direct din TMDB.'}
              </p>
            </div>
            <div className="pt-1">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('toate');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-zinc-200 bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Resetează filtrele
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onAddNew}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Adaugă primul film
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-zinc-400 bg-[#0E1015]">
                  <th className="py-3 pl-5 pr-3">Film</th>
                  <th className="py-3 px-2 text-right w-16">An</th>
                  <th className="py-3 px-2 text-right hidden lg:table-cell w-32">
                    Durată / Rating
                  </th>
                  <th className="py-3 px-2 w-28">Status</th>
                  <th className="py-3 pl-2 pr-4 text-right w-[270px] 2xl:w-auto">Acțiuni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-sm">
                {filteredMovies.map((movie) => {
                  const isPublished = movie.status === 'publicat';
                  const isToggling = togglingId === movie.id;
                  const isEnriching = enrichingId === movie.id;
                  const subInfo = subtitlesMap[movie.slug.toLowerCase()] || null;

                  return (
                    <tr
                      key={movie.id}
                      className="hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3.5 pl-4 pr-2">
                        <div className="flex items-center gap-3.5 min-w-[180px]">
                          <PosterThumbnail src={movie.posterUrl} alt={movie.title} size="sm" />
                          <div className="min-w-0">
                            <p className="font-medium text-zinc-100 truncate max-w-[220px] xl:max-w-[280px]">
                              {movie.title}
                            </p>
                            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500 truncate max-w-[280px] sm:max-w-[360px]">
                              <span className="font-mono truncate">{movie.slug}</span>
                              {movie.genres.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">
                                    {movie.genres.slice(0, 3).join(', ')}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-2 text-right font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                        {movie.year}
                      </td>

                      <td className="py-3 px-2 text-right font-mono tabular-nums text-xs text-zinc-400 hidden lg:table-cell whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <span>{movie.duration > 0 ? `${movie.duration} min` : '—'}</span>
                          <span aria-hidden="true" className="text-zinc-600">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 text-zinc-300">
                            <Star className="w-3 h-3 text-amber-400" />
                            {movie.rating > 0 ? movie.rating.toFixed(1) : '—'}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-2 whitespace-nowrap">
                        <div className="space-y-1">
                          {isPublished ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              Publicat
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              Ciornă
                            </span>
                          )}
                          <div>
                            {subInfo ? (
                              <span
                                title={subInfo.releaseName}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-medium text-emerald-300"
                              >
                                <Subtitles className="w-2.5 h-2.5" />
                                SUB {subInfo.language.toUpperCase()}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.04] text-[10px] text-zinc-500">
                                Fără sub
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 pl-2 pr-4 text-right">
                        <div className="inline-flex flex-wrap 2xl:flex-nowrap items-center justify-end gap-1.5 max-w-[260px] 2xl:max-w-none">
                          <button
                            type="button"
                            disabled={isEnriching || Boolean(enrichingId && enrichingId !== movie.id)}
                            onClick={() => onEnrichSingleMovie(movie)}
                            title="Preia automat an, notă IMDb, durată, descriere RO, poster și backdrop din TMDB pentru acest film"
                            aria-label={`Preia date TMDB pentru ${movie.title}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            {isEnriching ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" />
                            )}
                            TMDB
                          </button>

                          <button
                            type="button"
                            onClick={() => onManageSubtitle(movie)}
                            title="Caută automat online sau încarcă subtitrarea (.srt / .vtt)"
                            className={`inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              subInfo
                                ? 'text-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/25'
                                : 'text-zinc-200 bg-[#171A21] hover:bg-[#20242E] border-white/[0.08]'
                            }`}
                          >
                            <Subtitles className="w-3.5 h-3.5" />
                            Subtitrare
                          </button>

                          <button
                            type="button"
                            onClick={() => onEdit(movie)}
                            className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-zinc-200 bg-[#171A21] hover:bg-[#20242E] border border-white/[0.08] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Editează
                          </button>

                          <button
                            type="button"
                            onClick={() => onToggleStatus(movie)}
                            disabled={isToggling}
                            className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-zinc-300 bg-[#171A21] hover:bg-[#20242E] border border-white/[0.08] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            {isToggling ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isPublished ? (
                              <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                            ) : (
                              <Eye className="w-3.5 h-3.5 text-emerald-400" />
                            )}
                            {isPublished ? 'Ascunde' : 'Publică'}
                          </button>

                          <button
                            type="button"
                            onClick={() => onRequestDelete(movie)}
                            aria-label={`Șterge ${movie.title}`}
                            className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-rose-400 bg-[#171A21] hover:bg-rose-500/15 border border-white/[0.08] hover:border-rose-500/30 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Șterge</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
