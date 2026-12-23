'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import type { AdminComment } from '@/lib/communityTypes';
import { auth } from '@/lib/firebase';
import { formatDateRo } from '@/lib/userLibrary';

interface AdminCommentsPanelProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function AdminCommentsPanel({ onNotify }: AdminCommentsPanelProps) {
  const [comments, setComments] = useState<AdminComment[]>([]);
  const [stats, setStats] = useState({ total: 0, hiddenCount: 0, todayCount: 0 });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const fetchList = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/comments', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) {
        onNotify('error', 'Nu s-au putut încărca comentariile.');
        return;
      }
      const data = (await res.json()) as {
        comments?: AdminComment[];
        total?: number;
        hiddenCount?: number;
        todayCount?: number;
      };
      setComments(Array.isArray(data.comments) ? data.comments : []);
      setStats({
        total: data.total || 0,
        hiddenCount: data.hiddenCount || 0,
        todayCount: data.todayCount || 0,
      });
    } catch {
      onNotify('error', 'Eroare de conexiune la încărcarea comentariilor.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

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

  const mutateComment = async (id: string, action: 'delete' | 'toggle_hide') => {
    const user = auth.currentUser;
    if (!user) return;
    setBusyId(id);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/comments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action, id }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        onNotify('error', data.error || 'Acțiunea nu a reușit.');
        return;
      }
      onNotify('success', data.message || 'Comentariu actualizat.');
      await fetchList();
    } catch {
      onNotify('error', 'Eroare la moderarea comentariului.');
    } finally {
      setBusyId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return comments;
    return comments.filter(
      (c) =>
        c.author.toLowerCase().includes(q) ||
        c.movieTitle.toLowerCase().includes(q) ||
        c.content.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [comments, query]);

  return (
    <div className="space-y-6">
      {/* Header & Summary KPIs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-zinc-100">
            Moderare comentarii
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Gestionează comentariile lăsate de vizitatori pe paginile filmelor.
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

      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4">
          <p className="text-xs text-zinc-500">Total comentarii</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-zinc-100 mt-1">
            {stats.total}
          </p>
        </div>
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4">
          <p className="text-xs text-zinc-500">Ultimele 24h</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-400 mt-1">
            {stats.todayCount}
          </p>
        </div>
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4">
          <p className="text-xs text-zinc-500">Ascunse</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-zinc-300 mt-1">
            {stats.hiddenCount}
          </p>
        </div>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Caută după autor, film, email sau text..."
          className="w-full h-10 pl-10 pr-3.5 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/60"
        />
      </div>

      {/* List */}
      {loading ? (
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] py-14 flex items-center justify-center gap-2 text-sm text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
          Se încarcă comentariile...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] py-14 text-center space-y-2">
          <MessageCircle className="w-7 h-7 text-zinc-600 mx-auto" />
          <p className="text-sm font-medium text-zinc-300">Nu există comentarii de afișat.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((comment) => (
            <div
              key={comment.id}
              className={`rounded-xl border p-4 space-y-3 ${
                comment.hidden
                  ? 'bg-[#111318]/60 border-amber-500/25 opacity-75'
                  : 'bg-[#111318] border-white/[0.08]'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base" aria-hidden="true">
                      {comment.avatarEmoji}
                    </span>
                    <span className="text-sm font-bold text-zinc-100">{comment.author}</span>
                    {comment.email && (
                      <span className="text-xs text-zinc-400 font-mono">({comment.email})</span>
                    )}
                    {comment.parentId && (
                      <span className="px-2 py-0.5 rounded bg-white/[0.06] text-[10px] font-medium text-zinc-400">
                        Răspuns
                      </span>
                    )}
                    {comment.hidden && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 text-[10px] font-bold text-amber-400">
                        Ascuns
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    <Link
                      href={`/film/${encodeURIComponent(comment.movieSlug)}#comentarii`}
                      target="_blank"
                      className="inline-flex items-center gap-1 text-amber-400 hover:underline font-medium"
                    >
                      {comment.movieTitle}
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                    <span>·</span>
                    <span>{formatDateRo(comment.createdAt)}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <ThumbsUp className="w-3 h-3" /> {comment.likes}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ThumbsDown className="w-3 h-3" /> {comment.dislikes}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === comment.id}
                    onClick={() => void mutateComment(comment.id, 'toggle_hide')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] text-xs font-medium text-zinc-200 cursor-pointer disabled:opacity-50"
                  >
                    {comment.hidden ? (
                      <>
                        <Eye className="w-3.5 h-3.5 text-emerald-400" />
                        Afișează
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                        Ascunde
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={busyId === comment.id}
                    onClick={() => void mutateComment(comment.id, 'delete')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs font-medium text-rose-300 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Șterge
                  </button>
                </div>
              </div>

              <p className="text-sm text-zinc-200 whitespace-pre-line break-words bg-[#0D0F14] rounded-lg p-3 border border-white/[0.05]">
                {comment.content}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
