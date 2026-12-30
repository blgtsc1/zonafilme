import { NextRequest, NextResponse } from 'next/server';
import { requireAdminOrSecret } from '@/lib/serverAuth';
import {
  getSiteConfig,
  updateSiteConfig,
  type ServerSiteTheme,
} from '@/lib/siteConfigStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }
  return NextResponse.json(
    { config: getSiteConfig() },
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

  const patch: {
    defaultTheme?: ServerSiteTheme;
    autoPushOnNewMovie?: boolean;
  } = {};

  if (body.defaultTheme !== undefined) {
    if (
      body.defaultTheme !== 'netflix' &&
      body.defaultTheme !== 'streamit' &&
      body.defaultTheme !== 'dark' &&
      body.defaultTheme !== 'light'
    ) {
      return NextResponse.json({ error: 'Temă invalidă.' }, { status: 400 });
    }
    patch.defaultTheme = body.defaultTheme;
  }

  if (body.autoPushOnNewMovie !== undefined) {
    if (typeof body.autoPushOnNewMovie !== 'boolean') {
      return NextResponse.json({ error: 'Valoare invalidă pentru autoPushOnNewMovie.' }, { status: 400 });
    }
    patch.autoPushOnNewMovie = body.autoPushOnNewMovie;
  }

  if (patch.defaultTheme === undefined && patch.autoPushOnNewMovie === undefined) {
    return NextResponse.json({ error: 'Nicio setare trimisă.' }, { status: 400 });
  }

  try {
    const config = updateSiteConfig(patch);
    const parts: string[] = [];
    if (patch.defaultTheme !== undefined) {
      const label =
        config.defaultTheme === 'streamit'
          ? 'Streamit'
          : config.defaultTheme === 'netflix'
            ? 'Netflix'
            : config.defaultTheme === 'light'
              ? 'Luminos'
              : 'ZonaFilme';
      parts.push(`Tema prestabilită: ${label}`);
    }
    if (patch.autoPushOnNewMovie !== undefined) {
      parts.push(
        `Auto-Push la film nou: ${config.autoPushOnNewMovie ? 'ACTIVAT' : 'DEZACTIVAT'}`
      );
    }
    return NextResponse.json({
      ok: true,
      config,
      message: `${parts.join(' · ')}.`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la salvarea setărilor.' },
      { status: 500 }
    );
  }
}
