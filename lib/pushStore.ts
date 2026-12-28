import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from './dataDir';
import * as webpush from 'web-push';
import type { PushSubscription } from 'web-push';

export type AnnouncementType = 'info' | 'promo' | 'urgent';
export type PushSource = 'prompt' | 'footer' | 'account' | 'unknown';
export type PushDeviceType = 'Mobil' | 'Desktop' | 'Necunoscut';
export type PushFunnelEvent = 'promptShown' | 'denied' | 'dismissed';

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

export interface StoredPushSubscription {
  endpoint: string;
  subscription: PushSubscription;
  createdAt: number;
  updatedAt?: number;
  deviceType?: PushDeviceType;
  browser?: string;
  os?: string;
  source?: PushSource;
}

export interface PushStatsTotals {
  promptShown: number;
  accepted: number;
  denied: number;
  dismissed: number;
  unsubscribed: number;
  totalPushSent: number;
  totalPushFailed: number;
  expiredRemoved: number;
}

export interface PushDailyBucket {
  promptShown: number;
  accepted: number;
  denied: number;
  dismissed: number;
  sent: number;
}

interface PushStatsFile {
  version: 1;
  totals: PushStatsTotals;
  daily: Record<string, PushDailyBucket>;
}

export interface PushAnalyticsSnapshot {
  activeSubscribers: number;
  acceptedToday: number;
  acceptedLast7Days: number;
  acceptanceRate: number | null;
  decisionAcceptRate: number | null;
  totals: PushStatsTotals;
  byDevice: Array<{ label: string; count: number }>;
  byBrowser: Array<{ label: string; count: number }>;
  dailySeries: Array<{
    date: string;
    label: string;
    promptShown: number;
    accepted: number;
    denied: number;
    dismissed: number;
    sent: number;
  }>;
  recentSubscribers: Array<{
    id: string;
    provider: string;
    deviceType: PushDeviceType;
    browser: string;
    os: string;
    source: PushSource;
    createdAt: number;
  }>;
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
  items: StoredPushSubscription[];
}

interface Runtime {
  vapidFile: string;
  annFile: string;
  subFile: string;
  statsFile: string;
  vapid: VapidFile;
  announcements: AnnouncementRecord[];
  subscriptions: StoredPushSubscription[];
  stats: PushStatsFile;
}

const g = globalThis as typeof globalThis & { __zfPushStore?: Runtime };

function emptyTotals(): PushStatsTotals {
  return {
    promptShown: 0,
    accepted: 0,
    denied: 0,
    dismissed: 0,
    unsubscribed: 0,
    totalPushSent: 0,
    totalPushFailed: 0,
    expiredRemoved: 0,
  };
}

function emptyDaily(): PushDailyBucket {
  return {
    promptShown: 0,
    accepted: 0,
    denied: 0,
    dismissed: 0,
    sent: 0,
  };
}

function todayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

function pruneDaily(daily: Record<string, PushDailyBucket>): void {
  const keys = Object.keys(daily).sort();
  if (keys.length <= 60) return;
  for (const k of keys.slice(0, keys.length - 60)) {
    delete daily[k];
  }
}

function writeJsonAtomic(file: string, data: unknown): void {
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, file);
}

