import type { Metadata } from 'next';
import { AnalyticsTracker } from '@/components/AnalyticsTracker';
import { ENTITY_LINKS, SITE_URL } from '@/lib/serverCatalog';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'ZonaFilme — Catalog Filme Online, Categorii & Player HLS',
  description:
    'Descoperă și organizează filme pe categorii în ZonaFilme — aplicație web open-source cu metadate TMDB, căutare rapidă, player HLS securizat și panou de administrare.',
  keywords: [
    'ZonaFilme',
    'filme online',
    'catalog filme',
    'TMDB',
    'Next.js',
    'Firebase',
    'HLS player',
    'categorii filme',
  ],
  alternates: {
    canonical: `${SITE_URL}/`,
    types: {
      'application/rss+xml': `${SITE_URL}/rss.xml`,
    },
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  openGraph: {
    title: 'ZonaFilme — Catalog Filme Online, Categorii & Player HLS',
    description:
      'Descoperă și organizează filme pe categorii în ZonaFilme — aplicație web open-source cu metadate TMDB, căutare rapidă și panou de administrare.',
    type: 'website',
    url: `${SITE_URL}/`,
    siteName: 'ZonaFilme',
    locale: 'ro_RO',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ZonaFilme — Catalog Filme Online & Categorii',
    description:
      'Catalog web de filme pe categorii cu metadate TMDB, player HLS SSRF-safe și panou dedicat de administrare.',
  },
};

const ENTITY_GRAPH_JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: 'ZonaFilme',
      url: `${SITE_URL}/`,
      sameAs: [
        ENTITY_LINKS.github,
        ENTITY_LINKS.hfOrg,
        ENTITY_LINKS.hfSpace,
        ENTITY_LINKS.hfProfile,
        ENTITY_LINKS.deepwiki,
      ],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: 'ZonaFilme',
      url: `${SITE_URL}/`,
      inLanguage: 'ro-RO',
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
    {
      '@type': 'WebApplication',
      '@id': `${SITE_URL}/#webapp`,
      name: 'ZonaFilme',
      url: `${SITE_URL}/`,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Web',
      isAccessibleForFree: true,
      license: 'https://opensource.org/licenses/MIT',
      codeRepository: ENTITY_LINKS.github,
      sameAs: [
        ENTITY_LINKS.github,
        ENTITY_LINKS.hfOrg,
        ENTITY_LINKS.hfSpace,
        ENTITY_LINKS.deepwiki,
      ],
    },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ro" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="me" href={ENTITY_LINKS.github} />
        <link rel="me" href={ENTITY_LINKS.hfOrg} />
        <link rel="me" href={ENTITY_LINKS.hfSpace} />
        <link rel="me" href={ENTITY_LINKS.hfProfile} />
        <link
          rel="alternate"
          type="application/rss+xml"
          title="ZonaFilme RSS 2.0"
          href={`${SITE_URL}/rss.xml`}
        />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..700;1,9..40,400..700&family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ENTITY_GRAPH_JSON_LD) }}
        />
      </head>
      <body
        suppressHydrationWarning
        className="bg-[#0A0B0E] text-zinc-100 font-sans antialiased selection:bg-rose-500/30 selection:text-rose-100"
      >
        <AnalyticsTracker />
        {children}
      </body>
    </html>
  );
}
