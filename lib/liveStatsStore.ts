import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  LiveStatsAction,
  LiveStatsSnapshot,
  WatchingMovieItem,
} from './liveStatsTypes';

export type { LiveStatsAction, LiveStatsSnapshot, WatchingMovieItem };

interface LivePresenceSession {
  sessionId: string;
  visitorId: string;
  lastSeenAt: number;
  watchingSlug: string | null;
  watchingTitle: string | null;
  watchingStartedAt: number;
  watchingLastPingAt: number;
}

interface PersistedDailyStats {
  version: 1;
  dayKey: string;
  watchedToday: number;
  recentPlayDedup: Record<string, number>; // visitorId|slug -> lastCountedAt
  updatedAt: number;
}

interface LiveStatsRuntime {
  dataDir: string;
  dataFile: string;
  analyticsFile: string;
  daily: PersistedDailyStats;
  sessions: Map<string, LivePresenceSession>;
  flushTimer: ReturnType<typeof setTimeout> | null;
}

const ONLINE_TIMEOUT_MS = 90_000;
const WATCHING_TIMEOUT_MS = 55_000;
const PLAY_DEDUPE_MS = 20 * 60_000;
const MAX_ACTIVE_SESSIONS = 3_000;
const MAX_DEDUPE_ENTRIES = 6_000;

const BOT_UA_REGEX =
  /googlebot|google-extended|googleother|google-inspectiontool|adsbot-google|mediapartners-google|storebot-google|bingbot|bingpreview|msnbot|adidxbot|oai-searchbot|chatgpt-user|gptbot|perplexitybot|perplexity-user|claudebot|claude-web|anthropic-ai|applebot|facebookexternalhit|facebot|meta-externalagent|meta-externalfetcher|bytespider|yandex|baiduspider|sogou|petalbot|coccocbot|seznambot|naverbot|yeti|duckduckbot|slurp|qwantify|mojeekbot|semrush|ahrefs|mj12bot|dotbot|screaming frog|archive\.org_bot|ia_archiver|dataforseo|barkrowler|blexbot|megaindex|rogerbot|serpstat|majestic|ccbot|amazonbot|cohere-ai|diffbot|omgili|youbot|timpibot|ai2bot|twitterbot|linkedinbot|whatsapp|telegrambot|discordbot|slackbot|pinterest|skypeuripreview|vkshare|viber|embedly|redditbot|snapchat|headlesschrome|headless|phantomjs|selenium|puppeteer|playwright|webdriver|cypress|nightwatch|chrome-lighthouse|lighthouse|pagespeed|gtmetrix|curl\/|wget\/|windowspowershell|powershell\/|python-requests|python-urllib|aiohttp|httpx|pycurl|go-http-client|java\/|okhttp|apache-httpclient|node-fetch|undici|axios\/|libwww-perl|lwp-trivial|php\/|guzzle|scrapy|postmanruntime|insomnia|httpie|uptimerobot|pingdom|statuscake|betteruptime|hetrixtools|checkly|datadog|newrelic|site24x7|censys|shodan|zgrab|masscan|nmap|nikto|sqlmap|wpscan|acunetix|nuclei|nessus|netcraft/i;