export function parseUserAgentForPush(uaRaw: string): {
  deviceType: PushDeviceType;
  browser: string;
  os: string;
} {
  const ua = String(uaRaw || '');
  if (!ua) return { deviceType: 'Necunoscut', browser: 'Necunoscut', os: 'Necunoscut' };

  const isMobile = /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(ua);
  const deviceType: PushDeviceType = isMobile ? 'Mobil' : 'Desktop';

  let browser = 'Altul';
  if (/EdgA?|Edge\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Chrome|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';

  let os = 'Altul';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return { deviceType, browser, os };
}

function inferProviderFromEndpoint(endpoint: string): string {
  try {
    const host = new URL(endpoint).hostname.toLowerCase();
    if (host.includes('fcm.googleapis.com') || host.includes('android.googleapis.com')) return 'Chrome / FCM';
    if (host.includes('apple.com')) return 'Safari / Apple';
    if (host.includes('mozilla.com')) return 'Firefox';
    if (host.includes('windows.com')) return 'Edge / Windows';
    return host;
  } catch {
    return 'Web Push';
  }
}

function getRuntime(): Runtime {
  if (g.__zfPushStore) {
    // Ensure new statsFile field exists if hot-reloaded from older global singleton
    if (!g.__zfPushStore.statsFile || !g.__zfPushStore.stats) {
      delete g.__zfPushStore;
    } else {
      return g.__zfPushStore;
    }
  }

  const dir = resolveDataDir();

  const vapidFile = path.join(dir, 'push-vapid.json');
  const annFile = path.join(dir, 'announcements.json');
  const subFile = path.join(dir, 'push-subscriptions.json');
  const statsFile = path.join(dir, 'push-stats.json');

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

  let subscriptions: StoredPushSubscription[] = [];
  try {
    if (fs.existsSync(subFile)) {
      const parsed = JSON.parse(fs.readFileSync(subFile, 'utf8')) as Partial<SubscriptionsFile>;
      if (Array.isArray(parsed.items)) subscriptions = parsed.items;
    }
  } catch {
    subscriptions = [];
  }

  let stats: PushStatsFile = { version: 1, totals: emptyTotals(), daily: {} };
  try {
    if (fs.existsSync(statsFile)) {
      const parsed = JSON.parse(fs.readFileSync(statsFile, 'utf8')) as Partial<PushStatsFile>;
      stats = {
        version: 1,
        totals: { ...emptyTotals(), ...(parsed?.totals || {}) },
        daily: parsed?.daily && typeof parsed.daily === 'object' ? parsed.daily : {},
      };
    }
  } catch {
    stats = { version: 1, totals: emptyTotals(), daily: {} };
  }

  const rt: Runtime = { vapidFile, annFile, subFile, statsFile, vapid, announcements, subscriptions, stats };
  g.__zfPushStore = rt;
  return rt;
}

function getBucket(rt: Runtime, dateKey: string): PushDailyBucket {
  if (!rt.stats.daily[dateKey]) {
    rt.stats.daily[dateKey] = emptyDaily();
  }
  return rt.stats.daily[dateKey];
}

export function getVapidPublicKey(): string {
  return getRuntime().vapid.publicKey;
}

export function getSubscriptionCount(): number {
  return getRuntime().subscriptions.length;
}

export function recordPushEvent(event: PushFunnelEvent): void {
  const rt = getRuntime();
  const bucket = getBucket(rt, todayKey());
  if (event === 'promptShown') {
    rt.stats.totals.promptShown += 1;
    bucket.promptShown += 1;
  } else if (event === 'denied') {
    rt.stats.totals.denied += 1;
    bucket.denied += 1;
  } else if (event === 'dismissed') {
    rt.stats.totals.dismissed += 1;
    bucket.dismissed += 1;
  }
  pruneDaily(rt.stats.daily);
  writeJsonAtomic(rt.statsFile, rt.stats);
}

export function savePushSubscription(
  sub: PushSubscription,
  meta?: {
    deviceType?: PushDeviceType;
    browser?: string;
    os?: string;
    source?: PushSource;
  }
): number {
  if (!sub || typeof sub.endpoint !== 'string' || !sub.endpoint.startsWith('https://')) {
    throw new Error('Subscripție push invalidă.');
  }
  const rt = getRuntime();
  const now = Date.now();
  const idx = rt.subscriptions.findIndex((s) => s.endpoint === sub.endpoint);
  if (idx >= 0) {
    const prev = rt.subscriptions[idx];
    rt.subscriptions[idx] = {
      endpoint: sub.endpoint,
      subscription: sub,
      createdAt: prev.createdAt || now,
      updatedAt: now,
      deviceType: meta?.deviceType || prev.deviceType || 'Necunoscut',
      browser: meta?.browser || prev.browser,
      os: meta?.os || prev.os,
      source: meta?.source || prev.source || 'unknown',
    };
  } else {
    rt.subscriptions.push({
      endpoint: sub.endpoint,
      subscription: sub,
      createdAt: now,
      updatedAt: now,
      deviceType: meta?.deviceType || 'Necunoscut',
      browser: meta?.browser,
      os: meta?.os,
      source: meta?.source || 'unknown',
    });
    if (rt.subscriptions.length > 5000) {
      rt.subscriptions = rt.subscriptions.slice(-5000);
    }
    rt.stats.totals.accepted += 1;
    getBucket(rt, todayKey(now)).accepted += 1;
    pruneDaily(rt.stats.daily);
    writeJsonAtomic(rt.statsFile, rt.stats);
  }
  writeJsonAtomic(rt.subFile, { version: 1, items: rt.subscriptions });
  return rt.subscriptions.length;
}

export function removePushSubscription(endpoint: string): number {
  const rt = getRuntime();
  const before = rt.subscriptions.length;
  rt.subscriptions = rt.subscriptions.filter((s) => s.endpoint !== endpoint);
  const removed = before - rt.subscriptions.length;
  if (removed > 0) {
    rt.stats.totals.unsubscribed += removed;
    writeJsonAtomic(rt.statsFile, rt.stats);
  }
  writeJsonAtomic(rt.subFile, { version: 1, items: rt.subscriptions });
  return rt.subscriptions.length;
}

export function getPushAnalyticsSnapshot(): PushAnalyticsSnapshot {
  const rt = getRuntime();
  const now = Date.now();
  const todayStr = todayKey(now);
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;

  let acceptedToday = 0;
  let acceptedLast7Days = 0;
  const deviceCounts = new Map<string, number>();
  const browserCounts = new Map<string, number>();

  for (const s of rt.subscriptions) {
    const dk = todayKey(s.createdAt || now);
    if (dk === todayStr) acceptedToday += 1;
    if ((s.createdAt || 0) >= sevenDaysAgo) acceptedLast7Days += 1;

    const dev = s.deviceType || 'Necunoscut';
    deviceCounts.set(dev, (deviceCounts.get(dev) || 0) + 1);

    const br = s.browser || inferProviderFromEndpoint(s.endpoint);
    browserCounts.set(br, (browserCounts.get(br) || 0) + 1);
  }

  const activeSubscribers = rt.subscriptions.length;
  const totals: PushStatsTotals = {
    ...rt.stats.totals,
    accepted: Math.max(rt.stats.totals.accepted, activeSubscribers),
  };

  const acceptanceRate =
    totals.promptShown > 0
      ? Math.min(100, Math.round((totals.accepted / totals.promptShown) * 1000) / 10)
      : null;

  const totalDecisions = totals.accepted + totals.denied;
  const decisionAcceptRate =
    totalDecisions > 0
      ? Math.min(100, Math.round((totals.accepted / totalDecisions) * 1000) / 10)
      : null;

  const dailySeries: PushAnalyticsSnapshot['dailySeries'] = [];
  for (let i = 13; i >= 0; i -= 1) {
    const dt = new Date(now - i * 24 * 60 * 60 * 1000);
    const key = dt.toISOString().slice(0, 10);
    const dd = key.slice(8, 10);
    const mm = key.slice(5, 7);
    const b = rt.stats.daily[key] || emptyDaily();
    const subCreatedCount = rt.subscriptions.filter((s) => todayKey(s.createdAt || 0) === key).length;
    dailySeries.push({
      date: key,
      label: `${dd}.${mm}`,
      promptShown: b.promptShown,
      accepted: Math.max(b.accepted, subCreatedCount),
      denied: b.denied,
      dismissed: b.dismissed,
      sent: b.sent,
    });
  }

  const recentSubscribers = [...rt.subscriptions]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 25)
    .map((s) => ({
      id: crypto.createHash('sha256').update(s.endpoint).digest('hex').slice(0, 10),
      provider: inferProviderFromEndpoint(s.endpoint),
      deviceType: (s.deviceType || 'Necunoscut') as PushDeviceType,
      browser: s.browser || inferProviderFromEndpoint(s.endpoint),
      os: s.os || 'Necunoscut',
      source: (s.source || 'unknown') as PushSource,
      createdAt: s.createdAt || 0,
    }));

  const byDevice = Array.from(deviceCounts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ro'));

  const byBrowser = Array.from(browserCounts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ro'));

  return {
    activeSubscribers,
    acceptedToday,
    acceptedLast7Days,
    acceptanceRate,
    decisionAcceptRate,
    totals,
    byDevice,
    byBrowser,
    dailySeries,
    recentSubscribers,
  };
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

  rt.stats.totals.totalPushSent += sent;
  rt.stats.totals.totalPushFailed += failed;
  rt.stats.totals.expiredRemoved += expiredEndpoints.size;
  getBucket(rt, todayKey()).sent += sent;
  pruneDaily(rt.stats.daily);
  writeJsonAtomic(rt.statsFile, rt.stats);

  return { sent, failed, removed: expiredEndpoints.size };
}
