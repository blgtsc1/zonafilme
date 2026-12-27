'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Film,
  Loader2,
  MessageSquarePlus,
  Send,
  ThumbsUp,
  XCircle,
} from 'lucide-react';
import type { MovieRequestStatus, PublicMovieRequest } from '@/lib/communityTypes';
import { formatDateRo, getSavedCommenter, getVisitorId, saveCommenter } from '@/lib/userLibrary';
import { ErrorBoundary } from './ErrorBoundary';
import { BottomNav, SiteFooter, SiteHeader } from './SiteChrome';

type FilterTab = 'all' | 'pending' | 'added';

function MovieRequestsInner() {
  const [requests, setRequests] = useState<PublicMovieRequest[]>([]);
  const [counts, setCounts] = useState({ all: 0, pending: 0, added: 0, rejected: 0 });
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [loading, setLoading] = useState(true);

  // Request form
  const [title, setTitle] = useState('');
  const [year, setYear] = useState('');
  const [imdbOrDetails, setImdbOrDetails] = useState('');
  const [requesterName, setRequesterName] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [votingId, setVotingId] = useState<string | null>(null);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      const saved = getSavedCommenter();
      if (saved.author) setRequesterName(saved.author);

      const params = new URLSearchParams(window.location.search);
      const prefillTitle = params.get('titlu') || '';
      if (prefillTitle) setTitle(prefillTitle);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const loadRequests = useCallback(async (status: FilterTab) => {
    const visitorId = getVisitorId();
    try {
      const res = await fetch(
        `/api/requests?status=${status}&visitorId=${encodeURIComponent(visitorId)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        requests?: PublicMovieRequest[];
        counts?: { all: number; pending: number; added: number; rejected: number };
      };
      if (Array.isArray(data.requests)) setRequests(data.requests);
      if (data.counts) setCounts(data.counts);
    } catch {
      // non-fatal
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadRequests(filterTab);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [filterTab, loadRequests]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (title.trim().length < 2) {
      setFormError('Introdu titlul filmului dorit (minim 2 caractere).');
      return;
    }

    setSubmitting(true);
    try {
      const visitorId = getVisitorId();
      const res = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          title: title.trim(),
          year: year.trim(),
          imdbOrDetails: imdbOrDetails.trim(),
          requesterName: requesterName.trim(),
          visitorId,
          website: honeypot,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        request?: PublicMovieRequest;
        message?: string;
        error?: string;
      };

      if (!res.ok || !data.request) {
        setFormError(data.error || 'Nu s-a putut înregistra cererea.');
        return;
      }

      if (requesterName.trim()) {
        const prev = getSavedCommenter();
        saveCommenter(requesterName.trim(), prev.email);
      }

      setTitle('');
      setYear('');
      setImdbOrDetails('');
      setFormSuccess(data.message || 'Cererea ta a fost trimisă cu succes!');
      await loadRequests(filterTab);
    } catch {
      setFormError('Eroare de conexiune. Încearcă din nou.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (requestId: string) => {
    if (votingId === requestId) return;
    setVotingId(requestId);
    try {
      const visitorId = getVisitorId();
      const res = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'vote', requestId, visitorId }),
      });
      const data = (await res.json()) as { ok?: boolean; request?: PublicMovieRequest };
      if (res.ok && data.request) {
        setRequests((prev) =>
          prev.map((item) => (item.id === requestId ? data.request! : item))
        );
      }
    } catch {
      // ignore
    } finally {
      setVotingId(null);
    }
  };

  const renderStatusBadge = (status: MovieRequestStatus) => {
    if (status === 'added') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-[11px] font-bold">
          <CheckCircle2 className="w-3 h-3" />
          Adăugat
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-zinc-500/15 border border-zinc-500/30 text-[var(--zf-muted)] text-[11px] font-bold">
          <XCircle className="w-3 h-3" />
          Indisponibil
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#f5b800]/15 border border-[#f5b800]/40 text-[#f5b800] text-[11px] font-bold">
        <Clock className="w-3 h-3" />
        În așteptare
      </span>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--zf-bg)] text-[var(--zf-text)]">
      <SiteHeader activeNav="request" />

      <main className="flex-1 w-full max-w-[960px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {/* Header */}
        <div className="space-y-1.5">
          <p className="text-xs font-extrabold uppercase tracking-widest text-[var(--zf-accent-text)]">
            CERERI COMUNITATE
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--zf-text)]">
            Cere un film
          </h1>
          <p className="text-sm text-[var(--zf-muted)]">
            Nu ai găsit filmul pe care îl cauți? Trimite-ne titlul mai jos sau susține o cerere
            existentă — prioritizăm filmele cele mai votate!
          </p>
        </div>

        {/* Request Form Card */}
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-[var(--zf-text)]">
            <MessageSquarePlus className="w-4 h-4 text-[#f5b800]" />
            <span>Trimite o cerere nouă</span>
          </div>

          {/* Hidden anti-bot honeypot */}
          <input
            type="text"
            name="website"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="hidden"
          />

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_130px] gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--zf-muted)]">
                Titlu film dorit *
              </span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Gladiator II, Interstellar, Avatar..."
                maxLength={150}
                required
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--zf-muted)]">An (opțional)</span>
              <input
                type="text"
                inputMode="numeric"
                value={year}
                onChange={(e) => setYear(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                placeholder="2026"
                maxLength={4}
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--zf-muted)]">
                Numele tău (opțional)
              </span>
              <input
                type="text"
                value={requesterName}
                onChange={(e) => setRequesterName(e.target.value)}
                placeholder="Ex: Andrei"
                maxLength={50}
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--zf-muted)]">
                Link IMDb sau detalii (opțional)
              </span>
              <input
                type="text"
                value={imdbOrDetails}
                onChange={(e) => setImdbOrDetails(e.target.value)}
                placeholder="Link IMDb, actori sau varianta dorită"
                maxLength={400}
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
              />
            </label>
          </div>

          {formError && <p className="text-xs text-rose-400 font-medium">{formError}</p>}
          {formSuccess && <p className="text-xs text-emerald-400 font-medium">{formSuccess}</p>}

          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-sm font-extrabold transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              Trimite cererea
            </button>
          </div>
        </form>

        {/* Requests List */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[var(--zf-text)]">
              Cereri recente{loading ? '' : ` (${counts.all})`}
            </h2>

            <div className="inline-flex items-center p-1 rounded-xl bg-[var(--zf-surface)] border border-[var(--zf-border)]">
              {(
                [
                  { key: 'all', label: `Toate (${counts.all})` },
                  { key: 'pending', label: `În așteptare (${counts.pending})` },
                  { key: 'added', label: `Adăugate (${counts.added})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterTab(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    filterTab === tab.key
                      ? 'bg-[#f5b800] text-[#111318]'
                      : 'text-[var(--zf-muted)] hover:text-[var(--zf-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] py-12 flex items-center justify-center gap-2 text-sm text-[var(--zf-muted)]">
              <Loader2 className="w-4 h-4 animate-spin text-[#f5b800]" />
              <span>Se încarcă cererile...</span>
            </div>
          ) : requests.length === 0 ? (
            <div className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] py-12 px-6 text-center space-y-2">
              <Film className="w-8 h-8 text-[#f5b800] mx-auto" />
              <p className="text-sm font-bold text-[var(--zf-text)]">
                Nu există încă cereri în această categorie
              </p>
              <p className="text-xs text-[var(--zf-muted)]">
                Fii primul care propune un film folosind formularul de mai sus!
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {requests.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-[var(--zf-text)]">
                        {item.title}
                        {item.year ? (
                          <span className="ml-1.5 font-mono text-xs text-[var(--zf-muted)] font-normal">
                            ({item.year})
                          </span>
                        ) : null}
                      </h3>
                      {renderStatusBadge(item.status)}
                    </div>

                    {item.imdbOrDetails && (
                      <p className="text-xs sm:text-sm text-[var(--zf-text-soft)] break-words">
                        {item.imdbOrDetails}
                      </p>
                    )}

                    {item.adminNote && (
                      <p className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1.5 inline-block">
                        Răspuns admin: {item.adminNote}
                      </p>
                    )}

                    <p className="text-[11px] text-[var(--zf-muted)]">
                      Cerut de <strong className="text-[var(--zf-text-soft)]">{item.requesterName}</strong> ·{' '}
                      {formatDateRo(item.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {item.status === 'added' && item.movieSlug ? (
                      <Link
                        href={`/film/${encodeURIComponent(item.movieSlug)}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-xs font-extrabold transition-colors"
                      >
                        Vezi filmul
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleVote(item.id)}
                        disabled={votingId === item.id}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          item.userVoted
                            ? 'bg-[#f5b800]/15 border-[#f5b800]/60 text-[#f5b800]'
                            : 'bg-[var(--zf-surface-2)] border-[var(--zf-border)] text-[var(--zf-text)] hover:border-[#f5b800]/60'
                        }`}
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        <span>Susțin</span>
                        <span className="font-mono tabular-nums">({item.votes})</span>
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      <SiteFooter />
      <BottomNav activeTab="request" />
    </div>
  );
}

export function MovieRequestsView() {
  return (
    <ErrorBoundary>
      <MovieRequestsInner />
    </ErrorBoundary>
  );
}
