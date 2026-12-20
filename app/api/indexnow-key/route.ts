import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const expected = (process.env.INDEXNOW_KEY || '').trim();
  const provided = (req.nextUrl.searchParams.get('key') || '').trim();

  if (!expected || !provided || provided !== expected || !/^[a-zA-Z0-9-]{8,128}$/.test(expected)) {
    return new NextResponse('Not Found', { status: 404 });
  }

  return new NextResponse(expected, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
