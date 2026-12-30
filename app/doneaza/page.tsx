import type { Metadata } from 'next';
import { DonatePageClient } from '@/components/DonatePageClient';
import { getDonationsConfig } from '@/lib/donationsConfigStore';
import { SITE_URL } from '@/lib/serverCatalog';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Donează — Susține ZonaFilme (PayPal & Paysafecard)',
  description:
    'Susține ZonaFilme cu o donație benevolă prin PayPal sau Paysafecard pentru a menține serverele rapide, subtitrările în română și filmele noi gratuite.',
  alternates: {
    canonical: `${SITE_URL}/doneaza`,
  },
  openGraph: {
    title: 'Donează — Susține ZonaFilme',
    description:
      'Ajută ZonaFilme să rămână rapid și gratuit. Donații prin PayPal, Paysafecard și alte metode configurate.',
    url: `${SITE_URL}/doneaza`,
    type: 'website',
    locale: 'ro_RO',
  },
};

export default function DonatePage() {
  const config = getDonationsConfig();
  return <DonatePageClient initialConfig={config} />;
}
