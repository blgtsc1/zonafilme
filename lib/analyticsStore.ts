import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeIp } from './serverAuth';

export type AnalyticsEventType = 'pageview' | 'movie_open' | 'movie_play' | 'heartbeat';
export type DeviceCategory = 'Mobil' | 'Desktop' | 'Tabletă' | 'Smart TV';

export interface TrackEventInput {
  type: AnalyticsEventType;
  path: string;
  visitorId?: string;
  sessionId?: string;
  referrer?: string;
  screen?: string;
  language?: string;
  timezone?: string;
  webdriver?: boolean;
  movieSlug?: string;
  movieTitle?: string;
  movieGenres?: string[];
  ip: string;
  userAgent: string;
  acceptLanguage?: string;
}

export interface SessionMovieActivity {
  slug: string;
  title: string;
  views: number;
  plays: number;
  lastPlayAt: number;
  lastViewAt: number;
}

export interface AnalyticsSession {
  id: string;
  visitorId: string;
  ip: string;
  firstSeenAt: number;
  lastSeenAt: number;
  dayKey: string;
  hourKey: string;
  isReturning: boolean;
  device: DeviceCategory;
  os: string;
  browser: string;
  screen: string;
  language: string;
  timezone: string;
  referrerSource: string;
  referrerDomain: string;
  entryPath: string;
  lastPath: string;
  pageviews: number;
  pages: Record<string, number>;
  movies: Record<string, SessionMovieActivity>;
  playsCount: number;
  lastMovieTitle: string;
  lastMovieSlug: string;
}

export interface AutoAdminIpEntry {
  ip: string;
  detectedAt: number;
  lastSeenAt: number;
  email?: string;
}

export interface ManualExcludedIpEntry {
  ip: string;
  note: string;
  addedAt: number;
}

export interface AnalyticsConfig {
  version: 1;
  autoExcludeAdminIps: boolean;
  autoAdminIps: AutoAdminIpEntry[];
  manualExcludedIps: ManualExcludedIpEntry[];
}

interface FilteredCounters {
  dayKey: string;
  botsBlockedTotal: number;
  botsBlockedToday: number;
  adminExcludedTotal: number;
  adminExcludedToday: number;
  botAgents: Record<string, number>;
}

interface AnalyticsStoreData {
  version: 1;
  updatedAt: number;
  sessions: Record<string, AnalyticsSession>;
  knownVisitors: Record<string, number>; // visitorId -> firstSeenAt
  filtered: FilteredCounters;
}

interface AnalyticsRuntime {
  dataDir: string;
  dataFile: string;
  configFile: string;
  store: AnalyticsStoreData;
  config: AnalyticsConfig;
  flushTimer: ReturnType<typeof setTimeout> | null;
}

const MAX_SESSIONS = 5_000;
const MAX_KNOWN_VISITORS = 12_000;
const RETENTION_DAYS = 35;
const ONLINE_WINDOW_MS = 5 * 60 * 1000;
const PLAY_DEDUPE_MS = 20 * 60 * 1000;
const MAX_SESSION_GAP_MS = 45 * 60 * 1000;

const LOOPBACK_IPS = new Set(['127.0.0.1', '::1', 'localhost']);

const IGNORED_PATH_PREFIXES = [
  '/admin',
  '/api/',
  '/_next/',
  '/robots.txt',
  '/sitemap.xml',
  '/rss.xml',
  '/llms.txt',
  '/favicon.ico',
];

const BOT_UA_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Googlebot', regex: /googlebot|google-extended|googleother|google-inspectiontool|adsbot-google|mediapartners-google|storebot-google/i },
  { label: 'Bingbot', regex: /bingbot|bingpreview|msnbot|adidxbot/i },
  { label: 'OpenAI / ChatGPT', regex: /oai-searchbot|chatgpt-user|gptbot/i },
  { label: 'PerplexityBot', regex: /perplexitybot|perplexity-user/i },
  { label: 'ClaudeBot', regex: /claudebot|claude-web|anthropic-ai/i },
  { label: 'Applebot', regex: /applebot/i },
  { label: 'Meta / Facebook', regex: /facebookexternalhit|facebot|meta-externalagent|meta-externalfetcher/i },
  { label: 'ByteSpider', regex: /bytespider/i },
  { label: 'Yandex / Baidu', regex: /yandex|baiduspider|sogou|petalbot|coccocbot|seznambot|naverbot|yeti/i },
  { label: 'DuckDuckBot / Yahoo', regex: /duckduckbot|slurp|qwantify|mojeekbot/i },
  { label: 'SEO / Archive Crawler', regex: /semrush|ahrefs|mj12bot|dotbot|screaming frog|archive\.org_bot|ia_archiver|dataforseo|barkrowler|blexbot|megaindex|rogerbot|serpstat|majestic|ccbot|amazonbot|cohere-ai|diffbot|omgili|youbot|timpibot|ai2bot/i },
  { label: 'Social Preview Bot', regex: /twitterbot|linkedinbot|whatsapp|telegrambot|discordbot|slackbot|pinterest|skypeuripreview|vkshare|viber|embedly|redditbot|snapchat/i },
  { label: 'Headless / Automation', regex: /headlesschrome|headless|phantomjs|selenium|puppeteer|playwright|webdriver|cypress|nightwatch|chrome-lighthouse|lighthouse|pagespeed|gtmetrix/i },
  { label: 'CLI / HTTP Client', regex: /curl\/|wget\/|windowspowershell|powershell\/|python-requests|python-urllib|aiohttp|httpx|pycurl|go-http-client|java\/|okhttp|apache-httpclient|node-fetch|undici|axios\/|libwww-perl|lwp-trivial|php\/|guzzle|scrapy|postmanruntime|insomnia|httpie/i },
  { label: 'Uptime / Security Scanner', regex: /uptimerobot|pingdom|statuscake|betteruptime|hetrixtools|checkly|datadog|newrelic|site24x7|censys|shodan|zgrab|masscan|nmap|nikto|sqlmap|wpscan|acunetix|nuclei|nessus|netcraft|internetmeasurement|l9scan|l9explore|zmeu/i },
  { label: 'Generic Bot', regex: /\bbots?\b|\bcrawler\b|\bspider\b|\bscraper\b|\bfetcher\b|\bindexer\b|\bmonitor\b|\bscanner\b|\bvalidator\b|\bchecker\b/i },
];

