import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Calendar, Clock, Film, Star } from 'lucide-react';
import { MovieSlugTracker } from '@/components/AnalyticsTracker';
import { fetchPublicCatalogServer, SITE_URL } from '@/lib/serverCatalog';

export const dynamic = 'force-dynamic';

interface FilmPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: FilmPageProps): Promise<Metadata> {
  const { slug } = await params;
  const decoded = decodeURIComponent(slug || '').trim().toLowerCase();
  const { movies } = await fetchPublicCatalogServer();
  const movie = movies.find((m) => m.slug.toLowerCase() === decoded);

  if (!movie) {
    return {
      title: 'Film indisponibil — ZonaFilme',
      robots: { index: false, follow: false },
    };
  }

  const title = `${movie.title}${movie.year ? ` (${movie.year})` : ''} — ZonaFilme`;
  const description = (
    movie.description ||
    `Detalii, genuri (${movie.genres.join(', ') || 'Film'}) și informații pentru ${movie.title} pe ZonaFilme.`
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
  const decoded = decodeURIComponent(slug || '').trim().toLowerCase();
  const { movies } = await fetchPublicCatalogServer();
  const movie = movies.find((m) => m.slug.toLowerCase() === decoded);

  if (!movie) {
    notFound();
  }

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
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'ZonaFilme', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: movie.title, item: canonicalUrl },
        ],
      },
    ],
  };

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-zinc-100">
      <MovieSlugTracker slug={movie.slug} title={movie.title} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="max-w-5xl mx-auto px-4 sm:px-8 py-8 space-y-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-zinc-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Înapoi la catalogul ZonaFilme
        </Link>

        <article className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-8 bg-[#12141A] border border-white/[0.08] rounded-2xl p-6 sm:p-8">
          <div className="aspect-[2/3] rounded-xl overflow-hidden bg-[#171A21] flex items-center justify-center">
            {movie.posterUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={movie.posterUrl}
                alt={movie.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <Film className="w-12 h-12 text-zinc-600" />
            )}
          </div>

          <div className="space-y-4">
            <h1 className="text-2xl sm:text-4xl font-bold text-zinc-50 tracking-tight">
              {movie.title}
            </h1>

            <div className="flex flex-wrap items-center gap-3 text-sm text-zinc-400">
              {movie.year > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-rose-400" />
                  {movie.year}
                </span>
              )}
              {movie.duration > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-rose-400" />
                  {movie.duration} min
                </span>
              )}
              {movie.rating > 0 && (
                <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
                  <Star className="w-4 h-4 fill-amber-400" />
                  {movie.rating.toFixed(1)} / 10
                </span>
              )}
            </div>

            {movie.genres.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {movie.genres.map((g) => (
                  <span
                    key={g}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/[0.08] text-xs text-zinc-200"
                  >
                    {g}
                  </span>
                ))}
              </div>
            )}

            {movie.description && (
              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
                {movie.description}
              </p>
            )}

            {movie.cast && (
              <p className="text-xs sm:text-sm text-zinc-400">
                <strong className="text-zinc-200">Distribuție:</strong> {movie.cast}
              </p>
            )}

            <div className="pt-2">
              <Link
                href="/"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition-colors"
              >
                <Film className="w-4 h-4" />
                Deschide în catalogul interactiv
              </Link>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
