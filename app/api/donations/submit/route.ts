import { NextRequest, NextResponse } from 'next/server';
import { isLikelyBotUserAgent } from '@/lib/communityStore';
import { addDonationSubmission } from '@/lib/donationsConfigStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 4_096;

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('donations-submit', ip, 5, 15 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Ai trimis prea multe confirmări. Încearcă din nou peste câteva minute.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  if (isLikelyBotUserAgent(req.headers.get('user-agent') || '')) {
    return NextResponse.json({ error: 'Acțiune blocată.' }, { status: 403 });
  }

  const contentLength = Number(req.headers.get('content-length') || '0');
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Payload prea mare.' }, { status: 413 });
  }

  let body: Record<string, unknown>;
  try {
    const rawText = await req.text();
    if (!rawText || rawText.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Payload invalid.' }, { status: 400 });
    }
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'JSON invalid.' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON invalid.' }, { status: 400 });
  }

  // Honeypot anti-spam field
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return NextResponse.json({ ok: true, message: 'Mulțumim! Detaliile au fost înregistrate.' }, { status: 201 });
  }

  const methodName = typeof body.methodName === 'string' ? body.methodName.trim() : '';
  const codeOrNote = typeof body.codeOrNote === 'string' ? body.codeOrNote.trim() : '';

  if (!methodName) {
    return NextResponse.json({ error: 'Selectează metoda de plată.' }, { status: 400 });
  }
  if (codeOrNote.length < 3 || codeOrNote.length > 600) {
    return NextResponse.json(
      { error: 'Introdu codul Paysafecard sau detaliile donației (între 3 și 600 de caractere).' },
      { status: 400 }
    );
  }

  try {
    addDonationSubmission({
      methodId: typeof body.methodId === 'string' ? body.methodId : undefined,
      methodName,
      donorName: typeof body.donorName === 'string' ? body.donorName : undefined,
      donorEmail: typeof body.donorEmail === 'string' ? body.donorEmail : undefined,
      amount: typeof body.amount === 'string' ? body.amount : undefined,
      codeOrNote,
    });
    return NextResponse.json(
      {
        ok: true,
        message: 'Mulțumim din suflet! Am primit detaliile donației tale și le verificăm în cel mai scurt timp.',
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la înregistrarea donației.' },
      { status: 400 }
    );
  }
}
