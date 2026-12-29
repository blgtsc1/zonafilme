import { NextResponse } from 'next/server';
import { isEroticMovie } from '@/lib/movieTypes';
import { escapeXml, fetchPublicCatalogServer, SITE_URL } from '@/lib/serverCatalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const { movies } = await fetchPublicCatalogServer();
  const sfwMovies = movies.filter((m) => !isEroticMovie(m));
  const nowRfc = new Date().toUTCString();

  const items = [
    {
      title: 'ZonaFilme — Catalog Filme Online & Categorii',
      link: `${SITE_URL}/`,
      guid: `${SITE_URL}/#home`,
      description:
        'Aplicație web open-source (Next.js 15 + Firebase + TMDB + HLS) pentru organizarea și descoperirea filmelor pe genuri.',
      pubDate: nowRfc,
    },
    ...sfwMovies.slice(0, 25).map((m) => {
      const url = `${SITE_URL}/film/${encodeURIComponent(m.slug)}`;
      const pubDate = m.updatedAtIso ? new Date(m.updatedAtIso).toUTCString() : nowRfc;
      const metaParts = [
        m.year ? String(m.year) : '',
        m.genres.slice(0, 3).join(', '),
        m.rating > 0 ? `Rating ${m.rating.toFixed(1)}/10` : '',
      ].filter(Boolean);
      return {
        title: `${m.title}${m.year ? ` (${m.year})` : ''}`,
        link: url,
        guid: url,
        description: (
          m.description ||
          `Fișă film ${m.title}${metaParts.length ? ` — ${metaParts.join(' · ')}` : ''} pe ZonaFilme.`
        ).slice(0, 400),
        pubDate,
      };
    }),
  ];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>ZonaFilme — Catalog Filme Online</title>',
    `    <link>${escapeXml(SITE_URL)}/</link>`,
    `    <atom:link href="${escapeXml(SITE_URL)}/rss.xml" rel="self" type="application/rss+xml" />`,
    '    <description>Ultimele filme publicate și actualizările catalogului ZonaFilme.</description>',
    '    <language>ro-ro</language>',
    `    <lastBuildDate>${nowRfc}</lastBuildDate>`,
    ...items.map(
      (it) =>
        `    <item>\n      <title>${escapeXml(it.title)}</title>\n      <link>${escapeXml(it.link)}</link>\n      <guid isPermaLink="false">${escapeXml(it.guid)}</guid>\n      <description>${escapeXml(it.description)}</description>\n      <pubDate>${escapeXml(it.pubDate)}</pubDate>\n    </item>`
    ),
    '  </channel>',
    '</rss>',
  ].join('\n');

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=1800',
    },
  });
}
