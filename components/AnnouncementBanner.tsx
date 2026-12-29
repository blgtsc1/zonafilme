'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle, Bell, ExternalLink, Megaphone, Play, X } from 'lucide-react';

interface PublicAnnouncement {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'promo' | 'urgent';
  linkUrl: string;
}

const DISMISSED_KEY = 'zf_dismissed_ann_v1';
const TOAST_DISMISSED_KEY = 'zf_dismissed_push_toast_v1';

function readIdList(key: string): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveIdList(key: string, ids: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(ids.slice(-50)));
  } catch {
    // ignore
  }
}

export function AnnouncementBanner({
  initialAnnouncements = [],
}: {
  initialAnnouncements?: PublicAnnouncement[];
}) {
  const pathname = usePathname();
  const [items, setItems] = useState<PublicAnnouncement[]>(initialAnnouncements);
  const [dismissedBanner, setDismissedBanner] = useState<string[]>([]);
  const [dismissedToast, setDismissedToast] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(initialAnnouncements.length > 0);

  useEffect(() => {
    if (pathname?.startsWith('/admin')) return;

    let active = true;
    const initTimer = window.setTimeout(() => {
      if (!active) return;
      setDismissedBanner(readIdList(DISMISSED_KEY));
      setDismissedToast(readIdList(TOAST_DISMISSED_KEY));
      setHydrated(true);
    }, 0);

    const load = () => {
      fetch('/api/announcements', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { announcements?: PublicAnnouncement[] } | null) => {
          if (active && Array.isArray(d?.announcements)) {
            setItems(d.announcements);
          }
        })
        .catch(() => undefined);
    };
    const initialFetch = window.setTimeout(load, initialAnnouncements.length > 0 ? 15_000 : 100);
    const timer = window.setInterval(load, 25_000);
    return () => {
      active = false;
      window.clearTimeout(initTimer);
      window.clearTimeout(initialFetch);
      window.clearInterval(timer);
    };
  }, [initialAnnouncements.length, pathname]);

  if (pathname?.startsWith('/admin') || !hydrated) return null;

  const visibleBanner = items.find((a) => !dismissedBanner.includes(a.id));
  const visibleToast = items.find((a) => !dismissedToast.includes(a.id));

  const dismissBanner = () => {
    if (!visibleBanner) return;
    const next = Array.from(new Set([...dismissedBanner, visibleBanner.id])).slice(-50);
    setDismissedBanner(next);
    saveIdList(DISMISSED_KEY, next);
  };

  const dismissToast = () => {
    if (!visibleToast) return;
    const next = Array.from(new Set([...dismissedToast, visibleToast.id])).slice(-50);
    setDismissedToast(next);
    saveIdList(TOAST_DISMISSED_KEY, next);
  };

  const bannerStyles =
    visibleBanner?.type === 'urgent'
      ? 'bg-rose-600 text-white border-rose-700'
      : visibleBanner?.type === 'promo'
        ? 'bg-[#e50914] text-white border-black/20'
        : 'bg-[var(--zf-surface-2)] text-[var(--zf-text)] border-[var(--zf-border)]';

  const BannerIcon =
    visibleBanner?.type === 'urgent'
      ? AlertTriangle
      : visibleBanner?.type === 'promo'
        ? Megaphone
        : Bell;

  const isFilmLink = Boolean(visibleToast?.linkUrl?.startsWith('/film/'));
  const toastAccent =
    visibleToast?.type === 'urgent'
      ? 'border-l-rose-500'
      : visibleToast?.type === 'promo'
        ? 'border-l-[#e50914]'
        : 'border-l-amber-400';
  const toastBadgeBg =
    visibleToast?.type === 'urgent'
      ? 'bg-rose-500/20 text-rose-400'
      : visibleToast?.type === 'promo'
        ? 'bg-[#e50914]/20 text-[#ff4d57]'
        : 'bg-amber-400/20 text-amber-400';

  return (
    <>
      {visibleBanner && (
        <div className={`w-full border-b ${bannerStyles}`}>
          <div className="max-w-[1280px] mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <BannerIcon className="w-4 h-4 shrink-0" />
              <p className="truncate">
                <strong className="font-bold mr-1.5">{visibleBanner.title}:</strong>
                <span>{visibleBanner.message}</span>
              </p>
              {visibleBanner.linkUrl && (
                <Link
                  href={visibleBanner.linkUrl}
                  className="inline-flex items-center gap-1 underline font-bold whitespace-nowrap shrink-0 ml-1"
                >
                  Vezi
                  <ExternalLink className="w-3 h-3" />
                </Link>
              )}
            </div>
            <button
              type="button"
              onClick={dismissBanner}
              aria-label="Închide anunțul"
              className="p-1 rounded hover:bg-black/15 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {visibleToast && (
        <div
          role="status"
          aria-live="polite"
          className={`zf-push-toast fixed bottom-20 sm:bottom-5 right-3 left-3 sm:left-auto sm:w-[360px] z-[60] rounded-xl bg-[#181818]/95 backdrop-blur-md border border-white/15 border-l-4 ${toastAccent} shadow-2xl shadow-black/70 p-3.5 text-white`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${toastBadgeBg}`}
            >
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-extrabold tracking-wide uppercase text-white leading-tight">
                  {visibleToast.title}
                </p>
                <button
                  type="button"
                  onClick={dismissToast}
                  aria-label="Închide notificarea"
                  className="p-1 -mt-1 -mr-1 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs text-zinc-300 mt-1 leading-relaxed break-words">
                {visibleToast.message}
              </p>
              {visibleToast.linkUrl && (
                <div className="mt-2.5 flex items-center gap-2">
                  <Link
                    href={visibleToast.linkUrl}
                    onClick={dismissToast}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#e50914] hover:bg-[#f40612] text-white text-xs font-bold transition-colors whitespace-nowrap"
                  >
                    {isFilmLink ? <Play className="w-3 h-3 fill-current" /> : <ExternalLink className="w-3 h-3" />}
                    {isFilmLink ? 'Vizionează acum' : 'Deschide'}
                  </Link>
                  <button
                    type="button"
                    onClick={dismissToast}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    Mai târziu
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
