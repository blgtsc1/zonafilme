'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle, Bell, ExternalLink, Megaphone, X } from 'lucide-react';

interface PublicAnnouncement {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'promo' | 'urgent';
  linkUrl: string;
}

const DISMISSED_KEY = 'zf_dismissed_ann_v1';

function getDismissedIds(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(DISMISSED_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function AnnouncementBanner() {
  const pathname = usePathname();
  const [items, setItems] = useState<PublicAnnouncement[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);

  useEffect(() => {
    if (pathname?.startsWith('/admin')) return;
    setDismissed(getDismissedIds());

    let active = true;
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
    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [pathname]);

  if (pathname?.startsWith('/admin')) return null;

  const visible = items.find((a) => !dismissed.includes(a.id));
  if (!visible) return null;

  const dismiss = () => {
    const next = Array.from(new Set([...dismissed, visible.id])).slice(-50);
    setDismissed(next);
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const styles =
    visible.type === 'urgent'
      ? 'bg-rose-600 text-white border-rose-700'
      : visible.type === 'promo'
        ? 'bg-[#f5b800] text-[#111318] border-black/15'
        : 'bg-[var(--zf-surface-2)] text-[var(--zf-text)] border-[var(--zf-border)]';

  const Icon =
    visible.type === 'urgent' ? AlertTriangle : visible.type === 'promo' ? Megaphone : Bell;

  return (
    <div className={`w-full border-b ${styles}`}>
      <div className="max-w-[1280px] mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-3 text-xs sm:text-sm">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Icon className="w-4 h-4 shrink-0" />
          <p className="truncate">
            <strong className="font-bold mr-1.5">{visible.title}:</strong>
            <span>{visible.message}</span>
          </p>
          {visible.linkUrl && (
            <Link
              href={visible.linkUrl}
              className="inline-flex items-center gap-1 underline font-bold whitespace-nowrap shrink-0 ml-1"
            >
              Vezi
              <ExternalLink className="w-3 h-3" />
            </Link>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Închide anunțul"
          className="p-1 rounded hover:bg-black/15 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
