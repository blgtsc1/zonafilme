import { NextRequest, NextResponse } from 'next/server';
import { scoreMovieSearchMatch } from '@/lib/genreSlug';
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

  const { movies } = await fetchPublicCatalogServer();
  const scored = movies
    .map((m) => ({ movie: m, score: scoreMovieSearchMatch(m, q) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.movie.rating - a.movie.rating || b.movie.year - a.movie.year)
    .slice(0, 6)
    .map(({ movie }) => ({
      slug: movie.slug,
      title: movie.title,
      year: movie.year,
      rating: movie.rating,
      posterUrl: movie.posterUrl,
      genres: movie.genres.slice(0, 2),
      hasSubtitle: movie.hasSubtitle,
    }));

  return NextResponse.json(
    { results: scored },
    { headers: { 'Cache-Control': 'public, max-age=30' } }
  );
}
