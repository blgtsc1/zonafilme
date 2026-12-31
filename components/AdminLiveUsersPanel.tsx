'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Monitor,
  Play,
  RefreshCw,
  Search,
  Smartphone,
  Tablet,
  Tv,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import type { ActiveLiveUserRow, AdminLiveUsersSnapshot } from '@/lib/liveStatsStore';

type LiveFilter = 'all' | 'registered' | 'guests' | 'watching';

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const remSec = s % 60;
  if (mins < 60) return `${mins}m ${String(remSec).padStart(2, '0')}s`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return `${hrs}h ${String(remMin).padStart(2, '0')}m`;
}

function formatClockRo(tsMs: number): string {
  if (!tsMs) return '—';
  try {
    return new Intl.DateTimeFormat('ro-RO', {
      timeZone: 'Europe/Bucharest',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(tsMs));
  } catch {
    return '';
  }
}

function formatRelativeAgo(lastSeenAt: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - lastSeenAt) / 1000));
  if (diffSec <= 2) return 'chiar acum';
  if (diffSec < 60) return `acum ${diffSec}s`;
  return `acum ${Math.floor(diffSec / 60)}m`;
}

function DeviceIcon({ device }: { device: string }) {
  const d = device.toLowerCase();
  if (d.includes('iphone') || d.includes('android')) {
    return <Smartphone className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
  }
  if (d.includes('ipad')) {
    return <Tablet className="w-3.5 h-3.5 text-violet-400 shrink-0" />;
  }
  if (d.includes('tv') || d.includes('playstation')) {
    return <Tv className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
  }
  return <Monitor className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
}

