import type { Metadata } from 'next';
import { PremiumPageClient } from '@/components/PremiumPageClient';
import { getPremiumConfig } from '@/lib/premiumConfigStore';
import { SITE_URL } from '@/lib/serverCatalog';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Cont Premium Gratuit — Beneficii & Gestionare Filme | ZonaFilme',
  description:
    'Creează un cont gratuit pe ZonaFilme și bucură-te de beneficii Premium: istoric și reluare automată, favorite sincronizate, notificări filme noi și acces Adult Zone (18+).',
  alternates: {
    canonical: `${SITE_URL}/premium`,
  },
  openGraph: {
    title: 'Cont Premium Gratuit | ZonaFilme',
    description:
      'Activează gratuit beneficiile ZonaFilme: gestionare favorite, istoric sincronizat, alerte filme noi și acces complet.',
    type: 'website',
    url: `${SITE_URL}/premium`,
    siteName: 'ZonaFilme',
    locale: 'ro_RO',
    images: [{ url: `${SITE_URL}/icon-512.png`, width: 512, height: 512, alt: 'ZonaFilme Premium Gratuit' }],
  },
};

export default function PremiumPage() {
  const config = getPremiumConfig();
  return <PremiumPageClient initialConfig={config} />;
}
