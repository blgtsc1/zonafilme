'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Loader2, Mail, Send } from 'lucide-react';
import { ErrorBoundary } from './ErrorBoundary';
import { BottomNav, SiteFooter, SiteHeader } from './SiteChrome';

export function ContactFormClient() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState<'general' | 'dmca' | 'tehnic' | 'parteneriat'>('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSending(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, category, subject, message, website }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || 'Nu s-a putut trimite mesajul.');
        return;
      }
      setSuccess(data.message || 'Mesajul a fost trimis!');
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch {
      setError('Eroare de conexiune. Încearcă din nou.');
    } finally {
      setSending(false);
    }
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[var(--zf-bg)] text-[var(--zf-text)]">
        <SiteHeader activeNav="none" />
        <main className="flex-1 w-full max-w-[780px] mx-auto px-4 sm:px-6 pt-8 pb-12 space-y-6">
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--zf-accent-text)]">
              SUPORT & INFORMAȚII
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold flex items-center gap-2.5">
              <Mail className="w-6 h-6 text-[var(--zf-accent-text)]" />
              Contactează ZonaFilme
            </h1>
            <p className="text-sm text-[var(--zf-muted)]">
              Pentru întrebări, probleme tehnice, parteneriate sau notificări{' '}
              <Link href="/dmca" className="underline text-[var(--zf-accent-text)]">
                DMCA
              </Link>
              , folosește formularul de mai jos.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-[var(--zf-border)] bg-[var(--zf-surface)] p-5 sm:p-7 space-y-4"
          >
            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-400">
                {error}
              </div>
            )}
            {success && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-sm text-emerald-500 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {success}
              </div>
            )}

            <input
              type="text"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              className="hidden"
              aria-hidden="true"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="text-xs font-semibold text-[var(--zf-text-soft)]">Nume *</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Numele tău"
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] focus:outline-none focus:border-[#f5b800]"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-semibold text-[var(--zf-text-soft)]">Email *</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nume@exemplu.ro"
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] focus:outline-none focus:border-[#f5b800]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="text-xs font-semibold text-[var(--zf-text-soft)]">Tip mesaj</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as typeof category)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] focus:outline-none focus:border-[#f5b800]"
                >
                  <option value="general">Întrebare generală</option>
                  <option value="tehnic">Problemă tehnică / Player</option>
                  <option value="dmca">Notificare DMCA / Drepturi de autor</option>
                  <option value="parteneriat">Parteneriat / Publicitate</option>
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-semibold text-[var(--zf-text-soft)]">Subiect</span>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Subiect scurt"
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] focus:outline-none focus:border-[#f5b800]"
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[var(--zf-text-soft)]">Mesaj *</span>
              <textarea
                rows={5}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Descrie cât mai clar cererea sau notificarea ta (pentru DMCA include linkul exact)..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] focus:outline-none focus:border-[#f5b800]"
              />
            </label>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-sm font-extrabold cursor-pointer disabled:opacity-60"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Trimite mesajul
              </button>
            </div>
          </form>
        </main>
        <SiteFooter />
        <BottomNav activeTab="none" />
      </div>
    </ErrorBoundary>
  );
}
