import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminComment,
  MovieEngagementStats,
  MovieRequestStatus,
  PublicComment,
  PublicMovieRequest,
  ReactionType,
} from './communityTypes';

interface StoredComment {
  id: string;
  movieSlug: string;
  movieTitle: string;
  parentId: string | null;
  author: string;
  email: string;
  avatarEmoji: string;
  avatarBg: string;
  content: string;
  likes: number;
  dislikes: number;
  votes: Record<string, ReactionType>;
  createdAt: number;
  hidden: boolean;
}

interface CommentsFile {
  version: 1;
  updatedAt: number;
  comments: StoredComment[];
}

interface StoredMovieStats {
  views: number;
  likes: number;
  dislikes: number;
  reactions: Record<string, ReactionType>;
  recentViews: Record<string, number>;
}

interface MovieStatsFile {
  version: 1;
  updatedAt: number;
  movies: Record<string, StoredMovieStats>;
}

interface StoredMovieRequest {
  id: string;
  title: string;
  normalizedTitle: string;
  year: string;
  imdbOrDetails: string;
  requesterName: string;
  status: MovieRequestStatus;
  movieSlug: string;
  adminNote: string;
  votes: number;
  voterHashes: string[];
  createdAt: number;
  updatedAt: number;
}

interface MovieRequestsFile {
  version: 1;
  updatedAt: number;
  requests: StoredMovieRequest[];
}

interface CommunityRuntime {
  dataDir: string;
  commentsFile: string;
  statsFile: string;
  requestsFile: string;
  comments: StoredComment[];
  stats: Record<string, StoredMovieStats>;
  requests: StoredMovieRequest[];
}

const MAX_COMMENTS_TOTAL = 5_000;
const MAX_COMMENTS_PER_MOVIE = 250;
const MAX_REQUESTS_TOTAL = 1_500;
const VIEW_DEDUPE_MS = 30 * 60 * 1000;

const BOT_UA_PATTERN =
  /bot|crawl|spider|slurp|mediapartners|facebookexternalhit|bingpreview|whatsapp|telegrambot|discordbot|linkedinbot|pinterest|applebot|oai-searchbot|chatgpt-user|gptbot|perplexitybot|claudebot|bytespider|ahrefs|semrush|mj12bot|dotbot|petalbot|yandex|baidu|duckduckbot|headlesschrome|phantomjs|selenium|puppeteer|playwright|scrapy|python-requests|curl\/|wget\/|go-http-client|libwww-perl|axios\//i;

const AVATAR_EMOJIS = [
  '🎬',
  '🍿',
  '🎥',
  '⭐',
  '🦊',
  '🦁',
  '🐼',
  '🦉',
  '😎',
  '🤠',
  '🚀',
  '🎭',
  '🔥',
  '⚡',
  '🎧',
  '🌟',
];

const AVATAR_COLORS = [
  'bg-amber-500/20 text-amber-300 border-amber-500/35',
  'bg-sky-500/20 text-sky-300 border-sky-500/35',
  'bg-emerald-500/20 text-emerald-300 border-emerald-500/35',
  'bg-violet-500/20 text-violet-300 border-violet-500/35',
  'bg-rose-500/20 text-rose-300 border-rose-500/35',
  'bg-cyan-500/20 text-cyan-300 border-cyan-500/35',
  'bg-orange-500/20 text-orange-300 border-orange-500/35',
  'bg-indigo-500/20 text-indigo-300 border-indigo-500/35',
];

const globalForCommunity = globalThis as typeof globalThis & {
  __zonafilmeCommunity?: CommunityRuntime;
};

function resolveDataDir(): string {
  const envDir = (process.env.ANALYTICS_DATA_DIR || '').trim();
  if (envDir) return path.resolve(envDir);

  const cwd = process.cwd();
  if (/[\\/]\.next[\\/]standalone$/i.test(cwd)) {
    return path.resolve(cwd, '..', '..', 'data');
  }
  return path.join(cwd, 'data');
}

