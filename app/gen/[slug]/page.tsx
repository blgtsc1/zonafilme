import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicStorefront } from '@/components/PublicStorefront';
import { listCustomCategories } from '@/lib/categoryStore';
import { genreToSlug, slugToGenre } from '@/lib/genreSlug';
import { getAllMovieStats } from '@/lib/communityStore';
import { getLiveStatsSnapshot } from '@/lib/liveStatsStore';
import { isEroticMovie, MOVIE_GENRES, type Movie } from '@/lib/movieTypes';
import {
  fetchPublicCatalogServer,
  type PublicMovieRecord,
  SITE_URL,
} from '@/lib/serverCatalog';

export const dynamic = 'force-dynamic';

interface GenrePageProps {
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
    country: record.country || '',
    audioLanguage: record.audioLanguage || 'Engleză',
    quality: record.quality || 'Full HD',
    isDubbed: Boolean(record.isDubbed),
    releaseDate: record.releaseDate || '',
    createdAtIso: record.createdAtIso || '',
    updatedAtIso: record.updatedAtIso || '',
  };
}

async function resolveGenre(rawSlug: string) {
  const { movies, genres } = await fetchPublicCatalogServer();
  const custom = listCustomCategories();
  const allGenres = Array.from(
    new Set([...MOVIE_GENRES, ...custom, ...genres.map((g) => g.name)])
  );
  const genreName = slugToGenre(rawSlug, allGenres);
  return { movies, genres, genreName };
}

export async function generateMetadata({ params }: GenrePageProps): Promise<Metadata> {
  const { slug } = await params;
  const { genres, genreName } = await resolveGenre(slug);

  if (!genreName) {
    return {
      title: 'Categorie indisponibilă — ZonaFilme',
      robots: { index: false, follow: false },
    };
  }

  const canonicalSlug = genreToSlug(genreName);
  const canonicalUrl = `${SITE_URL}/gen/${encodeURIComponent(canonicalSlug)}`;
  const count = genres.find((g) => genreToSlug(g.name) === canonicalSlug)?.count || 0;
  const title = `Filme ${genreName} Online Subtitrate în Română | ZonaFilme`;
  const description = `Vizionează ${count > 0 ? `${count} filme` : 'cele mai bune filme'} din categoria ${genreName} online subtitrate în română HD pe ZonaFilme.`;

  return {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      type: 'website',
      siteName: 'ZonaFilme',
      locale: 'ro_RO',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default async function GenrePage({ params }: GenrePageProps) {
  const { slug } = await params;
  const { movies, genreName } = await resolveGenre(slug);

  if (!genreName) {
    notFound();
  }

  const canonicalSlug = genreToSlug(genreName);
  const canonicalUrl = `${SITE_URL}/gen/${encodeURIComponent(canonicalSlug)}`;
  const genreMovies = movies.filter((m) =>
    m.genres.some((g) => genreToSlug(g) === canonicalSlug)
  );

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: `Filme ${genreName} Online — ZonaFilme`,
        url: canonicalUrl,
        inLanguage: 'ro-RO',
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'ZonaFilme', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: genreName, item: canonicalUrl },
        ],
      },
      ...(genreMovies.length > 0
        ? [
            {
              '@type': 'ItemList',
              name: `Filme ${genreName}`,
              numberOfItems: genreMovies.length,
              itemListElement: genreMovies.slice(0, 24).map((m, idx) => ({
                '@type': 'ListItem',
                position: idx + 1,
                url: `${SITE_URL}/film/${encodeURIComponent(m.slug)}`,
                name: m.title,
              })),
            },
          ]
        : []),
    ],
  };

  const isEroticGenre = isEroticMovie({ genres: [genreName] });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <PublicStorefront
        initialMovies={movies.map(toClientMovie)}
        initialLiveStats={getLiveStatsSnapshot()}
        initialStatsMap={getAllMovieStats()}
        sectionMode={isEroticGenre ? 'erotic' : 'sfw'}
        initialGenre={isEroticGenre ? 'Toate' : genreName}
        isGenrePage={!isEroticGenre}
      />
    </>
  );
}
