import { NextRequest, NextResponse } from 'next/server';
import { readSubtitleFile } from '@/lib/subtitleStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ fileName: string }> }
) {
  const { fileName } = await context.params;
  const content = readSubtitleFile(fileName);
  if (!content) {
    return NextResponse.json({ error: 'Subtitrarea nu a fost găsită.' }, { status: 404 });
  }

  return new NextResponse(content, {
    status: 200,
    headers: {
      'Content-Type': 'text/vtt; charset=utf-8',
      'Cache-Control': 'public, max-age=60, must-revalidate',
    },
  });
}
