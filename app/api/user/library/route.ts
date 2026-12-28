import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, extractClientIp, verifyFirebaseUser } from '@/lib/serverAuth';
import { getUserLibrary, mergeUserLibrary } from '@/lib/userLibraryStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await verifyFirebaseUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Autentificare necesară.' }, { status: 401 });
  }

  const library = getUserLibrary(user.uid);
  return NextResponse.json({ library, isAdmin: user.isAdmin }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('user-library', ip, 90, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Prea multe cereri.' }, { status: 429 });
  }

  const user = await verifyFirebaseUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Autentificare necesară.' }, { status: 401 });
  }

  let body: {
    favorites?: string[];
    history?: Array<{ slug: string; viewedAt: number }>;
    progress?: Array<{ slug: string; currentTime: number; duration: number; updatedAt: number }>;
    mode?: 'merge' | 'replace';
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON invalid.' }, { status: 400 });
  }

  const library = mergeUserLibrary({
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    favorites: body.favorites,
    history: body.history,
    progress: body.progress,
    mode: body.mode === 'replace' ? 'replace' : 'merge',
  });

  return NextResponse.json({ ok: true, library }, { headers: { 'Cache-Control': 'no-store' } });
}
