import type { Metadata } from 'next';
import Link from 'next/link';
import { Lock } from 'lucide-react';
import { BottomNav, SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { SITE_URL } from '@/lib/serverCatalog';

export const metadata: Metadata = {
  title: 'Politica de Confidențialitate — ZonaFilme',
  description:
    'Cum sunt prelucrate datele tehnice, preferințele locale, conturile și notificările pe ZonaFilme.com.',
  alternates: { canonical: `${SITE_URL}/confidentialitate` },
};

export default function ConfidentialitatePage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--zf-bg)] text-[var(--zf-text)]">
      <SiteHeader activeNav="none" />
      <main className="flex-1 w-full max-w-[820px] mx-auto px-4 sm:px-6 pt-8 pb-12 space-y-6">
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--zf-accent-text)]">
            GDPR & DATE PERSONALE
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold flex items-center gap-2.5">
            <Lock className="w-6 h-6 text-[var(--zf-accent-text)]" />
            Politica de Confidențialitate
          </h1>
        </div>

        <article className="rounded-2xl border border-[var(--zf-border)] bg-[var(--zf-surface)] p-5 sm:p-8 space-y-5 text-sm leading-relaxed text-[var(--zf-text-soft)]">
          <p>
            Ultima actualizare: <strong>28 decembrie 2026</strong>. Respectăm confidențialitatea
            vizitatorilor noștri și colectăm exclusiv datele minime necesare funcționării corecte a
            platformei <strong>ZonaFilme.com</strong>.
          </p>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-[var(--zf-text)]">
              1. Stocare locală (localStorage) & preferințe
            </h2>
            <p>
              Fără cont, preferințele tale — tema aleasă (ZonaFilme / Netflix / Luminos), lista de
              favorite, istoricul de vizionare și punctul de reluare al filmelor — sunt păstrate
              local doar în browserul tău.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-[var(--zf-text)]">
              2. Conturi de utilizator (opțional)
            </h2>
            <p>
              Dacă alegi să îți creezi un cont (cu email/parolă sau Google prin Firebase
              Authentication), folosim identificatorul contului exclusiv pentru a sincroniza
              favoritele, istoricul și progresul de vizionare între dispozitivele tale și pentru a
              afișa badge-ul de membru în chat/comentarii.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-[var(--zf-text)]">
              3. Notificări Push & statistici anonimizate
            </h2>
            <p>
              Abonarea la notificările push este 100% voluntară și poate fi dezactivată oricând din
              meniul contului, din subsolul paginii sau din setările browserului. Traficul și
              vizionările sunt analizate agregat pentru a îmbunătăți viteza și catalogul.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-[var(--zf-text)]">
              4. Drepturile tale
            </h2>
            <p>
              Poți solicita oricând ștergerea datelor asociate contului sau mesajelor tale printr-un
              mesaj pe{' '}
              <Link href="/contact" className="underline font-semibold text-[var(--zf-accent-text)]">
                pagina de Contact
              </Link>
              .
            </p>
          </section>
        </article>
      </main>
      <SiteFooter />
      <BottomNav activeTab="none" />
    </div>
  );
}
