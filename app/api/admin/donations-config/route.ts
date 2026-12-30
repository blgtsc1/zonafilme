import { NextRequest, NextResponse } from 'next/server';
import {
  deleteDonationSubmission,
  getDonationsConfig,
  listDonationSubmissions,
  resetDonationsConfig,
  saveDonationsConfig,
  updateDonationSubmissionStatus,
} from '@/lib/donationsConfigStore';
import type { DonationsConfig, DonationSubmissionStatus } from '@/lib/donationsConfigTypes';
import { requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }
  return NextResponse.json(
    {
      config: getDonationsConfig(),
      submissions: listDonationSubmissions(),
    },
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
      const config = resetDonationsConfig();
      return NextResponse.json({
        ok: true,
        config,
        submissions: listDonationSubmissions(),
        message: 'Setările Donații au fost resetate la valorile implicite.',
      });
    }

    if (body.action === 'submission-status') {
      const id = typeof body.id === 'string' ? body.id.trim() : '';
      const status = typeof body.status === 'string' ? (body.status.trim() as DonationSubmissionStatus) : 'noua';
      const updated = updateDonationSubmissionStatus(id, status);
      if (!updated) {
        return NextResponse.json({ error: 'Înregistrarea nu a fost găsită.' }, { status: 404 });
      }
      return NextResponse.json({
        ok: true,
        submissions: listDonationSubmissions(),
        message: 'Statusul donației a fost actualizat.',
      });
    }

    if (body.action === 'submission-delete') {
      const id = typeof body.id === 'string' ? body.id.trim() : '';
      const removed = deleteDonationSubmission(id);
      if (!removed) {
        return NextResponse.json({ error: 'Înregistrarea nu a fost găsită.' }, { status: 404 });
      }
      return NextResponse.json({
        ok: true,
        submissions: listDonationSubmissions(),
        message: 'Confirmarea a fost ștearsă.',
      });
    }

    const rawPatch =
      body.config && typeof body.config === 'object'
        ? (body.config as Partial<DonationsConfig>)
        : (body as Partial<DonationsConfig>);

    const config = saveDonationsConfig(rawPatch);
    return NextResponse.json({
      ok: true,
      config,
      submissions: listDonationSubmissions(),
      message: 'Setările și metodele de plată pentru Donații au fost salvate.',
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la salvarea setărilor Donații.' },
      { status: 500 }
    );
  }
}
