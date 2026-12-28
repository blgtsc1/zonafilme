import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';
import type { PushSubscription } from 'web-push';

export type AnnouncementType = 'info' | 'promo' | 'urgent';

export interface AnnouncementRecord {
  id: string;
  title: string;
  message: string;
  type: AnnouncementType;
  linkUrl: string;
  active: boolean;
  pushSentCount: number;
  createdAt: number;
  updatedAt: number;
}

interface VapidFile {
  publicKey: string;
  privateKey: string;
}

interface AnnouncementsFile {
  version: 1;
  items: AnnouncementRecord[];
}

interface SubscriptionsFile {
  version: 1;
  items: Array<{ endpoint: string; subscription: PushSubscription; createdAt: number }>;
}

interface Runtime {
  vapidFile: string;
  annFile: string;
  subFile: string;
  vapid: VapidFile;
  announcements: AnnouncementRecord[];
  subscriptions: Array<{ endpoint: string; subscription: PushSubscription; createdAt: number }>;
}

const g = globalThis as typeof globalThis & { __zfPushStore?: Runtime };

function writeJsonAtomic(file: string, data: unknown): void {
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, file);
}

function getRuntime(): Runtime {
  if (g.__zfPushStore) return g.__zfPushStore;

  const dir = path.join(process.cwd(), 'data');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

  const vapidFile = path.join(dir, 'push-vapid.json');
  const annFile = path.join(dir, 'announcements.json');
  const subFile = path.join(dir, 'push-subscriptions.json');

  let vapid: VapidFile;
  try {
    if (fs.existsSync(vapidFile)) {
      const parsed = JSON.parse(fs.readFileSync(vapidFile, 'utf8')) as VapidFile;
      if (parsed?.publicKey && parsed?.privateKey) {
        vapid = parsed;
      } else {
        throw new Error('invalid');
      }
    } else {
      vapid = webpush.generateVAPIDKeys();
      writeJsonAtomic(vapidFile, vapid);
    }
  } catch {
    vapid = webpush.generateVAPIDKeys();
    writeJsonAtomic(vapidFile, vapid);
  }

  webpush.setVapidDetails('mailto:contact@zonafilme.com', vapid.publicKey, vapid.privateKey);

  let announcements: AnnouncementRecord[] = [];
  try {
    if (fs.existsSync(annFile)) {
      const parsed = JSON.parse(fs.readFileSync(annFile, 'utf8')) as Partial<AnnouncementsFile>;
      if (Array.isArray(parsed.items)) announcements = parsed.items;
    }
  } catch {
    announcements = [];
  }

  let subscriptions: Array<{ endpoint: string; subscription: PushSubscription; createdAt: number }> = [];
  try {
    if (fs.existsSync(subFile)) {
      const parsed = JSON.parse(fs.readFileSync(subFile, 'utf8')) as Partial<SubscriptionsFile>;
      if (Array.isArray(parsed.items)) subscriptions = parsed.items;
    }
  } catch {
    subscriptions = [];
  }

  const rt: Runtime = { vapidFile, annFile, subFile, vapid, announcements, subscriptions };
  g.__zfPushStore = rt;
  return rt;
}

export function getVapidPublicKey(): string {
  return getRuntime().vapid.publicKey;
}

export function getSubscriptionCount(): number {
  return getRuntime().subscriptions.length;
}

export function savePushSubscription(sub: PushSubscription): number {
  if (!sub || typeof sub.endpoint !== 'string' || !sub.endpoint.startsWith('https://')) {
    throw new Error('Subscripție push invalidă.');
  }
  const rt = getRuntime();
  const idx = rt.subscriptions.findIndex((s) => s.endpoint === sub.endpoint);
  if (idx >= 0) {
    rt.subscriptions[idx] = { endpoint: sub.endpoint, subscription: sub, createdAt: Date.now() };
  } else {
    rt.subscriptions.push({ endpoint: sub.endpoint, subscription: sub, createdAt: Date.now() });
    if (rt.subscriptions.length > 5000) {
      rt.subscriptions = rt.subscriptions.slice(-5000);
    }
  }
  writeJsonAtomic(rt.subFile, { version: 1, items: rt.subscriptions });
  return rt.subscriptions.length;
}

export function removePushSubscription(endpoint: string): number {
  const rt = getRuntime();
  rt.subscriptions = rt.subscriptions.filter((s) => s.endpoint !== endpoint);
  writeJsonAtomic(rt.subFile, { version: 1, items: rt.subscriptions });
  return rt.subscriptions.length;
}

