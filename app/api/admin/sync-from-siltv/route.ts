import { NextRequest, NextResponse } from 'next/server';
import { listCustomCategories } from '@/lib/categoryStore';
import { generateSlug, isValidHttpUrl, MOVIE_CONSTRAINTS, MOVIE_GENRES } from '@/lib/movieTypes';
import { checkRateLimit, extractClientIp, requireAdminOrSecret } from '@/lib/serverAuth';
import { fetchPublicCatalogServer } from '@/lib/serverCatalog';
import { saveManualSubtitle } from '@/lib/subtitleStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface IncomingSilTvMovie {
  id?: string;
  title?: string;
  url?: string;
  watchUrl?: string;
  group?: string;
  poster?: string;
  posterUrl?: string;
  year?: string | number;
  rating?: string | number;
  duration?: string | number;
  genre?: string;
  genres?: string[];
  plot?: string;
  description?: string;
  cast?: string;
  director?: string;
  trailerUrl?: string;
  enabled?: boolean;
  subtitleVttBase64?: string;
  subtitleFilename?: string;
}

const GENRE_LOOKUP = new Map<string, string>(
  MOVIE_GENRES.map((g) => [normalizeAscii(g), g])
);

const GENRE_ALIASES: Record<string, string> = {
  action: 'Acțiune',
  actiune: 'Acțiune',
  adventure: 'Aventură',
  aventura: 'Aventură',
  animation: 'Animație',
  animatie: 'Animație',
  desene: 'Animație',
  cartoons: 'Animație',
  copii: 'Familie',
  kids: 'Familie',
  comedy: 'Comedie',
  crime: 'Crimă',
  crima: 'Crimă',
  documentary: 'Documentar',
  drama: 'Dramă',
  family: 'Familie',
  fantasy: 'Fantezie',
  history: 'Istoric',
  groaza: 'Horror',
  music: 'Muzical',
  musical: 'Muzical',
  mystery: 'Mister',
  romance: 'Romantic',
  romantic: 'Romantic',
  scifi: 'SF',
  'sci-fi': 'SF',
  'science fiction': 'SF',
  sf: 'SF',
  thriller: 'Thriller',
  war: 'Război',
  razboi: 'Război',
  western: 'Western',
};

