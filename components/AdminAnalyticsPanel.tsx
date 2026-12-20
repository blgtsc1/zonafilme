'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Clock,
  Eye,
  Film,
  Globe,
  Laptop,
  Loader2,
  Monitor,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldBan,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { auth } from '@/lib/firebase';
import type { AdminAnalyticsReport } from '@/lib/analyticsStore';

interface AdminAnalyticsPanelProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
}

type RangeDays = 1 | 7 | 14 | 30;
type VisitorFilter = 'all' | 'online' | 'plays' | 'returning';

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const remSec = s % 60;
  if (mins < 60) return `${mins}m ${remSec}s`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return `${hrs}h ${remMin}m`;
}

function formatRelativeTime(tsMs: number): string {
  if (!tsMs) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
  if (diffSec < 60) return 'acum câteva secunde';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `acum ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `acum ${hrs} h`;
  const days = Math.floor(hrs / 24);
  return `acum ${days} ${days === 1 ? 'zi' : 'zile'}`;
}

function formatDateTimeRo(tsMs: number): string {
  if (!tsMs) return '—';
  try {
    return new Intl.DateTimeFormat('ro-RO', {
      timeZone: 'Europe/Bucharest',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(tsMs));
  } catch {
    return new Date(tsMs).toLocaleString('ro-RO');
  }
}

function DeviceIcon({ device }: { device: string }) {
  if (device === 'Mobil') return <Smartphone className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
  if (device === 'Tabletă') return <Tablet className="w-3.5 h-3.5 text-violet-400 shrink-0" />;
  if (device === 'Smart TV') return <Tv className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
  return <Monitor className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
}

function BreakdownCard({
  title,
  icon,
  items,
  emptyLabel,
  accentClass = 'bg-rose-500',
}: {
  title: string;
  icon: React.ReactNode;
  items: Array<{ label: string; count: number; percent: number }>;
  emptyLabel: string;
  accentClass?: string;
}) {
  return (
    <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
          {icon}
          {title}
        </h3>
        <span className="text-[11px] text-zinc-500 font-mono">
          {items.reduce((acc, i) => acc + i.count, 0).toLocaleString('ro-RO')}
        </span>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-zinc-500 py-4 text-center">{emptyLabel}</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-zinc-300 truncate">{item.label}</span>
                <span className="font-mono tabular-nums text-zinc-400 shrink-0">
                  <strong className="text-zinc-100">{item.count.toLocaleString('ro-RO')}</strong>{' '}
                  <span className="text-zinc-500">({item.percent}%)</span>
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/[0.05] overflow-hidden">
                <div
                  className={`h-full rounded-full ${accentClass}`}
                  style={{ width: `${Math.max(3, Math.min(100, item.percent))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminAnalyticsPanel({ onNotify }: AdminAnalyticsPanelProps) {
  const [rangeDays, setRangeDays] = useState<RangeDays>(14);
  const [report, setReport] = useState<AdminAnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Interactive chart hover states
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [hoveredHourIdx, setHoveredHourIdx] = useState<number | null>(null);

  // Visitors table filters
  const [visitorSearch, setVisitorSearch] = useState('');
  const [visitorFilter, setVisitorFilter] = useState<VisitorFilter>('all');

  // IP exclusion form
  const [newIpInput, setNewIpInput] = useState('');
  const [newIpNote, setNewIpNote] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const getToken = useCallback(async (forceRefresh = false): Promise<string | null> => {
    const user = auth.currentUser;
    if (!user) return null;
    try {
      return await user.getIdToken(forceRefresh);
    } catch {
      return null;
    }
  }, []);

  const requestReport = useCallback(
    async (days: RangeDays): Promise<AdminAnalyticsReport> => {
      const doFetch = async (force: boolean) => {
        const token = await getToken(force);
        return fetch(`/api/admin/analytics?days=${days}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: 'no-store',
        });
      };

      let res = await doFetch(false);
      if (res.status === 401) {
        res = await doFetch(true);
      }
      const data = (await res.json()) as AdminAnalyticsReport & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Nu s-au putut încărca statisticile.');
      }
      return data;
    },
    [getToken]
  );

  const fetchReport = useCallback(
    async (days: RangeDays, silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const data = await requestReport(days);
        setReport(data);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Eroare la încărcarea statisticilor.';
        setError(msg);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [requestReport]
  );

  useEffect(() => {
    let active = true;
    requestReport(rangeDays)
      .then((data) => {
        if (!active) return;
        setError(null);
        setReport(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Eroare la încărcarea statisticilor.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [requestReport, rangeDays]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchReport(rangeDays, true);
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, fetchReport, rangeDays]);

  const sendConfigAction = useCallback(
    async (payload: Record<string, unknown>) => {
      setMutating(true);
      try {
        const token = await getToken(false);
        const res = await fetch('/api/admin/analytics', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ ...payload, days: rangeDays }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          message?: string;
          error?: string;
          report?: AdminAnalyticsReport;
        };
        if (!res.ok) {
          throw new Error(data.error || 'Acțiunea nu a putut fi aplicată.');
        }
        if (data.report) {
          setReport(data.report);
        } else {
          await fetchReport(rangeDays, true);
        }
        if (data.message) {
          onNotify('success', data.message);
        }
        return true;
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Eroare la salvare.');
        return false;
      } finally {
        setMutating(false);
      }
    },
    [fetchReport, getToken, onNotify, rangeDays]
  );

  const handleAddManualIp = async (e: React.FormEvent) => {
    e.preventDefault();
    const ip = newIpInput.trim();
    if (!ip) return;
    const ok = await sendConfigAction({
      type: 'add_ip',
      ip,
      note: newIpNote.trim() || 'Exclus manual',
    });
    if (ok) {
      setNewIpInput('');
      setNewIpNote('');
    }
  };

  const filteredVisitors = useMemo(() => {
    if (!report) return [];
    const q = visitorSearch.trim().toLowerCase();
    return report.recentVisitors.filter((v) => {
      if (visitorFilter === 'online' && !v.online) return false;
      if (visitorFilter === 'plays' && v.playsCount <= 0) return false;
      if (visitorFilter === 'returning' && !v.isReturning) return false;
      if (!q) return true;
      return (
        v.ip.toLowerCase().includes(q) ||
        v.browser.toLowerCase().includes(q) ||
        v.os.toLowerCase().includes(q) ||
        v.device.toLowerCase().includes(q) ||
        v.referrerSource.toLowerCase().includes(q) ||
        v.lastPath.toLowerCase().includes(q) ||
        v.lastMovieTitle.toLowerCase().includes(q)
      );
    });
  }, [report, visitorFilter, visitorSearch]);

  const maxDailyValue = useMemo(() => {
    if (!report) return 1;
    let maxVal = 1;
    for (const pt of report.dailySeries) {
      if (pt.pageviews > maxVal) maxVal = pt.pageviews;
      if (pt.uniqueVisitors > maxVal) maxVal = pt.uniqueVisitors;
    }
    return maxVal;
  }, [report]);

  const maxHourlyValue = useMemo(() => {
    if (!report) return 1;
    let maxVal = 1;
    for (const pt of report.hourlySeries) {
      if (pt.pageviews > maxVal) maxVal = pt.pageviews;
    }
    return maxVal;
  }, [report]);

  const rangeLabel =
    rangeDays === 1
      ? 'Azi'
      : rangeDays === 7
        ? 'Ultimele 7 zile'
        : rangeDays === 14
          ? 'Ultimele 14 zile'
          : 'Ultimele 30 zile';

  if (loading && !report) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3 text-zinc-400">
        <Loader2 className="w-6 h-6 animate-spin text-rose-500" />
        <p className="text-sm">Se încarcă statisticile detaliate...</p>
      </div>
    );
  }

  if (error && !report) {
    return (
      <div className="bg-[#111318] border border-rose-500/30 rounded-xl p-6 text-center space-y-3">
        <p className="text-sm text-rose-300">{error}</p>
        <button
          type="button"
          onClick={() => void fetchReport(rangeDays, false)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Încearcă din nou
        </button>
      </div>
    );
  }

  if (!report) return null;

  const { summary, filtering } = report;
  const activeDailyHover =
    hoveredDayIdx !== null ? report.dailySeries[hoveredDayIdx] ?? null : null;
  const activeHourHover =
    hoveredHourIdx !== null ? report.hourlySeries[hoveredHourIdx] ?? null : null;

  const uniqueDelta = summary.uniqueVisitorsToday - summary.uniqueVisitorsYesterday;

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h2 className="font-display text-xl font-semibold text-zinc-100 flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-rose-500" />
            Statistici utilizatori
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Trafic uman real pe <span className="text-zinc-200">zonafilme.com</span> — boții,
            crawlerele și IP-urile tale sunt excluse automat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Range Pills */}
          <div className="inline-flex items-center p-1 bg-[#111318] border border-white/[0.08] rounded-lg">
            {([1, 7, 14, 30] as RangeDays[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setRangeDays(d)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  rangeDays === d
                    ? 'bg-rose-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {d === 1 ? 'Azi' : `${d}z`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              autoRefresh
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-[#111318] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                autoRefresh ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-600'
              }`}
            />
            Live 30s
          </button>

          <button
            type="button"
            onClick={() => void fetchReport(rangeDays, false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizează
          </button>
        </div>
      </div>

      {/* Active Protection Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#111318] border border-white/[0.08] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            IP-ul tău curent:{' '}
            <code className="font-mono text-zinc-100 bg-white/[0.06] px-1.5 py-0.5 rounded">
              {report.currentAdminIp}
            </code>
            {report.currentAdminIpExcluded ? (
              <span className="text-emerald-400">(Exclus)</span>
            ) : (
              <span className="text-amber-400">(Neexclus)</span>
            )}
          </span>

          <span className="text-zinc-400 inline-flex items-center gap-1.5">
            <Bot className="w-3.5 h-3.5 text-sky-400" />
            Boți filtrați:{' '}
            <strong className="text-zinc-100 font-mono">
              {filtering.botsBlockedTotal.toLocaleString('ro-RO')}
            </strong>
            <span className="text-zinc-500">(azi: {filtering.botsBlockedToday})</span>
          </span>

          <span className="text-zinc-400 inline-flex items-center gap-1.5">
            <ShieldBan className="w-3.5 h-3.5 text-amber-400" />
            Vizite proprii ignorate:{' '}
            <strong className="text-zinc-100 font-mono">
              {filtering.adminExcludedTotal.toLocaleString('ro-RO')}
            </strong>
            <span className="text-zinc-500">(azi: {filtering.adminExcludedToday})</span>
          </span>
        </div>

        {!report.currentAdminIpExcluded && report.currentAdminIp !== 'unknown' && (
          <button
            type="button"
            disabled={mutating}
            onClick={() =>
              void sendConfigAction({
                type: 'add_ip',
                ip: report.currentAdminIp,
                note: 'IP-ul meu de admin',
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/30 rounded-lg cursor-pointer shrink-0"
          >
            <ShieldBan className="w-3.5 h-3.5" />
            Exclude IP-ul meu acum
          </button>
        )}
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Online acum</span>
            <span className="inline-flex items-center gap-1.5 text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              5m
            </span>
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-emerald-400">
            {summary.onlineNow.toLocaleString('ro-RO')}
          </p>
          <p className="text-[11px] text-zinc-500">Utilizatori reali activi</p>
        </div>

        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Vizitatori unici</span>
            <Users className="w-4 h-4 text-rose-400" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-zinc-100">
            {summary.uniqueVisitorsRange.toLocaleString('ro-RO')}
          </p>
          <p className="text-[11px] text-zinc-500">
            Azi: <strong className="text-zinc-300">{summary.uniqueVisitorsToday}</strong>{' '}
            <span className={uniqueDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              ({uniqueDelta >= 0 ? `+${uniqueDelta}` : uniqueDelta} vs ieri)
            </span>
          </p>
        </div>

        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Vizualizări pagini</span>
            <Eye className="w-4 h-4 text-sky-400" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-zinc-100">
            {summary.pageviewsRange.toLocaleString('ro-RO')}
          </p>
          <p className="text-[11px] text-zinc-500">
            Azi: <strong className="text-zinc-300">{summary.pageviewsToday}</strong> ·{' '}
            {summary.pagesPerSession} pag./sesiune
          </p>
        </div>

        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Redări filme</span>
            <Play className="w-4 h-4 text-amber-400" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-amber-300">
            {summary.playsRange.toLocaleString('ro-RO')}
          </p>
          <p className="text-[11px] text-zinc-500">
            Azi: <strong className="text-zinc-300">{summary.playsToday}</strong> · {rangeLabel}
          </p>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-[#111318] border border-white/[0.08] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Durată medie</span>
            <Clock className="w-4 h-4 text-violet-400" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-zinc-100">
            {formatDuration(summary.avgSessionDurationSec)}
          </p>
          <p className="text-[11px] text-zinc-500">
            Revenire: <strong className="text-zinc-300">{summary.returningRatePercent}%</strong>{' '}
            ({summary.newVisitorsRange} noi / {summary.returningVisitorsRange} rec.)
          </p>
        </div>
      </div>

      {/* Charts Row: Daily + Hourly (24h) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Daily Traffic Chart */}
        <div className="lg:col-span-2 bg-[#111318] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <Activity className="w-4 h-4 text-rose-500" />
                Evoluție zilnică ({report.dailySeries.length} zile)
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                {activeDailyHover ? (
                  <span>
                    <strong className="text-zinc-200">{activeDailyHover.date}</strong>:{' '}
                    <span className="text-rose-300">
                      {activeDailyHover.uniqueVisitors} unici
                    </span>{' '}
                    ·{' '}
                    <span className="text-sky-300">
                      {activeDailyHover.pageviews} vizualizări
                    </span>{' '}
                    ·{' '}
                    <span className="text-amber-300">{activeDailyHover.plays} redări</span>
                  </span>
                ) : (
                  'Plasează cursorul peste o zi pentru detalii exacte'
                )}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-sky-500/70" />
                Vizualizări
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
                Unici
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" />
                Redări
              </span>
            </div>
          </div>

          <div className="h-52 flex items-end gap-1.5 pt-4 border-t border-white/[0.06]">
            {report.dailySeries.map((pt, idx) => {
              const pvHeight = pt.pageviews > 0 ? Math.max(6, (pt.pageviews / maxDailyValue) * 100) : 2;
              const uvHeight =
                pt.uniqueVisitors > 0 ? Math.max(6, (pt.uniqueVisitors / maxDailyValue) * 100) : 0;
              const playHeight = pt.plays > 0 ? Math.max(6, (pt.plays / maxDailyValue) * 100) : 0;
              const isHovered = hoveredDayIdx === idx;
              const showLabel =
                report.dailySeries.length <= 14 ||
                idx % 3 === 0 ||
                idx === report.dailySeries.length - 1;

              return (
                <div
                  key={pt.date}
                  onMouseEnter={() => setHoveredDayIdx(idx)}
                  onMouseLeave={() => setHoveredDayIdx(null)}
                  className={`flex-1 h-full flex flex-col justify-end items-center gap-1.5 rounded-md px-0.5 transition-colors ${
                    isHovered ? 'bg-white/[0.04]' : ''
                  }`}
                >
                  <div className="w-full flex-1 flex items-end justify-center gap-0.5">
                    <div
                      title={`${pt.date}: ${pt.pageviews} vizualizări`}
                      className="w-full max-w-[10px] rounded-t bg-sky-500/75 transition-all"
                      style={{ height: `${pvHeight}%` }}
                    />
                    {uvHeight > 0 && (
                      <div
                        title={`${pt.date}: ${pt.uniqueVisitors} vizitatori unici`}
                        className="w-full max-w-[10px] rounded-t bg-rose-500 transition-all"
                        style={{ height: `${uvHeight}%` }}
                      />
                    )}
                    {playHeight > 0 && (
                      <div
                        title={`${pt.date}: ${pt.plays} redări`}
                        className="w-full max-w-[8px] rounded-t bg-amber-400 transition-all"
                        style={{ height: `${playHeight}%` }}
                      />
                    )}
                  </div>
                  <span className="text-[10px] font-mono text-zinc-500 h-3.5 leading-none">
                    {showLabel ? pt.label : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Hourly Activity (Last 24h) */}
        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-400" />
              Activitate pe ore (24h)
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              {activeHourHover ? (
                <span>
                  <strong className="text-zinc-200">{activeHourHover.label}</strong>:{' '}
                  <span className="text-sky-300">{activeHourHover.pageviews} viz.</span> ·{' '}
                  <span className="text-rose-300">{activeHourHover.uniqueVisitors} unici</span>
                </span>
              ) : (
                'Fus orar România (Europe/Bucharest)'
              )}
            </p>
          </div>

          <div className="h-52 flex items-end gap-1 pt-4 border-t border-white/[0.06]">
            {report.hourlySeries.map((pt, idx) => {
              const barH = pt.pageviews > 0 ? Math.max(8, (pt.pageviews / maxHourlyValue) * 100) : 3;
              const isHovered = hoveredHourIdx === idx;
              const showLabel = idx % 4 === 0 || idx === report.hourlySeries.length - 1;
              return (
                <div
                  key={pt.hourKey}
                  onMouseEnter={() => setHoveredHourIdx(idx)}
                  onMouseLeave={() => setHoveredHourIdx(null)}
                  className="flex-1 h-full flex flex-col justify-end items-center gap-1.5"
                >
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      title={`${pt.label}: ${pt.pageviews} vizualizări, ${pt.uniqueVisitors} unici`}
                      className={`w-full rounded-t transition-colors ${
                        isHovered
                          ? 'bg-rose-400'
                          : pt.pageviews > 0
                            ? 'bg-sky-500/80'
                            : 'bg-white/[0.06]'
                      }`}
                      style={{ height: `${barH}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-zinc-500 h-3.5 leading-none">
                    {showLabel ? pt.label.slice(0, 2) : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Top Movies & Top Pages */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Movies */}
        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <Film className="w-4 h-4 text-rose-400" />
              Top filme vizualizate & redate ({rangeLabel})
            </h3>
            <span className="text-xs text-zinc-500 font-mono">{report.topMovies.length}</span>
          </div>

          {report.topMovies.length === 0 ? (
            <p className="text-xs text-zinc-500 py-8 text-center">
              Încă nu există filme accesate de utilizatori reali în acest interval.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-zinc-500">
                    <th className="pb-2.5 font-medium">Film</th>
                    <th className="pb-2.5 font-medium text-right">Deschideri</th>
                    <th className="pb-2.5 font-medium text-right">Redări</th>
                    <th className="pb-2.5 font-medium text-right">Unici</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {report.topMovies.map((m, idx) => (
                    <tr key={m.slug} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[11px] font-mono text-zinc-500 w-5 shrink-0">
                            {idx + 1}.
                          </span>
                          <div className="min-w-0">
                            <p className="text-zinc-200 font-medium truncate max-w-[220px]">
                              {m.title}
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              {formatRelativeTime(m.lastViewedAt)}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-zinc-300">
                        {m.views.toLocaleString('ro-RO')}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-amber-300 font-semibold">
                        {m.plays.toLocaleString('ro-RO')}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-zinc-400">
                        {m.uniqueVisitors.toLocaleString('ro-RO')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Top Pages */}
        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <Globe className="w-4 h-4 text-sky-400" />
              Top pagini accesate ({rangeLabel})
            </h3>
            <span className="text-xs text-zinc-500 font-mono">{report.topPages.length}</span>
          </div>

          {report.topPages.length === 0 ? (
            <p className="text-xs text-zinc-500 py-8 text-center">
              Nicio pagină înregistrată încă pentru acest interval.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-zinc-500">
                    <th className="pb-2.5 font-medium">Rută</th>
                    <th className="pb-2.5 font-medium text-right">Vizualizări</th>
                    <th className="pb-2.5 font-medium text-right">Unici</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {report.topPages.map((p) => (
                    <tr key={p.path} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3 font-mono text-zinc-300 truncate max-w-[260px]">
                        {p.path}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-zinc-100">
                        {p.views.toLocaleString('ro-RO')}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-zinc-400">
                        {p.uniqueVisitors.toLocaleString('ro-RO')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Audience Breakdown Grid (4 columns) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <BreakdownCard
          title="Surse trafic"
          icon={<Globe className="w-4 h-4 text-emerald-400" />}
          items={report.referrers}
          emptyLabel="Fără surse înregistrate."
          accentClass="bg-emerald-500"
        />
        <BreakdownCard
          title="Dispozitive"
          icon={<Smartphone className="w-4 h-4 text-sky-400" />}
          items={report.devices}
          emptyLabel="Fără date dispozitive."
          accentClass="bg-sky-500"
        />
        <BreakdownCard
          title="Sisteme operare"
          icon={<Laptop className="w-4 h-4 text-violet-400" />}
          items={report.operatingSystems}
          emptyLabel="Fără date OS."
          accentClass="bg-violet-500"
        />
        <BreakdownCard
          title="Browsere"
          icon={<Monitor className="w-4 h-4 text-rose-400" />}
          items={report.browsers}
          emptyLabel="Fără date browsere."
          accentClass="bg-rose-500"
        />
      </div>

      {/* Languages & Screens Compact Row */}
      {(report.languages.length > 0 || report.screens.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-4 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Limbi browser
            </h3>
            <div className="flex flex-wrap gap-2">
              {report.languages.map((lang) => (
                <span
                  key={lang.label}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#171A21] border border-white/[0.07] text-xs text-zinc-300 font-mono"
                >
                  {lang.label}
                  <span className="text-zinc-500">{lang.count}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-4 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Rezoluții ecran
            </h3>
            <div className="flex flex-wrap gap-2">
              {report.screens.map((sc) => (
                <span
                  key={sc.label}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#171A21] border border-white/[0.07] text-xs text-zinc-300 font-mono"
                >
                  {sc.label}
                  <span className="text-zinc-500">{sc.count}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Detailed Recent Visitors Table */}
      <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-rose-400" />
              Jurnal detaliat vizitatori reali ({filteredVisitors.length})
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Ultimele sesiuni umane — poți exclude orice IP direct din tabel cu un click.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={visitorSearch}
                onChange={(e) => setVisitorSearch(e.target.value)}
                placeholder="Caută IP, film, OS..."
                className="h-9 pl-8 pr-7 w-48 bg-[#171A21] border border-white/[0.08] rounded-lg text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60"
              />
              {visitorSearch && (
                <button
                  type="button"
                  onClick={() => setVisitorSearch('')}
                  aria-label="Șterge filtrul"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="inline-flex p-0.5 bg-[#171A21] border border-white/[0.08] rounded-lg text-xs">
              {(
                [
                  ['all', 'Toți'],
                  ['online', 'Online'],
                  ['plays', 'Cu redări'],
                  ['returning', 'Recurenți'],
                ] as Array<[VisitorFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setVisitorFilter(key)}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    visitorFilter === key
                      ? 'bg-white/[0.09] text-zinc-100 font-medium'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredVisitors.length === 0 ? (
          <p className="text-xs text-zinc-500 py-10 text-center">
            Nicio sesiune umană găsită pentru filtrele selectate.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-zinc-500">
                  <th className="pb-2.5 pr-3 font-medium">Status / Ora</th>
                  <th className="pb-2.5 pr-3 font-medium">Vizitator (IP)</th>
                  <th className="pb-2.5 pr-3 font-medium">Dispozitiv & Browser</th>
                  <th className="pb-2.5 pr-3 font-medium">Sursă</th>
                  <th className="pb-2.5 pr-3 font-medium">Activitate</th>
                  <th className="pb-2.5 pr-3 font-medium text-right">Pag / Play / Durată</th>
                  <th className="pb-2.5 font-medium text-right">Acțiune</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredVisitors.map((v) => (
                  <tr key={v.sessionId} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-3 whitespace-nowrap">
                      {v.online ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          Online
                        </span>
                      ) : (
                        <div>
                          <p className="text-zinc-300">{formatRelativeTime(v.lastSeenAt)}</p>
                          <p className="text-[11px] text-zinc-500 font-mono">
                            {formatDateTimeRo(v.lastSeenAt)}
                          </p>
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <code className="font-mono text-zinc-200">{v.ip}</code>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            v.isReturning
                              ? 'bg-violet-500/15 text-violet-300'
                              : 'bg-sky-500/15 text-sky-300'
                          }`}
                        >
                          {v.isReturning ? 'Recurent' : 'Nou'}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        {[v.language, v.timezone].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 text-zinc-200">
                        <DeviceIcon device={v.device} />
                        <span>
                          {v.device} · {v.os}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        {v.browser}
                        {v.screen ? ` · ${v.screen}` : ''}
                      </p>
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap text-zinc-300">
                      {v.referrerSource}
                    </td>
                    <td className="py-3 pr-3 max-w-[240px]">
                      {v.lastMovieTitle ? (
                        <p className="text-zinc-200 font-medium truncate" title={v.lastMovieTitle}>
                          {v.lastMovieTitle}
                        </p>
                      ) : null}
                      <p className="text-[11px] font-mono text-zinc-500 truncate" title={v.lastPath}>
                        {v.lastPath}
                      </p>
                    </td>
                    <td className="py-3 pr-3 text-right whitespace-nowrap font-mono tabular-nums">
                      <span className="text-zinc-200">{v.pageviews}p</span>
                      <span className="text-zinc-600"> / </span>
                      <span className={v.playsCount > 0 ? 'text-amber-300 font-semibold' : 'text-zinc-500'}>
                        {v.playsCount}▶
                      </span>
                      <span className="text-zinc-600"> / </span>
                      <span className="text-zinc-400">{formatDuration(v.durationSec)}</span>
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={mutating || v.ip === 'unknown'}
                        onClick={() =>
                          void sendConfigAction({
                            type: 'add_ip',
                            ip: v.ip,
                            note: 'Exclus din jurnal',
                          })
                        }
                        title={`Exclude IP-ul ${v.ip} din statistici`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:text-rose-200 bg-[#171A21] hover:bg-rose-500/15 border border-white/[0.08] hover:border-rose-500/30 rounded-md transition-colors cursor-pointer disabled:opacity-40"
                      >
                        <ShieldBan className="w-3 h-3" />
                        Exclude IP
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* IP Exclusions & Bot Filter Management */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* IP Exclusion Manager */}
        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <ShieldBan className="w-4 h-4 text-amber-400" />
                IP-uri excluse din statistici
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Vizitele de pe aceste IP-uri sunt ignorate complet și eliminate din toate graficele.
              </p>
            </div>
          </div>

          {/* Auto-exclude toggle */}
          <label className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#171A21] border border-white/[0.08] cursor-pointer">
            <div>
              <p className="text-xs font-medium text-zinc-200">
                Exclude automat IP-ul meu când deschid Admin
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Util dacă ai IP dinamic acasă sau pe telefon — se actualizează singur.
              </p>
            </div>
            <input
              type="checkbox"
              checked={filtering.autoExcludeAdminIps}
              disabled={mutating}
              onChange={(e) =>
                void sendConfigAction({
                  type: 'toggle_auto_admin',
                  enabled: e.target.checked,
                })
              }
              className="w-4 h-4 accent-rose-600 cursor-pointer shrink-0"
            />
          </label>

          {/* Add Manual IP Form */}
          <form onSubmit={handleAddManualIp} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newIpInput}
              onChange={(e) => setNewIpInput(e.target.value)}
              placeholder="IP sau prefix (ex: 86.120.15.*)"
              className="flex-1 h-9 px-3 bg-[#171A21] border border-white/[0.08] rounded-lg text-xs font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60"
            />
            <input
              type="text"
              value={newIpNote}
              onChange={(e) => setNewIpNote(e.target.value)}
              placeholder="Etichetă (ex: Telefon 4G)"
              className="sm:w-40 h-9 px-3 bg-[#171A21] border border-white/[0.08] rounded-lg text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60"
            />
            <button
              type="submit"
              disabled={mutating || !newIpInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg cursor-pointer disabled:opacity-50 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Adaugă
            </button>
          </form>

          {/* Active Excluded IP Chips */}
          <div className="space-y-2.5 text-xs">
            {filtering.envExcludedIps.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
                  Server (.env)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {filtering.envExcludedIps.map((ip) => (
                    <span
                      key={`env-${ip}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-200 font-mono"
                    >
                      {ip}
                      <span className="text-[10px] text-emerald-400/80">ENV</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {filtering.autoAdminIps.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
                  Detectate automat (Admin)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {filtering.autoAdminIps.map((entry) => (
                    <span
                      key={`auto-${entry.ip}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-sky-500/10 border border-sky-500/25 text-sky-200 font-mono"
                    >
                      {entry.ip}
                      <button
                        type="button"
                        disabled={mutating}
                        onClick={() =>
                          void sendConfigAction({ type: 'remove_auto_ip', ip: entry.ip })
                        }
                        aria-label={`Elimină ${entry.ip}`}
                        className="text-sky-300/70 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {filtering.manualExcludedIps.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
                  Excluse manual
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {filtering.manualExcludedIps.map((entry) => (
                    <span
                      key={`manual-${entry.ip}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-200 font-mono"
                    >
                      {entry.ip}
                      {entry.note && (
                        <span className="text-[10px] font-sans text-amber-300/80">
                          ({entry.note})
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={mutating}
                        onClick={() => void sendConfigAction({ type: 'remove_ip', ip: entry.ip })}
                        aria-label={`Elimină ${entry.ip}`}
                        className="text-amber-300/70 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bot Protection Report & Maintenance */}
        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <Bot className="w-4 h-4 text-sky-400" />
                Protecție anti-boți & crawlere
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Sunt excluși automat Googlebot, Bingbot, GPTBot, ClaudeBot, PerplexityBot,
                crawlere SEO, Headless/WebDriver, scripturi curl/python și rutele tehnice.
              </p>
            </div>

            {filtering.topBotCategories.length === 0 ? (
              <div className="rounded-lg bg-[#171A21] border border-white/[0.06] px-4 py-6 text-center text-xs text-zinc-500">
                Niciun bot cu execuție JS detectat încă (boții simpli fără JS nu intră deloc în
                statistici).
              </div>
            ) : (
              <div className="space-y-2.5">
                {filtering.topBotCategories.map((bot) => (
                  <div key={bot.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300">{bot.label}</span>
                      <span className="font-mono text-zinc-400">
                        <strong className="text-zinc-100">{bot.count}</strong> ({bot.percent}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.05] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-sky-500/80"
                        style={{ width: `${Math.max(4, Math.min(100, bot.percent))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-white/[0.08] pt-4 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={mutating}
              onClick={() => void sendConfigAction({ type: 'purge_excluded' })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-300 bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] rounded-lg cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Curăță sesiuni IP-uri excluse
            </button>

            {!confirmReset ? (
              <button
                type="button"
                disabled={mutating}
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Resetează statisticile
              </button>
            ) : (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => {
                    setConfirmReset(false);
                    void sendConfigAction({ type: 'reset_all' });
                  }}
                  className="px-3 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg cursor-pointer"
                >
                  Confirmă resetarea
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-2 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  Anulează
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
