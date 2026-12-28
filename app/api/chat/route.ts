import { NextRequest, NextResponse } from 'next/server';
import { addChatMessage, listPublicChatMessages } from '@/lib/chatStore';
import { checkRateLimit, extractClientIp, verifyFirebaseUser } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('chat-get', ip, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ messages: [] }, { status: 429 });
  }
  const messages = listPublicChatMessages(120);
  if (req.nextUrl.searchParams.get('summary') === '1') {
    const latest = messages.length > 0 ? messages[messages.length - 1].createdAt : 0;
    return NextResponse.json(
      {
        count: messages.length,
        latestAt: latest,
        recentTimestamps: messages.slice(-20).map((m) => m.createdAt),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
  return NextResponse.json(
    { messages },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('chat-post', ip, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Trimiți mesaje prea repede. Așteaptă câteva secunde.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  let body: { author?: string; text?: string };
  try {
    body = (await req.json()) as { author?: string; text?: string };
  } catch {
    return NextResponse.json({ error: 'JSON invalid.' }, { status: 400 });
  }

  const user = await verifyFirebaseUser(req);
  const author = user
    ? user.displayName || user.email.split('@')[0] || 'Membru'
    : String(body.author || '').trim() || 'Vizitator';
  const text = String(body.text || '').trim();

  if (text.length < 1) {
    return NextResponse.json({ error: 'Scrie un mesaj înainte de trimitere.' }, { status: 400 });
  }

  try {
    const message = addChatMessage({
      author,
      text,
      ip,
      isGuest: !user,
      isAdmin: Boolean(user?.isAdmin),
      userUid: user?.uid,
    });
    return NextResponse.json(
      { ok: true, message, messages: listPublicChatMessages(120) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la trimiterea mesajului.' },
      { status: 403 }
    );
  }
}
