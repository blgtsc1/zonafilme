'use client';

import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Loader2, Sparkles, Square, X, AlertTriangle } from 'lucide-react';
import { auth } from '@/lib/firebase';
import { updateMovie } from '@/lib/movieService';
import { generateSlug, type Movie, type MovieFormData } from '@/lib/movieTypes';

interface AdminTmdbEnricherModalProps {
  movies: Movie[];
  onClose: () => void;
  onFinished: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface TmdbPayload {
  tmdbId: string;
  title: string;
  year: number;
  genres: string[];
  duration: number;
  description: string;
  cast: string;
  posterUrl: string;
  backdropUrl?: string;
  trailerUrl: string;
  rating: number;
}

interface LogEntry {
  slug: string;
  title: string;
  status: 'updated' | 'skipped' | 'error';
  detail: string;
}

const EN_WORDS_RE =
  /\b(the|and|with|his|her|their|from|into|when|who|that|where|story|after|must|life|world|young|while|against|finds|becomes)\b/gi;
const RO_MARKERS_RE =
  /[ăâîșțĂÂÎȘȚ]|\b(este|sunt|care|pentru|după|într-o|într-un|când|încearcă|lumea|viața|povestea|unei|unui)\b/gi;

function isLikelyEnglishText(text?: string): boolean {
  const clean = (text || '').trim();
  if (!clean) return false;
  const enHits = (clean.match(EN_WORDS_RE) || []).length;
  const roHits = (clean.match(RO_MARKERS_RE) || []).length;
  return enHits >= 3 && roHits === 0;
}

function needsEnrichment(m: Movie): boolean {
  if (!m.rating || m.rating <= 0) return true;
  if (!m.year || m.year >= 2026 || m.year < 1900) return true;
  if (!m.duration || m.duration <= 0) return true;
  if (!m.genres || m.genres.length === 0) return true;
  if (!m.posterUrl || m.posterUrl.includes('sitefilme.com')) return true;
  if (!m.tmdbId) return true;
  if (!m.description || isLikelyEnglishText(m.description)) return true;
  return false;
}

export function AdminTmdbEnricherModal({
  movies,
  onClose,
  onFinished,
  onNotify,
}: AdminTmdbEnricherModalProps) {
  const [onlyIncomplete, setOnlyIncomplete] = useState(true);
  const [running, setRunning] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [updatedCount, setUpdatedCount] = useState(0);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const stopRef = useRef(false);

  const candidates = useMemo(() => {
    return onlyIncomplete ? movies.filter(needsEnrichment) : movies;
  }, [movies, onlyIncomplete]);

  const runEnrichment = async () => {
    const user = auth.currentUser;
    if (!user || candidates.length === 0) return;

    stopRef.current = false;
    setRunning(true);
    setLogs([]);
    setDoneCount(0);
    setUpdatedCount(0);
    setTotalCount(candidates.length);

    let updated = 0;

    try {
      const token = await user.getIdToken();

      for (let i = 0; i < candidates.length; i++) {
        if (stopRef.current) break;
        const movie = candidates[i];

        try {
          const qs = movie.tmdbId
            ? `input=${encodeURIComponent(movie.tmdbId)}`
            : `query=${encodeURIComponent(movie.title)}&year=${encodeURIComponent(String(movie.year || ''))}`;

          let res: Response | null = null;
          for (let attempt = 0; attempt < 3; attempt++) {
            res = await fetch(`/api/tmdb?${qs}`, {
              headers: { Authorization: `Bearer ${token}` },
              cache: 'no-store',
            });
            if (res.status !== 429 || stopRef.current || attempt === 2) {
              break;
            }
            const raRaw = Number(res.headers.get('retry-after') || '3');
            const waitSec = Number.isFinite(raRaw) ? Math.min(10, Math.max(2, raRaw)) : 3;
            await new Promise((r) => setTimeout(r, waitSec * 1000));
          }
          if (!res) continue;

          if (!res.ok) {
            const errData = (await res.json().catch(() => null)) as { error?: string } | null;
            setLogs((prev) => [
              {
                slug: movie.slug,
                title: movie.title,
                status: 'skipped',
                detail: errData?.error || `Negăsit pe TMDB (HTTP ${res.status})`,
              },
              ...prev,
            ]);
          } else {
            const tmdb = (await res.json()) as TmdbPayload;
            const nextYear =
              tmdb.year >= 1888 && tmdb.year <= 2100 ? tmdb.year : movie.year || new Date().getFullYear();
            const nextGenres =
              Array.isArray(tmdb.genres) && tmdb.genres.length > 0
                ? tmdb.genres.slice(0, 10)
                : movie.genres.slice(0, 10);
            const nextPoster =
              tmdb.posterUrl && /^https?:\/\//i.test(tmdb.posterUrl)
                ? tmdb.posterUrl
                : movie.posterUrl;
            const nextSlug =
              movie.slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(movie.slug)
                ? movie.slug
                : generateSlug(movie.title);

            // Strictly valid Firestore fields matching firestore.rules
            const formData: MovieFormData = {
              title: (movie.title || tmdb.title).slice(0, 200),
              slug: nextSlug,
              year: String(nextYear),
              genres: nextGenres,
              duration: String(
                tmdb.duration > 0 ? Math.min(tmdb.duration, 1000) : Math.max(0, movie.duration || 0)
              ),
              description: (!movie.description ||
                movie.description.length <= 30 ||
                isLikelyEnglishText(movie.description)
                ? tmdb.description || movie.description || ''
                : movie.description
              ).slice(0, 5000),
              cast: (tmdb.cast || movie.cast || '').slice(0, 1000),
              posterUrl: nextPoster.slice(0, 1000),
              trailerUrl: (movie.trailerUrl || tmdb.trailerUrl || '').slice(0, 1000),
              watchUrl: (movie.watchUrl || '').slice(0, 1000),
              rating: String(tmdb.rating > 0 ? tmdb.rating : movie.rating || 0),
              status: movie.status,
              tmdbId: /^\d+$/.test(String(tmdb.tmdbId || '')) ? String(tmdb.tmdbId) : movie.tmdbId || '',
            };

            await updateMovie(movie.id, formData);

            // Save 16:9 backdropUrl in server extras store + invalidate cache
            if (tmdb.backdropUrl) {
              await fetch('/api/admin/movie-extras', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  slug: nextSlug,
                  backdropUrl: tmdb.backdropUrl,
                }),
              }).catch(() => undefined);
            }

            updated += 1;
            setUpdatedCount(updated);
            setLogs((prev) => [
              {
                slug: movie.slug,
                title: movie.title,
                status: 'updated',
                detail: `TMDB #${tmdb.tmdbId} · ${nextYear} · ★ ${tmdb.rating || 0}${tmdb.backdropUrl ? ' · Backdrop OK' : ''}`,
              },
              ...prev,
            ]);
          }
        } catch (err) {
          setLogs((prev) => [
            {
              slug: movie.slug,
              title: movie.title,
              status: 'error',
              detail: err instanceof Error ? err.message : 'Eroare la actualizare',
            },
            ...prev,
          ]);
        }

        setDoneCount(i + 1);
        await new Promise((r) => setTimeout(r, 350));
      }

