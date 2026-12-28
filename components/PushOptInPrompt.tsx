'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Bell, CheckCircle2, Loader2, X } from 'lucide-react';
import {
  getBrowserPushPermission,
  getExistingPushSubscription,
  isBrowserPushSupported,
  subscribeBrowserPush,
  trackPushEvent,
} from '@/lib/pushClient';

const DISMISS_KEY = 'zf_push_prompt_dismissed_v1';
const COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const SHOW_DELAY_MS = 7000;

export function PushOptInPrompt() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'idle' | 'subscribed' | 'denied' | 'error'>('idle');

  useEffect(() => {
    if (pathname?.startsWith('/admin')) {
      setVisible(false);
      return;
    }
    if (!isBrowserPushSupported()) return;
    if (getBrowserPushPermission() !== 'default') return;

    try {
      const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || '0');
      if (dismissedAt > 0 && Date.now() - dismissedAt < COOLDOWN_MS) return;
    } catch {
      // ignore storage errors
    }

    let cancelled = false;
    let timer: number | undefined;

    void getExistingPushSubscription().then((sub) => {
      if (cancelled || sub) return;
      timer = window.setTimeout(() => {
        if (!cancelled && getBrowserPushPermission() === 'default') {
          setVisible(true);
          trackPushEvent('promptShown');
        }
      }, SHOW_DELAY_MS);
    });

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [pathname]);

  if (!visible || pathname?.startsWith('/admin')) return null;

  const dismiss = () => {
    setVisible(false);
    trackPushEvent('dismissed');
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  };

  const handleEnable = async () => {
    setBusy(true);
    try {
      const result = await subscribeBrowserPush('prompt');
      if (result === 'subscribed') {
        setStatus('subscribed');
        window.setTimeout(() => setVisible(false), 2400);
      } else if (result === 'denied') {
        setStatus('denied');
        trackPushEvent('denied');
        try {
          localStorage.setItem(DISMISS_KEY, String(Date.now()));
        } catch {
          // ignore
        }
        window.setTimeout(() => setVisible(false), 2800);
      } else {
        setStatus('error');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside
      aria-label="Activare notificări pentru filme noi"
      className="zf-push-toast fixed bottom-20 sm:bottom-5 left-3 right-3 sm:right-auto sm:w-[340px] z-[55] rounded-xl bg-[#181818]/95 backdrop-blur-md border border-white/15 border-l-4 border-l-[#e50914] shadow-2xl shadow-black/70 p-3.5 text-white"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-full bg-[#e50914]/20 text-[#ff4d57] flex items-center justify-center shrink-0 mt-0.5">
          {status === 'subscribed' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          ) : (
            <Bell className="w-4 h-4" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-extrabold tracking-wide text-white leading-snug">
              {status === 'subscribed'
                ? 'Notificări activate!'
                : 'Primește alerte pentru filme noi'}
            </p>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Închide invitația pentru notificări"
              className="p-1 -mt-1 -mr-1 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
            {status === 'subscribed'
              ? 'Vei primi alerte instant când adăugăm filme noi în catalog.'
              : status === 'denied'
                ? 'Notificările au fost blocate din browser. Le poți activa oricând din setări.'
                : status === 'error'
                  ? 'Nu am putut activa notificările acum. Încearcă mai târziu.'
                  : 'Te anunțăm instant pe telefon sau PC când adăugăm filme noi, chiar și când nu ești pe site.'}
          </p>

          {status !== 'subscribed' && status !== 'denied' && (
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleEnable()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#e50914] hover:bg-[#f40612] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5" />}
                Activează
              </button>
              <button
                type="button"
                onClick={dismiss}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                Nu acum
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
