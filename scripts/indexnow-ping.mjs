import fs from 'node:fs';
import path from 'node:path';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(process.cwd(), '.env.local'));
loadEnvFile(path.join(process.cwd(), '.env'));

const SITE_URL = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://zonafilme.com')
  .trim()
  .replace(/\/+$/, '');
const HOST = (process.env.INDEXNOW_HOST || new URL(SITE_URL).hostname).trim();
const KEY = (process.env.INDEXNOW_KEY || '').trim();

if (!KEY) {
  console.error('INDEXNOW_KEY lipsește din mediul de execuție (.env / .env.local).');
  process.exit(1);
}

async function run() {
  const sitemapUrl = `${SITE_URL}/sitemap.xml`;
  const urlSet = new Set([`${SITE_URL}/`, `${SITE_URL}/llms.txt`, `${SITE_URL}/rss.xml`]);

  try {
    const res = await fetch(sitemapUrl, {
      headers: { Accept: 'application/xml,text/xml' },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) {
      const xml = await res.text();
      const matches = xml.matchAll(/<loc>([^<]+)<\/loc>/gi);
      for (const m of matches) {
        const loc = (m[1] || '').trim();
        if (loc.startsWith('http://') || loc.startsWith('https://')) {
          urlSet.add(loc);
        }
      }
    }
  } catch (err) {
    console.warn('Nu s-a putut citi sitemap.xml live, trimit URL-urile principale:', err?.message || err);
  }

  const urlList = Array.from(urlSet).slice(0, 10_000);
  const keyLocation = `${SITE_URL}/${KEY}.txt`;

  const pingRes = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      host: HOST,
      key: KEY,
      keyLocation,
      urlList,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const body = await pingRes.text().catch(() => '');
  console.log(`IndexNow status=${pingRes.status} urls=${urlList.length} keyLocation=${keyLocation}`);
  if (body) console.log(body.slice(0, 300));
  if (!pingRes.ok && pingRes.status !== 202) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('IndexNow ping failed:', err);
  process.exit(1);
});