const globalForAnalytics = globalThis as typeof globalThis & {
  __zonafilmeAnalytics?: AnalyticsRuntime;
};

function resolveAnalyticsDataDir(): string {
  const envDir = (process.env.ANALYTICS_DATA_DIR || '').trim();
  if (envDir) return path.resolve(envDir);

  const cwd = process.cwd();
  if (/[\\/]\.next[\\/]standalone$/i.test(cwd)) {
    return path.resolve(cwd, '..', '..', 'data');
  }
  return path.join(cwd, 'data');
}

function getBucharestDateParts(tsMs: number): { dayKey: string; hourKey: string; hour: number } {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Bucharest',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(new Date(tsMs));
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    const year = map.year || '1970';
    const month = map.month || '01';
    const day = map.day || '01';
    let hourNum = Number(map.hour || '0');
    if (hourNum === 24) hourNum = 0;
    const hourStr = String(hourNum).padStart(2, '0');
    const dayKey = `${year}-${month}-${day}`;
    return { dayKey, hourKey: `${dayKey}T${hourStr}`, hour: hourNum };
  } catch {
    const iso = new Date(tsMs).toISOString();
    return {
      dayKey: iso.slice(0, 10),
      hourKey: iso.slice(0, 13),
      hour: Number(iso.slice(11, 13)) || 0,
    };
  }
}

function createEmptyStore(): AnalyticsStoreData {
  const { dayKey } = getBucharestDateParts(Date.now());
  return {
    version: 1,
    updatedAt: Date.now(),
    sessions: {},
    knownVisitors: {},
    filtered: {
      dayKey,
      botsBlockedTotal: 0,
      botsBlockedToday: 0,
      adminExcludedTotal: 0,
      adminExcludedToday: 0,
      botAgents: {},
    },
  };
}

function createDefaultConfig(): AnalyticsConfig {
  return {
    version: 1,
    autoExcludeAdminIps: true,
    autoAdminIps: [],
    manualExcludedIps: [],
  };
}

function atomicWriteJson(filePath: string, payload: unknown): void {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Non-fatal in read-only or ephemeral environments
  }
}

function loadJsonFile<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function pruneStore(store: AnalyticsStoreData): void {
  const cutoffMs = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const entries = Object.entries(store.sessions).filter(([, s]) => s.lastSeenAt >= cutoffMs);
  if (entries.length > MAX_SESSIONS) {
    entries.sort((a, b) => b[1].lastSeenAt - a[1].lastSeenAt);
    entries.length = MAX_SESSIONS;
  }
  store.sessions = Object.fromEntries(entries);

  const visitorEntries = Object.entries(store.knownVisitors);
  if (visitorEntries.length > MAX_KNOWN_VISITORS) {
    visitorEntries.sort((a, b) => b[1] - a[1]);
    visitorEntries.length = MAX_KNOWN_VISITORS;
    store.knownVisitors = Object.fromEntries(visitorEntries);
  }
}

function getRuntime(): AnalyticsRuntime {
  if (globalForAnalytics.__zonafilmeAnalytics) {
    return globalForAnalytics.__zonafilmeAnalytics;
  }

  const dataDir = resolveAnalyticsDataDir();
  const dataFile = path.join(dataDir, 'analytics.json');
  const configFile = path.join(dataDir, 'analytics-config.json');

  const loadedStore = loadJsonFile<AnalyticsStoreData>(dataFile);
  const store: AnalyticsStoreData =
    loadedStore && loadedStore.version === 1 && loadedStore.sessions && loadedStore.filtered
      ? {
          ...createEmptyStore(),
          ...loadedStore,
          filtered: {
            ...createEmptyStore().filtered,
            ...loadedStore.filtered,
            botAgents: loadedStore.filtered.botAgents || {},
          },
        }
      : createEmptyStore();
  pruneStore(store);

  const loadedConfig = loadJsonFile<AnalyticsConfig>(configFile);
  const config: AnalyticsConfig =
    loadedConfig && loadedConfig.version === 1
      ? {
          version: 1,
          autoExcludeAdminIps:
            typeof loadedConfig.autoExcludeAdminIps === 'boolean'
              ? loadedConfig.autoExcludeAdminIps
              : true,
          autoAdminIps: Array.isArray(loadedConfig.autoAdminIps)
            ? loadedConfig.autoAdminIps.slice(0, 20)
            : [],
          manualExcludedIps: Array.isArray(loadedConfig.manualExcludedIps)
            ? loadedConfig.manualExcludedIps.slice(0, 50)
            : [],
        }
      : createDefaultConfig();

  const runtime: AnalyticsRuntime = {
    dataDir,
    dataFile,
    configFile,
    store,
    config,
    flushTimer: null,
  };
  globalForAnalytics.__zonafilmeAnalytics = runtime;
  return runtime;
}

function scheduleStoreFlush(rt: AnalyticsRuntime, immediate = false): void {
  rt.store.updatedAt = Date.now();
  if (immediate) {
    if (rt.flushTimer) {
      clearTimeout(rt.flushTimer);
      rt.flushTimer = null;
    }
    pruneStore(rt.store);
    atomicWriteJson(rt.dataFile, rt.store);
    return;
  }
  if (rt.flushTimer) return;
  rt.flushTimer = setTimeout(() => {
    rt.flushTimer = null;
    pruneStore(rt.store);
    atomicWriteJson(rt.dataFile, rt.store);
  }, 1_500);
}

