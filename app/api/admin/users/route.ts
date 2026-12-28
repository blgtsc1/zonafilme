import { NextRequest, NextResponse } from 'next/server';
import { requireAdminOrSecret } from '@/lib/serverAuth';
import { deleteUserLibrary, listRegisteredUsers } from '@/lib/userLibraryStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }

  const users = listRegisteredUsers();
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
    const users = listRegisteredUsers();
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
