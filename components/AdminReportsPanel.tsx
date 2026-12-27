'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  ExternalLink,
  Flag,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { auth } from '@/lib/firebase';
import type { MovieReportItem, MovieReportReason } from '@/lib/reportsStore';

const REASON_LABELS: Record<MovieReportReason, string> = {
  broken_stream: 'Nu pornește filmul / eroare',
  subtitle_issue: 'Subtitrare lipsă / desincronizată',
  audio_quality: 'Sunet sau calitate slabă',
  wrong_movie: 'Alt film / detalii greșite',
  other: 'Altă problemă',
};

interface AdminReportsPanelProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
  onOpenCountChange?: (count: number) => void;
}

export function AdminReportsPanel({ onNotify, onOpenCountChange }: AdminReportsPanelProps) {
  const [items, setItems] = useState<MovieReportItem[]>([]);
  const [openCount, setOpenCount] = useState(0);
  const [resolvedCount, setResolvedCount] = useState(0);
  const [tab, setTab] = useState<'open' | 'resolved'>('open');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return;
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/reports', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Eroare');
      const data = (await res.json()) as {
        items?: MovieReportItem[];
        openCount?: number;
        resolvedCount?: number;
      };
      const nextItems = Array.isArray(data.items) ? data.items : [];
      const nextOpen = typeof data.openCount === 'number' ? data.openCount : 0;
      const nextResolved = typeof data.resolvedCount === 'number' ? data.resolvedCount : 0;
      setItems(nextItems);
      setOpenCount(nextOpen);
      setResolvedCount(nextResolved);
      onOpenCountChange?.(nextOpen);
    } catch {
      onNotify('error', 'Nu s-au putut încărca raportările.');
    } finally {
      setLoading(false);
    }
  }, [onNotify, onOpenCountChange]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const performAction = async (id: string, action: 'resolve' | 'reopen' | 'delete') => {
    const user = auth.currentUser;
    if (!user) return;
    setBusyId(id);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/reports', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id, action }),
      });
      if (!res.ok) throw new Error('Eroare');
      const data = (await res.json()) as {
        items?: MovieReportItem[];
        openCount?: number;
        resolvedCount?: number;
      };
      setItems(Array.isArray(data.items) ? data.items : []);
      const nextOpen = typeof data.openCount === 'number' ? data.openCount : 0;
      setOpenCount(nextOpen);
      setResolvedCount(typeof data.resolvedCount === 'number' ? data.resolvedCount : 0);
      onOpenCountChange?.(nextOpen);
      onNotify(
        'success',
        action === 'resolve'
          ? 'Raportare marcată ca rezolvată.'
          : action === 'reopen'
            ? 'Raportare redeschisă.'
            : 'Raportare ștearsă.'
      );
    } catch {
      onNotify('error', 'Nu s-a putut actualiza raportarea.');
    } finally {
      setBusyId(null);
    }
  };

  const visible = items.filter((item) => item.status === tab);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-[#111318] border border-white/[0.08] rounded-lg">
          <button
            type="button"
            onClick={() => setTab('open')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              tab === 'open' ? 'bg-[#20242E] text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Deschise ({openCount})
          </button>
          <button
            type="button"
            onClick={() => setTab('resolved')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              tab === 'resolved'
                ? 'bg-[#20242E] text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Rezolvate ({resolvedCount})
          </button>
        </div>

        <button
          type="button"
          onClick={loadReports}
          disabled={loading}
          className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 bg-[#111318] hover:bg-[#171A21] border border-white/[0.08] rounded-lg cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Reîncarcă
        </button>
      </div>

      <div className="bg-[#111318] border border-white/[0.08] rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-zinc-400">
            <Loader2 className="w-4 h-4 animate-spin text-rose-500" />
            Se încarcă raportările...
          </div>
        ) : visible.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <Flag className="w-7 h-7 text-zinc-600 mx-auto" />
            <p className="text-sm font-medium text-zinc-300">
              {tab === 'open'
                ? 'Nu există raportări deschise.'
                : 'Nu există încă raportări rezolvate.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {visible.map((rep) => {
              const isBusy = busyId === rep.id;
              return (
                <li key={rep.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/film/${encodeURIComponent(rep.slug)}`}
                        target="_blank"
                        className="inline-flex items-center gap-1.5 font-semibold text-sm text-zinc-100 hover:text-amber-400 transition-colors"
                      >
                        {rep.title}
                        <ExternalLink className="w-3.5 h-3.5 text-zinc-500" />
                      </Link>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/15 border border-rose-500/30 text-rose-300">
                        {REASON_LABELS[rep.reason] || rep.reason}
                      </span>
                    </div>

                    {rep.details && (
                      <p className="text-xs text-zinc-300 leading-relaxed">{rep.details}</p>
                    )}

                    <p className="text-[11px] text-zinc-500 font-mono">
                      {new Date(rep.createdAt).toLocaleString('ro-RO')}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {rep.status === 'open' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => performAction(rep.id, 'resolve')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Rezolvat
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => performAction(rep.id, 'reopen')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Redeschide
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => performAction(rep.id, 'delete')}
                      aria-label="Șterge raportarea"
                      className="p-2 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
