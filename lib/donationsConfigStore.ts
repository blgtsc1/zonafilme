import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from '@/lib/dataDir';
import {
  ALLOWED_DONATION_METHOD_TYPES,
  DEFAULT_DONATIONS_CONFIG,
  type DonationMethodItem,
  type DonationMethodType,
  type DonationsConfig,
  type DonationSubmissionItem,
  type DonationSubmissionStatus,
} from '@/lib/donationsConfigTypes';

const MAX_METHODS = 12;
const MAX_SUBMISSIONS = 300;

function getConfigPath(): string {
  return path.join(resolveDataDir(), 'donations-config.json');
}

function getSubmissionsPath(): string {
  return path.join(resolveDataDir(), 'donations-submissions.json');
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function sanitizeText(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  return raw.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeSingleLine(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeSafeUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 500);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function sanitizeMethodId(raw: unknown, idx: number): string {
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    if (cleaned) return cleaned;
  }
  return `method-${Date.now().toString(36)}-${idx}-${crypto.randomBytes(2).toString('hex')}`;
}

function sanitizeMethodType(raw: unknown, fallback: DonationMethodType = 'custom'): DonationMethodType {
  if (typeof raw === 'string' && ALLOWED_DONATION_METHOD_TYPES.has(raw)) {
    return raw as DonationMethodType;
  }
  return fallback;
}

function sanitizeMethods(raw: unknown): DonationMethodItem[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_DONATIONS_CONFIG.methods.map((m) => ({ ...m }));
  }
  const out: DonationMethodItem[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length && out.length < MAX_METHODS; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<DonationMethodItem>;
    const name = sanitizeSingleLine(obj.name, 60, '');
    if (!name) continue;
    let id = sanitizeMethodId(obj.id, i);
    if (seenIds.has(id)) id = `${id}-${i}`;
    seenIds.add(id);

    const type = sanitizeMethodType(obj.type, 'custom');
    out.push({
      id,
      type,
      name,
      badge: sanitizeSingleLine(obj.badge, 40, ''),
      description: sanitizeText(obj.description, 260, ''),
      actionUrl: sanitizeSafeUrl(obj.actionUrl),
      actionLabel: sanitizeSingleLine(obj.actionLabel, 48, `Donează prin ${name}`),
      accountDetails: sanitizeText(obj.accountDetails, 240, ''),
      instructions: sanitizeText(obj.instructions, 320, ''),
      acceptsPinSubmission:
        typeof obj.acceptsPinSubmission === 'boolean'
          ? obj.acceptsPinSubmission
          : type === 'paysafecard',
      highlighted: typeof obj.highlighted === 'boolean' ? obj.highlighted : false,
      enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
    });
  }
  return out;
}

function sanitizeSuggestedAmounts(raw: unknown): number[] {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_DONATIONS_CONFIG.suggestedAmounts];
  }
  const seen = new Set<number>();
  const out: number[] = [];
  for (const val of raw) {
    const num = Math.round(Number(val));
    if (!Number.isFinite(num) || num <= 0 || num > 50_000) continue;
    if (seen.has(num)) continue;
    seen.add(num);
    out.push(num);
    if (out.length >= 6) break;
  }
  return out.length > 0 ? out : [...DEFAULT_DONATIONS_CONFIG.suggestedAmounts];
}

function sanitizeSteps(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_DONATIONS_CONFIG.steps];
  }
  const out: string[] = [];
  for (const item of raw) {
    const cleaned = sanitizeSingleLine(item, 280, '');
    if (!cleaned) continue;
    out.push(cleaned);
    if (out.length >= 6) break;
  }
  return out;
}

