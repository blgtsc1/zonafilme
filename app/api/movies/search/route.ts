import { NextRequest, NextResponse } from 'next/server';
import { formatDisplayTitle, scoreMovieSearchMatch } from '@/lib/genreSlug';
import { isEroticMovie } from '@/lib/movieTypes';
import { listPublishedSeries } from '@/lib/seriesStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';
import { fetchPublicCatalogServer } from '@/lib/serverCatalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('movie-search', ip, 90, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ results: [] }, { status: 429 });
  }

  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  if (q.length < 2) {
    return NextResponse.json({ results: [] });
  }

  const includeErotic = req.nextUrl.searchParams.get('includeErotic') === '1';
  const { movies } = await fetchPublicCatalogServer();
  const series = listPublishedSeries();
  const eligibleMovies = includeErotic ? movies : movies.filter((m) => !isEroticMovie(m));

  const movieMatches = eligibleMovies
    .map((m) => ({
      score: scoreMovieSearchMatch(m, q),
      rating: m.rating,
      year: m.year,
      item: {
        kind: 'movie' as const,
        slug: m.slug,
        href: `/film/${encodeURIComponent(m.slug)}`,
        title: formatDisplayTitle(m.title, m.year),
        year: m.year,
        rating: m.rating,
        posterUrl: m.posterUrl,
        genres: m.genres.slice(0, 2),
        hasSubtitle: m.hasSubtitle,
      },
    }))
    .filter((entry) => entry.score > 0);

  const seriesMatches = series
    .map((s) => ({
      score: scoreMovieSearchMatch(
        { title: s.title, slug: s.slug, cast: s.cast, genres: s.genres, year: s.year },
        q
      ),
      rating: s.rating,
      year: s.year,
      item: {
        kind: 'series' as const,
        slug: s.slug,
        href: `/seriale/${encodeURIComponent(s.slug)}`,
        title: formatDisplayTitle(s.title, s.year),
        year: s.year,
        rating: s.rating,
        posterUrl: s.posterUrl,
        genres: s.genres.slice(0, 2),
        episodeCount: s.episodes.length,
      },
    }))
    .filter((entry) => entry.score > 0);

  const combined = [...seriesMatches, ...movieMatches]
    .sort((a, b) => b.score - a.score || b.rating - a.rating || b.year - a.year)
    .slice(0, 8)
    .map((entry) => entry.item);

  return NextResponse.json(
    { results: combined },
    { headers: { 'Cache-Control': 'public, max-age=30' } }
  );
}
