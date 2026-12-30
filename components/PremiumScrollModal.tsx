'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Crown, X } from 'lucide-react';
import type { PremiumConfig } from '@/lib/premiumConfigTypes';
import { PremiumBenefitIcon } from './PremiumBenefitIcon';
import { useUserAuth } from './UserAuthProvider';

const DISMISS_AT_KEY = 'zf_premium_modal_dismissed_at_v1';
const DISMISS_SESSION_KEY = 'zf_premium_modal_session_v1';

interface PremiumScrollModalProps {
  config: PremiumConfig;
  isHomeDefaultView: boolean;
}

function isCoolingDown(cooldownHours: number): boolean {
  if (typeof window === 'undefined') return true;
  try {
    if (cooldownHours <= 0) {
      return window.sessionStorage.getItem(DISMISS_SESSION_KEY) === '1';
    }
    const raw = Number(window.localStorage.getItem(DISMISS_AT_KEY) || '0');
    if (!Number.isFinite(raw) || raw <= 0) return false;
    return Date.now() - raw < cooldownHours * 3600 * 1000;
  } catch {
    return false;
  }
}

function markDismissed(cooldownHours: number): void {
  if (typeof window === 'undefined') return;
  try {
    if (cooldownHours <= 0) {
      window.sessionStorage.setItem(DISMISS_SESSION_KEY, '1');
    } else {
      window.localStorage.setItem(DISMISS_AT_KEY, String(Date.now()));
    }
  } catch {
    // ignore storage errors
  }
}

export function PremiumScrollModal({ config, isHomeDefaultView }: PremiumScrollModalProps) {
  const pathname = usePathname() || '/';
  const { user, loading, openAuthModal } = useUserAuth();
  const [open, setOpen] = useState(false);

  const activeBenefits = useMemo(
    () => (Array.isArray(config.benefits) ? config.benefits.filter((b) => b.enabled).slice(0, 6) : []),
    [config.benefits]
  );

  const eligible =
    isHomeDefaultView &&
    pathname === '/' &&
    Boolean(config.enabled) &&
    Boolean(config.popupEnabled) &&
    activeBenefits.length > 0 &&
    !loading &&
    !user;

  const handleDismiss = useCallback(() => {
    markDismissed(config.cooldownHours);
    setOpen(false);
  }, [config.cooldownHours]);

  // Close immediately when user signs in or leaves the eligible home view (handled via derived guard below)

  // Attach scroll trigger strictly on the homepage for signed-out visitors
  useEffect(() => {
    if (!eligible || open) return;
    if (isCoolingDown(config.cooldownHours)) return;

    let triggered = false;
    const onScroll = () => {
      if (triggered) return;
      const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
      if (scrollY < 240) return;
      const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const pct = (scrollY / scrollable) * 100;
      if (pct >= config.scrollTriggerPercent) {
        triggered = true;
        setOpen(true);
        window.removeEventListener('scroll', onScroll);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [eligible, open, config.cooldownHours, config.scrollTriggerPercent]);

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, handleDismiss]);

  if (!open || !eligible) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={handleDismiss}
      role="dialog"
      aria-modal="true"
      aria-label={config.title || 'Cont Premium Gratuit'}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#f5b800]/40 bg-[var(--zf-surface)] shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top golden accent bar */}
        <div
          className="h-1 w-full bg-gradient-to-r from-[#f5b800]/60 via-[#f5b800] to-amber-300/80"
          aria-hidden="true"
        />

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Închide fereastra"
          className="absolute top-4 right-4 p-1.5 rounded-full text-[var(--zf-muted)] hover:text-[var(--zf-text)] hover:bg-[var(--zf-surface-2)] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Header */}
          <div className="space-y-2.5 pr-8">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#f5b800]/15 border border-[#f5b800]/35 text-[11px] font-extrabold tracking-wide text-[#f5b800]">
              <Crown className="w-3.5 h-3.5" />
              {config.badge}
            </span>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[var(--zf-text)] leading-tight">
              {config.title}
            </h2>
            {config.subtitle && (
              <p className="text-xs sm:text-sm text-[var(--zf-muted)] leading-relaxed">
                {config.subtitle}
              </p>
            )}
          </div>

          {/* Benefits grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {activeBenefits.map((benefit) => (
              <div
                key={benefit.id}
                className="flex items-start gap-3 p-3 rounded-xl bg-[var(--zf-surface-2)]/80 border border-[var(--zf-border)]"
              >
                <span className="w-8 h-8 rounded-lg bg-[#f5b800]/15 border border-[#f5b800]/30 text-[#f5b800] flex items-center justify-center shrink-0 mt-0.5">
                  <PremiumBenefitIcon icon={benefit.icon} className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[var(--zf-text)] leading-snug">
                    {benefit.title}
                  </p>
                  {benefit.description && (
                    <p className="mt-0.5 text-[11px] text-[var(--zf-muted)] leading-snug">
                      {benefit.description}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Actions */}
          <div className="space-y-3 pt-1">
            <button
              type="button"
              onClick={() => {
                handleDismiss();
                openAuthModal('register');
              }}
              className="w-full h-11 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Crown className="w-4 h-4" />
              {config.ctaText}
            </button>

            <div className="flex items-center justify-between gap-3 text-xs">
              <Link
                href="/premium"
                onClick={handleDismiss}
                className="font-semibold text-[var(--zf-accent-text)] hover:underline"
              >
                {config.secondaryText || 'Vezi toate beneficiile'}
              </Link>
              <button
                type="button"
                onClick={handleDismiss}
                className="text-[var(--zf-muted)] hover:text-[var(--zf-text)] transition-colors cursor-pointer"
              >
                Mai târziu
              </button>
            </div>

            {config.footerNote && (
              <p className="text-center text-[11px] text-[var(--zf-muted)] border-t border-[var(--zf-border)] pt-3">
                {config.footerNote}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
