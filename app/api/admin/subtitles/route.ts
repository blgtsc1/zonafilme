import { NextRequest, NextResponse } from 'next/server';
import {
  autoFetchRomanianSubtitleForMovie,
  deleteSubtitleRecord,
  downloadAndBindRemoteSubtitle,
  listAllSubtitleRecords,
  saveManualSubtitle,
  searchRemoteSubtitles,
  toPublicInfo,
  updateSubtitleOffset,
} from '@/lib/subtitleStore';
import { checkRateLimit, extractClientIp, requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit('admin-subtitles-get', clientIp, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri.' },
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

  return NextResponse.json(
    { subtitles: listAllSubtitleRecords() },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit('admin-subtitles-post', clientIp, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri. Încearcă din nou peste câteva secunde.' },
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

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Corp JSON invalid.' }, { status: 400 });
  }

  const action = typeof body.action === 'string' ? body.action.trim() : '';

  try {
    if (action === 'search') {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const year = Number(body.year || 0) || undefined;
      const tmdbId = typeof body.tmdbId === 'string' ? body.tmdbId.trim() : undefined;
      if (!title) {
        return NextResponse.json({ error: 'Introdu un titlu pentru căutare.' }, { status: 400 });
      }
      const result = await searchRemoteSubtitles({ title, year, tmdbId });
      return NextResponse.json({ ok: true, ...result }, { status: 200 });
    }

    if (action === 'auto_fetch') {
      const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const year = Number(body.year || 0) || undefined;
      const tmdbId = typeof body.tmdbId === 'string' ? body.tmdbId.trim() : undefined;
      const force = body.force === true;
      if (!slug || !title) {
        return NextResponse.json({ error: 'Lipsesc slug-ul sau titlul filmului.' }, { status: 400 });
      }

      const result = await autoFetchRomanianSubtitleForMovie({
        slug,
        title,
        year,
        tmdbId,
        force,
      });

      return NextResponse.json(
        {
          ok: true,
          status: result.status,
          subtitle: result.record ? toPublicInfo(result.record) : null,
          message:
            result.status === 'downloaded'
              ? 'Subtitrarea în română a fost găsită și atașată automat.'
              : result.status === 'existing'
                ? 'Filmul are deja o subtitrare atașată.'
                : 'Nu s-a găsit automat o subtitrare RO. O poți încărca manual (.srt / .vtt).',
        },
        { status: 200 }
      );
    }

    if (action === 'select_candidate') {
      const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
      const url = typeof body.url === 'string' ? body.url.trim() : '';
      const language = typeof body.language === 'string' ? body.language.trim() : 'ro';
      const releaseName = typeof body.releaseName === 'string' ? body.releaseName.trim() : '';
      const imdbId = typeof body.imdbId === 'string' ? body.imdbId.trim() : undefined;

      if (!slug || !url) {
        return NextResponse.json({ error: 'Lipsesc slug-ul sau URL-ul subtitrării.' }, { status: 400 });
      }

      const rec = await downloadAndBindRemoteSubtitle({
        slug,
        url,
        language,
        releaseName,
        imdbId,
        source: 'auto',
      });

      return NextResponse.json(
        {
          ok: true,
          subtitle: toPublicInfo(rec),
          message: `Subtitrarea (${rec.label}) a fost descărcată și salvată pentru film.`,
        },
        { status: 200 }
      );
    }

    if (action === 'upload') {
      const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
      const filename = typeof body.filename === 'string' ? body.filename.trim() : 'subtitrare.srt';
      const language = typeof body.language === 'string' ? body.language.trim() : 'ro';
      const label = typeof body.label === 'string' ? body.label.trim() : undefined;
      const contentBase64 = typeof body.contentBase64 === 'string' ? body.contentBase64 : '';
      const contentText = typeof body.contentText === 'string' ? body.contentText : '';

      if (!slug || (!contentBase64 && !contentText)) {
        return NextResponse.json(
          { error: 'Selectează un fișier .srt sau .vtt valid.' },
          { status: 400 }
        );
      }

      const buf = contentBase64
        ? Buffer.from(contentBase64, 'base64')
        : Buffer.from(contentText, 'utf8');

      const rec = saveManualSubtitle({
        slug,
        buffer: buf,
        filename,
        language,
        label,
      });

      return NextResponse.json(
        {
          ok: true,
          subtitle: toPublicInfo(rec),
          message: `Subtitrarea „${filename}” a fost încărcată manual cu succes.`,
        },
        { status: 200 }
      );
    }

    if (action === 'bulk_auto') {
      const rawMovies = Array.isArray(body.movies) ? body.movies : [];
      const movies = rawMovies.slice(0, 60) as Array<{
        slug?: string;
        title?: string;
        year?: number;
        tmdbId?: string;
      }>;

      let downloaded = 0;
      let existing = 0;
      let notFound = 0;
      const missingTitles: string[] = [];

      for (const m of movies) {
        const slug = typeof m.slug === 'string' ? m.slug.trim() : '';
        const title = typeof m.title === 'string' ? m.title.trim() : '';
        if (!slug || !title) continue;
        const res = await autoFetchRomanianSubtitleForMovie({
          slug,
          title,
          year: Number(m.year || 0) || undefined,
          tmdbId: typeof m.tmdbId === 'string' ? m.tmdbId.trim() : undefined,
          force: false,
        });
        if (res.status === 'downloaded') downloaded += 1;
        else if (res.status === 'existing') existing += 1;
        else {
          notFound += 1;
          missingTitles.push(title);
        }
      }

      return NextResponse.json(
        {
          ok: true,
          downloaded,
          existing,
          notFound,
          missingTitles,
          subtitles: listAllSubtitleRecords(),
          message: `Căutare finalizată: ${downloaded} găsite acum, ${existing} deja existente, ${notFound} de adăugat manual.`,
        },
        { status: 200 }
      );
    }

    if (action === 'set_offset') {
      const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
      const offsetSec = Number(body.offsetSec);
      if (!slug || !Number.isFinite(offsetSec)) {
        return NextResponse.json({ error: 'Parametri invalizi pentru decalaj.' }, { status: 400 });
      }
      const rec = updateSubtitleOffset(slug, offsetSec);
      const pub = toPublicInfo(rec);
      return NextResponse.json(
        {
          ok: true,
          subtitle: pub,
          message:
            pub.offsetSec === 0
              ? 'Decalajul subtitrării a fost resetat la 0s.'
              : `Decalajul permanent (${pub.offsetSec > 0 ? `+${pub.offsetSec}s` : `${pub.offsetSec}s`}) a fost salvat.`,
        },
        { status: 200 }
      );
    }

    if (action === 'delete') {
      const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
      if (!slug) {
        return NextResponse.json({ error: 'Lipsește slug-ul filmului.' }, { status: 400 });
      }
      deleteSubtitleRecord(slug);
      return NextResponse.json(
        { ok: true, message: 'Subtitrarea a fost ștearsă.' },
        { status: 200 }
      );
    }

    return NextResponse.json({ error: 'Acțiune necunoscută.' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Eroare la procesarea subtitrării.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
