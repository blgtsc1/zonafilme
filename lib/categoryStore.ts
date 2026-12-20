import fs from 'node:fs';
import path from 'node:path';
import { MOVIE_GENRES } from './movieTypes';

interface CategoryStoreFile {
  version: 1;
  custom: string[];
  updatedAt: number;
}

interface CategoryRuntime {
  filePath: string;
  custom: string[];
}

const MAX_CUSTOM_CATEGORIES = 60;

const globalForCategories = globalThis as typeof globalThis & {
  __zonafilmeCategories?: CategoryRuntime;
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

function normalizeKey(str: string): string {
  return str
    .replace(/[ăâĂÂ]/g, 'a')
    .replace(/[îÎ]/g, 'i')
    .replace(/[șşȘŞ]/g, 's')
    .replace(/[țţȚŢ]/g, 't')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function saveToDisk(filePath: string, custom: string[]): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  const payload: CategoryStoreFile = {
    version: 1,
    custom,
    updatedAt: Date.now(),
  };
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

function getRuntime(): CategoryRuntime {
  if (globalForCategories.__zonafilmeCategories) {
    return globalForCategories.__zonafilmeCategories;
  }

  const filePath = path.join(resolveDataDir(), 'categories.json');
  let custom: string[] = [];

  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<CategoryStoreFile>;
      if (Array.isArray(parsed?.custom)) {
        custom = parsed.custom
          .map((item) => String(item || '').trim().slice(0, 40))
          .filter((item) => item.length >= 2)
          .slice(0, MAX_CUSTOM_CATEGORIES);
      }
    }
  } catch {
    custom = [];
  }

  const rt: CategoryRuntime = { filePath, custom };
  globalForCategories.__zonafilmeCategories = rt;
  return rt;
}

export function listCustomCategories(): string[] {
  return [...getRuntime().custom];
}

export function listAllCategories(): {
  builtin: string[];
  custom: string[];
  all: string[];
} {
  const builtin = [...MOVIE_GENRES];
  const custom = listCustomCategories();
  const seen = new Set(builtin.map(normalizeKey));
  const merged = [...builtin];
  for (const c of custom) {
    const key = normalizeKey(c);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(c);
    }
  }
  return { builtin, custom, all: merged };
}

export function addCustomCategory(rawName: string): {
  name: string;
  alreadyExisted: boolean;
  custom: string[];
} {
  const clean = (rawName || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);

  if (clean.length < 2) {
    throw new Error('Numele categoriei trebuie să aibă cel puțin 2 caractere.');
  }

  const norm = normalizeKey(clean);
  if (!norm || norm === 'toate') {
    throw new Error('Numele categoriei nu este valid.');
  }

  const rt = getRuntime();

  // If it matches a built-in genre, return its canonical name
  const builtinMatch = MOVIE_GENRES.find((g) => normalizeKey(g) === norm);
  if (builtinMatch) {
    return { name: builtinMatch, alreadyExisted: true, custom: [...rt.custom] };
  }

  // If it already exists in custom categories, return it
  const existingCustom = rt.custom.find((c) => normalizeKey(c) === norm);
  if (existingCustom) {
    return { name: existingCustom, alreadyExisted: true, custom: [...rt.custom] };
  }

  if (rt.custom.length >= MAX_CUSTOM_CATEGORIES) {
    throw new Error(`Poți avea cel mult ${MAX_CUSTOM_CATEGORIES} categorii personalizate.`);
  }

  rt.custom = [...rt.custom, clean];
  saveToDisk(rt.filePath, rt.custom);
  return { name: clean, alreadyExisted: false, custom: [...rt.custom] };
}

export function deleteCustomCategory(rawName: string): {
  removed: boolean;
  custom: string[];
} {
  const norm = normalizeKey(rawName || '');
  const rt = getRuntime();
  const before = rt.custom.length;
  rt.custom = rt.custom.filter((c) => normalizeKey(c) !== norm);
  const removed = rt.custom.length !== before;
  if (removed) {
    saveToDisk(rt.filePath, rt.custom);
  }
  return { removed, custom: [...rt.custom] };
}
