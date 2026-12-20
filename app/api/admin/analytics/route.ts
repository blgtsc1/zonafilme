import { NextRequest, NextResponse } from 'next/server';
import {
  buildAdminAnalyticsReport,
  registerAdminAccessIp,
  updateAnalyticsExclusionConfig,
} from '@/lib/analyticsStore';
import { checkRateLimit, extractClientIp, requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit('admin-analytics-get', clientIp, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri. Încearcă din nou peste câteva secunde.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const authResult = await requireAdminOrSecret(req);
  if (!authResult.authorized) {
    return NextResponse.json(
      { error: authResult.error || 'Neautorizat.' },
      { status: authResult.status }
    );
  }

  // Only register interactive admin browser IP (not local cron via x-admin-secret)
  if (authResult.via === 'firebase') {
    registerAdminAccessIp(clientIp, authResult.email);
  }

  const rangeParam = Number(req.nextUrl.searchParams.get('days') || '14');
  const report = buildAdminAnalyticsReport(rangeParam, clientIp);

  return NextResponse.json(report, {
    status: 200,
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit('admin-analytics-post', clientIp, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const authResult = await requireAdminOrSecret(req);
  if (!authResult.authorized) {
    return NextResponse.json(
      { error: authResult.error || 'Neautorizat.' },
      { status: authResult.status }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Corp JSON invalid.' }, { status: 400 });
  }

  const actionType = typeof body.type === 'string' ? body.type.trim() : '';
  const allowedActions = new Set([
    'add_ip',
    'remove_ip',
    'remove_auto_ip',
    'toggle_auto_admin',
    'purge_excluded',
    'reset_all',
  ]);
  if (!allowedActions.has(actionType)) {
    return NextResponse.json({ error: 'Acțiune invalidă.' }, { status: 400 });
  }

  const result = updateAnalyticsExclusionConfig({
    type: actionType as
      | 'add_ip'
      | 'remove_ip'
      | 'remove_auto_ip'
      | 'toggle_auto_admin'
      | 'purge_excluded'
      | 'reset_all',
    ip: typeof body.ip === 'string' ? body.ip : undefined,
    note: typeof body.note === 'string' ? body.note : undefined,
    enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: 400 });
  }

  const rangeParam = Number(body.days || 14);
  const report = buildAdminAnalyticsReport(rangeParam, clientIp);

  return NextResponse.json(
    {
      ok: true,
      message: result.message,
      purgedCount: result.purgedCount ?? 0,
      report,
    },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}