function saveJsonAtomic(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

function getRuntime(): CommunityRuntime {
  if (globalForCommunity.__zonafilmeCommunity) {
    return globalForCommunity.__zonafilmeCommunity;
  }

  const dataDir = resolveDataDir();
  const commentsFile = path.join(dataDir, 'comments.json');
  const statsFile = path.join(dataDir, 'movie-stats.json');
  const requestsFile = path.join(dataDir, 'movie-requests.json');

  const parsedComments = readJsonSafe<Partial<CommentsFile>>(commentsFile);
  const parsedStats = readJsonSafe<Partial<MovieStatsFile>>(statsFile);
  const parsedRequests = readJsonSafe<Partial<MovieRequestsFile>>(requestsFile);

  const rt: CommunityRuntime = {
    dataDir,
    commentsFile,
    statsFile,
    requestsFile,
    comments: Array.isArray(parsedComments?.comments) ? parsedComments.comments : [],
    stats:
      parsedStats?.movies && typeof parsedStats.movies === 'object' ? parsedStats.movies : {},
    requests: Array.isArray(parsedRequests?.requests) ? parsedRequests.requests : [],
  };

  globalForCommunity.__zonafilmeCommunity = rt;
  return rt;
}

function persistComments(rt: CommunityRuntime): void {
  saveJsonAtomic(rt.commentsFile, {
    version: 1,
    updatedAt: Date.now(),
    comments: rt.comments,
  } satisfies CommentsFile);
}

function persistStats(rt: CommunityRuntime): void {
  saveJsonAtomic(rt.statsFile, {
    version: 1,
    updatedAt: Date.now(),
    movies: rt.stats,
  } satisfies MovieStatsFile);
}

function persistRequests(rt: CommunityRuntime): void {
  saveJsonAtomic(rt.requestsFile, {
    version: 1,
    updatedAt: Date.now(),
    requests: rt.requests,
  } satisfies MovieRequestsFile);
}

export function isLikelyBotUserAgent(userAgent: string): boolean {
  const ua = (userAgent || '').trim();
  if (!ua || ua.length < 8) return true;
  return BOT_UA_PATTERN.test(ua);
}

export function buildVoterHash(ip: string, visitorId?: string): string {
  const salt = (process.env.ADMIN_API_SECRET || 'zonafilme-community-v1').slice(0, 16);
  const key = `${salt}|${(ip || 'unknown').trim().toLowerCase()}|${(visitorId || '').trim().slice(0, 64)}`;
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 20);
}

function normalizeSlug(slug: string): string {
  return String(slug || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 220);
}

