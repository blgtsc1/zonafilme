import { NextRequest, NextResponse } from 'next/server';
import { listAllSeries } from '@/lib/seriesStore';
import { requireAdminOrSecret } from '@/lib/serverAuth';
import { fetchPublicCatalogServer } from '@/lib/serverCatalog';
import { deleteUserLibrary, listRegisteredUsers } from '@/lib/userLibraryStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface ResolvedMediaRef {
  slug: string;
  title: string;
  posterUrl: string;
  href: string;
  mediaKind: 'movie' | 'series';
}

function buildMediaResolver(
  movies: Array<{ slug: string; title: string; year: number; posterUrl: string }>,
  seriesList: Array<{ slug: string; title: string; year: number; posterUrl: string }>
) {
  const movieMap = new Map<string, { title: string; year: number; posterUrl: string; slug: string }>();
  for (const m of movies) {
    movieMap.set(m.slug.toLowerCase(), m);
  }
  const seriesMap = new Map<string, { title: string; year: number; posterUrl: string; slug: string }>();
  for (const s of seriesList) {
    seriesMap.set(s.slug.toLowerCase(), s);
  }

  return (rawSlug: string): ResolvedMediaRef => {
    const clean = String(rawSlug || '').trim().toLowerCase();
    const seriesMatch = clean.match(/^seriale\/([^/]+?)(?:\/s(\d+)e(\d+))?$/i);
    if (seriesMatch) {
      const sSlug = seriesMatch[1];
      const season = seriesMatch[2];
      const episode = seriesMatch[3];
      const foundSeries = seriesMap.get(sSlug);
      const baseTitle = foundSeries
        ? `${foundSeries.title}${foundSeries.year > 0 ? ` (${foundSeries.year})` : ''}`
        : sSlug.replace(/-/g, ' ');
      const epSuffix =
        season && episode
          ? ` · S${season.padStart(2, '0')}E${episode.padStart(2, '0')}`
          : '';
      const epQuery = season && episode ? `?s=${season}&e=${episode}` : '';
      return {
        slug: clean,
        title: `${baseTitle}${epSuffix}`,
        posterUrl: foundSeries?.posterUrl || '',
        href: `/seriale/${encodeURIComponent(sSlug)}${epQuery}`,
        mediaKind: 'series',
      };
    }

    const foundMovie = movieMap.get(clean);
    if (foundMovie) {
      return {
        slug: clean,
        title: `${foundMovie.title}${foundMovie.year > 0 ? ` (${foundMovie.year})` : ''}`,
        posterUrl: foundMovie.posterUrl || '',
        href: `/film/${encodeURIComponent(foundMovie.slug)}`,
        mediaKind: 'movie',
      };
    }

    const fallbackTitle = clean
      .split('/')
      .pop()!
      .replace(/-/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

    return {
      slug: clean,
      title: fallbackTitle || clean,
      posterUrl: '',
      href: `/film/${encodeURIComponent(clean)}`,
      mediaKind: 'movie',
    };
  };
}

async function buildEnrichedUsersPayload() {
  const [rawUsers, catalog, allSeries] = await Promise.all([
    Promise.resolve(listRegisteredUsers()),
    fetchPublicCatalogServer().catch(() => ({ movies: [], genres: [] })),
    Promise.resolve(listAllSeries()),
  ]);

  const resolve = buildMediaResolver(catalog.movies, allSeries);

  return rawUsers.map((u) => ({
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    favoritesCount: u.favoritesCount,
    historyCount: u.historyCount,
    progressCount: u.progressCount,
    updatedAt: u.updatedAt,
    historyItems: u.history.map((h) => ({
      ...resolve(h.slug),
      viewedAt: h.viewedAt,
    })),
    progressItems: u.progress.map((p) => ({
      ...resolve(p.slug),
      currentTime: p.currentTime,
      duration: p.duration,
      updatedAt: p.updatedAt,
    })),
    favoriteItems: u.favorites.map((slug) => resolve(slug)),
  }));
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }

  const users = await buildEnrichedUsersPayload();
  return NextResponse.json(
    { users, total: users.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }

  let body: { action?: string; uid?: string };
  try {
    body = (await req.json()) as { action?: string; uid?: string };
  } catch {
    return NextResponse.json({ error: 'JSON invalid.' }, { status: 400 });
  }

  if (body.action === 'delete') {
    const uid = String(body.uid || '').trim();
    if (!uid) {
      return NextResponse.json({ error: 'UID utilizator lipsă.' }, { status: 400 });
    }
    const removed = deleteUserLibrary(uid);
    const users = await buildEnrichedUsersPayload();
    return NextResponse.json({
      ok: true,
      removed,
      users,
      total: users.length,
      message: removed
        ? 'Datele sincronizate ale utilizatorului au fost șterse.'
        : 'Utilizatorul nu a fost găsit.',
    });
  }

  return NextResponse.json({ error: 'Acțiune necunoscută.' }, { status: 400 });
}
