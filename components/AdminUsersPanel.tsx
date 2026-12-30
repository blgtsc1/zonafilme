'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Film,
  Heart,
  History,
  Info,
  Loader2,
  PlayCircle,
  RefreshCw,
  Search,
  Trash2,
  Tv,
  Users,
} from 'lucide-react';

interface UserMediaHistoryItem {
  slug: string;
  title: string;
  posterUrl: string;
  href: string;
  mediaKind: 'movie' | 'series';
  viewedAt: number;
}

interface UserMediaProgressItem {
  slug: string;
  title: string;
  posterUrl: string;
  href: string;
  mediaKind: 'movie' | 'series';
  currentTime: number;
  duration: number;
  updatedAt: number;
}

interface UserMediaFavoriteItem {
  slug: string;
  title: string;
  posterUrl: string;
  href: string;
  mediaKind: 'movie' | 'series';
}

interface AdminUserRow {
  uid: string;
  email: string;
  displayName: string;
  favoritesCount: number;
  historyCount: number;
  progressCount: number;
  updatedAt: number;
  historyItems?: UserMediaHistoryItem[];
  progressItems?: UserMediaProgressItem[];
  favoriteItems?: UserMediaFavoriteItem[];
}

type DetailTab = 'history' | 'progress' | 'favorites';
type FilterMode = 'all' | 'with_history' | 'with_progress';

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function AdminUsersPanel({
  user,
  onNotify,
  onCountChange,
}: {
  user: User;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onCountChange?: (count: number) => void;
}) {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [expandedUid, setExpandedUid] = useState<string | null>(null);
  const [activeTabByUid, setActiveTabByUid] = useState<Record<string, DetailTab>>({});
  const [confirmUid, setConfirmUid] = useState<string | null>(null);
  const [deletingUid, setDeletingUid] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        users?: AdminUserRow[];
        total?: number;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Nu s-a putut încărca lista de utilizatori.');
        return;
      }
      const list = Array.isArray(data.users) ? data.users : [];
      setUsers(list);
      onCountChange?.(list.length);
    } catch {
      onNotify('error', 'Eroare de rețea la încărcarea utilizatorilor.');
    } finally {
      setLoading(false);
    }
  }, [user, onNotify, onCountChange]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadUsers();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadUsers]);

  const handleDelete = async (uid: string) => {
    setDeletingUid(uid);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'delete', uid }),
      });
      const data = (await res.json()) as {
        users?: AdminUserRow[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Nu s-au putut șterge datele.');
        return;
      }
      const list = Array.isArray(data.users) ? data.users : [];
      setUsers(list);
      onCountChange?.(list.length);
      setConfirmUid(null);
      if (expandedUid === uid) setExpandedUid(null);
      onNotify('success', data.message || 'Datele utilizatorului au fost șterse.');
    } catch {
      onNotify('error', 'Eroare de rețea.');
    } finally {
      setDeletingUid(null);
    }
  };

  const openUserTab = (uid: string, tab: DetailTab) => {
    if (expandedUid === uid && (activeTabByUid[uid] || 'history') === tab) {
      setExpandedUid(null);
      return;
    }
    setActiveTabByUid((prev) => ({ ...prev, [uid]: tab }));
    setExpandedUid(uid);
  };

  const withHistoryCount = useMemo(
    () => users.filter((u) => (u.historyItems?.length || u.historyCount) > 0).length,
    [users]
  );
  const withProgressCount = useMemo(
    () => users.filter((u) => (u.progressItems?.length || u.progressCount) > 0).length,
    [users]
  );

  const filtered = useMemo(() => {
    let base = users;
    if (filterMode === 'with_history') {
      base = base.filter((u) => (u.historyItems?.length || u.historyCount) > 0);
    } else if (filterMode === 'with_progress') {
      base = base.filter((u) => (u.progressItems?.length || u.progressCount) > 0);
    }

    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((u) => {
      if (
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      ) {
        return true;
      }
      if ((u.historyItems || []).some((h) => h.title.toLowerCase().includes(q) || h.slug.includes(q))) {
        return true;
      }
      if ((u.progressItems || []).some((p) => p.title.toLowerCase().includes(q) || p.slug.includes(q))) {
        return true;
      }
      if ((u.favoriteItems || []).some((f) => f.title.toLowerCase().includes(q) || f.slug.includes(q))) {
        return true;
      }
      return false;
    });
  }, [filterMode, search, users]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-zinc-100 flex items-center gap-2">
            <Users className="w-5 h-5 text-amber-400" />
            Utilizatori înregistrați & Istoric vizionări
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 text-xs font-mono tabular-nums">
              {users.length}
            </span>
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Conturile conectate pe site și filmele/serialele urmărite, progresul și favoritele fiecăruia.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadUsers()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] text-zinc-200 text-xs font-semibold cursor-pointer disabled:opacity-60 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizează
        </button>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl bg-sky-500/10 border border-sky-500/25 px-4 py-3 text-xs text-sky-200 leading-relaxed">
        <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
        <span>
          Apasă pe <strong>Istoric</strong>, <strong>Reluări</strong> sau <strong>Favorite</strong> pe orice cont pentru a vedea lista completă cu filmele și episoadele vizionate, minutul rămas și ora exactă.
        </span>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Caută după nume, email, UID sau titlu vizionat..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#111318] border border-white/[0.08] text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/60"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer whitespace-nowrap ${
              filterMode === 'all'
                ? 'bg-amber-500 text-[#111318] border-amber-500'
                : 'bg-[#111318] border-white/[0.08] text-zinc-300 hover:border-white/20'
            }`}
          >
            Toți ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('with_history')}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer whitespace-nowrap ${
              filterMode === 'with_history'
                ? 'bg-sky-500 text-[#111318] border-sky-500'
                : 'bg-[#111318] border-white/[0.08] text-zinc-300 hover:border-white/20'
            }`}
          >
            Cu istoric ({withHistoryCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('with_progress')}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer whitespace-nowrap ${
              filterMode === 'with_progress'
                ? 'bg-emerald-500 text-[#111318] border-emerald-500'
                : 'bg-[#111318] border-white/[0.08] text-zinc-300 hover:border-white/20'
            }`}
          >
            În curs de vizionare ({withProgressCount})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
          Se încarcă utilizatorii...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#111318] px-6 py-12 text-center space-y-2">
          <Users className="w-8 h-8 text-zinc-500 mx-auto" />
          <p className="text-sm font-semibold text-zinc-200">
            {search.trim()
              ? `Niciun utilizator găsit pentru „${search.trim()}”.`
              : 'Niciun utilizator nu corespunde filtrului ales.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((u) => {
            const label = u.displayName || (u.email ? u.email.split('@')[0] : 'Utilizator');
            const initial = label.slice(0, 1).toUpperCase();
            const isExpanded = expandedUid === u.uid;
            const currentTab: DetailTab = activeTabByUid[u.uid] || 'history';
            const historyItems = u.historyItems || [];
            const progressItems = u.progressItems || [];
            const favoriteItems = u.favoriteItems || [];
            const lastWatched = historyItems[0];

            return (
              <div
                key={u.uid}
                className={`rounded-xl bg-[#111318] border transition-colors ${
                  isExpanded ? 'border-amber-500/40' : 'border-white/[0.08]'
                }`}
              >
                <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-400 font-extrabold text-sm flex items-center justify-center shrink-0">
                      {initial}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-zinc-100 truncate">{label}</p>
                        {u.email && (
                          <span className="text-xs text-zinc-400 truncate">{u.email}</span>
                        )}
                        {u.updatedAt > 0 && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
                            <Clock className="w-3 h-3" />
                            {new Date(u.updatedAt).toLocaleString('ro-RO')}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => openUserTab(u.uid, 'history')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                            isExpanded && currentTab === 'history'
                              ? 'bg-sky-500/20 border-sky-500/50 text-sky-300 font-semibold'
                              : 'bg-[#171A21] border-white/[0.08] text-zinc-300 hover:border-sky-500/40'
                          }`}
                        >
                          <History className="w-3 h-3 text-sky-400" />
                          {u.historyCount} istoric
                        </button>
                        <button
                          type="button"
                          onClick={() => openUserTab(u.uid, 'progress')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                            isExpanded && currentTab === 'progress'
                              ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300 font-semibold'
                              : 'bg-[#171A21] border-white/[0.08] text-zinc-300 hover:border-emerald-500/40'
                          }`}
                        >
                          <PlayCircle className="w-3 h-3 text-emerald-400" />
                          {u.progressCount} reluări
                        </button>
                        <button
                          type="button"
                          onClick={() => openUserTab(u.uid, 'favorites')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                            isExpanded && currentTab === 'favorites'
                              ? 'bg-rose-500/20 border-rose-500/50 text-rose-300 font-semibold'
                              : 'bg-[#171A21] border-white/[0.08] text-zinc-300 hover:border-rose-500/40'
                          }`}
                        >
                          <Heart className="w-3 h-3 text-rose-400" />
                          {u.favoritesCount} favorite
                        </button>
                      </div>

                      {lastWatched && !isExpanded && (
                        <p className="text-[11px] text-zinc-400 truncate">
                          Ultimul vizionat:{' '}
                          <a
                            href={lastWatched.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-zinc-200 font-medium hover:text-amber-300 hover:underline"
                          >
                            {lastWatched.title}
                          </a>{' '}
                          <span className="text-zinc-500">
                            ({new Date(lastWatched.viewedAt).toLocaleString('ro-RO')})
                          </span>
                        </p>
                      )}

                      <p className="text-[10px] font-mono text-zinc-600 truncate">UID: {u.uid}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        isExpanded
                          ? setExpandedUid(null)
                          : openUserTab(u.uid, currentTab)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.1] text-zinc-200 text-xs font-semibold cursor-pointer"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          Ascunde detalii
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          Vezi istoric ({historyItems.length})
                        </>
                      )}
                    </button>

                    {confirmUid === u.uid ? (
                      <>
                        <button
                          type="button"
                          disabled={deletingUid === u.uid}
                          onClick={() => void handleDelete(u.uid)}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {deletingUid === u.uid ? 'Se șterge...' : 'Confirmă ștergerea'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmUid(null)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-zinc-300 text-xs cursor-pointer"
                        >
                          Anulează
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmUid(u.uid)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#171A21] hover:bg-rose-600/20 border border-white/[0.08] text-rose-400 text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Șterge date
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-white/[0.08] bg-[#0D0F14] px-4 py-4 rounded-b-xl space-y-3">
                    <div className="flex items-center gap-2 border-b border-white/[0.06] pb-2.5">
                      <button
                        type="button"
                        onClick={() => setActiveTabByUid((prev) => ({ ...prev, [u.uid]: 'history' }))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          currentTab === 'history'
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Istoric ({historyItems.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTabByUid((prev) => ({ ...prev, [u.uid]: 'progress' }))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          currentTab === 'progress'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Progres / Reluări ({progressItems.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTabByUid((prev) => ({ ...prev, [u.uid]: 'favorites' }))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          currentTab === 'favorites'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Favorite ({favoriteItems.length})
                      </button>
                    </div>

                    {currentTab === 'history' && (
                      historyItems.length === 0 ? (
                        <p className="text-xs text-zinc-500 py-2">
                          Acest utilizator nu are încă filme sau seriale în istoric.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                          {historyItems.map((item, idx) => (
                            <a
                              key={`${item.slug}-${idx}`}
                              href={item.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-2.5 p-2 rounded-lg bg-[#141720] hover:bg-[#1A1E2A] border border-white/[0.06] transition-colors group"
                            >
                              <div className="w-8 h-12 rounded bg-[#0B0D12] overflow-hidden shrink-0 flex items-center justify-center border border-white/[0.06]">
                                {item.posterUrl ? (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={item.posterUrl}
                                    alt={item.title}
                                    width={32}
                                    height={48}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : item.mediaKind === 'series' ? (
                                  <Tv className="w-3.5 h-3.5 text-zinc-500" />
                                ) : (
                                  <Film className="w-3.5 h-3.5 text-zinc-500" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-zinc-100 group-hover:text-amber-300 truncate flex items-center gap-1">
                                  <span className="truncate">{item.title}</span>
                                  <ExternalLink className="w-2.5 h-2.5 opacity-60 shrink-0" />
                                </p>
                                <p className="text-[10px] text-zinc-500 mt-0.5">
                                  {new Date(item.viewedAt).toLocaleString('ro-RO')}
                                </p>
                              </div>
                            </a>
                          ))}
                        </div>
                      )
                    )}

                    {currentTab === 'progress' && (
                      progressItems.length === 0 ? (
                        <p className="text-xs text-zinc-500 py-2">
                          Acest utilizator nu are vizionări neterminate salvate pentru reluare.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                          {progressItems.map((item, idx) => {
                            const pct =
                              item.duration > 0
                                ? Math.min(99, Math.max(1, Math.round((item.currentTime / item.duration) * 100)))
                                : 0;
                            return (
                              <a
                                key={`${item.slug}-${idx}`}
                                href={item.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-2.5 p-2 rounded-lg bg-[#141720] hover:bg-[#1A1E2A] border border-white/[0.06] transition-colors group"
                              >
                                <div className="w-8 h-12 rounded bg-[#0B0D12] overflow-hidden shrink-0 flex items-center justify-center border border-white/[0.06]">
                                  {item.posterUrl ? (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img
                                      src={item.posterUrl}
                                      alt={item.title}
                                      width={32}
                                      height={48}
                                      loading="lazy"
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <PlayCircle className="w-3.5 h-3.5 text-emerald-400" />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1 space-y-1">
                                  <p className="text-xs font-semibold text-zinc-100 group-hover:text-emerald-300 truncate">
                                    {item.title}
                                  </p>
                                  <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
                                    <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                                  </div>
                                  <p className="text-[10px] font-mono text-zinc-400 flex items-center justify-between gap-2">
                                    <span>
                                      {formatSec(item.currentTime)} / {formatSec(item.duration)} ({pct}%)
                                    </span>
                                    <span className="text-zinc-500 font-sans">
                                      {new Date(item.updatedAt).toLocaleDateString('ro-RO')}
                                    </span>
                                  </p>
                                </div>
                              </a>
                            );
                          })}
                        </div>
                      )
                    )}

                    {currentTab === 'favorites' && (
                      favoriteItems.length === 0 ? (
                        <p className="text-xs text-zinc-500 py-2">
                          Acest utilizator nu are filme adăugate la Favorite.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                          {favoriteItems.map((item, idx) => (
                            <a
                              key={`${item.slug}-${idx}`}
                              href={item.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-2.5 p-2 rounded-lg bg-[#141720] hover:bg-[#1A1E2A] border border-white/[0.06] transition-colors group"
                            >
                              <div className="w-8 h-12 rounded bg-[#0B0D12] overflow-hidden shrink-0 flex items-center justify-center border border-white/[0.06]">
                                {item.posterUrl ? (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={item.posterUrl}
                                    alt={item.title}
                                    width={32}
                                    height={48}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Heart className="w-3.5 h-3.5 text-rose-400" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-zinc-100 group-hover:text-rose-300 truncate flex items-center gap-1">
                                  <span className="truncate">{item.title}</span>
                                  <ExternalLink className="w-2.5 h-2.5 opacity-60 shrink-0" />
                                </p>
                              </div>
                            </a>
                          ))}
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