function sanitizeLine(input: string, maxLen: number): string {
  return String(input || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeMultiline(input: string, maxLen: number): string {
  return String(input || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLen);
}

function normalizeTitleKey(title: string): string {
  return title
    .replace(/[ăâĂÂ]/g, 'a')
    .replace(/[îÎ]/g, 'i')
    .replace(/[șşȘŞ]/g, 's')
    .replace(/[țţȚŢ]/g, 't')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function pickAvatar(author: string): { emoji: string; bg: string } {
  const hash = crypto.createHash('sha256').update(author.toLowerCase()).digest();
  return {
    emoji: AVATAR_EMOJIS[hash[0] % AVATAR_EMOJIS.length],
    bg: AVATAR_COLORS[hash[1] % AVATAR_COLORS.length],
  };
}

function ensureMovieStats(rt: CommunityRuntime, slug: string): StoredMovieStats {
  if (!rt.stats[slug]) {
    rt.stats[slug] = {
      views: 0,
      likes: 0,
      dislikes: 0,
      reactions: {},
      recentViews: {},
    };
  }
  return rt.stats[slug];
}

// ---------- Movie Engagement Stats ----------

let analyticsViewsCache: { map: Record<string, number>; fetchedAt: number } = {
  map: {},
  fetchedAt: 0,
};

function getAnalyticsMovieViewsMap(): Record<string, number> {
  const now = Date.now();
  if (now - analyticsViewsCache.fetchedAt < 30_000) {
    return analyticsViewsCache.map;
  }
  const map: Record<string, number> = {};
  try {
    const file = path.join(resolveDataDir(), 'analytics.json');
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as {
        sessions?: Record<
          string,
          {
            movies?: Record<string, { views?: number; plays?: number }>;
            pages?: Record<string, number>;
          }
        >;
      };
      const sessions = Object.values(parsed?.sessions || {});
      for (const s of sessions) {
        if (s?.movies && typeof s.movies === 'object') {
          for (const [rawSlug, entry] of Object.entries(s.movies)) {
            const slug = normalizeSlug(rawSlug);
            if (!slug) continue;
            const v = Math.max(0, Number(entry?.views) || 0);
            if (v > 0) map[slug] = (map[slug] || 0) + v;
          }
        } else if (s?.pages && typeof s.pages === 'object') {
          for (const [p, cnt] of Object.entries(s.pages)) {
            if (p.startsWith('/film/')) {
              const slug = normalizeSlug(p.slice(6).split('?')[0]);
              if (slug) map[slug] = (map[slug] || 0) + Math.max(0, Number(cnt) || 0);
            }
          }
        }
      }
    }
  } catch {
    // ignore read error
  }
  analyticsViewsCache = { map, fetchedAt: now };
  return map;
}

export function getAllMovieStats(): Record<string, MovieEngagementStats> {
  const rt = getRuntime();
  const analyticsViews = getAnalyticsMovieViewsMap();
  const commentCounts = new Map<string, number>();
  for (const c of rt.comments) {
    if (!c.hidden) {
      commentCounts.set(c.movieSlug, (commentCounts.get(c.movieSlug) || 0) + 1);
    }
  }

  const out: Record<string, MovieEngagementStats> = {};
  const slugs = new Set<string>([
    ...Object.keys(rt.stats),
    ...Object.keys(analyticsViews),
    ...commentCounts.keys(),
  ]);
  for (const slug of slugs) {
    const s = rt.stats[slug];
    out[slug] = {
      views: Math.max(s?.views || 0, analyticsViews[slug] || 0),
      likes: s?.likes || 0,
      dislikes: s?.dislikes || 0,
      commentsCount: commentCounts.get(slug) || 0,
    };
  }
  return out;
}

export function getMovieStatsForSlug(
  rawSlug: string,
  voterHash: string
): MovieEngagementStats {
  const slug = normalizeSlug(rawSlug);
  const rt = getRuntime();
  const s = rt.stats[slug];
  const commentsCount = rt.comments.filter((c) => !c.hidden && c.movieSlug === slug).length;
  const analyticsViews = getAnalyticsMovieViewsMap();
  return {
    views: Math.max(s?.views || 0, analyticsViews[slug] || 0),
    likes: s?.likes || 0,
    dislikes: s?.dislikes || 0,
    commentsCount,
    userReaction: s?.reactions?.[voterHash] ?? null,
  };
}

export function recordMovieView(
  rawSlug: string,
  voterHash: string
): MovieEngagementStats {
  const slug = normalizeSlug(rawSlug);
  if (!slug) {
    return { views: 0, likes: 0, dislikes: 0, commentsCount: 0, userReaction: null };
  }
  const rt = getRuntime();
  const entry = ensureMovieStats(rt, slug);
  const now = Date.now();

  // Prune old dedupe timestamps if map grows
  const recentKeys = Object.keys(entry.recentViews);
  if (recentKeys.length > 500) {
    for (const k of recentKeys) {
      if (now - entry.recentViews[k] > VIEW_DEDUPE_MS) {
        delete entry.recentViews[k];
      }
    }
  }

  const lastViewed = entry.recentViews[voterHash] || 0;
  if (now - lastViewed > VIEW_DEDUPE_MS) {
    entry.views += 1;
    entry.recentViews[voterHash] = now;
    persistStats(rt);
  }

  return getMovieStatsForSlug(slug, voterHash);
}

export function toggleMovieReaction(
  rawSlug: string,
  voterHash: string,
  type: ReactionType
): MovieEngagementStats {
  const slug = normalizeSlug(rawSlug);
  if (!slug) {
    throw new Error('Slug de film invalid.');
  }
  const rt = getRuntime();
  const entry = ensureMovieStats(rt, slug);
  const prev = entry.reactions[voterHash] ?? null;

  if (prev === type) {
    delete entry.reactions[voterHash];
    if (type === 'like') entry.likes = Math.max(0, entry.likes - 1);
    else entry.dislikes = Math.max(0, entry.dislikes - 1);
  } else {
    if (prev === 'like') entry.likes = Math.max(0, entry.likes - 1);
    if (prev === 'dislike') entry.dislikes = Math.max(0, entry.dislikes - 1);
    entry.reactions[voterHash] = type;
    if (type === 'like') entry.likes += 1;
    else entry.dislikes += 1;
  }

  persistStats(rt);
  return getMovieStatsForSlug(slug, voterHash);
}

// ---------- Movie Comments ----------

function toPublicComment(c: StoredComment, voterHash: string): PublicComment {
  return {
    id: c.id,
    movieSlug: c.movieSlug,
    movieTitle: c.movieTitle,
    parentId: c.parentId,
    author: c.author,
    avatarEmoji: c.avatarEmoji,
    avatarBg: c.avatarBg,
    content: c.content,
    likes: c.likes,
    dislikes: c.dislikes,
    userVote: c.votes[voterHash] ?? null,
    createdAt: c.createdAt,
  };
}

function toAdminComment(c: StoredComment): AdminComment {
  return {
    id: c.id,
    movieSlug: c.movieSlug,
    movieTitle: c.movieTitle,
    parentId: c.parentId,
    author: c.author,
    email: c.email,
    avatarEmoji: c.avatarEmoji,
    avatarBg: c.avatarBg,
    content: c.content,
    likes: c.likes,
    dislikes: c.dislikes,
    userVote: null,
    createdAt: c.createdAt,
    hidden: Boolean(c.hidden),
  };
}

export function listPublicComments(
  rawSlug: string,
  voterHash: string,
  sort: 'top' | 'newest' = 'top'
): PublicComment[] {
  const slug = normalizeSlug(rawSlug);
  if (!slug) return [];
  const rt = getRuntime();
  const visible = rt.comments.filter((c) => !c.hidden && c.movieSlug === slug);

  const sorted = [...visible].sort((a, b) => {
    if (sort === 'newest') {
      return b.createdAt - a.createdAt;
    }
    const scoreA = a.likes - a.dislikes;
    const scoreB = b.likes - b.dislikes;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return b.createdAt - a.createdAt;
  });

  return sorted.map((c) => toPublicComment(c, voterHash));
}

export function createPublicComment(input: {
  slug: string;
  movieTitle: string;
  parentId?: string | null;
  author: string;
  email?: string;
  content: string;
  voterHash: string;
}): PublicComment {
  const slug = normalizeSlug(input.slug);
  if (!slug) throw new Error('Filmul selectat nu este valid.');

  const movieTitle = sanitizeLine(input.movieTitle || slug, 200);
  const author = sanitizeLine(input.author, 50);
  if (author.length < 2) {
    throw new Error('Introdu un nume de cel puțin 2 caractere.');
  }

  const email = sanitizeLine(input.email || '', 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Adresa de email introdusă nu pare validă.');
  }

  const content = sanitizeMultiline(input.content, 1500);
  if (content.length < 2) {
    throw new Error('Comentariul trebuie să conțină cel puțin 2 caractere.');
  }

  const rt = getRuntime();
  const movieCount = rt.comments.filter((c) => c.movieSlug === slug).length;
  if (movieCount >= MAX_COMMENTS_PER_MOVIE) {
    throw new Error('S-a atins limita maximă de comentarii pentru acest film.');
  }

  let parentId: string | null = null;
  if (input.parentId) {
    const parent = rt.comments.find(
      (c) => c.id === input.parentId && c.movieSlug === slug && !c.hidden
    );
    if (parent) {
      // Keep threading cleanly 2-level (attach replies-to-replies to root parent)
      parentId = parent.parentId || parent.id;
    }
  }

  const avatar = pickAvatar(author);
  const created: StoredComment = {
    id: `c_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    movieSlug: slug,
    movieTitle,
    parentId,
    author,
    email,
    avatarEmoji: avatar.emoji,
    avatarBg: avatar.bg,
    content,
    likes: 0,
    dislikes: 0,
    votes: {},
    createdAt: Date.now(),
    hidden: false,
  };

  rt.comments.unshift(created);
  if (rt.comments.length > MAX_COMMENTS_TOTAL) {
    rt.comments = rt.comments.slice(0, MAX_COMMENTS_TOTAL);
  }
  persistComments(rt);
  return toPublicComment(created, input.voterHash);
}

export function voteComment(
  commentId: string,
  voterHash: string,
  vote: ReactionType
): PublicComment {
  const rt = getRuntime();
  const comment = rt.comments.find((c) => c.id === commentId && !c.hidden);
  if (!comment) {
    throw new Error('Comentariul nu a fost găsit.');
  }

  const prev = comment.votes[voterHash] ?? null;
  if (prev === vote) {
    delete comment.votes[voterHash];
    if (vote === 'like') comment.likes = Math.max(0, comment.likes - 1);
    else comment.dislikes = Math.max(0, comment.dislikes - 1);
  } else {
    if (prev === 'like') comment.likes = Math.max(0, comment.likes - 1);
    if (prev === 'dislike') comment.dislikes = Math.max(0, comment.dislikes - 1);
    comment.votes[voterHash] = vote;
    if (vote === 'like') comment.likes += 1;
    else comment.dislikes += 1;
  }

  persistComments(rt);
  return toPublicComment(comment, voterHash);
}

export function listAdminComments(): {
  comments: AdminComment[];
  total: number;
  hiddenCount: number;
  todayCount: number;
} {
  const rt = getRuntime();
  const dayStart = Date.now() - 24 * 60 * 60 * 1000;
  const sorted = [...rt.comments].sort((a, b) => b.createdAt - a.createdAt);
  let hiddenCount = 0;
  let todayCount = 0;
  for (const c of sorted) {
    if (c.hidden) hiddenCount += 1;
    if (c.createdAt >= dayStart) todayCount += 1;
  }
  return {
    comments: sorted.map(toAdminComment),
    total: sorted.length,
    hiddenCount,
    todayCount,
  };
}

export function toggleHideAdminComment(commentId: string): AdminComment {
  const rt = getRuntime();
  const comment = rt.comments.find((c) => c.id === commentId);
  if (!comment) throw new Error('Comentariul nu a fost găsit.');
  comment.hidden = !comment.hidden;
  persistComments(rt);
  return toAdminComment(comment);
}

export function deleteAdminComment(commentId: string): boolean {
  const rt = getRuntime();
  const before = rt.comments.length;
  rt.comments = rt.comments.filter((c) => c.id !== commentId && c.parentId !== commentId);
  const removed = rt.comments.length !== before;
  if (removed) persistComments(rt);
  return removed;
}

// ---------- Movie Requests ("Cere un film") ----------

function toPublicRequest(r: StoredMovieRequest, voterHash: string): PublicMovieRequest {
  return {
    id: r.id,
    title: r.title,
    year: r.year,
    imdbOrDetails: r.imdbOrDetails,
    requesterName: r.requesterName,
    status: r.status,
    movieSlug: r.movieSlug,
    adminNote: r.adminNote,
    votes: r.votes,
    userVoted: r.voterHashes.includes(voterHash),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export function listMovieRequests(
  voterHash: string,
  statusFilter: 'all' | MovieRequestStatus = 'all'
): {
  requests: PublicMovieRequest[];
  counts: { all: number; pending: number; added: number; rejected: number };
} {
  const rt = getRuntime();
  const counts = { all: rt.requests.length, pending: 0, added: 0, rejected: 0 };
  for (const r of rt.requests) {
    if (r.status === 'pending') counts.pending += 1;
    else if (r.status === 'added') counts.added += 1;
    else if (r.status === 'rejected') counts.rejected += 1;
  }

  const filtered =
    statusFilter === 'all'
      ? rt.requests
      : rt.requests.filter((r) => r.status === statusFilter);

  const statusOrder: Record<MovieRequestStatus, number> = {
    pending: 0,
    added: 1,
    rejected: 2,
  };

  const sorted = [...filtered].sort((a, b) => {
    if (statusFilter === 'all' && statusOrder[a.status] !== statusOrder[b.status]) {
      return statusOrder[a.status] - statusOrder[b.status];
    }
    if (a.status === 'pending' && b.status === 'pending' && b.votes !== a.votes) {
      return b.votes - a.votes;
    }
    return b.updatedAt - a.updatedAt;
  });

  return {
    requests: sorted.map((r) => toPublicRequest(r, voterHash)),
    counts,
  };
}

export function createMovieRequest(input: {
  title: string;
  year?: string;
  imdbOrDetails?: string;
  requesterName?: string;
  voterHash: string;
}): { request: PublicMovieRequest; mergedExisting: boolean } {
  const title = sanitizeLine(input.title, 150);
  if (title.length < 2) {
    throw new Error('Introdu titlul filmului dorit (minim 2 caractere).');
  }

  const normalizedTitle = normalizeTitleKey(title);
  if (normalizedTitle.length < 2) {
    throw new Error('Titlul filmului nu este valid.');
  }

  const rawYear = sanitizeLine(input.year || '', 10);
  const year = /^\d{4}$/.test(rawYear) ? rawYear : '';
  const imdbOrDetails = sanitizeMultiline(input.imdbOrDetails || '', 400);
  const requesterName = sanitizeLine(input.requesterName || '', 50) || 'Vizitator';

  const rt = getRuntime();

  // Merge duplicate pending request by title (add upvote instead of creating spam duplicate)
  const existing = rt.requests.find(
    (r) => r.normalizedTitle === normalizedTitle && r.status === 'pending'
  );
  if (existing) {
    if (!existing.voterHashes.includes(input.voterHash)) {
      existing.voterHashes.push(input.voterHash);
      existing.votes += 1;
      existing.updatedAt = Date.now();
      persistRequests(rt);
    }
    return {
      request: toPublicRequest(existing, input.voterHash),
      mergedExisting: true,
    };
  }

  const now = Date.now();
  const created: StoredMovieRequest = {
    id: `req_${now.toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    title,
    normalizedTitle,
    year,
    imdbOrDetails,
    requesterName,
    status: 'pending',
    movieSlug: '',
    adminNote: '',
    votes: 1,
    voterHashes: [input.voterHash],
    createdAt: now,
    updatedAt: now,
  };

  rt.requests.unshift(created);
  if (rt.requests.length > MAX_REQUESTS_TOTAL) {
    rt.requests = rt.requests.slice(0, MAX_REQUESTS_TOTAL);
  }
  persistRequests(rt);

  return {
    request: toPublicRequest(created, input.voterHash),
    mergedExisting: false,
  };
}

export function toggleMovieRequestVote(
  requestId: string,
  voterHash: string
): PublicMovieRequest {
  const rt = getRuntime();
  const req = rt.requests.find((r) => r.id === requestId);
  if (!req) throw new Error('Cererea nu a fost găsită.');

  const idx = req.voterHashes.indexOf(voterHash);
  if (idx >= 0) {
    req.voterHashes.splice(idx, 1);
    req.votes = Math.max(0, req.votes - 1);
  } else {
    req.voterHashes.push(voterHash);
    req.votes += 1;
  }
  req.updatedAt = Date.now();
  persistRequests(rt);
  return toPublicRequest(req, voterHash);
}

export function updateAdminMovieRequest(input: {
  id: string;
  status: MovieRequestStatus;
  movieSlug?: string;
  adminNote?: string;
}): PublicMovieRequest {
  const rt = getRuntime();
  const req = rt.requests.find((r) => r.id === input.id);
  if (!req) throw new Error('Cererea nu a fost găsită.');

  if (input.status !== 'pending' && input.status !== 'added' && input.status !== 'rejected') {
    throw new Error('Status invalid.');
  }

  req.status = input.status;
  req.movieSlug = normalizeSlug(input.movieSlug || '');
  req.adminNote = sanitizeLine(input.adminNote || '', 300);
  req.updatedAt = Date.now();
  persistRequests(rt);
  return toPublicRequest(req, '');
}

export function deleteAdminMovieRequest(requestId: string): boolean {
  const rt = getRuntime();
  const before = rt.requests.length;
  rt.requests = rt.requests.filter((r) => r.id !== requestId);
  const removed = rt.requests.length !== before;
  if (removed) persistRequests(rt);
  return removed;
}
