import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface ChatMessageRecord {
  id: string;
  author: string;
  text: string;
  isGuest: boolean;
  isAdmin: boolean;
  userUid?: string;
  avatarColor: string;
  ipHash: string;
  createdAt: number;
  editedAt?: number;
}

export interface PublicChatMessage {
  id: string;
  author: string;
  text: string;
  isGuest: boolean;
  isAdmin: boolean;
  avatarColor: string;
  createdAt: number;
  editedAt?: number;
}

interface ChatFile {
  version: 1;
  messages: ChatMessageRecord[];
  mutedHashes: string[];
}

interface Runtime {
  file: string;
  data: ChatFile;
}

const MAX_MESSAGES = 300;
const AVATAR_PALETTE = [
  'bg-amber-500/20 text-amber-400 border-amber-500/35',
  'bg-sky-500/20 text-sky-400 border-sky-500/35',
  'bg-emerald-500/20 text-emerald-400 border-emerald-500/35',
  'bg-violet-500/20 text-violet-400 border-violet-500/35',
  'bg-rose-500/20 text-rose-400 border-rose-500/35',
  'bg-cyan-500/20 text-cyan-400 border-cyan-500/35',
];

const g = globalThis as typeof globalThis & { __zfChatStore?: Runtime };

function getRuntime(): Runtime {
  if (g.__zfChatStore) return g.__zfChatStore;
  const dir = path.join(process.cwd(), 'data');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, 'chat.json');
  let data: ChatFile = { version: 1, messages: [], mutedHashes: [] };
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ChatFile>;
      if (parsed && Array.isArray(parsed.messages)) {
        data = {
          version: 1,
          messages: parsed.messages.slice(-MAX_MESSAGES),
          mutedHashes: Array.isArray(parsed.mutedHashes) ? parsed.mutedHashes : [],
        };
      }
    }
  } catch {
    data = { version: 1, messages: [], mutedHashes: [] };
  }
  const rt: Runtime = { file, data };
  g.__zfChatStore = rt;
  return rt;
}

function flush(rt: Runtime): void {
  const tmp = `${rt.file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(rt.data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, rt.file);
}

export function hashChatIp(ip: string): string {
  const salt = (process.env.ADMIN_API_SECRET || 'zf-chat-v1').slice(0, 16);
  return crypto
    .createHash('sha256')
    .update(`${salt}|${(ip || 'unknown').trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 12);
}

function pickAvatarColor(seed: string): string {
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum += seed.charCodeAt(i);
  return AVATAR_PALETTE[sum % AVATAR_PALETTE.length];
}

export function listPublicChatMessages(limit = 100): PublicChatMessage[] {
  const rt = getRuntime();
  return rt.data.messages.slice(-limit).map((m) => ({
    id: m.id,
    author: m.author,
    text: m.text,
    isGuest: m.isGuest,
    isAdmin: m.isAdmin,
    avatarColor: m.avatarColor,
    createdAt: m.createdAt,
    ...(m.editedAt ? { editedAt: m.editedAt } : {}),
  }));
}

export function listAdminChatState(): { messages: ChatMessageRecord[]; mutedHashes: string[] } {
  const rt = getRuntime();
  return {
    messages: [...rt.data.messages].reverse(),
    mutedHashes: [...rt.data.mutedHashes],
  };
}

export function addChatMessage(params: {
  author: string;
  text: string;
  ip: string;
  isGuest: boolean;
  isAdmin: boolean;
  userUid?: string;
}): PublicChatMessage {
  const rt = getRuntime();
  const ipHash = hashChatIp(params.ip);
  if (!params.isAdmin && rt.data.mutedHashes.includes(ipHash)) {
    throw new Error('Ai fost restricționat temporar din chat de administrator.');
  }

  const author = String(params.author || '').trim().replace(/\s+/g, ' ').slice(0, 32) || 'Vizitator';
  const text = String(params.text || '').trim().slice(0, 500);
  if (!text) {
    throw new Error('Mesajul nu poate fi gol.');
  }

  const record: ChatMessageRecord = {
    id: `msg_${crypto.randomBytes(6).toString('hex')}`,
    author,
    text,
    isGuest: params.isGuest,
    isAdmin: params.isAdmin,
    ...(params.userUid ? { userUid: params.userUid } : {}),
    avatarColor: params.isAdmin
      ? 'bg-rose-500/20 text-rose-400 border-rose-500/40'
      : pickAvatarColor(params.userUid || author),
    ipHash,
    createdAt: Date.now(),
  };

  rt.data.messages.push(record);
  if (rt.data.messages.length > MAX_MESSAGES) {
    rt.data.messages = rt.data.messages.slice(-MAX_MESSAGES);
  }
  flush(rt);

  return {
    id: record.id,
    author: record.author,
    text: record.text,
    isGuest: record.isGuest,
    isAdmin: record.isAdmin,
    avatarColor: record.avatarColor,
    createdAt: record.createdAt,
  };
}

export function editChatMessage(id: string, nextText: string): ChatMessageRecord | null {
  const rt = getRuntime();
  const cleanText = String(nextText || '').trim().slice(0, 500);
  if (!cleanText) throw new Error('Textul mesajului nu poate fi gol.');
  const target = rt.data.messages.find((m) => m.id === id);
  if (!target) return null;
  target.text = cleanText;
  target.editedAt = Date.now();
  flush(rt);
  return { ...target };
}

export function deleteChatMessage(id: string): boolean {
  const rt = getRuntime();
  const before = rt.data.messages.length;
  rt.data.messages = rt.data.messages.filter((m) => m.id !== id);
  if (rt.data.messages.length === before) return false;
  flush(rt);
  return true;
}

export function clearAllChatMessages(): void {
  const rt = getRuntime();
  rt.data.messages = [];
  flush(rt);
}

export function setIpMuted(ipHash: string, mute: boolean): string[] {
  const rt = getRuntime();
  const clean = String(ipHash || '').trim();
  if (!clean) return [...rt.data.mutedHashes];
  if (mute) {
    if (!rt.data.mutedHashes.includes(clean)) {
      rt.data.mutedHashes.push(clean);
    }
  } else {
    rt.data.mutedHashes = rt.data.mutedHashes.filter((h) => h !== clean);
  }
  flush(rt);
  return [...rt.data.mutedHashes];
}
