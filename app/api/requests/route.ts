import { NextRequest, NextResponse } from 'next/server';
import {
  buildVoterHash,
  createMovieRequest,
  isLikelyBotUserAgent,
  listMovieRequests,
  toggleMovieRequestVote,
} from '@/lib/communityStore';
import type { MovieRequestStatus } from '@/lib/communityTypes';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('requests-get', ip, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const rawStatus = (req.nextUrl.searchParams.get('status') || 'all').trim().toLowerCase();
  const statusFilter: 'all' | MovieRequestStatus =
    rawStatus === 'pending' || rawStatus === 'added' || rawStatus === 'rejected'
      ? rawStatus
      : 'all';
  const visitorId = (req.nextUrl.searchParams.get('visitorId') || '').trim();
  const voterHash = buildVoterHash(ip, visitorId);

  const data = listMovieRequests(voterHash, statusFilter);
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  if (isLikelyBotUserAgent(req.headers.get('user-agent') || '')) {
    return NextResponse.json({ error: 'Acțiune blocată pentru traficul automat.' }, { status: 403 });
  }

  let body: {
    action?: string;
    title?: string;
    year?: string;
    imdbOrDetails?: string;
    requesterName?: string;
    requestId?: string;
    visitorId?: string;
    website?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Payload JSON invalid.' }, { status: 400 });
  }

  // Honeypot anti-spam
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return NextResponse.json({ error: 'Cerere respinsă.' }, { status: 400 });
  }

  const action = String(body.action || 'create').trim().toLowerCase();
  const voterHash = buildVoterHash(ip, String(body.visitorId || ''));

  try {
    if (action === 'vote') {
      const rl = checkRateLimit('requests-vote', ip, 40, 60_000);
      if (!rl.allowed) {
        return NextResponse.json(
          { error: 'Prea multe voturi într-un timp scurt.' },
          { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
        );
      }
      if (!body.requestId) {
        return NextResponse.json({ error: 'ID cerere lipsă.' }, { status: 400 });
      }
      const request = toggleMovieRequestVote(String(body.requestId), voterHash);
      return NextResponse.json({ ok: true, request }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (action === 'create') {
      const rl = checkRateLimit('requests-create', ip, 6, 15 * 60_000);
      if (!rl.allowed) {
        return NextResponse.json(
          { error: 'Ai trimis prea multe cereri recent. Încearcă din nou peste câteva minute.' },
          { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
        );
      }

      const result = createMovieRequest({
        title: String(body.title || ''),
        year: String(body.year || ''),
        imdbOrDetails: String(body.imdbOrDetails || ''),
        requesterName: String(body.requesterName || ''),
        voterHash,
      });

      return NextResponse.json(
        {
          ok: true,
          request: result.request,
          mergedExisting: result.mergedExisting,
          message: result.mergedExisting
            ? `Filmul „${result.request.title}” era deja cerut — am adăugat votul tău la cerere!`
            : `Cererea pentru „${result.request.title}” a fost înregistrată!`,
        },
        { status: result.mergedExisting ? 200 : 201, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json({ error: 'Acțiune necunoscută.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Nu s-a putut trimite cererea.' },
      { status: 400 }
    );
  }
}
