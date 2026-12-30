import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from '@/lib/dataDir';
import {
  ALLOWED_PREMIUM_ICON_KEYS,
  DEFAULT_PREMIUM_CONFIG,
  type PremiumBenefitItem,
  type PremiumConfig,
  type PremiumIconKey,
} from '@/lib/premiumConfigTypes';

function getConfigPath(): string {
  return path.join(resolveDataDir(), 'premium-config.json');
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function clampNumber(raw: unknown, min: number, max: number, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.max(min, Math.min(max, num));
  return Math.round(clamped * 10) / 10;
}

function sanitizeText(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeBenefitId(raw: unknown, idx: number): string {
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    if (cleaned) return cleaned;
  }
  return `ben-${Date.now().toString(36)}-${idx}-${crypto.randomBytes(2).toString('hex')}`;
}

function sanitizeIcon(raw: unknown, fallback: PremiumIconKey = 'sparkles'): PremiumIconKey {
  if (typeof raw === 'string' && ALLOWED_PREMIUM_ICON_KEYS.has(raw)) {
    return raw as PremiumIconKey;
  }
  return fallback;
}

function sanitizeBenefits(raw: unknown): PremiumBenefitItem[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_PREMIUM_CONFIG.benefits.map((b) => ({ ...b }));
  }
  const out: PremiumBenefitItem[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length && out.length < 12; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<PremiumBenefitItem>;
    const title = sanitizeText(obj.title, 90, '');
    if (!title) continue;
    let id = sanitizeBenefitId(obj.id, i);
    if (seenIds.has(id)) {
      id = `${id}-${i}`;
    }
    seenIds.add(id);
    out.push({
      id,
      icon: sanitizeIcon(obj.icon, 'sparkles'),
      title,
      description: sanitizeText(obj.description, 240, ''),
      enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
    });
  }
  return out;
}

function normalizeConfig(parsed: Partial<PremiumConfig> | null | undefined): PremiumConfig {
  const src = parsed && typeof parsed === 'object' ? parsed : {};
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_PREMIUM_CONFIG.enabled,
    popupEnabled:
      typeof src.popupEnabled === 'boolean' ? src.popupEnabled : DEFAULT_PREMIUM_CONFIG.popupEnabled,
    badge: sanitizeText(src.badge, 60, DEFAULT_PREMIUM_CONFIG.badge) || DEFAULT_PREMIUM_CONFIG.badge,
    title: sanitizeText(src.title, 120, DEFAULT_PREMIUM_CONFIG.title) || DEFAULT_PREMIUM_CONFIG.title,
    subtitle: sanitizeText(src.subtitle, 320, DEFAULT_PREMIUM_CONFIG.subtitle),
    ctaText:
      sanitizeText(src.ctaText, 50, DEFAULT_PREMIUM_CONFIG.ctaText) || DEFAULT_PREMIUM_CONFIG.ctaText,
    secondaryText: sanitizeText(src.secondaryText, 50, DEFAULT_PREMIUM_CONFIG.secondaryText),
    footerNote: sanitizeText(src.footerNote, 140, DEFAULT_PREMIUM_CONFIG.footerNote),
    scrollTriggerPercent: clampInt(
      src.scrollTriggerPercent,
      10,
      80,
      DEFAULT_PREMIUM_CONFIG.scrollTriggerPercent
    ),
    cooldownHours: clampNumber(src.cooldownHours, 0, 720, DEFAULT_PREMIUM_CONFIG.cooldownHours),
    benefits: Array.isArray(src.benefits)
      ? sanitizeBenefits(src.benefits)
      : DEFAULT_PREMIUM_CONFIG.benefits.map((b) => ({ ...b })),
    updatedAt: typeof src.updatedAt === 'number' && Number.isFinite(src.updatedAt) ? src.updatedAt : 0,
  };
}

function writeJsonAtomic(filePath: string, payload: PremiumConfig): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

export function getPremiumConfig(): PremiumConfig {
  try {
    const filePath = getConfigPath();
    if (!fs.existsSync(filePath)) {
      return normalizeConfig(DEFAULT_PREMIUM_CONFIG);
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw) return normalizeConfig(DEFAULT_PREMIUM_CONFIG);
    const parsed = JSON.parse(raw) as Partial<PremiumConfig>;
    return normalizeConfig(parsed);
  } catch {
    return normalizeConfig(DEFAULT_PREMIUM_CONFIG);
  }
}

export function savePremiumConfig(input: Partial<PremiumConfig>): PremiumConfig {
  const current = getPremiumConfig();
  const next = normalizeConfig({
    ...current,
    ...input,
    benefits: input.benefits !== undefined ? input.benefits : current.benefits,
    updatedAt: Date.now(),
  });
  writeJsonAtomic(getConfigPath(), next);
  return next;
}

export function resetPremiumConfig(): PremiumConfig {
  const next: PremiumConfig = {
    ...DEFAULT_PREMIUM_CONFIG,
    benefits: DEFAULT_PREMIUM_CONFIG.benefits.map((b) => ({ ...b })),
    updatedAt: Date.now(),
  };
  writeJsonAtomic(getConfigPath(), next);
  return next;
}