export function listAnnouncements(): AnnouncementRecord[] {
  return [...getRuntime().announcements].sort((a, b) => b.createdAt - a.createdAt);
}

export function listActiveAnnouncements(): AnnouncementRecord[] {
  return listAnnouncements().filter((a) => a.active);
}

function cleanLink(raw: unknown): string {
  const val = String(raw || '').trim().slice(0, 500);
  if (!val) return '';
  if (val.startsWith('/')) return val;
  try {
    const u = new URL(val);
    return u.protocol === 'https:' || u.protocol === 'http:' ? val : '';
  } catch {
    return '';
  }
}

export function createAnnouncement(input: {
  title: string;
  message: string;
  type?: AnnouncementType;
  linkUrl?: string;
  active?: boolean;
}): AnnouncementRecord {
  const title = String(input.title || '').trim().slice(0, 120);
  const message = String(input.message || '').trim().slice(0, 500);
  if (!title || !message) {
    throw new Error('Titlul și mesajul anunțului sunt obligatorii.');
  }
  const type: AnnouncementType =
    input.type === 'promo' || input.type === 'urgent' ? input.type : 'info';

  const now = Date.now();
  const record: AnnouncementRecord = {
    id: `ann_${crypto.randomBytes(6).toString('hex')}`,
    title,
    message,
    type,
    linkUrl: cleanLink(input.linkUrl),
    active: input.active !== false,
    pushSentCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  const rt = getRuntime();
  rt.announcements.unshift(record);
  writeJsonAtomic(rt.annFile, { version: 1, items: rt.announcements });
  return record;
}

export function updateAnnouncement(
  id: string,
  patch: Partial<{ title: string; message: string; type: AnnouncementType; linkUrl: string; active: boolean }>
): AnnouncementRecord | null {
  const rt = getRuntime();
  const target = rt.announcements.find((a) => a.id === id);
  if (!target) return null;

  if (patch.title !== undefined) {
    const t = String(patch.title || '').trim().slice(0, 120);
    if (!t) throw new Error('Titlul nu poate fi gol.');
    target.title = t;
  }
  if (patch.message !== undefined) {
    const m = String(patch.message || '').trim().slice(0, 500);
    if (!m) throw new Error('Mesajul nu poate fi gol.');
    target.message = m;
  }
  if (patch.type === 'info' || patch.type === 'promo' || patch.type === 'urgent') {
    target.type = patch.type;
  }
  if (patch.linkUrl !== undefined) {
    target.linkUrl = cleanLink(patch.linkUrl);
  }
  if (typeof patch.active === 'boolean') {
    target.active = patch.active;
  }
  target.updatedAt = Date.now();
  writeJsonAtomic(rt.annFile, { version: 1, items: rt.announcements });
  return { ...target };
}

export function deleteAnnouncement(id: string): boolean {
  const rt = getRuntime();
  const before = rt.announcements.length;
  rt.announcements = rt.announcements.filter((a) => a.id !== id);
  if (rt.announcements.length === before) return false;
  writeJsonAtomic(rt.annFile, { version: 1, items: rt.announcements });
  return true;
}

export async function sendPushForAnnouncement(id: string): Promise<{ sent: number; failed: number; removed: number }> {
  const rt = getRuntime();
  const ann = rt.announcements.find((a) => a.id === id);
  if (!ann) throw new Error('Anunțul nu a fost găsit.');

  const payload = JSON.stringify({
    title: ann.title,
    body: ann.message,
    url: ann.linkUrl || '/',
    tag: ann.id,
  });

  let sent = 0;
  let failed = 0;
  const expiredEndpoints = new Set<string>();

  await Promise.all(
    rt.subscriptions.map(async (entry) => {
      try {
        await webpush.sendNotification(entry.subscription, payload);
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          expiredEndpoints.add(entry.endpoint);
        }
      }
    })
  );

  if (expiredEndpoints.size > 0) {
    rt.subscriptions = rt.subscriptions.filter((s) => !expiredEndpoints.has(s.endpoint));
    writeJsonAtomic(rt.subFile, { version: 1, items: rt.subscriptions });
  }

  ann.pushSentCount += sent;
  ann.updatedAt = Date.now();
  writeJsonAtomic(rt.annFile, { version: 1, items: rt.announcements });

  return { sent, failed, removed: expiredEndpoints.size };
}
