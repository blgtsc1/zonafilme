import { NextRequest, NextResponse } from 'next/server';
import {
  getPremiumConfig,
  resetPremiumConfig,
  savePremiumConfig,
} from '@/lib/premiumConfigStore';
import type { PremiumConfig } from '@/lib/premiumConfigTypes';
import { requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }
  return NextResponse.json(
    { config: getPremiumConfig() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON invalid.' }, { status: 400 });
  }

  try {
    if (body.action === 'reset') {
      const config = resetPremiumConfig();
      return NextResponse.json({
        ok: true,
        config,
        message: 'Setările Premium Gratuit au fost resetate la valorile implicite.',
      });
    }

    const rawPatch =
      body.config && typeof body.config === 'object'
        ? (body.config as Partial<PremiumConfig>)
        : (body as Partial<PremiumConfig>);

    const config = savePremiumConfig(rawPatch);
    return NextResponse.json({
      ok: true,
      config,
      message: 'Setările și beneficiile Premium Gratuit au fost salvate.',
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la salvarea setărilor Premium.' },
      { status: 500 }
    );
  }
}
