import { NextRequest, NextResponse } from 'next/server';
import {
  buildVoterHash,
  createPublicComment,
  isLikelyBotUserAgent,
  listPublicComments,
  voteComment,
} from '@/lib/communityStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('comments-get', ip, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const slug = (req.nextUrl.searchParams.get('slug') || '').trim();
  if (!slug) {
    return NextResponse.json({ error: 'Parametrul slug este obligatoriu.' }, { status: 400 });
  }

  const sortParam = req.nextUrl.searchParams.get('sort') === 'newest' ? 'newest' : 'top';
  const visitorId = (req.nextUrl.searchParams.get('visitorId') || '').trim();
  const voterHash = buildVoterHash(ip, visitorId);

  const comments = listPublicComments(slug, voterHash, sortParam);
  return NextResponse.json(
    { comments, total: comments.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  if (isLikelyBotUserAgent(req.headers.get('user-agent') || '')) {
    return NextResponse.json({ error: 'Acțiune blocată pentru traficul automat.' }, { status: 403 });
  }

  let body: {
    action?: string;
    slug?: string;
    movieTitle?: string;
    parentId?: string | null;
    author?: string;
    email?: string;
    content?: string;
    commentId?: string;
    vote?: string;
    visitorId?: string;
    website?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Payload JSON invalid.' }, { status: 400 });
  }

  // Anti-bot honeypot trap
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return NextResponse.json({ error: 'Cerere respinsă.' }, { status: 400 });
  }

  const action = String(body.action || 'create').trim().toLowerCase();
  const voterHash = buildVoterHash(ip, String(body.visitorId || ''));

  try {
    if (action === 'vote') {
      const rl = checkRateLimit('comments-vote', ip, 60, 60_000);
      if (!rl.allowed) {
        return NextResponse.json(
          { error: 'Prea multe voturi într-un timp scurt.' },
          { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
        );
      }
      const vote = body.vote === 'dislike' ? 'dislike' : body.vote === 'like' ? 'like' : null;
      if (!vote || !body.commentId) {
        return NextResponse.json({ error: 'Parametri de vot invalizi.' }, { status: 400 });
      }
      const comment = voteComment(String(body.commentId), voterHash, vote);
      return NextResponse.json({ ok: true, comment }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (action === 'create') {
      const rl = checkRateLimit('comments-create', ip, 8, 10 * 60_000);
      if (!rl.allowed) {
        return NextResponse.json(
          { error: 'Ai trimis prea multe comentarii recent. Încearcă din nou peste câteva minute.' },
          { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
        );
      }
      const comment = createPublicComment({
        slug: String(body.slug || ''),
        movieTitle: String(body.movieTitle || ''),
        parentId: body.parentId ? String(body.parentId) : null,
        author: String(body.author || ''),
        email: String(body.email || ''),
        content: String(body.content || ''),
        voterHash,
      });
      return NextResponse.json(
        { ok: true, comment },
        { status: 201, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json({ error: 'Acțiune necunoscută.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Nu s-a putut salva comentariul.' },
      { status: 400 }
    );
  }
}
