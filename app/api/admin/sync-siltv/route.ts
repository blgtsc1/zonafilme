import { NextRequest, NextResponse } from 'next/server';
import { generateSlug } from '@/lib/movieTypes';
import { checkRateLimit, extractClientIp, requireAdminOrSecret } from '@/lib/serverAuth';
import { getSubtitleRecord, readSubtitleFile } from '@/lib/subtitleStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface OutgoingZonaFilmeMovie {
  id?: string;
  title?: string;
  slug?: string;
  year?: number | string;
  genres?: string[];
  duration?: number | string;
  description?: string;
  cast?: string;
  posterUrl?: string;
  trailerUrl?: string;
  watchUrl?: string;
  rating?: number | string;
  status?: string;
  enabled?: boolean;
  subtitleVttBase64?: string;
  subtitleFilename?: string;
}

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit('admin-sync-siltv-out', clientIp, 60, 60_000);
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

  const syncUrl = (process.env.SILTV_SYNC_URL || '').trim();
  if (!syncUrl) {
    return NextResponse.json(
      {
        ok: false,
        skipped: true,
        message: 'SILTV_SYNC_URL nu este configurat pe server.',
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const authHeader = (req.headers.get('authorization') || '').trim();
  const adminSecretHeader = (req.headers.get('x-admin-secret') || '').trim();
  if (!authHeader.toLowerCase().startsWith('bearer ') && !adminSecretHeader) {
    return NextResponse.json(
      { error: 'Token Firebase Admin necesar pentru sincronizare.' },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Corp JSON invalid.' }, { status: 400 });
  }

  const incomingList: OutgoingZonaFilmeMovie[] = Array.isArray(body.movies)
    ? (body.movies as OutgoingZonaFilmeMovie[]).slice(0, 100)
    : body.movie && typeof body.movie === 'object'
      ? [body.movie as OutgoingZonaFilmeMovie]
      : [];

  if (incomingList.length === 0) {
    return NextResponse.json(
      { error: 'Niciun film primit pentru sincronizare.' },
      { status: 400 }
    );
  }

  const enrichedMovies = incomingList.map((m) => {
    const item: OutgoingZonaFilmeMovie = { ...m };
    const slugCandidates = Array.from(
      new Set(
        [
          String(item.slug || '').trim().toLowerCase(),
          item.title ? generateSlug(String(item.title)) : '',
        ].filter(Boolean)
      )
    );
    if (slugCandidates.length > 0 && !item.subtitleVttBase64) {
      for (const candidateSlug of slugCandidates) {
        try {
          const rec = getSubtitleRecord(candidateSlug);
          if (rec?.fileName) {
            const vttContent = readSubtitleFile(rec.fileName);
            if (vttContent && vttContent.length > 0 && vttContent.length <= 4 * 1024 * 1024) {
              item.subtitleVttBase64 = Buffer.from(vttContent, 'utf8').toString('base64');
              item.subtitleFilename = rec.fileName;
              break;
            }
          }
        } catch {
          // Non-fatal: sync movie even if subtitle file cannot be read
        }
      }
    }
    return item;
  });

  const forwardHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (authHeader) forwardHeaders.Authorization = authHeader;
  if (adminSecretHeader) forwardHeaders['x-admin-secret'] = adminSecretHeader;

  try {
    const upstream = await fetch(syncUrl, {
      method: 'POST',
      headers: forwardHeaders,
      body: JSON.stringify({ movies: enrichedMovies }),
      cache: 'no-store',
      signal: AbortSignal.timeout(45_000),
    });

    const text = await upstream.text();
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { ok: false, error: text.slice(0, 220) };
    }
    return NextResponse.json(parsed, {
      status: upstream.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Nu s-a putut contacta serverul SilTV.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