function normalizeConfig(parsed: Partial<DonationsConfig> | null | undefined): DonationsConfig {
  const src = parsed && typeof parsed === 'object' ? parsed : {};
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_DONATIONS_CONFIG.enabled,
    floatingEnabled:
      typeof src.floatingEnabled === 'boolean'
        ? src.floatingEnabled
        : DEFAULT_DONATIONS_CONFIG.floatingEnabled,
    floatingLabel:
      sanitizeSingleLine(src.floatingLabel, 28, DEFAULT_DONATIONS_CONFIG.floatingLabel) ||
      DEFAULT_DONATIONS_CONFIG.floatingLabel,
    floatingHint: sanitizeSingleLine(src.floatingHint, 100, DEFAULT_DONATIONS_CONFIG.floatingHint),
    navbarButtonEnabled:
      typeof src.navbarButtonEnabled === 'boolean'
        ? src.navbarButtonEnabled
        : DEFAULT_DONATIONS_CONFIG.navbarButtonEnabled,
    badge:
      sanitizeSingleLine(src.badge, 50, DEFAULT_DONATIONS_CONFIG.badge) ||
      DEFAULT_DONATIONS_CONFIG.badge,
    title:
      sanitizeSingleLine(src.title, 120, DEFAULT_DONATIONS_CONFIG.title) ||
      DEFAULT_DONATIONS_CONFIG.title,
    subtitle: sanitizeText(src.subtitle, 360, DEFAULT_DONATIONS_CONFIG.subtitle),
    perkNote: sanitizeText(src.perkNote, 240, DEFAULT_DONATIONS_CONFIG.perkNote),
    goalEnabled:
      typeof src.goalEnabled === 'boolean' ? src.goalEnabled : DEFAULT_DONATIONS_CONFIG.goalEnabled,
    goalLabel:
      sanitizeSingleLine(src.goalLabel, 120, DEFAULT_DONATIONS_CONFIG.goalLabel) ||
      DEFAULT_DONATIONS_CONFIG.goalLabel,
    goalTargetRon: clampInt(src.goalTargetRon, 10, 100_000, DEFAULT_DONATIONS_CONFIG.goalTargetRon),
    goalCurrentRon: clampInt(
      src.goalCurrentRon,
      0,
      100_000,
      DEFAULT_DONATIONS_CONFIG.goalCurrentRon
    ),
    suggestedAmounts: sanitizeSuggestedAmounts(src.suggestedAmounts),
    steps: Array.isArray(src.steps) ? sanitizeSteps(src.steps) : [...DEFAULT_DONATIONS_CONFIG.steps],
    footerMessage: sanitizeText(src.footerMessage, 280, DEFAULT_DONATIONS_CONFIG.footerMessage),
    confirmationFormEnabled:
      typeof src.confirmationFormEnabled === 'boolean'
        ? src.confirmationFormEnabled
        : DEFAULT_DONATIONS_CONFIG.confirmationFormEnabled,
    methods: Array.isArray(src.methods)
      ? sanitizeMethods(src.methods)
      : DEFAULT_DONATIONS_CONFIG.methods.map((m) => ({ ...m })),
    updatedAt:
      typeof src.updatedAt === 'number' && Number.isFinite(src.updatedAt) ? src.updatedAt : 0,
  };
}

export function getDonationsConfig(): DonationsConfig {
  try {
    const filePath = getConfigPath();
    if (!fs.existsSync(filePath)) {
      return normalizeConfig(DEFAULT_DONATIONS_CONFIG);
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw) return normalizeConfig(DEFAULT_DONATIONS_CONFIG);
    const parsed = JSON.parse(raw) as Partial<DonationsConfig>;
    return normalizeConfig(parsed);
  } catch {
    return normalizeConfig(DEFAULT_DONATIONS_CONFIG);
  }
}

export function saveDonationsConfig(input: Partial<DonationsConfig>): DonationsConfig {
  const current = getDonationsConfig();
  const next = normalizeConfig({
    ...current,
    ...input,
    methods: input.methods !== undefined ? input.methods : current.methods,
    suggestedAmounts:
      input.suggestedAmounts !== undefined ? input.suggestedAmounts : current.suggestedAmounts,
    steps: input.steps !== undefined ? input.steps : current.steps,
    updatedAt: Date.now(),
  });
  writeJsonAtomic(getConfigPath(), next);
  return next;
}

