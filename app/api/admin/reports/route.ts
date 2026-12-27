import { NextRequest, NextResponse } from 'next/server';
import {
  deleteMovieReport,
  listMovieReports,
  updateMovieReportStatus,
} from '@/lib/reportsStore';
import { requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }
  return NextResponse.json(listMovieReports(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }

  let body: { action?: string; id?: string };
  try {
    body = (await req.json()) as { action?: string; id?: string };
  } catch {
    return NextResponse.json({ error: 'Format invalid.' }, { status: 400 });
  }

  const id = String(body.id || '').trim();
  const action = String(body.action || '').trim();
  if (!id) {
    return NextResponse.json({ error: 'ID raportare lipsă.' }, { status: 400 });
  }

  if (action === 'resolve') {
    updateMovieReportStatus(id, 'resolved');
  } else if (action === 'reopen') {
    updateMovieReportStatus(id, 'open');
  } else if (action === 'delete') {
    deleteMovieReport(id);
  } else {
    return NextResponse.json({ error: 'Acțiune invalidă.' }, { status: 400 });
  }

  return NextResponse.json({ ok: true, ...listMovieReports() });
}
