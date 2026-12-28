import { NextRequest, NextResponse } from 'next/server';
import { createContactMessage, type ContactCategory } from '@/lib/contactStore';
import { checkRateLimit, extractClientIp } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const rl = checkRateLimit('contact-form', ip, 6, 10 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Ai trimis prea multe mesaje. Încearcă din nou peste câteva minute.' },
      { status: 429 }
    );
  }

  let body: {
    name?: string;
    email?: string;
    subject?: string;
    category?: string;
    message?: string;
    website?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON invalid.' }, { status: 400 });
  }

  if (body.website && body.website.trim().length > 0) {
    return NextResponse.json({ ok: true, message: 'Mesaj trimis.' });
  }

  try {
    createContactMessage({
      name: String(body.name || ''),
      email: String(body.email || ''),
      subject: String(body.subject || ''),
      category: (body.category || 'general') as ContactCategory,
      message: String(body.message || ''),
    });
    return NextResponse.json({
      ok: true,
      message: 'Mesajul tău a fost trimis! Îți vom răspunde cât mai curând.',
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la trimiterea mesajului.' },
      { status: 400 }
    );
  }
}
