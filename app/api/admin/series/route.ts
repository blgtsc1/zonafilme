import { NextRequest, NextResponse } from 'next/server';
import { requireAdminOrSecret } from '@/lib/serverAuth';
import {
  addEpisode,
  bulkAddEpisodes,
  createSeries,
  deleteEpisode,
  deleteSeries,
  listAllSeries,
  toggleSeriesStatus,
  updateEpisode,
  updateSeries,
} from '@/lib/seriesStore';
import type { SeriesStatus } from '@/lib/seriesTypes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const authCheck = await requireAdminOrSecret(req);
  if (!authCheck.authorized) {
    return NextResponse.json(
      { error: authCheck.error || 'Acces neautorizat.' },
      { status: authCheck.status }
    );
  }

  return NextResponse.json(
    { series: listAllSeries() },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const authCheck = await requireAdminOrSecret(req);
  if (!authCheck.authorized) {
    return NextResponse.json(
      { error: authCheck.error || 'Acces neautorizat.' },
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
    if (action === 'createSeries') {
      const created = createSeries({
        title: String(body.title || ''),
        slug: typeof body.slug === 'string' ? body.slug : undefined,
        year: Number(body.year) || undefined,
        genres: Array.isArray(body.genres) ? (body.genres as string[]) : [],
        description: typeof body.description === 'string' ? body.description : '',
        cast: typeof body.cast === 'string' ? body.cast : '',
        posterUrl: typeof body.posterUrl === 'string' ? body.posterUrl : '',
        backdropUrl: typeof body.backdropUrl === 'string' ? body.backdropUrl : '',
        trailerUrl: typeof body.trailerUrl === 'string' ? body.trailerUrl : '',
        rating: body.rating !== undefined ? Number(body.rating) : 0,
        tmdbId: typeof body.tmdbId === 'string' ? body.tmdbId : '',
        status: (body.status === 'ciorna' ? 'ciorna' : 'publicat') as SeriesStatus,
      });
      return NextResponse.json({
        ok: true,
        item: created,
        series: listAllSeries(),
        message: `Serialul „${created.title}” a fost creat.`,
      });
    }

    if (action === 'updateSeries') {
      const id = String(body.id || '').trim();
      if (!id) {
        return NextResponse.json({ error: 'ID serial lipsă.' }, { status: 400 });
      }
      const updated = updateSeries(id, {
        title: typeof body.title === 'string' ? body.title : undefined,
        slug: typeof body.slug === 'string' ? body.slug : undefined,
        year: body.year !== undefined ? Number(body.year) : undefined,
        genres: Array.isArray(body.genres) ? (body.genres as string[]) : undefined,
        description: typeof body.description === 'string' ? body.description : undefined,
        cast: typeof body.cast === 'string' ? body.cast : undefined,
        posterUrl: typeof body.posterUrl === 'string' ? body.posterUrl : undefined,
        backdropUrl: typeof body.backdropUrl === 'string' ? body.backdropUrl : undefined,
        trailerUrl: typeof body.trailerUrl === 'string' ? body.trailerUrl : undefined,
        rating: body.rating !== undefined ? Number(body.rating) : undefined,
        tmdbId: typeof body.tmdbId === 'string' ? body.tmdbId : undefined,
        status:
          body.status === 'ciorna' || body.status === 'publicat'
            ? (body.status as SeriesStatus)
            : undefined,
      });
      if (!updated) {
        return NextResponse.json({ error: 'Serialul nu a fost găsit.' }, { status: 404 });
      }
      return NextResponse.json({
        ok: true,
        item: updated,
        series: listAllSeries(),
        message: `Serialul „${updated.title}” a fost actualizat.`,
      });
    }

    if (action === 'toggleStatus') {
      const id = String(body.id || '').trim();
      const status: SeriesStatus = body.status === 'ciorna' ? 'ciorna' : 'publicat';
      const updated = toggleSeriesStatus(id, status);
      if (!updated) {
        return NextResponse.json({ error: 'Serialul nu a fost găsit.' }, { status: 404 });
      }
      return NextResponse.json({
        ok: true,
        item: updated,
        series: listAllSeries(),
        message:
          status === 'publicat'
            ? `Serialul „${updated.title}” a fost publicat.`
            : `Serialul „${updated.title}” a fost mutat în ciorne.`,
      });
    }

    if (action === 'deleteSeries') {
      const id = String(body.id || '').trim();
      const removed = deleteSeries(id);
      if (!removed) {
        return NextResponse.json({ error: 'Serialul nu a fost găsit.' }, { status: 404 });
      }
      return NextResponse.json({
        ok: true,
        series: listAllSeries(),
        message: 'Serialul a fost șters definitiv.',
      });
    }

    if (action === 'addEpisode') {
      const seriesId = String(body.seriesId || '').trim();
      const result = addEpisode(seriesId, {
        seasonNumber: Number(body.seasonNumber) || 1,
        episodeNumber: Number(body.episodeNumber) || 1,
        title: typeof body.title === 'string' ? body.title : '',
        watchUrl: String(body.watchUrl || ''),
        subtitleUrl: typeof body.subtitleUrl === 'string' ? body.subtitleUrl : undefined,
        duration: body.duration !== undefined ? Number(body.duration) : 0,
        description: typeof body.description === 'string' ? body.description : undefined,
      });
      if (!result) {
        return NextResponse.json({ error: 'Serialul nu a fost găsit.' }, { status: 404 });
      }
      return NextResponse.json({
        ok: true,
        item: result.series,
        episode: result.episode,
        series: listAllSeries(),
        message: `Episodul S${result.episode.seasonNumber}E${result.episode.episodeNumber} a fost adăugat.`,
      });
    }

    if (action === 'bulkAddEpisodes') {
      const seriesId = String(body.seriesId || '').trim();
      const urls = Array.isArray(body.urls) ? body.urls.map((u) => String(u || '')) : [];
      const result = bulkAddEpisodes(seriesId, {
        seasonNumber: Number(body.seasonNumber) || 1,
        startEpisodeNumber: Number(body.startEpisodeNumber) || 1,
        urls,
      });
      if (!result) {
        return NextResponse.json({ error: 'Serialul nu a fost găsit.' }, { status: 404 });
      }
      return NextResponse.json({
        ok: true,
        item: result.series,
        addedCount: result.addedCount,
        series: listAllSeries(),
        message: `${result.addedCount} ${result.addedCount === 1 ? 'episod adăugat' : 'episoade adăugate'} cu succes.`,
      });
    }

    if (action === 'updateEpisode') {
      const seriesId = String(body.seriesId || '').trim();
      const episodeId = String(body.episodeId || '').trim();
      const result = updateEpisode(seriesId, episodeId, {
        seasonNumber: body.seasonNumber !== undefined ? Number(body.seasonNumber) : undefined,
        episodeNumber: body.episodeNumber !== undefined ? Number(body.episodeNumber) : undefined,
        title: typeof body.title === 'string' ? body.title : undefined,
        watchUrl: typeof body.watchUrl === 'string' ? body.watchUrl : undefined,
        subtitleUrl: typeof body.subtitleUrl === 'string' ? body.subtitleUrl : undefined,
        duration: body.duration !== undefined ? Number(body.duration) : undefined,
        description: typeof body.description === 'string' ? body.description : undefined,
      });
      if (!result) {
        return NextResponse.json({ error: 'Serialul sau episodul nu a fost găsit.' }, { status: 404 });
      }
      return NextResponse.json({
        ok: true,
        item: result.series,
        episode: result.episode,
        series: listAllSeries(),
        message: `Episodul S${result.episode.seasonNumber}E${result.episode.episodeNumber} a fost actualizat.`,
      });
    }

    if (action === 'deleteEpisode') {
      const seriesId = String(body.seriesId || '').trim();
      const episodeId = String(body.episodeId || '').trim();
      const updated = deleteEpisode(seriesId, episodeId);
      if (!updated) {
        return NextResponse.json({ error: 'Serialul sau episodul nu a fost găsit.' }, { status: 404 });
      }
      return NextResponse.json({
        ok: true,
        item: updated,
        series: listAllSeries(),
        message: 'Episodul a fost șters.',
      });
    }

    return NextResponse.json({ error: 'Acțiune necunoscută.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la procesarea cererii.' },
      { status: 400 }
    );
  }
}