function getBucharestDayKey(ts = Date.now()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Bucharest',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(ts));
    const y = parts.find((p) => p.type === 'year')?.value || '2026';
    const m = parts.find((p) => p.type === 'month')?.value || '01';
    const d = parts.find((p) => p.type === 'day')?.value || '01';
    return `${y}-${m}-${d}`;
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

function resolveDataDir(): string {
  const configured = (process.env.ANALYTICS_DATA_DIR || '').trim();
  if (configured) return configured;
  return path.join(process.cwd(), 'data');
}

function seedWatchedTodayFromAnalytics(analyticsFile: string, todayKey: string): number {
  try {
    if (!fs.existsSync(analyticsFile)) return 0;
    const raw = JSON.parse(fs.readFileSync(analyticsFile, 'utf8')) as {
      sessions?: Record<string, { dayKey?: string; playsCount?: number }>;
    };
    const sessions = Object.values(raw.sessions || {});
    let totalPlays = 0;
    for (const s of sessions) {
      if (s?.dayKey === todayKey && typeof s.playsCount === 'number' && s.playsCount > 0) {
        totalPlays += Math.trunc(s.playsCount);
      }
    }
    return totalPlays;
  } catch {
    return 0;
  }
}

function loadOrCreateDailyStats(dataFile: string, analyticsFile: string): PersistedDailyStats {
  const todayKey = getBucharestDayKey();
  try {
    if (fs.existsSync(dataFile)) {
      const parsed = JSON.parse(fs.readFileSync(dataFile, 'utf8')) as Partial<PersistedDailyStats>;
      if (parsed && parsed.dayKey === todayKey && typeof parsed.watchedToday === 'number') {
        const analyticsPlays = seedWatchedTodayFromAnalytics(analyticsFile, todayKey);
        return {
          version: 1,
          dayKey: todayKey,
          watchedToday: Math.max(Math.trunc(parsed.watchedToday), analyticsPlays),
          recentPlayDedup:
            parsed.recentPlayDedup && typeof parsed.recentPlayDedup === 'object'
              ? parsed.recentPlayDedup
              : {},
          updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
        };
      }
    }
  } catch {
    // fallback to fresh daily stats below
  }

  return {
    version: 1,
    dayKey: todayKey,
    watchedToday: seedWatchedTodayFromAnalytics(analyticsFile, todayKey),
    recentPlayDedup: {},
    updatedAt: Date.now(),
  };
}

const globalRef = globalThis as typeof globalThis & {
  __zfLiveStatsRuntime?: LiveStatsRuntime;
};

function getRuntime(): LiveStatsRuntime {
  if (globalRef.__zfLiveStatsRuntime) {
    return globalRef.__zfLiveStatsRuntime;
  }

  const dataDir = resolveDataDir();
  try {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  } catch {
    // ignore
  }

  const dataFile = path.join(dataDir, 'live-stats.json');
  const analyticsFile = path.join(dataDir, 'analytics.json');
  const daily = loadOrCreateDailyStats(dataFile, analyticsFile);

  const runtime: LiveStatsRuntime = {
    dataDir,
    dataFile,
    analyticsFile,
    daily,
    sessions: new Map(),
    flushTimer: null,
  };
  globalRef.__zfLiveStatsRuntime = runtime;
  return runtime;
}

function scheduleFlush(rt: LiveStatsRuntime): void {
  if (rt.flushTimer) return;
  rt.flushTimer = setTimeout(() => {
    rt.flushTimer = null;
    try {
      const tmp = `${rt.dataFile}.tmp-${process.pid}-${Date.now()}`;
      fs.writeFileSync(tmp, JSON.stringify(rt.daily), { mode: 0o600 });
      fs.renameSync(tmp, rt.dataFile);
    } catch {
      // Never fail requests on disk flush issues
    }
  }, 1500);
}

function rolloverDayIfNeeded(rt: LiveStatsRuntime, now: number): void {
  const todayKey = getBucharestDayKey(now);
  if (rt.daily.dayKey !== todayKey) {
    rt.daily = {
      version: 1,
      dayKey: todayKey,
      watchedToday: 0,
      recentPlayDedup: {},
      updatedAt: now,
    };
    scheduleFlush(rt);
  }
}

function pruneSessions(rt: LiveStatsRuntime, now: number): void {
  for (const [id, session] of rt.sessions.entries()) {
    const alive = now - session.lastSeenAt <= ONLINE_TIMEOUT_MS;
    if (!alive) {
      rt.sessions.delete(id);
      continue;
    }
    if (
      session.watchingSlug &&
      now - session.watchingLastPingAt > WATCHING_TIMEOUT_MS
    ) {
      session.watchingSlug = null;
      session.watchingTitle = null;
      session.watchingStartedAt = 0;
      session.watchingLastPingAt = 0;
    }
  }

  // Cap memory under extreme spikes
  if (rt.sessions.size > MAX_ACTIVE_SESSIONS) {
    const sorted = Array.from(rt.sessions.values()).sort((a, b) => a.lastSeenAt - b.lastSeenAt);
    const removeCount = rt.sessions.size - MAX_ACTIVE_SESSIONS;
    for (let i = 0; i < removeCount; i++) {
      rt.sessions.delete(sorted[i].sessionId);
    }
  }
}

function sanitizeId(raw: string | undefined, fallbackSeed: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  if (cleaned.length >= 6) return cleaned;
  return 's_' + crypto.createHash('sha256').update(fallbackSeed).digest('hex').slice(0, 20);
}

function sanitizeSlug(raw: string | undefined): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 200);
}

