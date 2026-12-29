import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { preconnect, prefetchDNS } from 'react-dom';
import { MovieSlugTracker } from '@/components/AnalyticsTracker';
import { FilmPageClient } from '@/components/FilmPageClient';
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

export async function generateMetadata({ params }: FilmPageProps): Promise<Metadata> {
  const { slug } = await params;
  const { movie } = await resolveMovieBySlug(slug);

  if (!movie) {
    return {
      title: 'Film indisponibil — ZonaFilme',
      robots: { index: false, follow: false },
    };
  }

  const title = `${movie.title}${movie.year ? ` (${movie.year})` : ''} — Film Online Subtitrat | ZonaFilme`;
  const description = (
    movie.description ||
    `Vizionează ${movie.title} online subtitrat în română (${movie.genres.join(', ') || 'Film'}) pe ZonaFilme.`
  ).slice(0, 160);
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

  // Serialize only the 8 similar movies needed by the page instead of the entire catalog
  const others = movies.filter(
    (m) => m.slug !== movie.slug && isEroticMovie(m) === isAdult
  );
  const similarMovies = (() => {
    if (movie.genres.length === 0) return others.slice(0, 8);
    const genreSet = new Set(movie.genres.map((g) => g.toLowerCase()));
    const matched = others.filter((m) =>
      m.genres.some((g) => genreSet.has(g.toLowerCase()))
    );
    return (matched.length >= 2 ? matched : others).slice(0, 8);
  })();

  const canonicalUrl = `${SITE_URL}/film/${encodeURIComponent(movie.slug)}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Movie',
        '@id': `${canonicalUrl}#movie`,
        name: movie.title,
        url: canonicalUrl,
        image: movie.posterUrl || undefined,
        description: movie.description || undefined,
        datePublished: movie.year ? String(movie.year) : undefined,
        genre: movie.genres.length > 0 ? movie.genres : undefined,
        duration: movie.duration > 0 ? `PT${movie.duration}M` : undefined,
        aggregateRating:
          movie.rating > 0
            ? {
                '@type': 'AggregateRating',
                ratingValue: Number(movie.rating.toFixed(1)),
                bestRating: 10,
                worstRating: 1,
                ratingCount: 1,
              }
            : undefined,
      },
      {
        '@type': 'VideoObject',
        name: movie.title,
        description: movie.description || `Vizionează ${movie.title} online subtitrat.`,
        thumbnailUrl: movie.backdropUrl || movie.posterUrl || undefined,
        uploadDate: movie.updatedAtIso || undefined,
        duration: movie.duration > 0 ? `PT${movie.duration}M` : undefined,
        embedUrl: canonicalUrl,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'ZonaFilme', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: movie.title, item: canonicalUrl },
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
