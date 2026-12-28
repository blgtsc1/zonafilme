'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  Eye,
  EyeOff,
  Loader2,
  Monitor,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Smartphone,
  Trash2,
  TrendingUp,
  UserCheck,
  UserMinus,
} from 'lucide-react';

interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'promo' | 'urgent';
  linkUrl: string;
  active: boolean;
  pushSentCount: number;
  createdAt: number;
}

interface PushAnalyticsSnapshot {
  activeSubscribers: number;
  acceptedToday: number;
  acceptedLast7Days: number;
  acceptanceRate: number | null;
  decisionAcceptRate: number | null;
  totals: {
    promptShown: number;
    accepted: number;
    denied: number;
    dismissed: number;
    unsubscribed: number;
    totalPushSent: number;
    totalPushFailed: number;
    expiredRemoved: number;
  };
  byDevice: Array<{ label: string; count: number }>;
  byBrowser: Array<{ label: string; count: number }>;
  dailySeries: Array<{
    date: string;
    label: string;
    promptShown: number;
    accepted: number;
    denied: number;
    dismissed: number;
    sent: number;
  }>;
  recentSubscribers: Array<{
    id: string;
    provider: string;
    deviceType: 'Mobil' | 'Desktop' | 'Necunoscut';
    browser: string;
    os: string;
    source: 'prompt' | 'footer' | 'account' | 'unknown';
    createdAt: number;
  }>;
}

