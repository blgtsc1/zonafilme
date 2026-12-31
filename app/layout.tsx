import type { Metadata, Viewport } from 'next';
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans, Roboto } from 'next/font/google';
import { AnalyticsTracker } from '@/components/AnalyticsTracker';
import { AnnouncementBanner } from '@/components/AnnouncementBanner';
import { FloatingChatWidget } from '@/components/FloatingChatWidget';
import { FloatingDonateWidget } from '@/components/FloatingDonateWidget';
import { PushOptInPrompt } from '@/components/PushOptInPrompt';
import { UserAuthProvider } from '@/components/UserAuthProvider';
import { getDonationsConfig } from '@/lib/donationsConfigStore';
import { listActiveAnnouncements } from '@/lib/pushStore';
import { ENTITY_LINKS, SITE_URL } from '@/lib/serverCatalog';
import { getSiteConfig } from '@/lib/siteConfigStore';
import './globals.css';

const dmSans = DM_Sans({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

const roboto = Roboto({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '700', '900'],
  variable: '--font-roboto',
  display: 'swap',
});

export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#141414' },
    { media: '(prefers-color-scheme: light)', color: '#F4F5F8' },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'ZonaFilme — Filme Online Subtitrate în Română HD',
  description:
    'Vizionează filme și seriale online subtitrate în română HD gratis pe ZonaFilme — filtrare după gen, an și notă IMDb, topuri, comentarii și player rapid.',
  keywords: [
    'ZonaFilme',
    'filme online',
    'filme subtitrate in romana',
    'filme HD',
    'catalog filme',
    'categorii filme',
    'cere un film',
  ],
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    shortcut: '/favicon.ico',
  },
  manifest: '/manifest.webmanifest',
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
    title: 'ZonaFilme — Filme Online Subtitrate în Română HD',
    description:
      'Catalog de filme online pe genuri, cu filtrare rapidă, comentarii, cereri de filme și player HLS cu subtitrare.',
    type: 'website',
    url: `${SITE_URL}/`,
    siteName: 'ZonaFilme',
    locale: 'ro_RO',
    images: [{ url: `${SITE_URL}/icon-512.png`, width: 512, height: 512, alt: 'ZonaFilme' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ZonaFilme — Filme Online Subtitrate în Română HD',
    description:
      'Catalog de filme online pe genuri, cu filtrare rapidă, comentarii și cereri de filme.',
    images: [`${SITE_URL}/icon-512.png`],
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
      logo: `${SITE_URL}/icon-512.png`,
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
      potentialAction: {
        '@type': 'SearchAction',
        target: {
          '@type': 'EntryPoint',
          urlTemplate: `${SITE_URL}/?q={search_term_string}`,
        },
        'query-input': 'required name=search_term_string',
      },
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

function buildThemeInitScript(theme: 'netflix' | 'streamit' | 'dark' | 'light'): string {
  const cls = theme === 'light' ? 'light' : 'dark';
  const rm = theme === 'light' ? 'dark' : 'light';
  return `(function(){try{var r=document.documentElement;r.classList.remove('${rm}');r.classList.add('${cls}');r.dataset.theme='${theme}';localStorage.setItem('zf_theme','${theme}');}catch(e){}})();`;
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const { defaultTheme } = getSiteConfig();
  const initialAnnouncements = listActiveAnnouncements();
  const initialDonationsConfig = getDonationsConfig();
  const htmlClass = defaultTheme === 'light' ? 'light' : 'dark';
  const themeScript = buildThemeInitScript(defaultTheme);
  const fontVars = `${dmSans.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} ${roboto.variable}`;
  return (
    <html
      lang="ro"
      className={`${htmlClass} ${fontVars}`}
      data-theme={defaultTheme}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="dns-prefetch" href="https://image.tmdb.org" />
        <link rel="preconnect" href="https://image.tmdb.org" crossOrigin="anonymous" />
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
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ENTITY_GRAPH_JSON_LD) }}
        />
      </head>
      <body
        suppressHydrationWarning
        className="font-sans antialiased selection:bg-[#f5b800]/30 selection:text-amber-100"
      >
        <UserAuthProvider>
          <AnalyticsTracker />
          <AnnouncementBanner initialAnnouncements={initialAnnouncements} />
          <PushOptInPrompt />
          <FloatingDonateWidget initialConfig={initialDonationsConfig} />
          <FloatingChatWidget />
          {children}
        </UserAuthProvider>
      </body>
    </html>
  );
}
