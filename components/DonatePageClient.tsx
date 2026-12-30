'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  ExternalLink,
  HandHeart,
  Heart,
  KeyRound,
  Landmark,
  Loader2,
  MessageCircle,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Wallet,
} from 'lucide-react';
import type {
  DonationMethodItem,
  DonationMethodType,
  DonationsConfig,
} from '@/lib/donationsConfigTypes';
import { BottomNav, SiteFooter, SiteHeader } from './SiteChrome';
import { useUserAuth } from './UserAuthProvider';

function MethodIcon({ type, className }: { type: DonationMethodType; className?: string }) {
  switch (type) {
    case 'paypal':
      return <Wallet className={className} />;
    case 'paysafecard':
      return <KeyRound className={className} />;
    case 'revolut':
      return <Smartphone className={className} />;
    case 'bank':
      return <Landmark className={className} />;
    case 'card':
      return <CreditCard className={className} />;
    case 'crypto':
      return <Coins className={className} />;
    default:
      return <Heart className={className} />;
  }
}

function getMethodAccent(type: DonationMethodType, highlighted: boolean) {
  if (type === 'paypal') {
    return {
      border: highlighted ? 'border-[#f5b800]/65' : 'border-sky-400/35 hover:border-sky-400/70',
      glow: 'hover:shadow-[0_24px_60px_rgba(14,165,233,0.18)]',
      iconBg: 'bg-sky-500/15 text-sky-300 border-sky-400/35',
      cta: 'bg-gradient-to-r from-[#f5b800] via-amber-400 to-[#ffd24c] text-[#111318] shadow-[0_10px_28px_rgba(245,184,0,0.34)] hover:brightness-105',
      bg: 'from-sky-500/10 via-[var(--zf-surface)]/92 to-[var(--zf-surface)]/95',
    };
  }
  if (type === 'paysafecard') {
    return {
      border: highlighted ? 'border-[#f5b800]/65' : 'border-cyan-400/35 hover:border-cyan-400/70',
      glow: 'hover:shadow-[0_24px_60px_rgba(34,211,238,0.18)]',
      iconBg: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/35',
      cta: 'bg-gradient-to-r from-cyan-400 to-sky-400 text-[#071520] shadow-[0_10px_28px_rgba(34,211,238,0.30)] hover:brightness-105',
      bg: 'from-cyan-500/10 via-[var(--zf-surface)]/92 to-[var(--zf-surface)]/95',
    };
  }
  if (type === 'revolut') {
    return {
      border: highlighted ? 'border-[#f5b800]/65' : 'border-indigo-400/35 hover:border-indigo-400/70',
      glow: 'hover:shadow-[0_24px_60px_rgba(129,140,248,0.18)]',
      iconBg: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/35',
      cta: 'bg-gradient-to-r from-indigo-400 to-violet-400 text-[#0f0f1a] shadow-[0_10px_28px_rgba(129,140,248,0.28)] hover:brightness-105',
      bg: 'from-indigo-500/10 via-[var(--zf-surface)]/92 to-[var(--zf-surface)]/95',
    };
  }
  if (type === 'bank') {
    return {
      border: highlighted ? 'border-[#f5b800]/65' : 'border-emerald-400/35 hover:border-emerald-400/70',
      glow: 'hover:shadow-[0_24px_60px_rgba(52,211,153,0.18)]',
      iconBg: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
      cta: 'bg-gradient-to-r from-emerald-400 to-teal-400 text-[#061b14] shadow-[0_10px_28px_rgba(52,211,153,0.28)] hover:brightness-105',
      bg: 'from-emerald-500/10 via-[var(--zf-surface)]/92 to-[var(--zf-surface)]/95',
    };
  }
  if (type === 'crypto') {
    return {
      border: highlighted ? 'border-[#f5b800]/65' : 'border-orange-400/35 hover:border-orange-400/70',
      glow: 'hover:shadow-[0_24px_60px_rgba(251,146,60,0.18)]',
      iconBg: 'bg-orange-500/15 text-orange-300 border-orange-400/35',
      cta: 'bg-gradient-to-r from-orange-400 to-amber-400 text-[#1b1006] shadow-[0_10px_28px_rgba(251,146,60,0.28)] hover:brightness-105',
      bg: 'from-orange-500/10 via-[var(--zf-surface)]/92 to-[var(--zf-surface)]/95',
    };
  }
  return {
    border: highlighted ? 'border-[#f5b800]/65' : 'border-rose-400/35 hover:border-rose-400/70',
    glow: 'hover:shadow-[0_24px_60px_rgba(244,63,94,0.18)]',
    iconBg: 'bg-rose-500/15 text-rose-300 border-rose-400/35',
    cta: 'bg-gradient-to-r from-[#f5b800] via-amber-400 to-[#ffd24c] text-[#111318] shadow-[0_10px_28px_rgba(245,184,0,0.34)] hover:brightness-105',
    bg: 'from-rose-500/10 via-[var(--zf-surface)]/92 to-[var(--zf-surface)]/95',
  };
}

