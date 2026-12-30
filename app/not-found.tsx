import Link from 'next/link';
import { Film, Home, Tv } from 'lucide-react';
import { BottomNav, SiteFooter, SiteHeader } from '@/components/SiteChrome';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--zf-bg)] text-[var(--zf-text)]">
      <SiteHeader activeNav="none" />
      <main className="flex-1 flex items-center justify-center px-4 py-16">
        <div className="w-full max-w-md rounded-2xl border border-[var(--zf-border)] bg-[var(--zf-surface)] p-7 sm:p-9 text-center space-y-5 shadow-2xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--zf-surface-2)] border border-[var(--zf-border-strong)] flex items-center justify-center text-[var(--zf-accent-text)]">
            <Film className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-extrabold uppercase tracking-widest text-[var(--zf-accent-text)]">
              Eroare 404
            </p>
            <h1 className="font-display text-2xl font-extrabold text-[var(--zf-text)]">
              Pagina nu a fost găsită
            </h1>
            <p className="text-sm text-[var(--zf-muted)] leading-relaxed">
              Filmul sau pagina accesată nu este disponibilă momentan. Poți reveni în catalog sau explora serialele online.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--zf-gold)] hover:bg-[var(--zf-gold-hover)] text-[var(--zf-gold-text)] text-sm font-bold transition-colors"
            >
              <Home className="w-4 h-4" />
              Acasă la filme
            </Link>
            <Link
              href="/seriale"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--zf-surface-2)] hover:bg-[var(--zf-surface-hover)] border border-[var(--zf-border)] text-sm font-semibold text-[var(--zf-text)] transition-colors"
            >
              <Tv className="w-4 h-4" />
              Seriale
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
      <BottomNav activeTab="none" />
    </div>
  );
}