function saveConfigNow(rt: AnalyticsRuntime): void {
  atomicWriteJson(rt.configFile, rt.config);
}

function rolloverFilteredDay(filtered: FilteredCounters): void {
  const { dayKey } = getBucharestDateParts(Date.now());
  if (filtered.dayKey !== dayKey) {
    filtered.dayKey = dayKey;
    filtered.botsBlockedToday = 0;
    filtered.adminExcludedToday = 0;
  }
}

export function getEnvExcludedIps(): string[] {
  const raw = (process.env.ANALYTICS_EXCLUDED_IPS || '').trim();
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((s) => normalizeIp(s))
        .filter((s) => s.length >= 3)
    )
  );
}

function ipMatchesRule(ip: string, rule: string): boolean {
  const cleanIp = normalizeIp(ip);
  const cleanRule = normalizeIp(rule);
  if (!cleanIp || !cleanRule) return false;
  if (cleanIp === cleanRule) return true;
  if (cleanRule.endsWith('*')) {
    const prefix = cleanRule.slice(0, -1);
    return prefix.length >= 3 && cleanIp.startsWith(prefix);
  }
  if (cleanRule.endsWith('.')) {
    return cleanRule.length >= 4 && cleanIp.startsWith(cleanRule);
  }
  return false;
}

export function getAllActiveExcludedRules(rt?: AnalyticsRuntime): string[] {
  const runtime = rt || getRuntime();
  const rules = new Set<string>(getEnvExcludedIps());
  for (const item of runtime.config.manualExcludedIps) {
    if (item.ip) rules.add(normalizeIp(item.ip));
  }
  if (runtime.config.autoExcludeAdminIps) {
    for (const item of runtime.config.autoAdminIps) {
      if (item.ip) rules.add(normalizeIp(item.ip));
    }
  }
  return Array.from(rules).filter(Boolean);
}

export function isIpExcluded(ip: string, rt?: AnalyticsRuntime): boolean {
  const cleanIp = normalizeIp(ip);
  if (!cleanIp || cleanIp === 'unknown') return false;
  if (LOOPBACK_IPS.has(cleanIp)) return true;

  const rules = getAllActiveExcludedRules(rt);
  for (const rule of rules) {
    if (ipMatchesRule(cleanIp, rule)) return true;
  }
  return false;
}

export function detectBot(
  userAgent: string,
  opts?: { webdriver?: boolean; screen?: string }
): string | null {
  if (opts?.webdriver) return 'WebDriver / Automation';
  const ua = (userAgent || '').trim();
  if (!ua || ua.length < 15) return 'User-Agent invalid / gol';

  for (const entry of BOT_UA_PATTERNS) {
    if (entry.regex.test(ua)) {
      return entry.label;
    }
  }

  if (!/^(mozilla|opera)\//i.test(ua)) {
    return 'Client non-browser';
  }

  if (opts?.screen === '0x0') {
    return 'Headless Screen';
  }

  return null;
}

