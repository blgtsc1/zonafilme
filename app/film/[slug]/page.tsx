import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { preconnect, prefetchDNS } from 'react-dom';
import { MovieSlugTracker } from '@/components/AnalyticsTracker';
import { FilmPageClient } from '@/components/FilmPageClient';
import { getAllMovieStats } from '@/lib/communityStore';
import { genreToSlug } from '@/lib/genreSlug';
import { getLiveStatsSnapshot } from '@/lib/liveStatsStore';
import { detectWatchSourceType, extractSafeOrigin } from '@/lib/mediaUrl';
import { isEroticMovie, type Movie } from '@/lib/movieTypes';
import {
  fetchPublicCatalogServer,
  type PublicMovieRecord,
  SITE_URL,
} from '@/lib/serverCatalog';

export const dynamic = 'force-dynamic';

interface FilmPageProps {
  params: Promise<{ slug: string }>;
}

function toClientMovie(record: PublicMovieRecord): Movie {
  return {
    id: record.id,
    title: record.title,
    slug: record.slug,
    year: record.year,
    genres: record.genres,
    duration: record.duration,
    description: record.description,
    cast: record.cast,
    posterUrl: record.posterUrl,
    trailerUrl: record.trailerUrl,
    watchUrl: isEroticMovie(record) ? '' : record.watchUrl || '',
    rating: record.rating,
    status: 'publicat',
    tmdbId: record.tmdbId,
    createdBy: '',
    createdAt: null,
    updatedAt: null,
    backdropUrl: record.backdropUrl || '',
    hasSubtitle: Boolean(record.hasSubtitle),
  };
}

async function resolveMovieBySlug(rawSlug: string) {
  const decoded = decodeURIComponent(rawSlug || '').trim().toLowerCase();
  let { movies } = await fetchPublicCatalogServer();
  let found = movies.find((m) => m.slug.toLowerCase() === decoded);

  if (!found) {
    // Refresh once in case the movie was just published
    const refreshed = await fetchPublicCatalogServer(true);
    movies = refreshed.movies;
    found = movies.find((m) => m.slug.toLowerCase() === decoded);
  }

  return { movie: found ?? null, movies };
}

function stripYearSuffix(title: string, year: number): string {
  const clean = title.trim();
  if (!year) return clean;
  return clean.replace(new RegExp(`\\s*\\(${year}\\)\\s*$`), '').trim() || clean;
}

