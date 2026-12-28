'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Clock,
  Heart,
  History,
  Info,
  Loader2,
  PlayCircle,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';

interface AdminUserRow {
  uid: string;
  email: string;
  displayName: string;
  favoritesCount: number;
  historyCount: number;
  progressCount: number;
  updatedAt: number;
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
    void loadUsers();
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
      onNotify('success', data.message || 'Datele utilizatorului au fost șterse.');
    } catch {
      onNotify('error', 'Eroare de rețea.');
    } finally {
      setDeletingUid(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [users, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-zinc-100 flex items-center gap-2">
            <Users className="w-5 h-5 text-amber-400" />
            Utilizatori înregistrați
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 text-xs font-mono tabular-nums">
              {users.length}
            </span>
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Conturile conectate pe site cu Email/Parolă sau Google și bibliotecile lor sincronizate.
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
          Utilizatorii apar automat aici imediat ce se autentifică cel puțin o dată pe site cu
          Google sau Email/Parolă. Pentru dezactivarea sau ștergerea definitivă a contului de
          autentificare, folosește și <strong>Firebase Console → Authentication</strong>.
        </span>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Caută după nume, email sau UID..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#111318] border border-white/[0.08] text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/60"
        />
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
              : 'Încă nu s-a conectat niciun utilizator.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((u) => {
            const label = u.displayName || (u.email ? u.email.split('@')[0] : 'Utilizator');
            const initial = label.slice(0, 1).toUpperCase();
            return (
              <div
                key={u.uid}
                className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-400 font-extrabold text-sm flex items-center justify-center shrink-0">
                    {initial}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-zinc-100 truncate">{label}</p>
                      {u.email && (
                        <span className="text-xs text-zinc-400 truncate">{u.email}</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        <Heart className="w-3 h-3 text-rose-400" />
                        {u.favoritesCount} favorite
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <History className="w-3 h-3 text-sky-400" />
                        {u.historyCount} istoric
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <PlayCircle className="w-3 h-3 text-emerald-400" />
                        {u.progressCount} reluări
                      </span>
                      {u.updatedAt > 0 && (
                        <span className="inline-flex items-center gap-1 text-zinc-500">
                          <Clock className="w-3 h-3" />
                          {new Date(u.updatedAt).toLocaleString('ro-RO')}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] font-mono text-zinc-600 truncate">UID: {u.uid}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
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
            );
          })}
        </div>
      )}
    </div>
  );
}