export function parseUserAgent(userAgent: string): {
  device: DeviceCategory;
  os: string;
  browser: string;
} {
  const ua = userAgent || '';

  // Device category
  let device: DeviceCategory = 'Desktop';
  if (/smart-?tv|smarttv|tizen|web0s|webos|bravia|android tv|appletv|aft[a-z0-9]+|roku|crkey|viera|netcast|hbbtv/i.test(ua)) {
    device = 'Smart TV';
  } else if (/ipad|tablet|playbook|silk|kindle|(android(?!.*mobile))/i.test(ua)) {
    device = 'Tabletă';
  } else if (/iphone|ipod|android.*mobile|windows phone|iemobile|mobile|blackberry|opera mini/i.test(ua)) {
    device = 'Mobil';
  }

  // OS
  let os = 'Altul';
  if (/tizen|web0s|webos|smart-?tv|smarttv/i.test(ua)) os = 'Smart TV';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/iphone|ipad|ipod|cpu os|cpu iphone/i.test(ua)) os = 'iOS';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/cros/i.test(ua)) os = 'ChromeOS';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/linux|ubuntu|fedora|debian/i.test(ua)) os = 'Linux';

  // Browser
  let browser = 'Altul';
  if (/edg\/|edga\/|edgios\//i.test(ua)) browser = 'Edge';
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera';
  else if (/samsungbrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/firefox\/|fxios\//i.test(ua)) browser = 'Firefox';
  else if (/yabrowser/i.test(ua)) browser = 'Yandex';
  else if (/chrome\/|crios\//i.test(ua)) browser = 'Chrome';
  else if (/safari\//i.test(ua)) browser = 'Safari';

  return { device, os, browser };
}

export function classifyReferrer(referrerRaw: string): { source: string; domain: string } {
  const raw = (referrerRaw || '').trim();
  if (!raw) return { source: 'Direct', domain: 'direct' };

  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (
      !host ||
      host === 'zonafilme.com' ||
      host === 'localhost' ||
      host === '127.0.0.1'
    ) {
      return { source: 'Direct', domain: 'direct' };
    }
    if (host.includes('google.')) {
      if (host.startsWith('gemini.')) return { source: 'Gemini AI', domain: host };
      return { source: 'Google Search', domain: 'google.com' };
    }
    if (host === 'bing.com' || host.endsWith('.bing.com')) return { source: 'Bing', domain: 'bing.com' };
    if (host.includes('duckduckgo.com')) return { source: 'DuckDuckGo', domain: 'duckduckgo.com' };
    if (host.includes('yahoo.')) return { source: 'Yahoo', domain: 'yahoo.com' };
    if (host.includes('facebook.com') || host === 'fb.com' || host.endsWith('.fb.com')) {
      return { source: 'Facebook', domain: 'facebook.com' };
    }
    if (host.includes('instagram.com')) return { source: 'Instagram', domain: 'instagram.com' };
    if (host.includes('tiktok.com')) return { source: 'TikTok', domain: 'tiktok.com' };
    if (host.includes('youtube.com') || host === 'youtu.be') return { source: 'YouTube', domain: 'youtube.com' };
    if (host === 't.co' || host.includes('twitter.com') || host === 'x.com') {
      return { source: 'X (Twitter)', domain: 'x.com' };
    }
    if (host.includes('reddit.com')) return { source: 'Reddit', domain: 'reddit.com' };
    if (host === 't.me' || host.includes('telegram.')) return { source: 'Telegram', domain: 't.me' };
    if (host.includes('whatsapp.com')) return { source: 'WhatsApp', domain: 'whatsapp.com' };
    if (host.includes('chatgpt.com') || host === 'chat.openai.com') {
      return { source: 'ChatGPT', domain: 'chatgpt.com' };
    }
    if (host.includes('perplexity.ai')) return { source: 'Perplexity AI', domain: 'perplexity.ai' };
    if (host.includes('claude.ai')) return { source: 'Claude AI', domain: 'claude.ai' };
    if (host.includes('github.com')) return { source: 'GitHub', domain: 'github.com' };
    if (host.includes('huggingface.co')) return { source: 'Hugging Face', domain: 'huggingface.co' };
    if (host.includes('siltv.eu')) return { source: 'SilTV', domain: 'siltv.eu' };

    return { source: host, domain: host };
  } catch {
    return { source: 'Direct', domain: 'direct' };
  }
}

function sanitizePath(rawPath: string): string {
  const trimmed = (rawPath || '/').trim();
  if (!trimmed.startsWith('/')) return '/';
  const withoutQuery = trimmed.split(/[?#]/)[0] || '/';
  return withoutQuery.slice(0, 200) || '/';
}

function isIgnoredPath(cleanPath: string): boolean {
  const lower = cleanPath.toLowerCase();
  return IGNORED_PATH_PREFIXES.some((prefix) => lower === prefix || lower.startsWith(prefix));
}

function sanitizeId(raw: string | undefined, fallbackSeed: string): string {
  const clean = (raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (clean.length >= 8) return clean;
  return crypto.createHash('sha256').update(fallbackSeed).digest('hex').slice(0, 24);
}

function sanitizeShortText(raw: string | undefined, maxLen: number): string {
  return (raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function parseAcceptLanguage(header: string | undefined): string {
  if (!header) return '';
  const first = header.split(',')[0]?.split(';')[0]?.trim() || '';
  return first.slice(0, 16);
}

export function recordAnalyticsEvent(input: TrackEventInput): {
  recorded: boolean;
  ignoredReason?: 'path' | 'bot' | 'excluded_ip';
} {
  const rt = getRuntime();
  const cleanPath = sanitizePath(input.path);
  if (isIgnoredPath(cleanPath)) {
    return { recorded: false, ignoredReason: 'path' };
  }

  const now = Date.now();
  rolloverFilteredDay(rt.store.filtered);

  const botReason = detectBot(input.userAgent, {
    webdriver: input.webdriver,
    screen: input.screen,
  });
  if (botReason) {
    rt.store.filtered.botsBlockedTotal += 1;
    rt.store.filtered.botsBlockedToday += 1;
    rt.store.filtered.botAgents[botReason] = (rt.store.filtered.botAgents[botReason] || 0) + 1;
    scheduleStoreFlush(rt);
    return { recorded: false, ignoredReason: 'bot' };
  }

  const ip = normalizeIp(input.ip || 'unknown') || 'unknown';
  if (isIpExcluded(ip, rt)) {
    rt.store.filtered.adminExcludedTotal += 1;
    rt.store.filtered.adminExcludedToday += 1;
    scheduleStoreFlush(rt);
    return { recorded: false, ignoredReason: 'excluded_ip' };
  }

  const { dayKey, hourKey } = getBucharestDateParts(now);
  const visitorId = sanitizeId(input.visitorId, `v:${ip}:${input.userAgent}`);
  const baseSessionId = sanitizeId(input.sessionId, `s:${visitorId}:${dayKey}`);

  // Determine whether visitor is returning (seen before today or > 6h earlier)
  const previousFirstSeen = rt.store.knownVisitors[visitorId];
  const isReturning = Boolean(previousFirstSeen && now - previousFirstSeen > 6 * 60 * 60 * 1000);
  if (!previousFirstSeen) {
    rt.store.knownVisitors[visitorId] = now;
  }

  // Resolve active session (split if stale > 45 min)
  let sessionKey = baseSessionId;
  let session = rt.store.sessions[sessionKey];
  if (session && now - session.lastSeenAt > MAX_SESSION_GAP_MS) {
    sessionKey = `${baseSessionId}-${Math.floor(now / MAX_SESSION_GAP_MS)}`;
    session = rt.store.sessions[sessionKey];
  }

  if (!session) {
    const parsedUa = parseUserAgent(input.userAgent);
    const refInfo = classifyReferrer(input.referrer || '');
    const lang =
      sanitizeShortText(input.language, 16) || parseAcceptLanguage(input.acceptLanguage) || 'necunoscut';
    const tz = sanitizeShortText(input.timezone, 48) || '';
    const screen = /^\d{2,5}x\d{2,5}$/.test((input.screen || '').trim())
      ? (input.screen || '').trim()
      : '';

    session = {
      id: sessionKey,
      visitorId,
      ip,
      firstSeenAt: now,
      lastSeenAt: now,
      dayKey,
      hourKey,
      isReturning,
      device: parsedUa.device,
      os: parsedUa.os,
      browser: parsedUa.browser,
      screen,
      language: lang,
      timezone: tz,
      referrerSource: refInfo.source,
      referrerDomain: refInfo.domain,
      entryPath: cleanPath,
      lastPath: cleanPath,
      pageviews: 0,
      pages: {},
      movies: {},
      playsCount: 0,
      lastMovieTitle: '',
      lastMovieSlug: '',
    };
    rt.store.sessions[sessionKey] = session;
  }

  session.lastSeenAt = now;
  session.lastPath = cleanPath;

  if (input.type === 'pageview') {
    session.pageviews += 1;
    session.pages[cleanPath] = (session.pages[cleanPath] || 0) + 1;
  } else if (input.type === 'movie_open') {
    const slug = sanitizeShortText(input.movieSlug, 160);
    const title = sanitizeShortText(input.movieTitle, 180) || slug;
    if (slug) {
      const moviePath = `/film/${slug}`;
      session.lastPath = moviePath;
      session.lastMovieSlug = slug;
      session.lastMovieTitle = title;
      session.pageviews += 1;
      session.pages[moviePath] = (session.pages[moviePath] || 0) + 1;

      const existing = session.movies[slug] || {
        slug,
        title,
        views: 0,
        plays: 0,
        lastPlayAt: 0,
        lastViewAt: 0,
      };
      existing.title = title;
      existing.views += 1;
      existing.lastViewAt = now;
      session.movies[slug] = existing;
    }
  } else if (input.type === 'movie_play') {
    const slug = sanitizeShortText(input.movieSlug, 160);
    const title = sanitizeShortText(input.movieTitle, 180) || slug;
    if (slug) {
      session.lastMovieSlug = slug;
      session.lastMovieTitle = title;
      const existing = session.movies[slug] || {
        slug,
        title,
        views: 1,
        plays: 0,
        lastPlayAt: 0,
        lastViewAt: now,
      };
      existing.title = title;
      if (!existing.lastPlayAt || now - existing.lastPlayAt >= PLAY_DEDUPE_MS) {
        existing.plays += 1;
        existing.lastPlayAt = now;
        session.playsCount += 1;
      }
      session.movies[slug] = existing;
    }
  } else if (input.type === 'heartbeat') {
    if (session.pageviews === 0) {
      session.pageviews = 1;
      session.pages[cleanPath] = (session.pages[cleanPath] || 0) + 1;
    }
  }

  scheduleStoreFlush(rt);
  return { recorded: true };
}

export function registerAdminAccessIp(ip: string, email?: string): {
  currentIp: string;
  purgedCount: number;
} {
  const rt = getRuntime();
  const cleanIp = normalizeIp(ip || '');
  if (!cleanIp || cleanIp === 'unknown' || LOOPBACK_IPS.has(cleanIp)) {
    return { currentIp: cleanIp || 'unknown', purgedCount: 0 };
  }

  const now = Date.now();
  let configChanged = false;
  if (rt.config.autoExcludeAdminIps) {
    const existing = rt.config.autoAdminIps.find((entry) => normalizeIp(entry.ip) === cleanIp);
    if (existing) {
      existing.lastSeenAt = now;
      if (email) existing.email = email;
      configChanged = true;
    } else {
      rt.config.autoAdminIps.unshift({
        ip: cleanIp,
        detectedAt: now,
        lastSeenAt: now,
        email,
      });
      if (rt.config.autoAdminIps.length > 20) {
        rt.config.autoAdminIps.length = 20;
      }
      configChanged = true;
    }
  }

  if (configChanged) {
    saveConfigNow(rt);
  }

  const purgedCount = purgeExcludedSessionsFromStore(rt);
  return { currentIp: cleanIp, purgedCount };
}

export function purgeExcludedSessionsFromStore(rt?: AnalyticsRuntime): number {
  const runtime = rt || getRuntime();
  let purged = 0;
  for (const [id, session] of Object.entries(runtime.store.sessions)) {
    if (isIpExcluded(session.ip, runtime)) {
      delete runtime.store.sessions[id];
      purged += 1;
    }
  }
  if (purged > 0) {
    scheduleStoreFlush(runtime, true);
  }
  return purged;
}

export function updateAnalyticsExclusionConfig(action: {
  type: 'add_ip' | 'remove_ip' | 'remove_auto_ip' | 'toggle_auto_admin' | 'purge_excluded' | 'reset_all';
  ip?: string;
  note?: string;
  enabled?: boolean;
}): { ok: boolean; message: string; purgedCount?: number } {
  const rt = getRuntime();

  if (action.type === 'toggle_auto_admin') {
    rt.config.autoExcludeAdminIps = Boolean(action.enabled);
    saveConfigNow(rt);
    const purgedCount = rt.config.autoExcludeAdminIps ? purgeExcludedSessionsFromStore(rt) : 0;
    return {
      ok: true,
      purgedCount,
      message: rt.config.autoExcludeAdminIps
        ? 'Excluderea automată a IP-ului tău de admin a fost activată.'
        : 'Excluderea automată a IP-ului de admin a fost dezactivată.',
    };
  }

  if (action.type === 'add_ip') {
    const cleanIp = normalizeIp(action.ip || '');
    if (!cleanIp || cleanIp.length < 3 || !/^[0-9a-f.:*]+$/i.test(cleanIp)) {
      return { ok: false, message: 'Adresa IP introdusă nu este validă (ex: 86.120.10.5 sau 86.120.10.*).' };
    }
    const already = rt.config.manualExcludedIps.some((e) => normalizeIp(e.ip) === cleanIp);
    if (!already) {
      rt.config.manualExcludedIps.unshift({
        ip: cleanIp,
        note: sanitizeShortText(action.note, 80) || 'Exclus manual',
        addedAt: Date.now(),
      });
      if (rt.config.manualExcludedIps.length > 50) {
        rt.config.manualExcludedIps.length = 50;
      }
      saveConfigNow(rt);
    }
    const purgedCount = purgeExcludedSessionsFromStore(rt);
    return {
      ok: true,
      purgedCount,
      message: `IP-ul ${cleanIp} a fost exclus${purgedCount > 0 ? ` și s-au eliminat ${purgedCount} sesiuni existente` : ''}.`,
    };
  }

  if (action.type === 'remove_ip') {
    const cleanIp = normalizeIp(action.ip || '');
    const before = rt.config.manualExcludedIps.length;
    rt.config.manualExcludedIps = rt.config.manualExcludedIps.filter(
      (e) => normalizeIp(e.ip) !== cleanIp
    );
    if (rt.config.manualExcludedIps.length !== before) {
      saveConfigNow(rt);
    }
    return { ok: true, message: `IP-ul ${cleanIp} a fost eliminat din lista manuală.` };
  }

  if (action.type === 'remove_auto_ip') {
    const cleanIp = normalizeIp(action.ip || '');
    const before = rt.config.autoAdminIps.length;
    rt.config.autoAdminIps = rt.config.autoAdminIps.filter((e) => normalizeIp(e.ip) !== cleanIp);
    if (rt.config.autoAdminIps.length !== before) {
      saveConfigNow(rt);
    }
    return { ok: true, message: `IP-ul ${cleanIp} a fost eliminat din lista detectată automat.` };
  }

  if (action.type === 'purge_excluded') {
    const purgedCount = purgeExcludedSessionsFromStore(rt);
    return {
      ok: true,
      purgedCount,
      message:
        purgedCount > 0
          ? `Au fost curățate ${purgedCount} sesiuni provenite din IP-uri excluse.`
          : 'Nu există sesiuni rămase de pe IP-uri excluse.',
    };
  }

  if (action.type === 'reset_all') {
    rt.store = createEmptyStore();
    scheduleStoreFlush(rt, true);
    return { ok: true, message: 'Toate statisticile de trafic au fost resetate.' };
  }

  return { ok: false, message: 'Acțiune necunoscută.' };
}

function buildBreakdown(counts: Map<string, number>, total: number, limit = 10) {
  const denom = Math.max(1, total);
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({
      label,
      count,
      percent: Math.round((count / denom) * 1000) / 10,
    }));
}

function buildDayList(days: number): Array<{ dayKey: string; label: string }> {
  const result: Array<{ dayKey: string; label: string }> = [];
  const seen = new Set<string>();
  const now = Date.now();
  // Step back day-by-day using 24h increments and deduplicate by Bucharest dayKey
  for (let i = days - 1; i >= 0; i--) {
    const ts = now - i * 24 * 60 * 60 * 1000;
    const { dayKey } = getBucharestDateParts(ts);
    if (seen.has(dayKey)) continue;
    seen.add(dayKey);
    const [, mm, dd] = dayKey.split('-');
    result.push({ dayKey, label: `${dd}.${mm}` });
  }
  return result;
}

function buildLast24Hours(): Array<{ hourKey: string; label: string }> {
  const result: Array<{ hourKey: string; label: string }> = [];
  const seen = new Set<string>();
  const now = Date.now();
  for (let i = 23; i >= 0; i--) {
    const ts = now - i * 60 * 60 * 1000;
    const { hourKey, hour } = getBucharestDateParts(ts);
    if (seen.has(hourKey)) continue;
    seen.add(hourKey);
    result.push({ hourKey, label: `${String(hour).padStart(2, '0')}:00` });
  }
  return result;
}

export interface AdminAnalyticsReport {
  generatedAt: number;
  rangeDays: 1 | 7 | 14 | 30;
  currentAdminIp: string;
  currentAdminIpExcluded: boolean;
  summary: {
    onlineNow: number;
    uniqueVisitorsToday: number;
    pageviewsToday: number;
    playsToday: number;
    sessionsToday: number;
    uniqueVisitorsYesterday: number;
    pageviewsYesterday: number;
    uniqueVisitorsRange: number;
    pageviewsRange: number;
    playsRange: number;
    sessionsRange: number;
    avgSessionDurationSec: number;
    pagesPerSession: number;
    returningRatePercent: number;
    newVisitorsRange: number;
    returningVisitorsRange: number;
  };
  dailySeries: Array<{
    date: string;
    label: string;
    uniqueVisitors: number;
    sessions: number;
    pageviews: number;
    plays: number;
  }>;
  hourlySeries: Array<{
    hourKey: string;
    label: string;
    uniqueVisitors: number;
    pageviews: number;
    plays: number;
  }>;
  topMovies: Array<{
    slug: string;
    title: string;
    views: number;
    plays: number;
    uniqueVisitors: number;
    lastViewedAt: number;
  }>;
  topPages: Array<{
    path: string;
    views: number;
    uniqueVisitors: number;
  }>;
  referrers: Array<{ label: string; count: number; percent: number }>;
  devices: Array<{ label: string; count: number; percent: number }>;
  operatingSystems: Array<{ label: string; count: number; percent: number }>;
  browsers: Array<{ label: string; count: number; percent: number }>;
  languages: Array<{ label: string; count: number; percent: number }>;
  screens: Array<{ label: string; count: number; percent: number }>;
  recentVisitors: Array<{
    sessionId: string;
    ip: string;
    online: boolean;
    firstSeenAt: number;
    lastSeenAt: number;
    durationSec: number;
    isReturning: boolean;
    device: DeviceCategory;
    os: string;
    browser: string;
    screen: string;
    language: string;
    timezone: string;
    referrerSource: string;
    entryPath: string;
    lastPath: string;
    pageviews: number;
    playsCount: number;
    lastMovieTitle: string;
    lastMovieSlug: string;
  }>;
  filtering: {
    autoExcludeAdminIps: boolean;
    envExcludedIps: string[];
    autoAdminIps: AutoAdminIpEntry[];
    manualExcludedIps: ManualExcludedIpEntry[];
    botsBlockedTotal: number;
    botsBlockedToday: number;
    adminExcludedTotal: number;
    adminExcludedToday: number;
    topBotCategories: Array<{ label: string; count: number; percent: number }>;
  };
}

export function buildAdminAnalyticsReport(
  rangeDaysInput: number,
  currentAdminIp: string
): AdminAnalyticsReport {
  const rt = getRuntime();
  rolloverFilteredDay(rt.store.filtered);

  const rangeDays: 1 | 7 | 14 | 30 =
    rangeDaysInput === 1 || rangeDaysInput === 7 || rangeDaysInput === 14 || rangeDaysInput === 30
      ? rangeDaysInput
      : 14;

  const now = Date.now();
  const { dayKey: todayKey } = getBucharestDateParts(now);
  const { dayKey: yesterdayKey } = getBucharestDateParts(now - 24 * 60 * 60 * 1000);

  // Exclude any session whose IP is currently excluded
  const allHumanSessions = Object.values(rt.store.sessions).filter(
    (s) => !isIpExcluded(s.ip, rt)
  );

  // Day keys for selected range
  const daySlots = buildDayList(rangeDays === 1 ? 7 : rangeDays);
  const activeRangeDayKeys =
    rangeDays === 1
      ? new Set([todayKey])
      : new Set(daySlots.map((d) => d.dayKey));

  const rangeSessions = allHumanSessions.filter((s) => activeRangeDayKeys.has(s.dayKey));
  const todaySessions = allHumanSessions.filter((s) => s.dayKey === todayKey);
  const yesterdaySessions = allHumanSessions.filter((s) => s.dayKey === yesterdayKey);

  // Online now (active within last 5 minutes)
  const onlineVisitors = new Set<string>();
  for (const s of allHumanSessions) {
    if (now - s.lastSeenAt <= ONLINE_WINDOW_MS) {
      onlineVisitors.add(s.visitorId || s.ip);
    }
  }

  // Summary counts
  const uniqueToday = new Set(todaySessions.map((s) => s.visitorId || s.ip)).size;
  const pageviewsToday = todaySessions.reduce((acc, s) => acc + Math.max(1, s.pageviews), 0);
  const playsToday = todaySessions.reduce((acc, s) => acc + s.playsCount, 0);

  const uniqueYesterday = new Set(yesterdaySessions.map((s) => s.visitorId || s.ip)).size;
  const pageviewsYesterday = yesterdaySessions.reduce((acc, s) => acc + Math.max(1, s.pageviews), 0);

  const rangeVisitorMap = new Map<string, boolean>(); // id -> isReturning
  let pageviewsRange = 0;
  let playsRange = 0;
  let totalDurationSec = 0;

  for (const s of rangeSessions) {
    const key = s.visitorId || s.ip;
    const prev = rangeVisitorMap.get(key);
    rangeVisitorMap.set(key, Boolean(prev || s.isReturning));
    pageviewsRange += Math.max(1, s.pageviews);
    playsRange += s.playsCount;
    const durSec = Math.max(0, Math.round((s.lastSeenAt - s.firstSeenAt) / 1000));
    totalDurationSec += Math.min(durSec, 4 * 3600);
  }

  const uniqueVisitorsRange = rangeVisitorMap.size;
  let returningVisitorsRange = 0;
  for (const isRet of rangeVisitorMap.values()) {
    if (isRet) returningVisitorsRange += 1;
  }
  const newVisitorsRange = Math.max(0, uniqueVisitorsRange - returningVisitorsRange);
  const returningRatePercent =
    uniqueVisitorsRange > 0
      ? Math.round((returningVisitorsRange / uniqueVisitorsRange) * 1000) / 10
      : 0;

  const avgSessionDurationSec =
    rangeSessions.length > 0 ? Math.round(totalDurationSec / rangeSessions.length) : 0;
  const pagesPerSession =
    rangeSessions.length > 0
      ? Math.round((pageviewsRange / rangeSessions.length) * 10) / 10
      : 0;

  // Daily series
  const dailyMap = new Map<
    string,
    { visitors: Set<string>; sessions: number; pageviews: number; plays: number }
  >();
  for (const slot of daySlots) {
    dailyMap.set(slot.dayKey, { visitors: new Set(), sessions: 0, pageviews: 0, plays: 0 });
  }
  for (const s of allHumanSessions) {
    const bucket = dailyMap.get(s.dayKey);
    if (!bucket) continue;
    bucket.visitors.add(s.visitorId || s.ip);
    bucket.sessions += 1;
    bucket.pageviews += Math.max(1, s.pageviews);
    bucket.plays += s.playsCount;
  }
  const dailySeries = daySlots.map((slot) => {
    const b = dailyMap.get(slot.dayKey)!;
    return {
      date: slot.dayKey,
      label: slot.label,
      uniqueVisitors: b.visitors.size,
      sessions: b.sessions,
      pageviews: b.pageviews,
      plays: b.plays,
    };
  });

  // Hourly series (last 24 hours)
  const hourSlots = buildLast24Hours();
  const hourlyMap = new Map<
    string,
    { visitors: Set<string>; pageviews: number; plays: number }
  >();
  for (const slot of hourSlots) {
    hourlyMap.set(slot.hourKey, { visitors: new Set(), pageviews: 0, plays: 0 });
  }
  for (const s of allHumanSessions) {
    const bucket = hourlyMap.get(s.hourKey);
    if (!bucket) continue;
    bucket.visitors.add(s.visitorId || s.ip);
    bucket.pageviews += Math.max(1, s.pageviews);
    bucket.plays += s.playsCount;
  }
  const hourlySeries = hourSlots.map((slot) => {
    const b = hourlyMap.get(slot.hourKey)!;
    return {
      hourKey: slot.hourKey,
      label: slot.label,
      uniqueVisitors: b.visitors.size,
      pageviews: b.pageviews,
      plays: b.plays,
    };
  });

  // Breakdowns over selected range
  const referrerCounts = new Map<string, number>();
  const deviceCounts = new Map<string, number>();
  const osCounts = new Map<string, number>();
  const browserCounts = new Map<string, number>();
  const langCounts = new Map<string, number>();
  const screenCounts = new Map<string, number>();
  const pageAgg = new Map<string, { views: number; visitors: Set<string> }>();
  const movieAgg = new Map<
    string,
    { slug: string; title: string; views: number; plays: number; visitors: Set<string>; lastViewedAt: number }
  >();

  for (const s of rangeSessions) {
    const vKey = s.visitorId || s.ip;
    referrerCounts.set(s.referrerSource || 'Direct', (referrerCounts.get(s.referrerSource || 'Direct') || 0) + 1);
    deviceCounts.set(s.device || 'Desktop', (deviceCounts.get(s.device || 'Desktop') || 0) + 1);
    osCounts.set(s.os || 'Altul', (osCounts.get(s.os || 'Altul') || 0) + 1);
    browserCounts.set(s.browser || 'Altul', (browserCounts.get(s.browser || 'Altul') || 0) + 1);
    if (s.language) {
      langCounts.set(s.language, (langCounts.get(s.language) || 0) + 1);
    }
    if (s.screen) {
      screenCounts.set(s.screen, (screenCounts.get(s.screen) || 0) + 1);
    }

    for (const [p, cnt] of Object.entries(s.pages || {})) {
      const existing = pageAgg.get(p) || { views: 0, visitors: new Set<string>() };
      existing.views += cnt;
      existing.visitors.add(vKey);
      pageAgg.set(p, existing);
    }

    for (const m of Object.values(s.movies || {})) {
      const existing = movieAgg.get(m.slug) || {
        slug: m.slug,
        title: m.title || m.slug,
        views: 0,
        plays: 0,
        visitors: new Set<string>(),
        lastViewedAt: 0,
      };
      if (m.title) existing.title = m.title;
      existing.views += m.views;
      existing.plays += m.plays;
      existing.visitors.add(vKey);
      existing.lastViewedAt = Math.max(existing.lastViewedAt, m.lastViewAt || m.lastPlayAt || s.lastSeenAt);
      movieAgg.set(m.slug, existing);
    }
  }

  const topMovies = Array.from(movieAgg.values())
    .sort((a, b) => b.plays - a.plays || b.views - a.views || b.lastViewedAt - a.lastViewedAt)
    .slice(0, 20)
    .map((m) => ({
      slug: m.slug,
      title: m.title,
      views: m.views,
      plays: m.plays,
      uniqueVisitors: m.visitors.size,
      lastViewedAt: m.lastViewedAt,
    }));

  const topPages = Array.from(pageAgg.entries())
    .sort((a, b) => b[1].views - a[1].views)
    .slice(0, 15)
    .map(([p, agg]) => ({
      path: p,
      views: agg.views,
      uniqueVisitors: agg.visitors.size,
    }));

  // Recent human visitors table (sorted newest first, capped at 100)
  const recentVisitors = [...allHumanSessions]
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
    .slice(0, 100)
    .map((s) => ({
      sessionId: s.id,
      ip: s.ip,
      online: now - s.lastSeenAt <= ONLINE_WINDOW_MS,
      firstSeenAt: s.firstSeenAt,
      lastSeenAt: s.lastSeenAt,
      durationSec: Math.max(0, Math.round((s.lastSeenAt - s.firstSeenAt) / 1000)),
      isReturning: s.isReturning,
      device: s.device,
      os: s.os,
      browser: s.browser,
      screen: s.screen,
      language: s.language,
      timezone: s.timezone,
      referrerSource: s.referrerSource,
      entryPath: s.entryPath,
      lastPath: s.lastPath,
      pageviews: Math.max(1, s.pageviews),
      playsCount: s.playsCount,
      lastMovieTitle: s.lastMovieTitle,
      lastMovieSlug: s.lastMovieSlug,
    }));

  // Bot breakdown
  const botCountsMap = new Map<string, number>(Object.entries(rt.store.filtered.botAgents || {}));
  const botSum = Array.from(botCountsMap.values()).reduce((a, b) => a + b, 0);

  const cleanAdminIp = normalizeIp(currentAdminIp || '') || 'unknown';

  return {
    generatedAt: now,
    rangeDays,
    currentAdminIp: cleanAdminIp,
    currentAdminIpExcluded: isIpExcluded(cleanAdminIp, rt),
    summary: {
      onlineNow: onlineVisitors.size,
      uniqueVisitorsToday: uniqueToday,
      pageviewsToday,
      playsToday,
      sessionsToday: todaySessions.length,
      uniqueVisitorsYesterday: uniqueYesterday,
      pageviewsYesterday,
      uniqueVisitorsRange,
      pageviewsRange,
      playsRange,
      sessionsRange: rangeSessions.length,
      avgSessionDurationSec,
      pagesPerSession,
      returningRatePercent,
      newVisitorsRange,
      returningVisitorsRange,
    },
    dailySeries,
    hourlySeries,
    topMovies,
    topPages,
    referrers: buildBreakdown(referrerCounts, rangeSessions.length, 10),
    devices: buildBreakdown(deviceCounts, rangeSessions.length, 6),
    operatingSystems: buildBreakdown(osCounts, rangeSessions.length, 8),
    browsers: buildBreakdown(browserCounts, rangeSessions.length, 8),
    languages: buildBreakdown(langCounts, rangeSessions.length, 8),
    screens: buildBreakdown(screenCounts, rangeSessions.length, 8),
    recentVisitors,
    filtering: {
      autoExcludeAdminIps: rt.config.autoExcludeAdminIps,
      envExcludedIps: getEnvExcludedIps(),
      autoAdminIps: rt.config.autoAdminIps,
      manualExcludedIps: rt.config.manualExcludedIps,
      botsBlockedTotal: rt.store.filtered.botsBlockedTotal,
      botsBlockedToday: rt.store.filtered.botsBlockedToday,
      adminExcludedTotal: rt.store.filtered.adminExcludedTotal,
      adminExcludedToday: rt.store.filtered.adminExcludedToday,
      topBotCategories: buildBreakdown(botCountsMap, botSum, 10),
    },
  };
}
