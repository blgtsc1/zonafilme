import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { BottomNav, SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { SITE_URL } from '@/lib/serverCatalog';

export const metadata: Metadata = {
  title: 'DMCA & Drepturi de Autor — ZonaFilme',
  description:
    'Informații privind notificările DMCA și eliminarea conținutului pe ZonaFilme.com.',
  alternates: { canonical: `${SITE_URL}/dmca` },
};

export default function DmcaPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--zf-bg)] text-[var(--zf-text)]">
      <SiteHeader activeNav="none" />
      <main className="flex-1 w-full max-w-[820px] mx-auto px-4 sm:px-6 pt-8 pb-12 space-y-6">
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--zf-accent-text)]">
            INFORMAȚII LEGALE
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold flex items-center gap-2.5">
            <ShieldAlert className="w-6 h-6 text-[var(--zf-accent-text)]" />
            Politică DMCA & Drepturi de Autor
          </h1>
        </div>

        <article className="rounded-2xl border border-[var(--zf-border)] bg-[var(--zf-surface)] p-5 sm:p-8 space-y-5 text-sm leading-relaxed text-[var(--zf-text-soft)]">
          <p>
            <strong>ZonaFilme.com</strong> respectă drepturile de proprietate intelectuală ale
            terților și răspunde prompt la notificările valide formulate în conformitate cu{' '}
            <strong>Digital Millennium Copyright Act (DMCA)</strong> și legislația europeană
            privind drepturile de autor.
          </p>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-[var(--zf-text)]">
              1. Natura conținutului
            </h2>
            <p>
              Platforma funcționează ca un catalog / index informativ cu metadate, trailere și
              referințe către surse media externe disponibile public pe internet. ZonaFilme nu
              găzduiește fișiere video protejate pe serverele proprii și nu controlează conținutul
              serverelor terțe.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-[var(--zf-text)]">
              2. Cum trimiți o notificare DMCA
            </h2>
            <p>
              Dacă ești titularul drepturilor de autor sau reprezentantul autorizat al acestuia și
              dorești eliminarea unui link din catalog, te rugăm să ne transmiți prin{' '}
              <Link href="/contact" className="underline font-semibold text-[var(--zf-accent-text)]">
                pagina de Contact
              </Link>{' '}
              (categoria „Notificare DMCA”) următoarele detalii:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-[var(--zf-muted)]">
              <li>Identificarea operei protejate de drepturi de autor;</li>
              <li>Adresa URL exactă de pe ZonaFilme.com care face obiectul solicitării;</li>
              <li>Datele tale de contact (nume, organizație, email valid);</li>
              <li>O declarație de bună-credință că utilizarea nu este autorizată de titular.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-[var(--zf-text)]">
              3. Timp de procesare
            </h2>
            <p>
              Solicitările complete și verificabile sunt analizate și soluționate, de regulă, în
              termen de <strong>24–72 de ore lucrătoare</strong> de la primire.
            </p>
          </section>
        </article>
      </main>
      <SiteFooter />
      <BottomNav activeTab="none" />
    </div>
  );
}
