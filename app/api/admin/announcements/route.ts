import { NextRequest, NextResponse } from 'next/server';
import {
  createAnnouncement,
  deleteAnnouncement,
  getPushAnalyticsSnapshot,
  getSubscriptionCount,
  getVapidPublicKey,
  listAnnouncements,
  sendPushForAnnouncement,
  updateAnnouncement,
  type AnnouncementType,
} from '@/lib/pushStore';
import { requireAdminOrSecret } from '@/lib/serverAuth';
import { getSiteConfig } from '@/lib/siteConfigStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }
  return NextResponse.json(
    {
      announcements: listAnnouncements(),
      subscriberCount: getSubscriptionCount(),
      pushStats: getPushAnalyticsSnapshot(),
      vapidPublicKey: getVapidPublicKey(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminOrSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Neautorizat.' }, { status: auth.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON invalid.' }, { status: 400 });
  }

  const action = String(body.action || '').trim();
  try {
    if (action === 'create') {
      const ann = createAnnouncement({
        title: String(body.title || ''),
        message: String(body.message || ''),
        type: (body.type === 'promo' || body.type === 'urgent' ? body.type : 'info') as AnnouncementType,
        linkUrl: typeof body.linkUrl === 'string' ? body.linkUrl : '',
        active: body.active !== false,
      });
      let pushResult: { sent: number; failed: number; removed: number } | null = null;
      if (body.sendPush === true) {
        pushResult = await sendPushForAnnouncement(ann.id);
      }
      return NextResponse.json({
        ok: true,
        item: ann,
        pushResult,
        announcements: listAnnouncements(),
        subscriberCount: getSubscriptionCount(),
        pushStats: getPushAnalyticsSnapshot(),
        message: pushResult
          ? `Anunț creat și trimis push (${pushResult.sent} dispozitive).`
          : 'Anunțul a fost publicat.',
      });
    }

    if (action === 'update') {
      const updated = updateAnnouncement(String(body.id || ''), {
        title: typeof body.title === 'string' ? body.title : undefined,
        message: typeof body.message === 'string' ? body.message : undefined,
        type:
          body.type === 'info' || body.type === 'promo' || body.type === 'urgent'
            ? (body.type as AnnouncementType)
            : undefined,
        linkUrl: typeof body.linkUrl === 'string' ? body.linkUrl : undefined,
        active: typeof body.active === 'boolean' ? body.active : undefined,
      });
      if (!updated) return NextResponse.json({ error: 'Anunțul nu a fost găsit.' }, { status: 404 });
      return NextResponse.json({
        ok: true,
        announcements: listAnnouncements(),
        subscriberCount: getSubscriptionCount(),
        pushStats: getPushAnalyticsSnapshot(),
        message: 'Anunțul a fost actualizat.',
      });
    }

    if (action === 'delete') {
      deleteAnnouncement(String(body.id || ''));
      return NextResponse.json({
        ok: true,
        announcements: listAnnouncements(),
        subscriberCount: getSubscriptionCount(),
        pushStats: getPushAnalyticsSnapshot(),
        message: 'Anunțul a fost șters.',
      });
    }

    if (action === 'sendPush') {
      const pushResult = await sendPushForAnnouncement(String(body.id || ''));
      return NextResponse.json({
        ok: true,
        pushResult,
        announcements: listAnnouncements(),
        subscriberCount: getSubscriptionCount(),
        pushStats: getPushAnalyticsSnapshot(),
        message: `Notificare push trimisă către ${pushResult.sent} ${
          pushResult.sent === 1 ? 'dispozitiv' : 'dispozitive'
        }${pushResult.failed > 0 ? ` (${pushResult.failed} eșuate)` : ''}.`,
      });
    }

    if (action === 'notifyNewMovie') {
      const cfg = getSiteConfig();
      const force = body.force === true;
      if (!force && !cfg.autoPushOnNewMovie) {
        return NextResponse.json({
          ok: true,
          skipped: true,
          message: 'Auto-Push la film nou este dezactivat.',
        });
      }
      const title = String(body.title || '').trim();
      const slug = String(body.slug || '').trim().toLowerCase();
      const yearNum = Number(body.year);
      const yearText = Number.isFinite(yearNum) && yearNum > 1900 ? ` (${yearNum})` : '';
      if (!title || !slug) {
        return NextResponse.json({ error: 'Titlul și slug-ul filmului sunt obligatorii.' }, { status: 400 });
      }
      const ann = createAnnouncement({
        title: 'Film nou adăugat!',
        message: `${title}${yearText} este acum disponibil pe ZonaFilme.`,
        type: 'promo',
        linkUrl: `/film/${slug}`,
        active: true,
      });
      const pushResult = await sendPushForAnnouncement(ann.id);
      return NextResponse.json({
        ok: true,
        item: ann,
        pushResult,
        announcements: listAnnouncements(),
        subscriberCount: getSubscriptionCount(),
        pushStats: getPushAnalyticsSnapshot(),
        message: `Alertă live activată pe site și push trimis (${pushResult.sent} dispozitive).`,
      });
    }

    return NextResponse.json({ error: 'Acțiune necunoscută.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Eroare la gestionarea anunțului.' },
      { status: 400 }
    );
  }
}