export function resetDonationsConfig(): DonationsConfig {
  const next: DonationsConfig = {
    ...DEFAULT_DONATIONS_CONFIG,
    suggestedAmounts: [...DEFAULT_DONATIONS_CONFIG.suggestedAmounts],
    steps: [...DEFAULT_DONATIONS_CONFIG.steps],
    methods: DEFAULT_DONATIONS_CONFIG.methods.map((m) => ({ ...m })),
    updatedAt: Date.now(),
  };
  writeJsonAtomic(getConfigPath(), next);
  return next;
}

const VALID_SUBMISSION_STATUSES = new Set<DonationSubmissionStatus>([
  'noua',
  'verificata',
  'respinsa',
]);

function readSubmissionsRaw(): DonationSubmissionItem[] {
  try {
    const filePath = getSubmissionsPath();
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: DonationSubmissionItem[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<DonationSubmissionItem>;
      if (typeof obj.id !== 'string' || !obj.id) continue;
      const status: DonationSubmissionStatus =
        typeof obj.status === 'string' && VALID_SUBMISSION_STATUSES.has(obj.status as DonationSubmissionStatus)
          ? (obj.status as DonationSubmissionStatus)
          : 'noua';
      out.push({
        id: obj.id,
        methodId: sanitizeSingleLine(obj.methodId, 60, ''),
        methodName: sanitizeSingleLine(obj.methodName, 60, 'Donație'),
        donorName: sanitizeSingleLine(obj.donorName, 80, ''),
        donorEmail: sanitizeSingleLine(obj.donorEmail, 120, ''),
        amount: sanitizeSingleLine(obj.amount, 40, ''),
        codeOrNote: sanitizeText(obj.codeOrNote, 600, ''),
        status,
        createdAt: typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : 0,
      });
    }
    out.sort((a, b) => b.createdAt - a.createdAt);
    return out;
  } catch {
    return [];
  }
}

export function listDonationSubmissions(): DonationSubmissionItem[] {
  return readSubmissionsRaw();
}

export function addDonationSubmission(input: {
  methodId?: string;
  methodName: string;
  donorName?: string;
  donorEmail?: string;
  amount?: string;
  codeOrNote: string;
}): DonationSubmissionItem {
  const methodName = sanitizeSingleLine(input.methodName, 60, '');
  const codeOrNote = sanitizeText(input.codeOrNote, 600, '');
  if (!methodName) {
    throw new Error('Selectează metoda de plată.');
  }
  if (codeOrNote.length < 3 || codeOrNote.length > 600) {
    throw new Error('Introdu codul Paysafecard sau detaliile donației (3–600 caractere).');
  }

  const entry: DonationSubmissionItem = {
    id: `don-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
    methodId: sanitizeSingleLine(input.methodId, 60, ''),
    methodName,
    donorName: sanitizeSingleLine(input.donorName, 80, ''),
    donorEmail: sanitizeSingleLine(input.donorEmail, 120, ''),
    amount: sanitizeSingleLine(input.amount, 40, ''),
    codeOrNote,
    status: 'noua',
    createdAt: Date.now(),
  };

  const current = readSubmissionsRaw();
  const next = [entry, ...current].slice(0, MAX_SUBMISSIONS);
  writeJsonAtomic(getSubmissionsPath(), next);
  return entry;
}

export function updateDonationSubmissionStatus(
  id: string,
  status: DonationSubmissionStatus
): DonationSubmissionItem | null {
  if (!VALID_SUBMISSION_STATUSES.has(status)) return null;
  const current = readSubmissionsRaw();
  const idx = current.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  const updated: DonationSubmissionItem = { ...current[idx], status };
  current[idx] = updated;
  writeJsonAtomic(getSubmissionsPath(), current);
  return updated;
}

export function deleteDonationSubmission(id: string): boolean {
  const current = readSubmissionsRaw();
  const next = current.filter((s) => s.id !== id);
  if (next.length === current.length) return false;
  writeJsonAtomic(getSubmissionsPath(), next);
  return true;
}