function normalizeAscii(str: string): string {
  return str
    .replace(/[ăâĂÂ]/g, 'a')
    .replace(/[îÎ]/g, 'i')
    .replace(/[șşȘŞ]/g, 's')
    .replace(/[țţȚŢ]/g, 't')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function parseYear(raw: string | number | undefined): number {
  const match = String(raw ?? '').match(/\b(19\d{2}|20\d{2}|2100)\b/);
  if (match) {
    const n = Number(match[1]);
    if (n >= MOVIE_CONSTRAINTS.YEAR_MIN && n <= MOVIE_CONSTRAINTS.YEAR_MAX) return n;
  }
  const num = Math.trunc(Number(raw));
  if (Number.isFinite(num) && num >= MOVIE_CONSTRAINTS.YEAR_MIN && num <= MOVIE_CONSTRAINTS.YEAR_MAX) {
    return num;
  }
  return new Date().getFullYear();
}

function parseDurationMinutes(raw: string | number | undefined): number {
  const str = String(raw ?? '').trim().toLowerCase();
  if (!str) return 0;

  const hm = str.match(/(\d+)\s*h(?:\s*(\d+)\s*m)?/);
  if (hm) {
    const total = Number(hm[1]) * 60 + (hm[2] ? Number(hm[2]) : 0);
    return Math.min(MOVIE_CONSTRAINTS.DURATION_MAX, Math.max(0, total));
  }

  const numMatch = str.match(/\d+/);
  if (!numMatch) return 0;
  const val = Math.trunc(Number(numMatch[0]));
  return Number.isFinite(val)
    ? Math.min(MOVIE_CONSTRAINTS.DURATION_MAX, Math.max(0, val))
    : 0;
}

function parseRating(raw: string | number | undefined): number {
  const str = String(raw ?? '').trim().replace(',', '.');
  if (!str) return 0;
  const match = str.match(/\d+(?:\.\d+)?/);
  if (!match) return 0;
  const val = Number(match[0]);
  if (!Number.isFinite(val)) return 0;
  return Math.round(Math.min(10, Math.max(0, val)) * 10) / 10;
}

function mapGenres(genreText?: string, genresArray?: string[], group?: string): string[] {
  const result = new Set<string>();
  const rawTokens: string[] = [];
  const customLookup = new Map<string, string>(
    listCustomCategories().map((c) => [normalizeAscii(c), c])
  );

  if (Array.isArray(genresArray)) {
    for (const g of genresArray) rawTokens.push(String(g || ''));
  }
  if (genreText) {
    for (const part of genreText.split(/[,/|·•]+/)) rawTokens.push(part);
  }
  if (group) {
    const normGroup = normalizeAscii(group);
    if (normGroup.includes('desen') || normGroup.includes('animat')) {
      result.add('Animație');
    }
    if (normGroup.includes('copii') || normGroup.includes('famil')) {
      result.add('Familie');
    }
    if (
      normGroup &&
      normGroup !== 'filme' &&
      normGroup !== 'filme online' &&
      normGroup !== 'vod' &&
      normGroup !== 'filme & desene'
    ) {
      rawTokens.push(group);
    }
  }

  for (const token of rawTokens) {
    const clean = token.trim();
    if (!clean) continue;
    const norm = normalizeAscii(clean);
    const exact = customLookup.get(norm) || GENRE_LOOKUP.get(norm) || GENRE_ALIASES[norm];
    if (exact) {
      result.add(exact);
      continue;
    }
    // Also extract recognized genres from space-separated strings (e.g. "Comedie Craciun Fantezie")
    // while ignoring stray movie titles or invalid tags
    for (const word of norm.split(/[\s-]+/)) {
      if (!word) continue;
      const wordMatch = customLookup.get(word) || GENRE_LOOKUP.get(word) || GENRE_ALIASES[word];
      if (wordMatch) result.add(wordMatch);
    }
  }

  return Array.from(result).slice(0, MOVIE_CONSTRAINTS.GENRES_MAX);
}

function cleanOptionalUrl(raw: string | undefined): string {
  const trimmed = (raw || '').trim().slice(0, MOVIE_CONSTRAINTS.URL_MAX);
  if (!trimmed) return '';
  return isValidHttpUrl(trimmed) ? trimmed : '';
}

function getFirestoreBaseUrl(): { baseUrl: string; docPrefix: string } {
  const projectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  const databaseId = (
    process.env.FIREBASE_DATABASE_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID ||
    '(default)'
  ).trim();
  if (!projectId) {
    throw new Error('Configurația Firestore (FIREBASE_PROJECT_ID) lipsește pe ZonaFilme.');
  }
  const dbPath = `projects/${projectId}/databases/${databaseId}`;
  return {
    baseUrl: `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}`,
    docPrefix: `${dbPath}/documents`,
  };
}

async function findExistingMovieDocIdBySlug(
  baseUrl: string,
  idToken: string,
  slug: string
): Promise<string | null> {
  const res = await fetch(`${baseUrl}/documents:runQuery`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'movies' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'slug' },
            op: 'EQUAL',
            value: { stringValue: slug },
          },
        },
        limit: 1,
      },
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) return null;
  const rows = (await res.json()) as Array<{ document?: { name?: string } }>;
  const docName = rows?.[0]?.document?.name || '';
  if (!docName) return null;
  return docName.split('/').pop() || null;
}

