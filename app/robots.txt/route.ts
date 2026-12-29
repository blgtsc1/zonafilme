import { NextResponse } from 'next/server';
import { SITE_URL } from '@/lib/serverCatalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const AI_AND_SEARCH_BOTS = [
  'Googlebot',
  'Google-Extended',
  'Bingbot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'GPTBot',
  'PerplexityBot',
  'ClaudeBot',
  'Applebot-Extended',
];

export async function GET() {
  const lines: string[] = [
    '# ZonaFilme — Robots & AI Crawlers Policy',
    `# Live Site: ${SITE_URL}`,
    `# LLMs Index: ${SITE_URL}/llms.txt`,
    `# RSS Feed: ${SITE_URL}/rss.xml`,
    '',
    'User-agent: *',
    'Allow: /',
    'Allow: /_next/static/',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
  ];

  for (const bot of AI_AND_SEARCH_BOTS) {
    lines.push(
      `User-agent: ${bot}`,
      'Allow: /',
      'Allow: /_next/static/',
      'Disallow: /admin',
      'Disallow: /api/',
      ''
    );
  }

  lines.push(`Sitemap: ${SITE_URL}/sitemap.xml`, '');

  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