export function AdminLiveUsersPanel({
  user,
  onNotify,
  onCountChange,
}: {
  user: User;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onCountChange?: (count: number) => void;
}) {
  const [snapshot, setSnapshot] = useState<AdminLiveUsersSnapshot | null>(null);
  const [fetchedAtMs, setFetchedAtMs] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<LiveFilter>('all');
  const [copiedIp, setCopiedIp] = useState<string>('');

  const loadLiveUsers = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/admin/live-users', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => null)) as
          | (AdminLiveUsersSnapshot & { error?: string })
          | null;
        if (!res.ok || !data || !Array.isArray(data.users)) {
          if (manual) {
            onNotify('error', data?.error || 'Nu s-a putut încărca lista utilizatorilor activi.');
          }
          return;
        }
        const now = Date.now();
        setSnapshot(data);
        setFetchedAtMs(now);
        setNowMs(now);
        onCountChange?.(data.onlineCount);
      } catch {
        if (manual) {
          onNotify('error', 'Eroare de rețea la încărcarea utilizatorilor activi.');
        }
      } finally {
        setLoading(false);
        if (manual) setRefreshing(false);
      }
    },
    [onCountChange, onNotify, user]
  );

  // Initial fetch & 5-second live polling
  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void loadLiveUsers(false);
    }, 0);
    if (!autoRefresh) {
      return () => window.clearTimeout(initTimer);
    }
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadLiveUsers(false);
      }
    }, 5_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(poll);
    };
  }, [autoRefresh, loadLiveUsers]);

  // 1-second ticking clock so session durations advance smoothly live
  useEffect(() => {
    const tick = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1_000);
    return () => window.clearInterval(tick);
  }, []);

  const handleCopyIp = async (ip: string) => {
    try {
      await navigator.clipboard.writeText(ip);
      setCopiedIp(ip);
      window.setTimeout(() => setCopiedIp(''), 1800);
    } catch {
      onNotify('error', 'Nu s-a putut copia adresa IP.');
    }
  };

  const elapsedSinceFetchSec = Math.max(0, Math.floor((nowMs - fetchedAtMs) / 1000));

  const filteredUsers = useMemo(() => {
    const all = snapshot?.users || [];
    const q = search.trim().toLowerCase();
    return all.filter((row: ActiveLiveUserRow) => {
      if (filter === 'registered' && !row.isRegistered) return false;
      if (filter === 'guests' && row.isRegistered) return false;
      if (filter === 'watching' && !row.watchingSlug) return false;
      if (!q) return true;
      return (
        row.ip.toLowerCase().includes(q) ||
        (row.userName || '').toLowerCase().includes(q) ||
        (row.userEmail || '').toLowerCase().includes(q) ||
        (row.watchingTitle || '').toLowerCase().includes(q) ||
        row.path.toLowerCase().includes(q) ||
        row.device.toLowerCase().includes(q)
      );
    });
  }, [filter, search, snapshot]);

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-zinc-100 flex items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
            </span>
            Utilizatori activi acum
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Monitorizare în timp real cu IP, nume/cont (dacă sunt autentificați), timp petrecut pe
            site și filmul/pagina vizitată.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              autoRefresh
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-[#171A21] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {autoRefresh ? 'Live 5s: ON' : 'Live 5s: OFF'}
          </button>
          <button
            type="button"
            onClick={() => void loadLiveUsers(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] text-xs font-semibold text-zinc-200 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Reîncarcă
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-4 space-y-1">
          <p className="text-[11px] font-medium text-zinc-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-emerald-400" />
            Online acum
          </p>
          <p className="font-mono text-2xl font-extrabold text-emerald-400 tabular-nums">
            {snapshot?.onlineCount ?? 0}
          </p>
        </div>

        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-4 space-y-1">
          <p className="text-[11px] font-medium text-zinc-400 flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-amber-400" />
            Cu cont (înregistrați)
          </p>
          <p className="font-mono text-2xl font-extrabold text-amber-300 tabular-nums">
            {snapshot?.registeredCount ?? 0}
          </p>
        </div>

        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-4 space-y-1">
          <p className="text-[11px] font-medium text-zinc-400 flex items-center gap-1.5">
            <UserX className="w-3.5 h-3.5 text-zinc-400" />
            Vizitatori (fără cont)
          </p>
          <p className="font-mono text-2xl font-extrabold text-zinc-200 tabular-nums">
            {snapshot?.guestCount ?? 0}
          </p>
        </div>

        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-4 space-y-1">
          <p className="text-[11px] font-medium text-zinc-400 flex items-center gap-1.5">
            <Play className="w-3.5 h-3.5 text-rose-400 fill-current" />
            Vizionează acum
          </p>
          <p className="font-mono text-2xl font-extrabold text-rose-400 tabular-nums">
            {snapshot?.watchingCount ?? 0}
          </p>
        </div>
      </div>

      {/* Filters & search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', 'Toți'],
              ['registered', 'Cu cont'],
              ['guests', 'Fără cont'],
              ['watching', 'Vizionează acum'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                filter === id
                  ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                  : 'bg-[#111318] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Caută după IP, nume, email, film..."
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/60"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#111318] border border-white/[0.08] rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2.5 text-sm text-zinc-400">
            <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
            Se încarcă utilizatorii activi...
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="py-14 px-4 text-center space-y-1.5">
            <Users className="w-8 h-8 text-zinc-600 mx-auto" />
            <p className="text-sm font-semibold text-zinc-200">
              Niciun utilizator activ care să corespundă filtrului
            </p>
            <p className="text-xs text-zinc-500">
              Lista se actualizează automat la fiecare 5 secunde.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-zinc-400 bg-white/[0.02]">
                  <th className="px-4 py-3">Utilizator</th>
                  <th className="px-4 py-3">IP</th>
                  <th className="px-4 py-3">Timp pe site</th>
                  <th className="px-4 py-3">Pagină / Film</th>
                  <th className="px-4 py-3">Dispozitiv</th>
                  <th className="px-4 py-3 text-right">Ultimul ping</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-xs">
                {filteredUsers.map((row) => {
                  const displayName = row.isRegistered
                    ? row.userName || row.userEmail?.split('@')[0] || 'Membru'
                    : 'Vizitator';
                  const initials = displayName.slice(0, 2).toUpperCase();
                  const liveDurationSec = row.durationSec + elapsedSinceFetchSec;
                  const liveWatchSec =
                    row.watchingSlug && row.watchingDurationSec > 0
                      ? row.watchingDurationSec + elapsedSinceFetchSec
                      : 0;
                  const watchHref = row.watchingSlug
                    ? row.watchingSlug.startsWith('seriale/')
                      ? `/${row.watchingSlug}`
                      : `/film/${row.watchingSlug}`
                    : null;

                  return (
                    <tr key={row.sessionId} className="hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5 min-w-[180px]">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0 border ${
                              row.isRegistered
                                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                                : 'bg-zinc-800 border-white/10 text-zinc-400'
                            }`}
                          >
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-zinc-100 truncate max-w-[160px]">
                                {displayName}
                              </span>
                              {row.isRegistered ? (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[9px] font-extrabold uppercase shrink-0">
                                  CONT
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-white/[0.05] text-zinc-400 text-[9px] font-semibold shrink-0">
                                  neînregistrat
                                </span>
                              )}
                            </div>
                            {row.isRegistered && row.userEmail && (
                              <p className="text-[11px] text-zinc-500 truncate max-w-[200px]">
                                {row.userEmail}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleCopyIp(row.ip)}
                          title="Copiază IP"
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] font-mono text-[11px] text-zinc-200 cursor-pointer transition-colors"
                        >
                          <span>{row.ip}</span>
                          {copiedIp === row.ip ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3 text-zinc-500" />
                          )}
                        </button>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-mono font-bold text-zinc-100 tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>{formatDuration(liveDurationSec)}</span>
                        </div>
                        <p className="text-[10px] text-zinc-500 font-mono mt-0.5">
                          intrat {formatClockRo(row.startedAt)}
                        </p>
                      </td>

                      <td className="px-4 py-3">
                        <div className="space-y-1 min-w-[180px] max-w-[280px]">
                          {row.watchingTitle && watchHref ? (
                            <a
                              href={watchHref}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/35 text-rose-300 hover:bg-rose-500/25 text-[11px] font-semibold max-w-full"
                            >
                              <Play className="w-3 h-3 fill-current shrink-0" />
                              <span className="truncate">{row.watchingTitle}</span>
                              {liveWatchSec > 0 && (
                                <span className="font-mono text-[10px] text-rose-200/80 shrink-0">
                                  ({formatDuration(liveWatchSec)})
                                </span>
                              )}
                            </a>
                          ) : null}
                          <a
                            href={row.path}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 font-mono truncate"
                          >
                            <span className="truncate">{row.path}</span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-60" />
                          </a>
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-zinc-300">
                          <DeviceIcon device={row.device} />
                          <span>{row.device}</span>
                        </span>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap text-right font-mono text-[11px] text-zinc-400">
                        {formatRelativeAgo(row.lastSeenAt, nowMs)}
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