async function upsertMovieInZonaFilme(
  movie: IncomingSilTvMovie,
  adminUid: string,
  idToken: string
): Promise<{
  slug: string;
  title: string;
  action: 'created' | 'updated';
  subtitleSynced: boolean;
}> {
  const title = String(movie.title || '')
    .trim()
    .slice(0, MOVIE_CONSTRAINTS.TITLE_MAX);
  if (!title) {
    throw new Error('Titlul filmului lipsește.');
  }

  const slug = generateSlug(title);
  if (!slug || !MOVIE_CONSTRAINTS.SLUG_PATTERN.test(slug)) {
    throw new Error(`Nu s-a putut genera un slug valid pentru „${title}”.`);
  }

  const year = parseYear(movie.year);
  const genres = mapGenres(movie.genre, movie.genres, movie.group);
  const duration = parseDurationMinutes(movie.duration);
  const rating = parseRating(movie.rating);
  const description = String(movie.description || movie.plot || '')
    .trim()
    .slice(0, MOVIE_CONSTRAINTS.DESCRIPTION_MAX);
  const cast = String(movie.cast || '')
    .trim()
    .slice(0, MOVIE_CONSTRAINTS.CAST_MAX);
  const posterUrl = cleanOptionalUrl(movie.posterUrl || movie.poster);
  const trailerUrl = cleanOptionalUrl(movie.trailerUrl);
  const watchUrl = cleanOptionalUrl(movie.watchUrl || movie.url);
  const status = movie.enabled === false ? 'ciorna' : 'publicat';

  const { baseUrl, docPrefix } = getFirestoreBaseUrl();
  const existingDocId = await findExistingMovieDocIdBySlug(baseUrl, idToken, slug);

  const genreValues = genres.map((g) => ({ stringValue: g }));
  const mutableFields: Record<string, unknown> = {
    title: { stringValue: title },
    slug: { stringValue: slug },
    year: { integerValue: String(year) },
    genres: genreValues.length > 0 ? { arrayValue: { values: genreValues } } : { arrayValue: {} },
    duration: { integerValue: String(duration) },
    description: { stringValue: description },
    cast: { stringValue: cast },
    posterUrl: { stringValue: posterUrl },
    trailerUrl: { stringValue: trailerUrl },
    watchUrl: { stringValue: watchUrl },
    rating: { doubleValue: rating },
    status: { stringValue: status },
  };

  let writeOp: Record<string, unknown>;
  let action: 'created' | 'updated';

  if (existingDocId) {
    action = 'updated';
    writeOp = {
      update: {
        name: `${docPrefix}/movies/${existingDocId}`,
        fields: mutableFields,
      },
      updateMask: {
        fieldPaths: Object.keys(mutableFields),
      },
      currentDocument: { exists: true },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
    };
  } else {
    action = 'created';
    const rawDocId = `siltv_${slug.replace(/[^a-z0-9]/g, '_').slice(0, 80)}_${Date.now().toString(36)}`;
    writeOp = {
      update: {
        name: `${docPrefix}/movies/${rawDocId}`,
        fields: {
          ...mutableFields,
          tmdbId: { stringValue: '' },
          createdBy: { stringValue: adminUid },
        },
      },
      currentDocument: { exists: false },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    };
  }

  const commitRes = await fetch(`${baseUrl}/documents:commit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ writes: [writeOp] }),
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
  });

  if (!commitRes.ok) {
    const errText = await commitRes.text().catch(() => '');
    throw new Error(`Firestore ZonaFilme a refuzat salvarea (HTTP ${commitRes.status}): ${errText.slice(0, 220)}`);
  }

  let subtitleSynced = false;
  if (movie.subtitleVttBase64 && typeof movie.subtitleVttBase64 === 'string') {
    try {
      const buf = Buffer.from(movie.subtitleVttBase64, 'base64');
      saveManualSubtitle({
        slug,
        buffer: buf,
        filename: movie.subtitleFilename || `${slug}.vtt`,
        language: 'ro',
      });
      subtitleSynced = true;
    } catch {
      // Non-fatal: movie is synced even if subtitle file failed validation
    }
  }

  return { slug, title, action, subtitleSynced };
}

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit('admin-sync-siltv', clientIp, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri de sincronizare.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const authCheck = await requireAdminOrSecret(req);
  if (!authCheck.authorized) {
    return NextResponse.json(
      { error: authCheck.error || 'Neautorizat.' },
      { status: authCheck.status }
    );
  }

  const authHeader = (req.headers.get('authorization') || '').trim();
  const idToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken || !authCheck.uid) {
    return NextResponse.json(
      { error: 'Sincronizarea necesită autentificare Firebase Admin (Bearer ID Token).' },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Corp JSON invalid.' }, { status: 400 });
  }

  const list: IncomingSilTvMovie[] = Array.isArray(body.movies)
    ? (body.movies as IncomingSilTvMovie[]).slice(0, 100)
    : body.movie && typeof body.movie === 'object'
      ? [body.movie as IncomingSilTvMovie]
      : [];

  if (list.length === 0) {
    return NextResponse.json({ error: 'Lipsește filmul pentru sincronizare.' }, { status: 400 });
  }

  let created = 0;
  let updated = 0;
  let subtitlesSynced = 0;
  const errors: string[] = [];
  const results: Array<{ slug: string; title: string; action: 'created' | 'updated'; subtitleSynced: boolean }> = [];

  for (const item of list) {
    try {
      const r = await upsertMovieInZonaFilme(item, authCheck.uid, idToken);
      results.push(r);
      if (r.action === 'created') created += 1;
      else updated += 1;
      if (r.subtitleSynced) subtitlesSynced += 1;
    } catch (err) {
      errors.push(
        `${String(item.title || 'Film')}: ${err instanceof Error ? err.message : 'Eroare necunoscută'}`
      );
    }
  }

  // Refresh server-side public catalog cache so /sitemap.xml, /rss.xml, /llms.txt update immediately
  if (created > 0 || updated > 0) {
    void fetchPublicCatalogServer(true);
  }

  const ok = results.length > 0;
  return NextResponse.json(
    {
      ok,
      created,
      updated,
      subtitlesSynced,
      results,
      errors,
      message:
        list.length === 1 && ok
          ? `Filmul „${results[0].title}” a fost ${results[0].action === 'created' ? 'publicat' : 'actualizat'} și pe ZonaFilme${results[0].subtitleSynced ? ' (+ subtitrare)' : ''}.`
          : `Sincronizare ZonaFilme: ${created} adăugate, ${updated} actualizate${subtitlesSynced > 0 ? `, ${subtitlesSynced} subtitrări` : ''}${errors.length > 0 ? `, ${errors.length} erori` : ''}.`,
    },
    { status: ok ? 200 : 400, headers: { 'Cache-Control': 'no-store' } }
  );
}
