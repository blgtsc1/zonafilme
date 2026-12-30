import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from '@/lib/dataDir';

export type ServerSiteTheme = 'netflix' | 'streamit' | 'dark' | 'light';

export interface SiteConfig {
  defaultTheme: ServerSiteTheme;
  autoPushOnNewMovie: boolean;
  updatedAt: number;
}

const DEFAULT_CONFIG: SiteConfig = {
  defaultTheme: 'netflix',
  autoPushOnNewMovie: true,
  updatedAt: 0,
};

function getConfigPath(): string {
  return path.join(resolveDataDir(), 'site-config.json');
}

function normalizeTheme(val: unknown): ServerSiteTheme {
  if (val === 'streamit' || val === 'dark' || val === 'light' || val === 'netflix') return val;
  return 'netflix';
}

function writeJsonAtomic(filePath: string, payload: SiteConfig): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

export function getSiteConfig(): SiteConfig {
  try {
    const filePath = getConfigPath();
    if (!fs.existsSync(filePath)) {
      return { ...DEFAULT_CONFIG };
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SiteConfig>;
    return {
      defaultTheme: normalizeTheme(parsed.defaultTheme),
      autoPushOnNewMovie:
        typeof parsed.autoPushOnNewMovie === 'boolean'
          ? parsed.autoPushOnNewMovie
          : DEFAULT_CONFIG.autoPushOnNewMovie,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function updateSiteConfig(patch: {
  defaultTheme?: ServerSiteTheme;
  autoPushOnNewMovie?: boolean;
}): SiteConfig {
  const current = getSiteConfig();
  const next: SiteConfig = {
    defaultTheme:
      patch.defaultTheme !== undefined ? normalizeTheme(patch.defaultTheme) : current.defaultTheme,
    autoPushOnNewMovie:
      typeof patch.autoPushOnNewMovie === 'boolean'
        ? patch.autoPushOnNewMovie
        : current.autoPushOnNewMovie,
    updatedAt: Date.now(),
  };
  writeJsonAtomic(getConfigPath(), next);
  return next;
}