function sanitizeTitle(raw: string | undefined): string {
  return String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

export function isBotClient(userAgent: string, webdriver?: boolean): boolean {
  if (webdriver) return true;
  const ua = String(userAgent || '').trim();
  if (!ua || ua.length < 12) return true;
  return BOT_UA_REGEX.test(ua);
}

export interface RecordLiveEventInput {
  action: LiveStatsAction;
  sessionId?: string;
  visitorId?: string;
  slug?: string;
  title?: string;
  ip: string;
  userAgent: string;
  webdriver?: boolean;
}

export function recordLiveStatsEvent(input: RecordLiveEventInput): LiveStatsSnapshot {
  const rt = getRuntime();
  const now = Date.now();
  rolloverDayIfNeeded(rt, now);

  if (isBotClient(input.userAgent, input.webdriver)) {
    return getLiveStatsSnapshot();
  }

  const visitorId = sanitizeId(input.visitorId, `v:${input.ip}:${input.userAgent}`);
  const sessionId = sanitizeId(input.sessionId, `s:${visitorId}`);

  if (input.action === 'leave') {
    rt.sessions.delete(sessionId);
    return getLiveStatsSnapshot();
  }

  let session = rt.sessions.get(sessionId);
  if (!session) {
    session = {
      sessionId,
      visitorId,
      lastSeenAt: now,
      watchingSlug: null,
      watchingTitle: null,
      watchingStartedAt: 0,
      watchingLastPingAt: 0,
    };
    rt.sessions.set(sessionId, session);
  }

  session.lastSeenAt = now;

  if (input.action === 'watch_start' || input.action === 'watch_ping') {
    const slug = sanitizeSlug(input.slug);
    const title = sanitizeTitle(input.title);
    if (slug && title) {
      const wasWatchingSame = session.watchingSlug === slug;
      session.watchingSlug = slug;
      session.watchingTitle = title;
      session.watchingLastPingAt = now;
      if (!wasWatchingSame || !session.watchingStartedAt) {
        session.watchingStartedAt = now;
      }

      if (input.action === 'watch_start') {
        const dedupeKey = `${visitorId}|${slug}`;
        const prevCounted = rt.daily.recentPlayDedup[dedupeKey] || 0;
        if (now - prevCounted >= PLAY_DEDUPE_MS) {
          rt.daily.watchedToday += 1;
          rt.daily.recentPlayDedup[dedupeKey] = now;
          rt.daily.updatedAt = now;

          // Keep dedupe map bounded
          const keys = Object.keys(rt.daily.recentPlayDedup);
          if (keys.length > MAX_DEDUPE_ENTRIES) {
            for (const k of keys) {
              if (now - rt.daily.recentPlayDedup[k] > PLAY_DEDUPE_MS * 2) {
                delete rt.daily.recentPlayDedup[k];
              }
            }
          }
          scheduleFlush(rt);
        }
      }
    }
  } else if (input.action === 'watch_stop') {
    session.watchingSlug = null;
    session.watchingTitle = null;
    session.watchingStartedAt = 0;
    session.watchingLastPingAt = 0;
  }

  return getLiveStatsSnapshot();
}

export function getLiveStatsSnapshot(): LiveStatsSnapshot {
  const rt = getRuntime();
  const now = Date.now();
  rolloverDayIfNeeded(rt, now);
  pruneSessions(rt, now);

  const movieMap = new Map<
    string,
    { slug: string; title: string; viewers: number; latestStartedAt: number }
  >();

  let watchingNow = 0;
  for (const session of rt.sessions.values()) {
    if (session.watchingSlug && session.watchingTitle) {
      watchingNow += 1;
      const existing = movieMap.get(session.watchingSlug);
      if (existing) {
        existing.viewers += 1;
        if (session.watchingStartedAt > existing.latestStartedAt) {
          existing.latestStartedAt = session.watchingStartedAt;
          existing.title = session.watchingTitle;
        }
      } else {
        movieMap.set(session.watchingSlug, {
          slug: session.watchingSlug,
          title: session.watchingTitle,
          viewers: 1,
          latestStartedAt: session.watchingStartedAt || now,
        });
      }
    }
  }

  const watchingMovies: WatchingMovieItem[] = Array.from(movieMap.values())
    .sort((a, b) => b.viewers - a.viewers || b.latestStartedAt - a.latestStartedAt)
    .slice(0, 12)
    .map(({ slug, title, viewers }) => ({ slug, title, viewers }));

  return {
    watchedToday: rt.daily.watchedToday,
    onlineNow: rt.sessions.size,
    watchingNow,
    watchingMovies,
    updatedAt: now,
  };
}
