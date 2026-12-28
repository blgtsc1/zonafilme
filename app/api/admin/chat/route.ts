import { NextRequest, NextResponse } from 'next/server';
import {
  clearAllChatMessages,
  deleteChatMessage,
  editChatMessage,
  listAdminChatState,
  setIpMuted,
} from '@/lib/chatStore';
import { requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }
  return NextResponse.json(listAdminChatState(), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }

  let body: { action?: string; id?: string; text?: string; ipHash?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON invalid.' }, { status: 400 });
  }

  const action = String(body.action || '').trim();
  try {
    if (action === 'edit') {
      const updated = editChatMessage(String(body.id || ''), String(body.text || ''));
      if (!updated) return NextResponse.json({ error: 'Mesajul nu a fost găsit.' }, { status: 404 });
      return NextResponse.json({ ok: true, ...listAdminChatState(), message: 'Mesajul a fost actualizat.' });
    }
    if (action === 'delete') {
      const removed = deleteChatMessage(String(body.id || ''));
      return NextResponse.json({
        ok: true,
        removed,
        ...listAdminChatState(),
        message: removed ? 'Mesajul a fost șters.' : 'Mesajul nu a fost găsit.',
      });
    }
    if (action === 'clearAll') {
      clearAllChatMessages();
      return NextResponse.json({ ok: true, ...listAdminChatState(), message: 'Chatul a fost golit.' });
    }
    if (action === 'mute') {
      setIpMuted(String(body.ipHash || ''), true);
      return NextResponse.json({ ok: true, ...listAdminChatState(), message: 'Utilizator restricționat.' });
    }
    if (action === 'unmute') {
      setIpMuted(String(body.ipHash || ''), false);
      return NextResponse.json({ ok: true, ...listAdminChatState(), message: 'Restricție ridicată.' });
    }
    return NextResponse.json({ error: 'Acțiune necunoscută.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la moderare.' },
      { status: 400 }
    );
  }
}
