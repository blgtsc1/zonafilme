'use client';

import React, { useEffect } from 'react';
import { CheckCircle2, Clock, ShieldCheck, Sparkles, UserPlus, X } from 'lucide-react';

export const WATCH_NUDGE_STORAGE_KEY = 'zf_watch_nudge_dismissed_v1';

interface WatchAuthPromptModalProps {
  open: boolean;
  title?: string;
  onClose: () => void;
  onLogin: () => void;
  onRegister: () => void;
}

export function WatchAuthPromptModal({
  open,
  title,
  onClose,
  onLogin,
  onRegister,
}: WatchAuthPromptModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="zf-watch-auth-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-2xl border border-[#f5b800]/35 bg-[#12151E] p-6 sm:p-7 text-center shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Închide mesajul"
          className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="mx-auto mb-3.5 w-14 h-14 rounded-2xl bg-[#f5b800]/15 border border-[#f5b800]/35 flex items-center justify-center text-[#f5b800] shadow-lg">
          <ShieldCheck className="w-7 h-7" />
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-[11px] font-extrabold uppercase tracking-wider mb-3">
          <Sparkles className="w-3.5 h-3.5" />
          100% Gratis · Fără reclame
        </span>

        <h2
          id="zf-watch-auth-modal-title"
          className="font-display text-xl sm:text-2xl font-extrabold text-white tracking-tight"
        >
          Creează-ți un cont gratuit acum!
        </h2>

        {title && (
          <p className="mt-1 text-xs font-medium text-[#f5b800] truncate">
            {title}
          </p>
        )}

        <p className="mt-3 text-xs sm:text-sm text-zinc-300 leading-relaxed">
          În curând vizionarea fără cont nu va mai fi disponibilă pe ZonaFilme. Fă-ți un cont
          gratuit în 10 secunde ca să păstrezi accesul nelimitat — site-ul este{' '}
          <strong className="text-white">100% gratis și fără reclame enervante!</strong>
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold text-zinc-200">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            100% Gratis
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            Fără reclame
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            Istoric & Favorite
          </span>
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onRegister();
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-sm font-extrabold shadow-lg shadow-amber-950/30 transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Creează cont gratuit
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogin();
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-zinc-100 text-sm font-semibold transition-colors cursor-pointer"
          >
            Am deja cont — Intră în cont
          </button>
          <button
            type="button"
            onClick={onClose}
            className="mt-1 text-xs text-zinc-400 hover:text-zinc-200 underline underline-offset-4 transition-colors cursor-pointer"
          >
            Continuă vizionarea fără cont
          </button>
        </div>
      </div>
    </div>
  );
}

interface WatchAccountNoticeBannerProps {
  onRegister: () => void;
  onLogin: () => void;
}

export function WatchAccountNoticeBanner({
  onRegister,
  onLogin,
}: WatchAccountNoticeBannerProps) {
  return (
    <div className="rounded-xl border border-[#f5b800]/30 bg-[#f5b800]/10 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
      <div className="flex items-start sm:items-center gap-2 text-[var(--zf-text)]">
        <Clock className="w-4 h-4 text-[#f5b800] shrink-0 mt-0.5 sm:mt-0" />
        <p className="leading-snug">
          <strong className="text-[#f5b800]">În curând</strong> vizionarea nu va mai fi
          disponibilă fără cont — creează un cont gratuit acum (site{' '}
          <strong>100% gratis și fără reclame</strong>).
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onRegister}
          className="px-3 py-1.5 rounded-lg bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] font-bold transition-colors whitespace-nowrap cursor-pointer"
        >
          Creează cont gratuit
        </button>
        <button
          type="button"
          onClick={onLogin}
          className="px-3 py-1.5 rounded-lg border border-[var(--zf-border)] bg-[var(--zf-surface)] hover:border-[#f5b800]/60 text-[var(--zf-text)] font-semibold transition-colors whitespace-nowrap cursor-pointer"
        >
          Intră în cont
        </button>
      </div>
    </div>
  );
}
