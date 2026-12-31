import { NextRequest, NextResponse } from 'next/server';
import {
  createMovieLocal,
  deleteMovieLocal,
  isLocalSlugUnique,
  listAllMoviesLocal,
  mergeMoviesLocal,
  toggleMovieStatusLocal,
  updateMovieLocal,
  type StoredMovieRecord,
} from '@/lib/moviesStore';
import type { MovieFormData, MovieStatus } from '@/lib/movieTypes';
import { requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.error || 'Neautorizat.' },
      { status: auth.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  return NextResponse.json(
    { movies: listAllMoviesLocal() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.error || 'Neautorizat.' },
      { status: auth.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: {
    action?: 'create' | 'update' | 'toggle_status' | 'delete' | 'check_slug' | 'merge_import';
    id?: string;
    slug?: string;
    excludeId?: string;
    status?: MovieStatus;
    data?: MovieFormData;
    movies?: Array<Partial<StoredMovieRecord>>;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: 'Format JSON invalid.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    switch (body.action) {
      case 'check_slug': {
        const unique = isLocalSlugUnique(String(body.slug || ''), body.excludeId);
        return NextResponse.json({ unique }, { headers: { 'Cache-Control': 'no-store' } });
      }
      case 'create': {
        if (!body.data) {
          return NextResponse.json({ error: 'Date film lipsă.' }, { status: 400 });
        }
        const created = createMovieLocal(body.data, auth.uid || 'admin');
        return NextResponse.json(
          { ok: true, id: created.id, movie: created },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }
      case 'update': {
        const id = String(body.id || '').trim();
        if (!id || !body.data) {
          return NextResponse.json({ error: 'ID sau date film lipsă.' }, { status: 400 });
        }
        const updated = updateMovieLocal(id, body.data);
        if (!updated) {
          return NextResponse.json({ error: 'Filmul nu a fost găsit.' }, { status: 404 });
        }
        return NextResponse.json(
          { ok: true, movie: updated },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }
      case 'toggle_status': {
        const id = String(body.id || '').trim();
        const nextStatus: MovieStatus = body.status === 'publicat' ? 'publicat' : 'ciorna';
        if (!id) {
          return NextResponse.json({ error: 'ID film lipsă.' }, { status: 400 });
        }
        const updated = toggleMovieStatusLocal(id, nextStatus);
        if (!updated) {
          return NextResponse.json({ error: 'Filmul nu a fost găsit.' }, { status: 404 });
        }
        return NextResponse.json(
          { ok: true, movie: updated },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }
      case 'delete': {
        const id = String(body.id || '').trim();
        if (!id) {
          return NextResponse.json({ error: 'ID film lipsă.' }, { status: 400 });
        }
        const ok = deleteMovieLocal(id);
        if (!ok) {
          return NextResponse.json({ error: 'Filmul nu a fost găsit.' }, { status: 404 });
        }
        return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
      }
      case 'merge_import': {
        const incoming = Array.isArray(body.movies) ? body.movies : [];
        const result = mergeMoviesLocal(incoming);
        return NextResponse.json(
          { ok: true, ...result, movies: listAllMoviesLocal() },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }
      default:
        return NextResponse.json({ error: 'Acțiune invalidă.' }, { status: 400 });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Eroare la salvarea filmului.';
    const status = msg.includes('Există deja') ? 409 : 400;
    return NextResponse.json(
      { error: msg },
      { status, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
