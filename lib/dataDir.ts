import fs from 'node:fs';
import path from 'node:path';

export function resolveDataDir(): string {
  const envDir = (process.env.ANALYTICS_DATA_DIR || '').trim();
  const dir = envDir
    ? path.resolve(envDir)
    : /[\\/]\.next[\\/]standalone$/i.test(process.cwd())
      ? path.resolve(process.cwd(), '..', '..', 'data')
      : path.join(process.cwd(), 'data');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  return dir;
}
