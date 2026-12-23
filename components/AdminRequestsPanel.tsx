'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  Save,
  ThumbsUp,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { MovieRequestStatus, PublicMovieRequest } from '@/lib/communityTypes';
import { auth } from '@/lib/firebase';
import type { Movie } from '@/lib/movieTypes';
import { formatDateRo } from '@/lib/userLibrary';

interface AdminRequestsPanelProps {
  movies: Movie[];
  onNotify: (type: 'success' | 'error', text: string) => void;
  onPendingCountChange?: (pending: number) => void;
}

interface DraftEdit {
  status: MovieRequestStatus;
  movieSlug: string;
  adminNote: string;
}

export function AdminRequestsPanel({
  movies,
  onNotify,
  onPendingCountChange,
}: AdminRequestsPanelProps) {
  const [requests, setRequests] = useState<PublicMovieRequest[]>([]);
  const [counts, setCounts] = useState({ all: 0, pending: 0, added: 0, rejected: 0 });
  const [filter, setFilter] = useState<'all' | MovieRequestStatus>('all');
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, DraftEdit>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const publishedMovies = useMemo(
    () =>
      movies
        .filter((m) => m.status === 'publicat')
        .sort((a, b) => a.title.localeCompare(b.title, 'ro')),
    [movies]
  );

  const fetchList = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/requests', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) {
        onNotify('error', 'Nu s-au putut încărca cererile de filme.');
        return;
      }
      const data = (await res.json()) as {
        requests?: PublicMovieRequest[];
        counts?: { all: number; pending: number; added: number; rejected: number };
      };
      const list = Array.isArray(data.requests) ? data.requests : [];
      setRequests(list);
      const nextCounts = data.counts || { all: list.length, pending: 0, added: 0, rejected: 0 };
      setCounts(nextCounts);
      onPendingCountChange?.(nextCounts.pending);

      const initialDrafts: Record<string, DraftEdit> = {};
      for (const req of list) {
        initialDrafts[req.id] = {
          status: req.status,
          movieSlug: req.movieSlug || '',
          adminNote: req.adminNote || '',
        };
      }
      setDrafts(initialDrafts);
    } catch {
      onNotify('error', 'Eroare de conexiune la încărcarea cererilor.');
    } finally {
      setLoading(false);
    }
  }, [onNotify, onPendingCountChange]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void fetchList();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [fetchList]);

  const handleSave = async (id: string) => {
    const user = auth.currentUser;
    const draft = drafts[id];
    if (!user || !draft) return;
    setBusyId(id);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'update_status',
          id,
          status: draft.status,
          movieSlug: draft.movieSlug,
          adminNote: draft.adminNote,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        onNotify('error', data.error || 'Nu s-a putut actualiza cererea.');
        return;
      }
      onNotify('success', data.message || 'Cererea a fost actualizată.');
      await fetchList();
    } catch {
      onNotify('error', 'Eroare la salvarea cererii.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    const user = auth.currentUser;
    if (!user) return;
    setBusyId(id);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'delete', id }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        onNotify('error', data.error || 'Nu s-a putut șterge cererea.');
        return;
      }
      onNotify('success', data.message || 'Cererea a fost ștearsă.');
      await fetchList();
    } catch {
      onNotify('error', 'Eroare la ștergerea cererii.');
    } finally {
      setBusyId(null);
    }
  };

  const visible = useMemo(() => {
    if (filter === 'all') return requests;
    return requests.filter((r) => r.status === filter);
  }, [filter, requests]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-zinc-100">Cereri de filme</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Vizitatorii pot solicita filme pe <code className="text-amber-400">/cere-film</code>.
            Aici poți marca cererile ca adăugate și lega direct pagina filmului.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void fetchList();
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] text-xs font-medium text-zinc-200 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Reîmprospătează
        </button>
      </div>

      {/* Status filter pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: 'all', label: `Toate (${counts.all})` },
            { key: 'pending', label: `În așteptare (${counts.pending})` },
            { key: 'added', label: `Adăugate (${counts.added})` },
            { key: 'rejected', label: `Indisponibile (${counts.rejected})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              filter === tab.key
                ? 'bg-amber-500 text-zinc-950 border-amber-400'
                : 'bg-[#111318] text-zinc-300 border-white/[0.08] hover:border-white/[0.18]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] py-14 flex items-center justify-center gap-2 text-sm text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
          Se încarcă cererile...
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] py-14 text-center space-y-2">
          <MessageSquarePlus className="w-7 h-7 text-zinc-600 mx-auto" />
          <p className="text-sm font-medium text-zinc-300">
            Nu există cereri în această categorie.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((req) => {
            const draft = drafts[req.id] || {
              status: req.status,
              movieSlug: req.movieSlug,
              adminNote: req.adminNote,
            };

            return (
              <div
                key={req.id}
                className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-zinc-100">
                        {req.title}
                        {req.year ? (
                          <span className="ml-1.5 text-xs font-mono text-zinc-400">
                            ({req.year})
                          </span>
                        ) : null}
                      </h3>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 text-xs font-mono font-bold">
                        <ThumbsUp className="w-3 h-3" /> {req.votes}
                      </span>
                      {req.status === 'pending' ? (
                        <span className="inline-flex items-center gap-1 text-xs text-amber-400">
                          <Clock className="w-3.5 h-3.5" /> În așteptare
                        </span>
                      ) : req.status === 'added' ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Adăugat
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
                          <XCircle className="w-3.5 h-3.5" /> Indisponibil
                        </span>
                      )}
                    </div>

                    {req.imdbOrDetails && (
                      <p className="text-xs text-zinc-300 break-words">{req.imdbOrDetails}</p>
                    )}

                    <p className="text-xs text-zinc-500">
                      Cerut de <strong className="text-zinc-300">{req.requesterName}</strong> ·{' '}
                      {formatDateRo(req.createdAt)}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleDelete(req.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs font-medium text-rose-300 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Șterge
                  </button>
                </div>

                {/* Admin Status & Movie Link Editor */}
                <div className="grid grid-cols-1 md:grid-cols-[160px_1fr_1fr_auto] gap-2.5 items-end pt-2 border-t border-white/[0.06]">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-zinc-500">Status</span>
                    <select
                      value={draft.status}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [req.id]: {
                            ...draft,
                            status: e.target.value as MovieRequestStatus,
                          },
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-xs text-zinc-100"
                    >
                      <option value="pending">În așteptare</option>
                      <option value="added">Adăugat</option>
                      <option value="rejected">Indisponibil</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-zinc-500">
                      Leagă de un film din catalog (opțional)
                    </span>
                    <select
                      value={draft.movieSlug}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [req.id]: { ...draft, movieSlug: e.target.value },
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-xs text-zinc-100"
                    >
                      <option value="">Fără link direct</option>
                      {publishedMovies.map((m) => (
                        <option key={m.id} value={m.slug}>
                          {m.title} ({m.year})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-zinc-500">Notă vizibilă (opțional)</span>
                    <input
                      type="text"
                      value={draft.adminNote}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [req.id]: { ...draft, adminNote: e.target.value },
                        }))
                      }
                      placeholder="Ex: Adăugat în 1080p cu subtitrare RO"
                      maxLength={300}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-xs text-zinc-100 placeholder:text-zinc-500"
                    />
                  </label>

                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleSave(req.id)}
                    className="h-9 inline-flex items-center justify-center gap-1.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {busyId === req.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    Salvează
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