const RON_PER_EUR = 5;

function ronToEurAmount(ron: number): number {
  return Math.max(1, Math.round((ron / RON_PER_EUR) * 100) / 100);
}

function extractPayPalMeUsername(rawUrl: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const segments = parsed.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
    if (host === 'paypal.me' && segments.length === 1) {
      return segments[0];
    }
    if (host === 'paypal.com' && segments.length === 2 && segments[0].toLowerCase() === 'paypalme') {
      return segments[1];
    }
    return null;
  } catch {
    return null;
  }
}

function isPayPalMeUrl(rawUrl: string): boolean {
  return extractPayPalMeUsername(rawUrl) !== null;
}

function buildEffectiveActionUrl(rawUrl: string, selectedAmountRon: number | null): string {
  if (!rawUrl) return '';
  if (!selectedAmountRon || selectedAmountRon <= 0) return rawUrl;
  const username = extractPayPalMeUsername(rawUrl);
  if (username) {
    const eur = ronToEurAmount(selectedAmountRon);
    return `https://www.paypal.me/${username}/${eur}EUR`;
  }
  return rawUrl;
}

export function DonatePageClient({ initialConfig }: { initialConfig: DonationsConfig }) {
  const { user } = useUserAuth();
  const formRef = useRef<HTMLElement | null>(null);

  const activeMethods = useMemo(
    () => (Array.isArray(initialConfig.methods) ? initialConfig.methods.filter((m) => m.enabled) : []),
    [initialConfig.methods]
  );

  const [selectedAmount, setSelectedAmount] = useState<number | null>(
    initialConfig.suggestedAmounts[1] || initialConfig.suggestedAmounts[0] || 25
  );
  const [customAmount, setCustomAmount] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const defaultFormMethod = useMemo(() => {
    const pinMethod = activeMethods.find((m) => m.acceptsPinSubmission);
    return pinMethod || activeMethods[0] || null;
  }, [activeMethods]);

  const [formMethodId, setFormMethodId] = useState(defaultFormMethod?.id || '');
  const [donorName, setDonorName] = useState('');
  const [donorEmail, setDonorEmail] = useState('');
  const [codeOrNote, setCodeOrNote] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const rawSuma = Number(params.get('suma'));
      if (Number.isFinite(rawSuma) && rawSuma > 0 && rawSuma <= 50_000) {
        const rounded = Math.round(rawSuma);
        const timer = window.setTimeout(() => {
          setSelectedAmount(rounded);
          setCustomAmount(String(rounded));
        }, 0);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // ignore
    }
    return undefined;
  }, []);

  const effectiveAmountNumber = useMemo(() => {
    const parsed = Number(customAmount.trim());
    if (customAmount.trim() && Number.isFinite(parsed) && parsed > 0) {
      return Math.round(parsed);
    }
    return selectedAmount;
  }, [customAmount, selectedAmount]);

  const selectedFormMethod: DonationMethodItem | null = useMemo(() => {
    return activeMethods.find((m) => m.id === formMethodId) || defaultFormMethod;
  }, [activeMethods, defaultFormMethod, formMethodId]);

  const goalPct =
    initialConfig.goalTargetRon > 0
      ? Math.min(100, Math.round((initialConfig.goalCurrentRon / initialConfig.goalTargetRon) * 100))
      : 0;

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    } catch {
      // ignore
    }
  };

  const scrollToFormWithMethod = (method: DonationMethodItem) => {
    setFormMethodId(method.id);
    setSubmitSuccess('');
    setSubmitError('');
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitSuccess('');

    const cleanNote = codeOrNote.trim();
    if (cleanNote.length < 3) {
      setSubmitError(
        selectedFormMethod?.acceptsPinSubmission
          ? 'Te rugăm să introduci codul PIN Paysafecard (sau mesajul donației).'
          : 'Te rugăm să introduci numele / emailul de pe care ai donat sau un mesaj.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const amountLabel = effectiveAmountNumber ? `${effectiveAmountNumber} RON` : '';
      const res = await fetch('/api/donations/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          methodId: selectedFormMethod?.id || '',
          methodName: selectedFormMethod?.name || 'Donație',
          donorName: (donorName || user?.displayName || '').trim(),
          donorEmail: (donorEmail || user?.email || '').trim(),
          amount: amountLabel,
          codeOrNote: cleanNote,
          website: honeypot,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        setSubmitError(data.error || 'Nu s-a putut trimite confirmarea. Încearcă din nou.');
        return;
      }
      setCodeOrNote('');
      setSubmitSuccess(
        data.message || 'Mulțumim din suflet! Am primit detaliile donației tale.'
      );
    } catch {
      setSubmitError('Eroare de rețea. Verifică conexiunea și încearcă din nou.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--zf-bg)] text-[var(--zf-text)] flex flex-col relative overflow-x-clip">
      {/* Ambient Floating Orbs */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="zf-donate-orb absolute -top-24 left-[8%] w-[380px] h-[380px] rounded-full bg-[#f5b800]/16 blur-[110px]" />
        <div
          className="zf-donate-orb absolute top-[32%] -right-24 w-[420px] h-[420px] rounded-full bg-rose-500/14 blur-[120px]"
          style={{ animationDelay: '-4s' }}
        />
        <div
          className="zf-donate-orb absolute bottom-[10%] left-[25%] w-[360px] h-[360px] rounded-full bg-sky-500/10 blur-[120px]"
          style={{ animationDelay: '-7s' }}
        />
      </div>

      <SiteHeader activeNav="donate" />

      <main className="relative z-10 flex-1 max-w-[1140px] w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 pb-24 space-y-8 sm:space-y-10">
        {!initialConfig.enabled ? (
          <section className="rounded-3xl border border-[var(--zf-border)] bg-[var(--zf-surface)]/85 backdrop-blur-xl p-8 sm:p-12 text-center space-y-4">
            <HandHeart className="w-10 h-10 text-[#f5b800] mx-auto" />
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold">
              Donațiile sunt momentan oprite
            </h1>
            <p className="text-sm text-[var(--zf-muted)] max-w-md mx-auto">
              Îți mulțumim pentru intenție! Revino mai târziu sau bucură-te de catalogul ZonaFilme.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#f5b800] text-[#111318] text-sm font-extrabold"
            >
              Înapoi la filme
            </Link>
          </section>
        ) : (
          <>
            {/* Floating Hero Glass Card */}
            <section className="relative rounded-[2rem] border border-[#f5b800]/35 bg-gradient-to-br from-[#f5b800]/12 via-[var(--zf-surface)]/90 to-rose-500/10 backdrop-blur-2xl shadow-[0_28px_80px_rgba(0,0,0,0.45)] p-6 sm:p-10 text-center space-y-6 overflow-hidden">
              <div className="flex justify-center">
                <span className="zf-donate-float inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#f5b800]/15 border border-[#f5b800]/45 text-xs font-extrabold uppercase tracking-wider text-[#f5b800] shadow-[0_0_24px_rgba(245,184,0,0.22)]">
                  <HandHeart className="w-4 h-4" />
                  {initialConfig.badge}
                </span>
              </div>

              <div className="max-w-2xl mx-auto space-y-3">
                <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight bg-gradient-to-r from-[var(--zf-text)] via-amber-100 to-[#f5b800] bg-clip-text text-transparent">
                  {initialConfig.title}
                </h1>
                {initialConfig.subtitle && (
                  <p className="text-sm sm:text-base text-[var(--zf-text-soft)] leading-relaxed">
                    {initialConfig.subtitle}
                  </p>
                )}
              </div>

              {initialConfig.perkNote && (
                <div className="max-w-xl mx-auto inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-black/25 border border-white/10 text-xs sm:text-sm text-amber-200">
                  <Sparkles className="w-4 h-4 text-[#f5b800] shrink-0" />
                  <span>{initialConfig.perkNote}</span>
                </div>
              )}

              {/* Prominent No-Ads Guarantee Banner */}
              <div className="max-w-2xl mx-auto rounded-2xl border border-emerald-400/35 bg-gradient-to-r from-emerald-500/12 via-emerald-400/8 to-[#f5b800]/10 backdrop-blur-md px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-3 text-center sm:text-left shadow-[0_10px_30px_rgba(16,185,129,0.12)]">
                <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </span>
                <div className="space-y-0.5">
                  <p className="text-xs sm:text-sm font-extrabold text-emerald-300">
                    100% fără reclame enervante
                  </p>
                  <p className="text-xs text-[var(--zf-text-soft)] leading-relaxed">
                    Fiecare donație ne ajută să plătim serverele și să nu punem reclame agresive ca pe alte site-uri de filme!
                  </p>
                </div>
              </div>

              {/* Monthly Server Goal Bar */}
              {initialConfig.goalEnabled && (
                <div className="max-w-xl mx-auto rounded-2xl border border-[#f5b800]/30 bg-[var(--zf-surface-2)]/85 backdrop-blur-md p-4 sm:p-5 space-y-2.5 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-[var(--zf-text)]">
                      {initialConfig.goalLabel}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#f5b800]/15 border border-[#f5b800]/40 font-mono text-xs font-extrabold text-[#f5b800] tabular-nums shrink-0">
                      {goalPct}%
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-black/40 overflow-hidden p-0.5">
                    <div
                      className="zf-donate-shimmer h-full rounded-full bg-gradient-to-r from-[#f5b800] via-amber-400 to-rose-400 transition-all duration-700"
                      style={{ width: `${Math.max(4, goalPct)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-[var(--zf-muted)] font-mono tabular-nums">
                    <span>
                      Strâns: <strong className="text-[var(--zf-text)]">{initialConfig.goalCurrentRon} RON</strong>
                    </span>
                    <span>
                      Obiectiv: <strong className="text-[#f5b800]">{initialConfig.goalTargetRon} RON</strong>
                    </span>
                  </div>
                </div>
              )}

              {/* Suggested Amounts Floating Pills */}
              {initialConfig.suggestedAmounts.length > 0 && (
                <div className="pt-2 space-y-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--zf-muted)]">
                    Alege suma (orientativ)
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
                    {initialConfig.suggestedAmounts.map((amt) => {
                      const active = !customAmount.trim() && selectedAmount === amt;
                      return (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => {
                            setSelectedAmount(amt);
                            setCustomAmount('');
                          }}
                          className={`px-4 sm:px-5 py-2.5 rounded-full text-xs sm:text-sm font-extrabold border transition-all cursor-pointer hover:-translate-y-0.5 ${
                            active
                              ? 'bg-[#f5b800] text-[#111318] border-[#f5b800] shadow-[0_10px_24px_rgba(245,184,0,0.38)]'
                              : 'bg-[var(--zf-surface-2)]/90 text-[var(--zf-text)] border-[var(--zf-border-strong)] hover:border-[#f5b800]/65'
                          }`}
                        >
                          {amt} lei
                        </button>
                      );
                    })}
                    <div className="inline-flex items-center rounded-full bg-[var(--zf-surface-2)]/90 border border-[var(--zf-border-strong)] focus-within:border-[#f5b800] px-3.5 py-1.5">
                      <input
                        type="number"
                        min={1}
                        max={50000}
                        placeholder="Altă sumă"
                        value={customAmount}
                        onChange={(e) => setCustomAmount(e.target.value)}
                        aria-label="Altă sumă în lei"
                        className="w-24 bg-transparent text-xs sm:text-sm font-bold text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none tabular-nums"
                      />
                      <span className="text-[11px] font-bold text-[var(--zf-muted)] ml-1">RON</span>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Floating Payment Methods Grid */}
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 px-1">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[var(--zf-text)]">
                    Alege metoda de donație
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--zf-muted)]">
                    Plăți simple, fără abonament automat · poți suspenda oricând.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                  100% benevol & securizat
                </span>
              </div>

              {activeMethods.length === 0 ? (
                <div className="rounded-3xl border border-[var(--zf-border)] bg-[var(--zf-surface)]/80 p-8 text-center text-sm text-[var(--zf-muted)]">
                  Administratorul nu a activat încă o metodă de plată. Scrie-ne din{' '}
                  <Link href="/contact" className="text-[#f5b800] font-bold hover:underline">
                    Contact
                  </Link>
                  .
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {activeMethods.map((method) => {
                    const accent = getMethodAccent(method.type, method.highlighted);
                    const effectiveUrl = buildEffectiveActionUrl(method.actionUrl, effectiveAmountNumber);
                    const isCopied = copiedId === method.id;

                    return (
                      <article
                        key={method.id}
                        className={`zf-donate-card relative rounded-3xl border bg-gradient-to-br backdrop-blur-xl p-6 sm:p-7 flex flex-col justify-between gap-5 shadow-[0_18px_45px_rgba(0,0,0,0.35)] ${accent.bg} ${accent.border} ${accent.glow}`}
                      >
                        {method.highlighted && (
                          <span className="absolute -top-3 right-5 inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#f5b800] text-[#111318] text-[10px] font-extrabold uppercase tracking-wider shadow-[0_6px_18px_rgba(245,184,0,0.45)]">
                            <Star className="w-3 h-3 fill-[#111318]" />
                            Recomandat
                          </span>
                        )}

                        <div className="space-y-4">
                          <div className="flex items-start gap-3.5">
                            <div
                              className={`w-12 h-12 rounded-2xl border inline-flex items-center justify-center shrink-0 ${accent.iconBg}`}
                            >
                              <MethodIcon type={method.type} className="w-6 h-6" />
                            </div>
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-display text-lg sm:text-xl font-extrabold text-[var(--zf-text)]">
                                  {method.name}
                                </h3>
                                {method.badge && (
                                  <span className="px-2 py-0.5 rounded-full bg-white/8 border border-white/15 text-[10px] font-bold text-[var(--zf-text-soft)]">
                                    {method.badge}
                                  </span>
                                )}
                              </div>
                              {method.description && (
                                <p className="text-xs sm:text-sm text-[var(--zf-muted)] leading-relaxed">
                                  {method.description}
                                </p>
                              )}
                            </div>
                          </div>

                          {method.accountDetails && (
                            <div className="rounded-2xl border border-[var(--zf-border-strong)] bg-black/30 p-3 flex items-center justify-between gap-2">
                              <code className="text-xs sm:text-sm font-mono font-semibold text-[var(--zf-text)] break-all">
                                {method.accountDetails}
                              </code>
                              <button
                                type="button"
                                onClick={() => void handleCopy(method.id, method.accountDetails)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] hover:border-[#f5b800]/60 text-[11px] font-bold text-[var(--zf-text)] shrink-0 cursor-pointer transition-colors"
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                                    Copiat
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    Copiază
                                  </>
                                )}
                              </button>
                            </div>
                          )}

                          {method.instructions && (
                            <p className="text-xs text-[var(--zf-text-soft)]/90 leading-relaxed whitespace-pre-line">
                              {method.instructions}
                            </p>
                          )}
                        </div>

                        <div className="space-y-2 pt-1">
                          {effectiveUrl ? (
                            <a
                              href={effectiveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`zf-donate-shimmer w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-2xl text-sm font-extrabold transition-all ${accent.cta}`}
                            >
                              <MethodIcon type={method.type} className="w-4 h-4 shrink-0" />
                              <span>
                                {method.actionLabel || `Donează prin ${method.name}`}
                                {effectiveAmountNumber
                                  ? method.type === 'paypal' && isPayPalMeUrl(method.actionUrl)
                                    ? ` · ${ronToEurAmount(effectiveAmountNumber)} € (~${effectiveAmountNumber} lei)`
                                    : ` · ${effectiveAmountNumber} lei`
                                  : ''}
                              </span>
                              <ExternalLink className="w-4 h-4 shrink-0" />
                            </a>
                          ) : method.acceptsPinSubmission && initialConfig.confirmationFormEnabled ? (
                            <button
                              type="button"
                              onClick={() => scrollToFormWithMethod(method)}
                              className={`zf-donate-shimmer w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-2xl text-sm font-extrabold transition-all cursor-pointer ${accent.cta}`}
                            >
                              <KeyRound className="w-4 h-4 shrink-0" />
                              <span>{method.actionLabel || `Trimite cod ${method.name}`}</span>
                            </button>
                          ) : initialConfig.confirmationFormEnabled ? (
                            <button
                              type="button"
                              onClick={() => scrollToFormWithMethod(method)}
                              className={`w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-2xl text-sm font-extrabold transition-all cursor-pointer ${accent.cta}`}
                            >
                              <Send className="w-4 h-4 shrink-0" />
                              <span>Confirmă donația {method.name}</span>
                            </button>
                          ) : (
                            <Link
                              href="/contact"
                              className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-2xl border border-[#f5b800]/45 bg-[#f5b800]/10 text-[#f5b800] text-sm font-extrabold hover:bg-[#f5b800] hover:text-[#111318] transition-colors"
                            >
                              Contactează-ne pentru detalii
                            </Link>
                          )}

                          {effectiveUrl && method.acceptsPinSubmission && initialConfig.confirmationFormEnabled && (
                            <button
                              type="button"
                              onClick={() => scrollToFormWithMethod(method)}
                              className="w-full py-2 rounded-xl text-xs font-bold text-[var(--zf-text-soft)] hover:text-[#f5b800] transition-colors cursor-pointer"
                            >
                              Ai deja codul {method.name}? Trimite-l aici ↓
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Floating Confirmation / Paysafecard PIN Form */}
            {initialConfig.confirmationFormEnabled && activeMethods.length > 0 && (
              <section
                ref={formRef}
                className="rounded-3xl border border-[var(--zf-border-strong)] bg-[var(--zf-surface)]/90 backdrop-blur-2xl shadow-[0_24px_65px_rgba(0,0,0,0.4)] p-6 sm:p-8 space-y-5"
              >
                <div className="space-y-1.5">
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[var(--zf-text)] flex items-center gap-2">
                    <Send className="w-5 h-5 text-[#f5b800]" />
                    Trimite cod Paysafecard sau confirmă donația
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--zf-muted)]">
                    Datele trimise aici ajung privat doar în panoul administratorului ZonaFilme.
                  </p>
                </div>

                {submitSuccess ? (
                  <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6 text-center space-y-3">
                    <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                    <p className="text-base font-extrabold text-emerald-300">{submitSuccess}</p>
                    <button
                      type="button"
                      onClick={() => setSubmitSuccess('')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs font-bold text-[var(--zf-text)] cursor-pointer hover:border-[#f5b800]/60"
                    >
                      Trimite încă o confirmare
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Method pills */}
                    <div className="flex flex-wrap gap-2">
                      {activeMethods.map((m) => {
                        const active = selectedFormMethod?.id === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setFormMethodId(m.id)}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-extrabold border transition-all cursor-pointer ${
                              active
                                ? 'bg-[#f5b800] text-[#111318] border-[#f5b800]'
                                : 'bg-[var(--zf-surface-2)] text-[var(--zf-text-soft)] border-[var(--zf-border)] hover:border-[#f5b800]/50'
                            }`}
                          >
                            <MethodIcon type={m.type} className="w-3.5 h-3.5" />
                            <span>{m.name}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Honeypot field */}
                    <input
                      type="text"
                      name="website"
                      tabIndex={-1}
                      autoComplete="off"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                      className="hidden"
                      aria-hidden="true"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <label className="space-y-1.5">
                        <span className="text-xs font-bold text-[var(--zf-text-soft)]">
                          Nume / Poreclă (opțional)
                        </span>
                        <input
                          type="text"
                          value={donorName}
                          onChange={(e) => setDonorName(e.target.value)}
                          placeholder={user?.displayName || 'Ex: Andrei'}
                          maxLength={80}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border-strong)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
                        />
                      </label>

                      <label className="space-y-1.5">
                        <span className="text-xs font-bold text-[var(--zf-text-soft)]">
                          Email contact (opțional)
                        </span>
                        <input
                          type="email"
                          value={donorEmail}
                          onChange={(e) => setDonorEmail(e.target.value)}
                          placeholder={user?.email || 'nume@email.com'}
                          maxLength={120}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border-strong)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
                        />
                      </label>
                    </div>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-[var(--zf-text-soft)]">
                        {selectedFormMethod?.acceptsPinSubmission
                          ? `Cod PIN ${selectedFormMethod.name} (16 cifre) sau detalii`
                          : `Detalii confirmare ${selectedFormMethod?.name || ''} (nume, email sau sumă)`}
                        <span className="text-rose-400"> *</span>
                      </span>
                      <textarea
                        rows={3}
                        required
                        minLength={3}
                        maxLength={600}
                        value={codeOrNote}
                        onChange={(e) => setCodeOrNote(e.target.value)}
                        placeholder={
                          selectedFormMethod?.acceptsPinSubmission
                            ? 'Ex: 0123-4567-8901-2345 (poți adăuga și suma sau un mesaj)'
                            : 'Ex: Am trimis 25 lei pe PayPal de pe numele Ion Popescu / ion@email.com'
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border-strong)] text-sm font-mono text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] placeholder:font-sans focus:outline-none focus:border-[#f5b800]"
                      />
                    </label>

                    {submitError && (
                      <p className="text-xs font-semibold text-rose-400">{submitError}</p>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                      <p className="text-[11px] text-[var(--zf-muted)]">
                        {effectiveAmountNumber
                          ? `Sumă selectată: ${effectiveAmountNumber} RON`
                          : 'Poți dona orice sumă dorești.'}
                      </p>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="zf-donate-shimmer inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#f5b800] via-amber-400 to-[#ffd24c] text-[#111318] text-sm font-extrabold shadow-[0_10px_28px_rgba(245,184,0,0.32)] hover:brightness-105 cursor-pointer disabled:opacity-60"
                      >
                        {submitting ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                        <span>{submitting ? 'Se trimite...' : 'Trimite confirmarea'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </section>
            )}

            {/* Step-by-step section matching reference layout */}
            {initialConfig.steps.length > 0 && (
              <section className="rounded-3xl border border-[var(--zf-border)] bg-[var(--zf-surface)]/75 backdrop-blur-xl p-6 sm:p-8 space-y-5">
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[var(--zf-text)]">
                  Cum funcționează donațiile
                </h2>
                <ol className="space-y-3.5">
                  {initialConfig.steps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-3.5">
                      <span className="w-7 h-7 rounded-full bg-[#f5b800]/15 border border-[#f5b800]/45 text-[#f5b800] font-mono text-xs font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <p className="text-sm text-[var(--zf-text-soft)] leading-relaxed">{step}</p>
                    </li>
                  ))}
                </ol>

                {initialConfig.footerMessage && (
                  <p className="pt-3 border-t border-[var(--zf-border)] text-xs sm:text-sm text-[var(--zf-muted)] leading-relaxed">
                    {initialConfig.footerMessage}
                  </p>
                )}

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <Link
                    href="/contact"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--zf-surface-2)] border border-[var(--zf-border)] hover:border-[#f5b800]/60 text-xs font-bold text-[var(--zf-text)] transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-[#f5b800]" />
                    Scrie-ne din Contact
                  </Link>
                  <Link
                    href="/chat"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--zf-surface-2)] border border-[var(--zf-border)] hover:border-[#f5b800]/60 text-xs font-bold text-[var(--zf-text)] transition-colors"
                  >
                    <Heart className="w-3.5 h-3.5 text-rose-400" />
                    Intră pe Chat
                  </Link>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <SiteFooter />
      <BottomNav activeTab="donate" />
    </div>
  );
}
