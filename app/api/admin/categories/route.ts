import { NextRequest, NextResponse } from 'next/server';
import { addCustomCategory, deleteCustomCategory, listAllCategories } from '@/lib/categoryStore';
import { checkRateLimit, extractClientIp, requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit('admin-categories-get', clientIp, 60, 60_000);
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

  return NextResponse.json(listAllCategories(), {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit('admin-categories-post', clientIp, 40, 60_000);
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

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Corp JSON invalid.' }, { status: 400 });
  }

  const action = typeof body.action === 'string' ? body.action.trim() : '';
  const name = typeof body.name === 'string' ? body.name : '';

  try {
    if (action === 'add') {
      const result = addCustomCategory(name);
      return NextResponse.json(
        {
          ok: true,
          name: result.name,
          alreadyExisted: result.alreadyExisted,
          ...listAllCategories(),
          message: result.alreadyExisted
            ? `Categoria „${result.name}” există deja.`
            : `Categoria „${result.name}” a fost adăugată.`,
        },
        { status: 200 }
      );
    }

    if (action === 'delete') {
      const result = deleteCustomCategory(name);
      return NextResponse.json(
        {
          ok: true,
          removed: result.removed,
          ...listAllCategories(),
          message: result.removed
            ? `Categoria „${name.trim()}” a fost ștearsă.`
            : 'Categoria nu a fost găsită.',
        },
        { status: 200 }
      );
    }

    return NextResponse.json({ error: 'Acțiune necunoscută.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la salvarea categoriei.' },
      { status: 400 }
    );
  }
}