function truncateAtWord(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, Math.max(0, maxLen - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,:;.\-\s]+$/, '')}…`;
}

function buildFilmSeoTitle(movie: PublicMovieRecord): string {
  const cleanTitle = stripYearSuffix(movie.title, movie.year);
  const yr = movie.year > 1900 ? ` (${movie.year})` : '';
  const base = `${cleanTitle}${yr}`;
  const candidates = [
    `${base} Online Subtitrat HD | ZonaFilme`,
    `${base} Online Subtitrat HD`,
    `${base} Subtitrat HD`,
    `${cleanTitle} Subtitrat HD`,
  ];
  for (const candidate of candidates) {
    if (candidate.length <= 60) return candidate;
  }
  const budget = Math.max(18, 60 - `${yr} Subtitrat HD`.length);
  return `${truncateAtWord(cleanTitle, budget).replace(/…$/, '')}${yr} Subtitrat HD`.slice(0, 60);
}

function buildFilmSeoDescription(movie: PublicMovieRecord): string {
  const cleanTitle = stripYearSuffix(movie.title, movie.year);
  const yr = movie.year > 1900 ? ` (${movie.year})` : '';
  const lead = `Vezi ${cleanTitle}${yr} online subtitrat în română HD gratis.`;
  const cta = 'Vezi acum!';
  const rawDesc = (movie.description || '')
    .replace(/^\s*despre\s+film\s*[:\-–—]?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (rawDesc.length >= 25) {
    const withCtaOverhead = lead.length + 1 + 1 + cta.length;
    const descBudget = 155 - withCtaOverhead;
    if (descBudget >= 35) {
      const snippet = truncateAtWord(rawDesc, descBudget);
      const composed = `${lead} ${snippet} ${cta}`;
      if (composed.length <= 155) return composed;
    }
    return truncateAtWord(`${lead} ${rawDesc}`, 155);
  }

  const extras = [
    movie.rating > 0 ? `IMDb ${movie.rating.toFixed(1)}` : '',
    movie.genres.length > 0 ? movie.genres.slice(0, 2).join(', ') : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const fallback = `${lead}${extras ? ` ${extras}.` : ''} Redare rapidă fără întreruperi. ${cta}`;
  return fallback.length <= 155 ? fallback : truncateAtWord(fallback, 155);
}

export async function generateMetadata({ params }: FilmPageProps): Promise<Metadata> {
  const { slug } = await params;
  const { movie } = await resolveMovieBySlug(slug);

  if (!movie) {
    return {
      title: 'Film indisponibil — ZonaFilme',
      robots: { index: false, follow: false },
    };
  }

  const title = buildFilmSeoTitle(movie);
  const description = buildFilmSeoDescription(movie);
  const canonicalUrl = `${SITE_URL}/film/${encodeURIComponent(movie.slug)}`;

  return {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title,
      description,
      type: 'video.movie',
      url: canonicalUrl,
      siteName: 'ZonaFilme',
      locale: 'ro_RO',
      images: movie.posterUrl ? [{ url: movie.posterUrl, alt: movie.title }] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: movie.posterUrl ? [movie.posterUrl] : undefined,
    },
  };
}

export default async function FilmDetailPage({ params }: FilmPageProps) {
  const { slug } = await params;
  const { movie, movies } = await resolveMovieBySlug(slug);

  if (!movie) {
    notFound();
  }

  const isAdult = isEroticMovie(movie);

  // Warm DNS/TCP/TLS connections to video and poster origins during HTML streaming
  // Skip preconnecting the video origin for 18+ movies so anonymous HTML never exposes stream hosts
  const watchOrigin = isAdult ? null : extractSafeOrigin(movie.watchUrl);
  const watchType = isAdult ? 'none' : detectWatchSourceType(movie.watchUrl);
  if (watchOrigin && (watchType === 'hls' || watchType === 'video' || watchType === 'embed')) {
    prefetchDNS(watchOrigin);
    preconnect(watchOrigin, { crossOrigin: 'anonymous' });
  }
  const posterOrigin = extractSafeOrigin(movie.posterUrl);
  if (posterOrigin && posterOrigin !== watchOrigin) {
    preconnect(posterOrigin);
  }

  // Serialize up to 8 similar movies (same genre first, topped up cleanly from catalog)
  const others = movies.filter(
    (m) => m.slug !== movie.slug && isEroticMovie(m) === isAdult
  );
  const similarMovies = (() => {
    if (movie.genres.length === 0) return others.slice(0, 8);
    const genreSet = new Set(movie.genres.map((g) => g.toLowerCase()));
    const matched = others.filter((m) =>
      m.genres.some((g) => genreSet.has(g.toLowerCase()))
    );
    if (matched.length >= 7) return matched.slice(0, 8);
    const matchedSlugs = new Set(matched.map((m) => m.slug));
    const filler = others.filter((m) => !matchedSlugs.has(m.slug));
    return [...matched, ...filler].slice(0, 8);
  })();

  const canonicalUrl = `${SITE_URL}/film/${encodeURIComponent(movie.slug)}`;
  const primaryGenre = movie.genres.find((g) => !isEroticMovie({ genres: [g] })) || movie.genres[0] || '';
  const stats = getAllMovieStats()[movie.slug.toLowerCase()];
  const ratingCount = Math.max(1, (stats?.likes || 0) + (stats?.dislikes || 0));
  const actors = (movie.cast || '')
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
    .slice(0, 6)
    .map((name) => ({ '@type': 'Person', name }));
  const validUploadDate =
    movie.updatedAtIso ||
    (movie.releaseDate && /^\d{4}-\d{2}-\d{2}$/.test(movie.releaseDate)
      ? `${movie.releaseDate}T00:00:00Z`
      : movie.year > 1900
        ? `${movie.year}-01-01T00:00:00Z`
        : undefined);
  const cleanTitle = stripYearSuffix(movie.title, movie.year);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Movie',
        '@id': `${canonicalUrl}#movie`,
        name: cleanTitle,
        url: canonicalUrl,
        image: [movie.posterUrl, movie.backdropUrl].filter(Boolean),
        description: buildFilmSeoDescription(movie),
        datePublished: movie.releaseDate || (movie.year ? String(movie.year) : undefined),
        genre: movie.genres.length > 0 ? movie.genres : undefined,
        duration: movie.duration > 0 ? `PT${movie.duration}M` : undefined,
        inLanguage: 'ro',
        subtitleLanguage: movie.hasSubtitle ? 'ro' : undefined,
        countryOfOrigin: movie.country ? { '@type': 'Country', name: movie.country } : undefined,
        actor: actors.length > 0 ? actors : undefined,
        potentialAction: {
          '@type': 'WatchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: canonicalUrl,
            actionPlatform: [
              'http://schema.org/DesktopWebPlatform',
              'http://schema.org/MobileWebPlatform',
            ],
          },
        },
        aggregateRating:
          movie.rating > 0
            ? {
                '@type': 'AggregateRating',
                ratingValue: Number(movie.rating.toFixed(1)),
                bestRating: 10,
                worstRating: 1,
                ratingCount,
              }
            : undefined,
      },
      ...(validUploadDate
        ? [
            {
              '@type': 'VideoObject',
              name: `${cleanTitle}${movie.year > 1900 ? ` (${movie.year})` : ''} Online Subtitrat`,
              description: buildFilmSeoDescription(movie),
              thumbnailUrl: movie.backdropUrl || movie.posterUrl || undefined,
              uploadDate: validUploadDate,
              duration: movie.duration > 0 ? `PT${movie.duration}M` : undefined,
              embedUrl: canonicalUrl,
              inLanguage: 'ro',
            },
          ]
        : []),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'ZonaFilme', item: `${SITE_URL}/` },
          ...(primaryGenre
            ? [
                {
                  '@type': 'ListItem',
                  position: 2,
                  name: primaryGenre,
                  item: isEroticMovie({ genres: [primaryGenre] })
                    ? `${SITE_URL}/adult-zone`
                    : `${SITE_URL}/gen/${encodeURIComponent(genreToSlug(primaryGenre))}`,
                },
                { '@type': 'ListItem', position: 3, name: cleanTitle, item: canonicalUrl },
              ]
            : [{ '@type': 'ListItem', position: 2, name: cleanTitle, item: canonicalUrl }]),
        ],
      },
    ],
  };

  return (
    <>
      <MovieSlugTracker slug={movie.slug} title={movie.title} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <FilmPageClient
        initialMovie={toClientMovie(movie)}
        initialCatalog={similarMovies.map(toClientMovie)}
        initialLiveStats={getLiveStatsSnapshot()}
      />
    </>
  );
}