      // Invalidate public catalog cache at the end
      await fetch('/api/admin/movie-extras', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ invalidateOnly: true }),
      }).catch(() => undefined);

      await onFinished();
      onNotify(
        'success',
        stopRef.current
          ? `Proces oprit. ${updated} filme actualizate din TMDB.`
          : `Gata! ${updated} filme au fost actualizate cu date reale din TMDB.`
      );
    } finally {
      setRunning(false);
    }
  };

  const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#111318] border border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <h2 className="font-display text-base font-bold text-zinc-100">
              Auto-completare date din TMDB
            </h2>
          </div>
          <button
            type="button"
            disabled={running}
            onClick={onClose}
            aria-label="Închide"
            className="p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
            Actualizează automat pentru filmele din catalog: <strong className="text-zinc-200">anul real</strong>,{' '}
            <strong className="text-zinc-200">nota IMDb</strong>, <strong className="text-zinc-200">durata</strong>,{' '}
            <strong className="text-zinc-200">genurile</strong>, <strong className="text-zinc-200">posterul HD (image.tmdb.org)</strong>{' '}
            și <strong className="text-zinc-200">imaginea backdrop 16:9</strong> pentru Hero și player.
            Linkurile de vizionare și descrierile existente rămân neatinse.
          </p>

          <label className="flex items-center gap-2.5 text-xs sm:text-sm text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              disabled={running}
              checked={onlyIncomplete}
              onChange={(e) => setOnlyIncomplete(e.target.checked)}
              className="accent-amber-500 w-4 h-4"
            />
            <span>
              Doar filmele incomplete / cu descriere în engleză / postere externe ({movies.filter(needsEnrichment).length} din {movies.length})
            </span>
          </label>

          {totalCount > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-400 font-mono">
                <span>
                  Progres: {doneCount} / {totalCount} ({progressPct}%)
                </span>
                <span className="text-emerald-400">Actualizate: {updatedCount}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {logs.length > 0 && (
            <div className="max-h-60 overflow-y-auto rounded-xl bg-[#0A0B0E] border border-white/[0.08] divide-y divide-white/[0.05]">
              {logs.map((entry, idx) => (
                <div key={`${entry.slug}-${idx}`} className="px-3.5 py-2 flex items-start gap-2.5 text-xs">
                  {entry.status === 'updated' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-zinc-200 truncate">{entry.title}</p>
                    <p className="text-zinc-500">{entry.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-white/[0.08] flex items-center justify-between gap-3">
          <span className="text-xs text-zinc-500">
            {candidates.length} {candidates.length === 1 ? 'film selectat' : 'filme selectate'}
          </span>

          <div className="flex items-center gap-2.5">
            {running ? (
              <button
                type="button"
                onClick={() => {
                  stopRef.current = true;
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Oprește
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium cursor-pointer"
                >
                  Închide
                </button>
                <button
                  type="button"
                  disabled={candidates.length === 0}
                  onClick={runEnrichment}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Pornește ({candidates.length})
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
