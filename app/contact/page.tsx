import type { Metadata } from 'next';
import { ContactFormClient } from '@/components/ContactFormClient';
import { SITE_URL } from '@/lib/serverCatalog';

export const metadata: Metadata = {
  title: 'Contact — ZonaFilme',
  description: 'Contactează echipa ZonaFilme pentru suport tehnic, propuneri sau notificări DMCA.',
  alternates: { canonical: `${SITE_URL}/contact` },
};

export default function ContactPage() {
  return <ContactFormClient />;
}
