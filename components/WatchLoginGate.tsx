'use client';

import React, { useEffect } from 'react';
import { CheckCircle2, Lock, Play, ShieldCheck, Sparkles, X } from 'lucide-react';
import { getTmdbImageProps } from '@/lib/mediaUrl';

interface WatchAuthPromptModalProps {
  open: boolean;
  title?: string;
  mediaType?: 'movie' | 'series';
  onClose: () => void;
  onLogin: () => void;
  onRegister: () => void;
}

export function WatchAuthPromptModal({
  open,
  title,
  mediaType = 'movie',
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

  const mediaWord = mediaType === 'series' ? 'episodul' : 'filmul';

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
          aria-label="Închide fereastra"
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
          Ai nevoie de un cont gratuit pentru a viziona
        </h2>

        {title && (
          <p className="mt-1 text-xs font-medium text-[#f5b800] truncate">
            {title}
          </p>
        )}

        <p className="mt-3 text-xs sm:text-sm text-zinc-300 leading-relaxed">
          Creează un cont gratuit în 10 secunde (sau intră în cont) și {mediaWord} va porni imediat!
          ZonaFilme este <strong className="text-white">100% gratis și fără reclame</strong> — contul
          gratuit ne ajută să protejăm serverele și să păstrăm redarea rapidă.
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
            Redare rapidă HD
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
            <Play className="w-4 h-4 fill-current" />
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
        </div>
      </div>
    </div>
  );
}

interface WatchPlayerPreviewGateProps {
  title: string;
  subtitleLabel?: string;
  poster?: string;
  backdrop?: string;
  onRequestWatch: () => void;
}

export function WatchPlayerPreviewGate({
  title,
  subtitleLabel = 'Apasă Play pentru a începe',
  poster,
  backdrop,
  onRequestWatch,
}: WatchPlayerPreviewGateProps) {
  return (
    <button
      type="button"
      onClick={onRequestWatch}
      aria-label={`Redă ${title} (cont gratuit necesar)`}
      className="w-full aspect-video bg-[#0B0D13] border border-[var(--zf-border)] rounded-2xl overflow-hidden relative shadow-2xl group cursor-pointer block text-center"
    >
      {backdrop ? (
        (() => {
          const bd = getTmdbImageProps(backdrop, 'backdrop');
          return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={bd.src || backdrop}
              srcSet={bd.srcSet}
              sizes={bd.sizes}
              alt={title}
              width={1280}
              height={720}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:opacity-90 transition-opacity"
            />
          );
        })()
      ) : poster ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getTmdbImageProps(poster, 'poster_sm').src || poster}
            alt=""
            width={300}
            height={450}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-40 blur-2xl scale-125 pointer-events-none"
          />
          {(() => {
            const p = getTmdbImageProps(poster, 'poster_lg');
            return (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={p.src || poster}
                srcSet={p.srcSet}
                sizes={p.sizes}
                alt={title}
                width={300}
                height={450}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                referrerPolicy="no-referrer"
                className="relative mx-auto h-[88%] max-w-[46%] object-contain rounded-lg shadow-2xl border border-white/15"
              />
            );
          })()}
        </>
      ) : null}

      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/55 group-hover:via-black/35 transition-colors" />

      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-4 gap-3.5">
        <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#f5b800] group-hover:bg-[#ffca28] text-[#111318] flex items-center justify-center shadow-2xl transition-transform group-hover:scale-105">
          <Play className="w-7 h-7 sm:w-9 sm:h-9 fill-current ml-1" />
        </span>

        <div className="flex flex-col items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black/75 border border-white/20 backdrop-blur-md text-white text-xs sm:text-sm font-semibold shadow-xl">
            <Lock className="w-3.5 h-3.5 text-[#f5b800] shrink-0" />
            <span>Cont gratuit necesar · 100% gratis și fără reclame</span>
          </span>
          {subtitleLabel && (
            <span className="text-[11px] sm:text-xs text-zinc-200/90 font-medium drop-shadow">
              {subtitleLabel}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
