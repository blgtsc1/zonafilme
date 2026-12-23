import { NextRequest, NextResponse } from 'next/server';
import {
  deleteAdminMovieRequest,
  listMovieRequests,
  updateAdminMovieRequest,
} from '@/lib/communityStore';
import type { MovieRequestStatus } from '@/lib/communityTypes';
import { checkRateLimit, extractClientIp, requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('admin-requests', ip, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }

  return NextResponse.json(listMovieRequests('', 'all'), {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('admin-requests-mut', ip, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }

  let body: {
    action?: string;
    id?: string;
    status?: MovieRequestStatus;
    movieSlug?: string;
    adminNote?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Payload JSON invalid.' }, { status: 400 });
  }

  const action = String(body.action || '').trim().toLowerCase();
  const id = String(body.id || '').trim();
  if (!id) {
    return NextResponse.json({ error: 'ID cerere lipsă.' }, { status: 400 });
  }

  try {
    if (action === 'delete') {
      const removed = deleteAdminMovieRequest(id);
      return NextResponse.json({
        ok: true,
        removed,
        message: removed ? 'Cererea a fost ștearsă.' : 'Cererea nu a fost găsită.',
      });
    }
    if (action === 'update_status') {
      const updated = updateAdminMovieRequest({
        id,
        status: (body.status || 'pending') as MovieRequestStatus,
        movieSlug: body.movieSlug || '',
        adminNote: body.adminNote || '',
      });
      return NextResponse.json({
        ok: true,
        request: updated,
        message: 'Statusul cererii a fost actualizat.',
      });
    }
    return NextResponse.json({ error: 'Acțiune necunoscută.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la actualizarea cererii.' },
      { status: 400 }
    );
  }
}
