'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bell,
  BellOff,
  CheckCircle2,
  Crown,
  Flame,
  HandHeart,
  Heart,
  History,
  MessageSquarePlus,
  Play,
} from 'lucide-react';
import type { PremiumConfig } from '@/lib/premiumConfigTypes';
import { subscribeBrowserPush, unsubscribeBrowserPush } from '@/lib/pushClient';
import {
  getContinueWatchingList,
  getFavoriteSlugs,
  getWatchHistory,
  LIBRARY_CHANGED_EVENT,
  LIBRARY_SYNCED_EVENT,
} from '@/lib/userLibrary';
import { PremiumBenefitIcon } from './PremiumBenefitIcon';
import { BottomNav, SiteFooter, SiteHeader } from './SiteChrome';
import { useUserAuth } from './UserAuthProvider';

export function PremiumPageClient({ initialConfig }: { initialConfig: PremiumConfig }) {
  const { user, loading, openAuthModal } = useUserAuth();
  const [counts, setCounts] = useState({ favorites: 0, history: 0, continueWatching: 0 });
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  const activeBenefits = useMemo(
    () => (Array.isArray(initialConfig.benefits) ? initialConfig.benefits.filter((b) => b.enabled) : []),
    [initialConfig.benefits]
  );

  useEffect(() => {
    const syncCounts = () => {
      setCounts({
        favorites: getFavoriteSlugs().length,
        history: getWatchHistory().length,
        continueWatching: getContinueWatchingList().length,
      });
    };
    syncCounts();
    window.addEventListener(LIBRARY_CHANGED_EVENT, syncCounts);
    window.addEventListener(LIBRARY_SYNCED_EVENT, syncCounts);
    return () => {
      window.removeEventListener(LIBRARY_CHANGED_EVENT, syncCounts);
      window.removeEventListener(LIBRARY_SYNCED_EVENT, syncCounts);
    };
  }, [user]);

  useEffect(() => {
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      navigator.serviceWorker
        .getRegistration('/sw.js')
        .then((reg) => reg?.pushManager.getSubscription())
        .then((sub) => setPushSubscribed(Boolean(sub)))
        .catch(() => undefined);
    }
  }, []);

  const handleTogglePush = async () => {
    setPushBusy(true);
    try {
      if (pushSubscribed) {
        const ok = await unsubscribeBrowserPush();
        if (ok) setPushSubscribed(false);
      } else {
        const res = await subscribeBrowserPush('account');
        if (res === 'subscribed') setPushSubscribed(true);
      }
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--zf-bg)] text-[var(--zf-text)] flex flex-col">
      <SiteHeader activeNav="premium" />

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
        {!loading && user ? (
          /* Signed-in Member Hub */
          <section className="rounded-3xl border border-[#f5b800]/35 bg-gradient-to-br from-[#f5b800]/10 via-[var(--zf-surface)] to-[var(--zf-surface)] p-6 sm:p-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#f5b800]/15 border border-[#f5b800]/40 text-xs font-extrabold text-[#f5b800]">
                    <Crown className="w-3.5 h-3.5" />
                    {initialConfig.badge}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-xs font-bold text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    ACTIV
                  </span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--zf-text)]">
                  Bine ai venit, {user.displayName || user.email?.split('@')[0] || 'membru'}!
                </h1>
                <p className="text-sm text-[var(--zf-muted)]">
                  {user.email} · Toate beneficiile Premium Gratuit sunt active pe contul tău.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 shrink-0">
                <div className="px-4 py-3 rounded-2xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-center">
                  <p className="font-mono text-xl sm:text-2xl font-extrabold text-[#f5b800] tabular-nums">
                    {counts.favorites}
                  </p>
                  <p className="text-[11px] text-[var(--zf-muted)] mt-0.5">Favorite</p>
                </div>
                <div className="px-4 py-3 rounded-2xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-center">
                  <p className="font-mono text-xl sm:text-2xl font-extrabold text-[var(--zf-text)] tabular-nums">
                    {counts.history}
                  </p>
                  <p className="text-[11px] text-[var(--zf-muted)] mt-0.5">În istoric</p>
                </div>
                <div className="px-4 py-3 rounded-2xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-center">
                  <p className="font-mono text-xl sm:text-2xl font-extrabold text-emerald-400 tabular-nums">
                    {counts.continueWatching}
                  </p>
                  <p className="text-[11px] text-[var(--zf-muted)] mt-0.5">De reluat</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <Link
                href="/?view=favorites"
                className="group p-4 rounded-2xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] hover:border-[#f5b800]/60 transition-colors space-y-1.5"
              >
                <Heart className="w-5 h-5 text-[#f5b800]" />
                <p className="text-sm font-bold text-[var(--zf-text)] group-hover:text-[#f5b800] transition-colors">
                  Gestionează Favorite
                </p>
                <p className="text-xs text-[var(--zf-muted)]">Filmele și serialele salvate</p>
              </Link>

              <Link
                href="/?view=history"
                className="group p-4 rounded-2xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] hover:border-[#f5b800]/60 transition-colors space-y-1.5"
              >
                <History className="w-5 h-5 text-sky-400" />
                <p className="text-sm font-bold text-[var(--zf-text)] group-hover:text-[#f5b800] transition-colors">
                  Istoric & Reluare
                </p>
                <p className="text-xs text-[var(--zf-muted)]">Continuă exact de unde ai rămas</p>
              </Link>

              <Link
                href="/adult-zone"
                className="group p-4 rounded-2xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] hover:border-rose-500/60 transition-colors space-y-1.5"
              >
                <Flame className="w-5 h-5 text-rose-500" />
                <p className="text-sm font-bold text-[var(--zf-text)] group-hover:text-rose-400 transition-colors">
                  Adult Zone (18+)
                </p>
                <p className="text-xs text-[var(--zf-muted)]">Acces deblocat cu cont</p>
              </Link>

              <Link
                href="/doneaza"
                className="group p-4 rounded-2xl bg-gradient-to-br from-[#f5b800]/14 via-[var(--zf-surface-2)] to-[var(--zf-surface-2)] border border-[#f5b800]/40 hover:border-[#f5b800] transition-all hover:-translate-y-0.5 space-y-1.5"
              >
                <HandHeart className="w-5 h-5 text-[#f5b800]" />
                <p className="text-sm font-bold text-[#f5b800] transition-colors">
                  Donează
                </p>
                <p className="text-xs text-[var(--zf-muted)]">Susține serverele (PayPal & Paysafecard)</p>
              </Link>

              <Link
                href="/cere-film"
                className="group p-4 rounded-2xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] hover:border-[#f5b800]/60 transition-colors space-y-1.5"
              >
                <MessageSquarePlus className="w-5 h-5 text-amber-300" />
                <p className="text-sm font-bold text-[var(--zf-text)] group-hover:text-[#f5b800] transition-colors">
                  Cere un film
                </p>
                <p className="text-xs text-[var(--zf-muted)]">Propune titluri noi</p>
              </Link>

              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void handleTogglePush()}
                className="group text-left p-4 rounded-2xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] hover:border-[#f5b800]/60 transition-colors space-y-1.5 cursor-pointer disabled:opacity-60"
              >
                {pushSubscribed ? (
                  <BellOff className="w-5 h-5 text-[var(--zf-muted)]" />
                ) : (
                  <Bell className="w-5 h-5 text-emerald-400" />
                )}
                <p className="text-sm font-bold text-[var(--zf-text)] group-hover:text-[#f5b800] transition-colors">
                  {pushSubscribed ? 'Oprește alertele' : 'Activează alertele'}
                </p>
                <p className="text-xs text-[var(--zf-muted)]">
                  {pushSubscribed ? 'Notificări Push active' : 'Primești alertă la filme noi'}
                </p>
              </button>
            </div>
          </section>
        ) : (
          /* Signed-out Hero */
          <section className="rounded-3xl border border-[#f5b800]/35 bg-gradient-to-br from-[#f5b800]/12 via-[var(--zf-surface)] to-[var(--zf-surface)] p-6 sm:p-10 text-center space-y-5">
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#f5b800]/15 border border-[#f5b800]/40 text-xs font-extrabold tracking-wide text-[#f5b800]">
                <Crown className="w-4 h-4" />
                {initialConfig.badge}
              </span>
            </div>

            <div className="max-w-2xl mx-auto space-y-3">
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[var(--zf-text)] leading-tight">
                {initialConfig.title}
              </h1>
              {initialConfig.subtitle && (
                <p className="text-sm sm:text-base text-[var(--zf-muted)] leading-relaxed">
                  {initialConfig.subtitle}
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => openAuthModal('register')}
                className="w-full sm:w-auto px-7 h-12 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Crown className="w-4 h-4" />
                {initialConfig.ctaText}
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="w-full sm:w-auto px-6 h-12 rounded-xl bg-[var(--zf-surface-2)] hover:bg-[var(--zf-surface-hover)] border border-[var(--zf-border-strong)] text-sm font-bold text-[var(--zf-text)] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                Am deja cont
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {initialConfig.footerNote && (
              <p className="text-xs text-[var(--zf-muted)] pt-1">{initialConfig.footerNote}</p>
            )}
          </section>
        )}

        {/* Active Benefits Grid */}
        {activeBenefits.length > 0 && (
          <section className="space-y-5">
            <div className="space-y-1">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--zf-accent-text)]">
                BENEFICII INCLUSE
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[var(--zf-text)]">
                Tot ce primești gratuit cu un cont ZonaFilme
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeBenefits.map((benefit) => (
                <div
                  key={benefit.id}
                  className="rounded-2xl border border-[var(--zf-border)] bg-[var(--zf-surface)] p-5 space-y-3"
                >
                  <span className="w-10 h-10 rounded-xl bg-[#f5b800]/15 border border-[#f5b800]/30 text-[#f5b800] flex items-center justify-center">
                    <PremiumBenefitIcon icon={benefit.icon} className="w-5 h-5" />
                  </span>
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-[var(--zf-text)]">{benefit.title}</h3>
                    {benefit.description && (
                      <p className="text-xs sm:text-sm text-[var(--zf-muted)] leading-relaxed">
                        {benefit.description}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Visual preview strip */}
        {!user && (
          <section className="rounded-2xl border border-[var(--zf-border)] bg-[var(--zf-surface)] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="font-display text-lg font-extrabold text-[var(--zf-text)]">
                Cum îți gestionezi filmele după înregistrare
              </h2>
              <Link
                href="/"
                className="text-xs font-semibold text-[var(--zf-accent-text)] hover:underline inline-flex items-center gap-1"
              >
                Explorează catalogul
                <Play className="w-3 h-3 fill-current" />
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { icon: Heart, title: 'Favoritele mele', text: 'Salvezi filmele preferate și le găsești instant în tabul Favorite.' },
                { icon: History, title: 'Istoric & Reluare', text: 'Progresul de vizionare se salvează automat pentru fiecare film.' },
                { icon: Flame, title: 'Adult Zone 18+', text: 'Acces complet la secțiunea pentru adulți disponibilă doar cu cont.' },
                { icon: Bell, title: 'Notificări filme noi', text: 'Alerte rapide direct în browser când adăugăm titluri noi.' },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="p-4 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] space-y-1.5"
                  >
                    <Icon className="w-4 h-4 text-[#f5b800]" />
                    <p className="text-sm font-bold text-[var(--zf-text)]">{item.title}</p>
                    <p className="text-xs text-[var(--zf-muted)] leading-relaxed">{item.text}</p>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <SiteFooter />
      <BottomNav activeTab="none" />
    </div>
  );
}
