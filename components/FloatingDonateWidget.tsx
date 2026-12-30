'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, HandHeart, Heart, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { DonationsConfig } from '@/lib/donationsConfigTypes';

const DISMISS_KEY = 'zf_donate_float_dismissed_v1';

export function FloatingDonateWidget({ initialConfig }: { initialConfig: DonationsConfig }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === '1') {
        const t = window.setTimeout(() => setDismissed(true), 0);
        return () => window.clearTimeout(t);
      }
    } catch {
      // ignore storage errors
    }
    return undefined;
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeMethods = useMemo(
    () => (Array.isArray(initialConfig.methods) ? initialConfig.methods.filter((m) => m.enabled) : []),
    [initialConfig.methods]
  );

  const hiddenRoute =
    !pathname ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/doneaza') ||
    pathname.startsWith('/embed');

  if (
    hiddenRoute ||
    dismissed ||
    !initialConfig.enabled ||
    !initialConfig.floatingEnabled
  ) {
    return null;
  }

  const goalPct =
    initialConfig.goalTargetRon > 0
      ? Math.min(100, Math.round((initialConfig.goalCurrentRon / initialConfig.goalTargetRon) * 100))
      : 0;

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen(false);
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  };

  return (
    <div
      ref={wrapRef}
      className="fixed bottom-20 lg:bottom-6 left-4 sm:left-6 z-40 flex flex-col items-start gap-3"
    >
      {open && (
        <div className="zf-donate-popover w-[300px] sm:w-[328px] rounded-3xl border border-[#f5b800]/40 bg-[var(--zf-surface)]/92 backdrop-blur-2xl shadow-[0_20px_60px_rgba(0,0,0,0.65),0_0_40px_rgba(245,184,0,0.16)] p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#f5b800]/15 border border-[#f5b800]/35 text-[10px] font-extrabold uppercase tracking-wider text-[#f5b800]">
                <Sparkles className="w-3 h-3" />
                {initialConfig.badge}
              </span>
              <p className="font-display text-sm sm:text-base font-extrabold text-[var(--zf-text)] leading-snug">
                Ținem ZonaFilme rapid și gratuit
              </p>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                Fără reclame ca pe alte site-uri!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Închide panoul de donații"
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--zf-muted)] hover:text-[var(--zf-text)] hover:bg-[var(--zf-surface-2)] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {initialConfig.goalEnabled && (
            <div className="rounded-2xl bg-[var(--zf-surface-2)]/90 border border-[var(--zf-border)] p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[var(--zf-text-soft)] truncate pr-2">
                  Obiectiv lunar servere
                </span>
                <span className="font-mono font-extrabold text-[#f5b800] tabular-nums shrink-0">
                  {goalPct}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-black/35 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#f5b800] via-amber-400 to-rose-400 transition-all duration-500"
                  style={{ width: `${goalPct}%` }}
                />
              </div>
              <p className="text-[10px] text-[var(--zf-muted)] font-mono tabular-nums">
                {initialConfig.goalCurrentRon} / {initialConfig.goalTargetRon} RON strânși luna aceasta
              </p>
            </div>
          )}

          {activeMethods.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {activeMethods.slice(0, 4).map((m) => (
                <span
                  key={m.id}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-[11px] font-semibold text-[var(--zf-text-soft)]"
                >
                  <Heart className="w-3 h-3 text-[#f5b800]" />
                  {m.name}
                </span>
              ))}
            </div>
          )}

          {initialConfig.suggestedAmounts.length > 0 && (
            <div className="grid grid-cols-4 gap-1.5">
              {initialConfig.suggestedAmounts.slice(0, 4).map((amt) => (
                <Link
                  key={amt}
                  href={`/doneaza?suma=${amt}`}
                  onClick={() => setOpen(false)}
                  className="py-1.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] hover:border-[#f5b800]/65 hover:text-[#f5b800] text-center text-xs font-extrabold text-[var(--zf-text)] transition-all hover:-translate-y-0.5"
                >
                  {amt} lei
                </Link>
              ))}
            </div>
          )}

          <Link
            href="/doneaza"
            onClick={() => setOpen(false)}
            className="zf-donate-shimmer w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-gradient-to-r from-[#f5b800] via-amber-400 to-[#f5b800] text-[#111318] text-xs sm:text-sm font-extrabold shadow-[0_8px_24px_rgba(245,184,0,0.35)] hover:brightness-105 transition-all"
          >
            <HandHeart className="w-4 h-4 shrink-0" />
            <span>Mergi la pagina de donații</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </Link>
        </div>
      )}

      <div className="relative group zf-donate-float">
        {/* Soft ambient pulsing halo */}
        <span
          aria-hidden="true"
          className="absolute -inset-1 rounded-full bg-gradient-to-r from-[#f5b800]/55 via-amber-400/40 to-rose-500/45 blur-md opacity-70 group-hover:opacity-100 transition-opacity pointer-events-none"
        />

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title={initialConfig.floatingHint || 'Susține ZonaFilme'}
          className="zf-donate-shimmer relative inline-flex items-center gap-2 pl-3.5 pr-4 py-2.5 rounded-full bg-gradient-to-r from-[#f5b800] via-amber-400 to-[#ffd24c] text-[#111318] border border-amber-200/70 shadow-[0_12px_32px_rgba(0,0,0,0.55),0_0_24px_rgba(245,184,0,0.38)] font-extrabold text-xs sm:text-sm cursor-pointer transition-transform active:scale-95"
        >
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#111318]/12 shrink-0">
            <HandHeart className="w-4 h-4" />
          </span>
          <span className="whitespace-nowrap">{initialConfig.floatingLabel || 'Donează'}</span>
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Ascunde butonul Donează pentru această sesiune"
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#14161f] border border-white/25 text-white/80 hover:text-white hover:bg-rose-600 hover:border-rose-400 inline-flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer shadow-md"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}
