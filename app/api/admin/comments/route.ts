import { NextRequest, NextResponse } from 'next/server';
import {
  deleteAdminComment,
  listAdminComments,
  toggleHideAdminComment,
} from '@/lib/communityStore';
import { checkRateLimit, extractClientIp, requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('admin-comments', ip, 60, 60_000);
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

  return NextResponse.json(listAdminComments(), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('admin-comments-mut', ip, 60, 60_000);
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

  let body: { action?: string; id?: string };
  try {
    body = (await req.json()) as { action?: string; id?: string };
  } catch {
    return NextResponse.json({ error: 'Payload JSON invalid.' }, { status: 400 });
  }

  const action = String(body.action || '').trim().toLowerCase();
  const id = String(body.id || '').trim();
  if (!id) {
    return NextResponse.json({ error: 'ID comentariu lipsă.' }, { status: 400 });
  }

  try {
    if (action === 'delete') {
      const removed = deleteAdminComment(id);
      return NextResponse.json({
        ok: true,
        removed,
        message: removed ? 'Comentariul a fost șters.' : 'Comentariul nu a fost găsit.',
      });
    }
    if (action === 'toggle_hide') {
      const comment = toggleHideAdminComment(id);
      return NextResponse.json({
        ok: true,
        comment,
        message: comment.hidden ? 'Comentariul a fost ascuns.' : 'Comentariul este din nou vizibil.',
      });
    }
    return NextResponse.json({ error: 'Acțiune necunoscută.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la moderarea comentariului.' },
      { status: 400 }
    );
  }
}
