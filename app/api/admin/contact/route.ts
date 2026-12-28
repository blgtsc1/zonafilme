import { NextRequest, NextResponse } from 'next/server';
import {
  deleteContactMessage,
  listContactMessages,
  setContactMessageRead,
} from '@/lib/contactStore';
import { requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }
  return NextResponse.json(listContactMessages(), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }

  let body: { action?: string; id?: string; read?: boolean };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON invalid.' }, { status: 400 });
  }

  const action = String(body.action || '').trim();
  if (action === 'markRead') {
    setContactMessageRead(String(body.id || ''), body.read !== false);
    return NextResponse.json({ ok: true, ...listContactMessages() });
  }
  if (action === 'delete') {
    deleteContactMessage(String(body.id || ''));
    return NextResponse.json({ ok: true, ...listContactMessages(), message: 'Mesajul a fost șters.' });
  }
  return NextResponse.json({ error: 'Acțiune necunoscută.' }, { status: 400 });
}
