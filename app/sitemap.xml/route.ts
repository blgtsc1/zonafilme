import { NextResponse } from 'next/server';
import { genreToSlug } from '@/lib/genreSlug';
import { isEroticMovie } from '@/lib/movieTypes';
import { listPublishedSeries } from '@/lib/seriesStore';
import { escapeXml, fetchPublicCatalogServer, SITE_URL } from '@/lib/serverCatalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const { movies, genres } = await fetchPublicCatalogServer();
  const series = listPublishedSeries();
  const today = new Date().toISOString().slice(0, 10);

  const entries: Array<{ loc: string; lastmod: string; changefreq: string; priority: string }> = [
    { loc: `${SITE_URL}/`, lastmod: today, changefreq: 'daily', priority: '1.0' },
    { loc: `${SITE_URL}/seriale`, lastmod: today, changefreq: 'daily', priority: '0.9' },
    { loc: `${SITE_URL}/premium`, lastmod: today, changefreq: 'weekly', priority: '0.85' },
    { loc: `${SITE_URL}/doneaza`, lastmod: today, changefreq: 'weekly', priority: '0.75' },
    { loc: `${SITE_URL}/adult-zone`, lastmod: today, changefreq: 'daily', priority: '0.85' },
    { loc: `${SITE_URL}/chat`, lastmod: today, changefreq: 'daily', priority: '0.8' },
    { loc: `${SITE_URL}/contact`, lastmod: today, changefreq: 'monthly', priority: '0.5' },
    { loc: `${SITE_URL}/dmca`, lastmod: today, changefreq: 'monthly', priority: '0.4' },
    { loc: `${SITE_URL}/confidentialitate`, lastmod: today, changefreq: 'monthly', priority: '0.4' },
    { loc: `${SITE_URL}/cere-film`, lastmod: today, changefreq: 'daily', priority: '0.8' },
    { loc: `${SITE_URL}/llms.txt`, lastmod: today, changefreq: 'daily', priority: '0.8' },
    { loc: `${SITE_URL}/rss.xml`, lastmod: today, changefreq: 'daily', priority: '0.7' },
  ];

  const seenGenreSlugs = new Set<string>();
  for (const g of genres) {
    if (isEroticMovie({ genres: [g.name] })) continue;
    const slug = genreToSlug(g.name);
    if (slug && !seenGenreSlugs.has(slug)) {
      seenGenreSlugs.add(slug);
      entries.push({
        loc: `${SITE_URL}/gen/${encodeURIComponent(slug)}`,
        lastmod: today,
        changefreq: 'daily',
        priority: '0.85',
      });
    }
  }

  for (const s of series.slice(0, 5000)) {
    const rawDate = s.updatedAt ? new Date(s.updatedAt).toISOString().slice(0, 10) : today;
    const lastmod = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : today;
    entries.push({
      loc: `${SITE_URL}/seriale/${encodeURIComponent(s.slug)}`,
      lastmod,
      changefreq: 'daily',
      priority: '0.85',
    });
  }

  for (const movie of movies.slice(0, 5000)) {
    const rawDate = movie.updatedAtIso ? movie.updatedAtIso.slice(0, 10) : today;
    const lastmod = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : today;
    entries.push({
      loc: `${SITE_URL}/film/${encodeURIComponent(movie.slug)}`,
      lastmod,
      changefreq: 'weekly',
      priority: '0.8',
    });
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(
      (e) =>
        `  <url>\n    <loc>${escapeXml(e.loc)}</loc>\n    <lastmod>${escapeXml(e.lastmod)}</lastmod>\n    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority}</priority>\n  </url>`
    ),
    '</urlset>',
  ].join('\n');

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=1800',
    },
  });
}