function formatDateTimeRo(ts: number): string {
  if (!ts) return '—';
  try {
    return new Intl.DateTimeFormat('ro-RO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '—';
  }
}

function sourceLabel(src: string): string {
  if (src === 'prompt') return 'Prompt';
  if (src === 'footer') return 'Footer';
  if (src === 'account') return 'Cont';
  return 'Site';
}

export function AdminAnnouncementsPanel({
  user,
  onNotify,
  autoPushOnNewMovie = true,
  onToggleAutoPush,
  configSaving = false,
  onSubscriberCountChange,
}: {
  user: User;
  onNotify: (type: 'success' | 'error', text: string) => void;
  autoPushOnNewMovie?: boolean;
  onToggleAutoPush?: () => void;
  configSaving?: boolean;
  onSubscriberCountChange?: (count: number) => void;
}) {
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [subscriberCount, setSubscriberCount] = useState(0);
  const [pushStats, setPushStats] = useState<PushAnalyticsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pushingId, setPushingId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [type, setType] = useState<'info' | 'promo' | 'urgent'>('info');
  const [linkUrl, setLinkUrl] = useState('');
  const [sendPushNow, setSendPushNow] = useState(false);

  const authHeaders = useCallback(async () => {
    const token = await user.getIdToken();
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  }, [user]);

  const applyResponse = useCallback(
    (data: {
      announcements?: AnnouncementItem[];
      subscriberCount?: number;
      pushStats?: PushAnalyticsSnapshot;
    }) => {
      if (data.announcements) setItems(data.announcements);
      if (typeof data.subscriberCount === 'number') {
        setSubscriberCount(data.subscriberCount);
        onSubscriberCountChange?.(data.subscriberCount);
      }
      if (data.pushStats) setPushStats(data.pushStats);
    },
    [onSubscriberCountChange]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/announcements', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        announcements?: AnnouncementItem[];
        subscriberCount?: number;
        pushStats?: PushAnalyticsSnapshot;
      };
      if (res.ok) applyResponse(data);
    } finally {
      setLoading(false);
    }
  }, [applyResponse, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setMessage('');
    setType('info');
    setLinkUrl('');
    setSendPushNow(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/admin/announcements', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: editingId ? 'update' : 'create',
          ...(editingId ? { id: editingId } : { sendPush: sendPushNow }),
          title: title.trim(),
          message: message.trim(),
          type,
          linkUrl: linkUrl.trim(),
        }),
      });
      const data = (await res.json()) as {
        announcements?: AnnouncementItem[];
        subscriberCount?: number;
        pushStats?: PushAnalyticsSnapshot;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Eroare la salvarea anunțului.');
        return;
      }
      applyResponse(data);
      onNotify('success', data.message || 'Anunț salvat.');
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item: AnnouncementItem) => {
    const headers = await authHeaders();
    const res = await fetch('/api/admin/announcements', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'update', id: item.id, active: !item.active }),
    });
    const data = (await res.json()) as {
      announcements?: AnnouncementItem[];
      subscriberCount?: number;
      pushStats?: PushAnalyticsSnapshot;
    };
    if (res.ok) applyResponse(data);
  };

  const handleDelete = async (id: string) => {
    const headers = await authHeaders();
    const res = await fetch('/api/admin/announcements', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'delete', id }),
    });
    const data = (await res.json()) as {
      announcements?: AnnouncementItem[];
      subscriberCount?: number;
      pushStats?: PushAnalyticsSnapshot;
      message?: string;
    };
    if (res.ok) {
      applyResponse(data);
      onNotify('success', data.message || 'Anunț șters.');
    }
  };

  const handleSendPush = async (id: string) => {
    setPushingId(id);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/admin/announcements', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'sendPush', id }),
      });
      const data = (await res.json()) as {
        announcements?: AnnouncementItem[];
        subscriberCount?: number;
        pushStats?: PushAnalyticsSnapshot;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Eroare la trimiterea push.');
        return;
      }
      applyResponse(data);
      onNotify('success', data.message || 'Push trimis!');
    } finally {
      setPushingId(null);
    }
  };

  const mobileCount = pushStats?.byDevice.find((d) => d.label === 'Mobil')?.count || 0;
  const desktopCount = pushStats?.byDevice.find((d) => d.label === 'Desktop')?.count || 0;
  const maxDaily = Math.max(
    1,
    ...(pushStats?.dailySeries || []).map((d) => Math.max(d.promptShown, d.accepted, d.sent))
  );
  const maxBrowser = Math.max(1, ...(pushStats?.byBrowser || []).map((b) => b.count));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-zinc-100 flex items-center gap-2">
            <Bell className="w-5 h-5 text-amber-400" />
            Anunțuri & Notificări Push
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Vezi exact câți vizitatori au acceptat notificările, rata de conversie și trimite alerte noi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onToggleAutoPush && (
            <button
              type="button"
              disabled={configSaving}
              onClick={onToggleAutoPush}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60 ${
                autoPushOnNewMovie
                  ? 'bg-[#e50914]/15 border-[#e50914]/50 text-red-200'
                  : 'bg-[#111318] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${autoPushOnNewMovie ? 'bg-[#e50914]' : 'bg-zinc-600'}`}
              />
              Auto-Push la film nou: {autoPushOnNewMovie ? 'ON' : 'OFF'}
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#111318] hover:bg-[#171A21] border border-white/[0.08] text-xs font-semibold text-zinc-200 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizează
          </button>
          <div className="px-3.5 py-2 rounded-xl bg-[#111318] border border-white/[0.08] text-xs font-semibold text-zinc-200">
            Abonați Push: <span className="text-amber-400 font-mono">{subscriberCount}</span>
          </div>
        </div>
      </div>

      {/* Push Notifications Statistics Section */}
      {pushStats && (
        <section aria-label="Statistici Notificări Push" className="space-y-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#e50914]" />
            <h3 className="font-display text-sm font-bold text-zinc-100 uppercase tracking-wider">
              Statistici Notificări Push
            </h3>
          </div>

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Abonați activi</span>
                <UserCheck className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-2xl font-extrabold font-mono text-zinc-100 tabular-nums">
                {pushStats.activeSubscribers}
              </p>
              <p className="text-[11px] text-zinc-400">
                <span className="text-emerald-400 font-semibold">+{pushStats.acceptedToday} azi</span>
                {' · '}+{pushStats.acceptedLast7Days} ultimele 7 zile
              </p>
            </div>

            <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Rată acceptare</span>
                <TrendingUp className="w-4 h-4 text-amber-400" />
              </div>
              <p className="text-2xl font-extrabold font-mono text-zinc-100 tabular-nums">
                {pushStats.acceptanceRate !== null ? `${pushStats.acceptanceRate}%` : '—'}
              </p>
              <p className="text-[11px] text-zinc-400">
                Prompt: {pushStats.totals.promptShown} · Refuz: {pushStats.totals.denied} · Amânat:{' '}
                {pushStats.totals.dismissed}
              </p>
            </div>

            <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Notificări trimise</span>
                <Send className="w-4 h-4 text-sky-400" />
              </div>
              <p className="text-2xl font-extrabold font-mono text-zinc-100 tabular-nums">
                {pushStats.totals.totalPushSent}
              </p>
              <p className="text-[11px] text-zinc-400">
                Eșuate: {pushStats.totals.totalPushFailed} · Expirate eliminate:{' '}
                {pushStats.totals.expiredRemoved}
              </p>
            </div>

            <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Dispozitive / Dezabonări</span>
                <UserMinus className="w-4 h-4 text-rose-400" />
              </div>
              <p className="text-lg font-extrabold font-mono text-zinc-100 tabular-nums flex items-center gap-3 pt-1">
                <span className="inline-flex items-center gap-1" title="Mobil">
                  <Smartphone className="w-4 h-4 text-zinc-400" />
                  {mobileCount}
                </span>
                <span className="inline-flex items-center gap-1" title="Desktop">
                  <Monitor className="w-4 h-4 text-zinc-400" />
                  {desktopCount}
                </span>
              </p>
              <p className="text-[11px] text-zinc-400">
                Dezabonați: <span className="font-mono text-rose-300">{pushStats.totals.unsubscribed}</span>
                {pushStats.activeSubscribers > mobileCount + desktopCount
                  ? ` · Nedetectat: ${pushStats.activeSubscribers - mobileCount - desktopCount}`
                  : ''}
              </p>
            </div>
          </div>

          {/* 14-day Evolution Chart */}
          <div className="rounded-2xl bg-[#111318] border border-white/[0.08] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-zinc-200">Evoluție abonări (ultimele 14 zile)</h4>
              <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                  Acceptate
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-sky-500/70" />
                  Prompt afișat
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-400/80" />
                  Push trimise
                </span>
              </div>
            </div>
            <div className="grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1 sm:gap-1.5 items-end h-32 pt-2">
              {pushStats.dailySeries.map((day) => {
                const hAcc = Math.round((day.accepted / maxDaily) * 100);
                const hPrompt = Math.round((day.promptShown / maxDaily) * 100);
                const hSent = Math.round((day.sent / maxDaily) * 100);
                const tip = `${day.label}: ${day.accepted} acceptate, ${day.promptShown} prompt afișat, ${day.denied} refuzuri, ${day.dismissed} amânate, ${day.sent} trimise`;
                return (
                  <div key={day.date} title={tip} className="flex flex-col items-center gap-1 h-full justify-end">
                    <div className="w-full flex items-end justify-center gap-0.5 flex-1 min-h-0">
                      <div
                        className="w-1.5 sm:w-2 rounded-t bg-sky-500/70 min-h-[2px]"
                        style={{ height: `${day.promptShown > 0 ? Math.max(8, hPrompt) : 2}%` }}
                      />
                      <div
                        className="w-1.5 sm:w-2 rounded-t bg-emerald-500 min-h-[2px]"
                        style={{ height: `${day.accepted > 0 ? Math.max(10, hAcc) : 2}%` }}
                      />
                      <div
                        className="w-1.5 sm:w-2 rounded-t bg-amber-400/80 min-h-[2px]"
                        style={{ height: `${day.sent > 0 ? Math.max(8, hSent) : 2}%` }}
                      />
                    </div>
                    <span className="text-[9px] font-mono text-zinc-500">{day.label.slice(0, 2)}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Breakdown + Recent Subscribers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-[#111318] border border-white/[0.08] p-4 sm:p-5 space-y-3">
              <h4 className="text-xs font-bold text-zinc-200">Distribuție pe Browser & Dispozitiv</h4>
              {pushStats.byBrowser.length === 0 ? (
                <p className="text-xs text-zinc-500">Încă nu există abonați.</p>
              ) : (
                <div className="space-y-2.5">
                  {pushStats.byBrowser.map((row) => (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-300 font-medium">{row.label}</span>
                        <span className="font-mono text-zinc-400">{row.count}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#e50914]"
                          style={{ width: `${Math.max(8, Math.round((row.count / maxBrowser) * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                  {pushStats.byDevice.length > 0 && (
                    <div className="pt-2 border-t border-white/[0.06] flex flex-wrap gap-2">
                      {pushStats.byDevice.map((d) => (
                        <span
                          key={d.label}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#171A21] border border-white/[0.08] text-[11px] text-zinc-300"
                        >
                          {d.label}: <strong className="font-mono text-white">{d.count}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-[#111318] border border-white/[0.08] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-zinc-200">Ultimii abonați</h4>
                <span className="text-[11px] text-zinc-500 font-mono">
                  {pushStats.recentSubscribers.length} afișați
                </span>
              </div>
              {pushStats.recentSubscribers.length === 0 ? (
                <p className="text-xs text-zinc-500">Niciun dispozitiv abonat încă.</p>
              ) : (
                <div className="max-h-52 overflow-y-auto divide-y divide-white/[0.06] pr-1">
                  {pushStats.recentSubscribers.map((sub) => (
                    <div
                      key={sub.id}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-[#171A21] border border-white/[0.08] flex items-center justify-center shrink-0 text-zinc-300">
                          {sub.deviceType === 'Mobil' ? (
                            <Smartphone className="w-3.5 h-3.5" />
                          ) : (
                            <Monitor className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-zinc-200 font-semibold truncate">
                            {sub.browser}
                            {sub.os && sub.os !== 'Necunoscut' ? ` · ${sub.os}` : ''}
                          </p>
                          <p className="text-[10px] text-zinc-500 font-mono truncate">
                            #{sub.id} · {sub.deviceType}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded bg-white/[0.06] text-[10px] font-semibold text-zinc-300">
                          {sourceLabel(sub.source)}
                        </span>
                        <span className="text-[10px] text-zinc-500 font-mono whitespace-nowrap">
                          {formatDateTimeRo(sub.createdAt)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Announcement Create / Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-[#111318] border border-white/[0.08] p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-zinc-100">
            {editingId ? 'Editează anunț' : 'Creează anunț nou'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-zinc-400 hover:text-white cursor-pointer"
            >
              Anulează
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Titlu anunț (ex: Film nou adăugat!)"
            className="md:col-span-2 px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as 'info' | 'promo' | 'urgent')}
            className="px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
          >
            <option value="info">Info</option>
            <option value="promo">Promo (Roșu / Evidențiat)</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>

        <textarea
          rows={2}
          required
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Mesajul care va apărea pe site și în notificarea Push..."
          className="w-full px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
        />

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <input
            type="text"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="Link opțional (ex: /film/dune-part-two)"
            className="flex-1 px-3.5 py-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-xs font-mono text-zinc-100"
          />
          {!editingId && (
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={sendPushNow}
                onChange={(e) => setSendPushNow(e.target.checked)}
                className="accent-amber-500"
              />
              Trimite și notificare Push imediat
            </label>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer disabled:opacity-60 shrink-0"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            {editingId ? 'Salvează' : 'Publică anunțul'}
          </button>
        </div>
      </form>

      {loading ? (
        <div className="py-10 flex justify-center text-zinc-400 text-sm">
          <Loader2 className="w-4 h-4 animate-spin mr-2" /> Se încarcă...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#111318] p-8 text-center text-xs text-zinc-400">
          Nu ai publicat încă niciun anunț.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      item.type === 'urgent'
                        ? 'bg-rose-500/20 text-rose-400'
                        : item.type === 'promo'
                          ? 'bg-amber-500/20 text-amber-400'
                          : 'bg-sky-500/20 text-sky-400'
                    }`}
                  >
                    {item.type}
                  </span>
                  <h4 className="font-semibold text-sm text-zinc-100">{item.title}</h4>
                  <span className="text-[11px] text-zinc-500">
                    {item.active ? 'Activ' : 'Ascuns'} · Push trimis: {item.pushSentCount}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">{item.message}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={pushingId === item.id}
                  onClick={() => void handleSendPush(item.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {pushingId === item.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Push
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggle(item)}
                  className="p-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-zinc-300 cursor-pointer"
                  title={item.active ? 'Ascunde' : 'Activează'}
                >
                  {item.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(item.id);
                    setTitle(item.title);
                    setMessage(item.message);
                    setType(item.type);
                    setLinkUrl(item.linkUrl || '');
                  }}
                  className="p-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-zinc-300 cursor-pointer"
                  title="Editează"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(item.id)}
                  className="p-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-rose-400 cursor-pointer"
                  title="Șterge"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
