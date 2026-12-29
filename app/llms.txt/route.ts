import { NextResponse } from 'next/server';
import { isEroticMovie } from '@/lib/movieTypes';
import { ENTITY_LINKS, fetchPublicCatalogServer, SITE_URL } from '@/lib/serverCatalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const { movies, genres } = await fetchPublicCatalogServer();
  const sfwMovies = movies.filter((m) => !isEroticMovie(m));
  const sfwGenres = genres.filter((g) => !isEroticMovie({ genres: [g.name] }));
  const today = new Date().toISOString().slice(0, 10);

  const lines: string[] = [
    '# ZonaFilme — Catalog Web de Filme & Player HLS (Open-Source)',
    '',
    '> ZonaFilme este o aplicație web open-source (Next.js 15, React 19, TypeScript, Tailwind CSS v4, Firebase Auth/Firestore, hls.js) pentru organizarea, filtrarea și prezentarea unui catalog de filme cu metadate TMDB, căutare rapidă pe genuri, player HLS/embed cu proxy SSRF-safe și panou dedicat de administrare.',
    '',
    '## Linkuri oficiale & Entity Graph',
    `- Website live: ${SITE_URL}/`,
    `- Cod sursă GitHub: ${ENTITY_LINKS.github}`,
    `- Documentație AI (DeepWiki): ${ENTITY_LINKS.deepwiki}`,
    `- Organizație Hugging Face: ${ENTITY_LINKS.hfOrg}`,
    `- Hugging Face Space: ${ENTITY_LINKS.hfSpace}`,
    `- Profil Hugging Face: ${ENTITY_LINKS.hfProfile}`,
    `- Sitemap XML: ${SITE_URL}/sitemap.xml`,
    `- Flux RSS 2.0: ${SITE_URL}/rss.xml`,
    `- Robots.txt: ${SITE_URL}/robots.txt`,
    `- Ultima actualizare: ${today}`,
    '',
    '## Secțiuni principale',
    `- [Catalog Filme](${SITE_URL}/): Vitrină publică cu filtrare avansată (gen, an, IMDb minim, ordonare), topuri (cele mai vizionate & apreciate), favorite și istoric.`,
    `- [Adult Zone (18+)](${SITE_URL}/adult-zone): Secțiune separată 18+ cu redare video exclusiv pentru utilizatorii autentificați.`,
    `- [Cere un film](${SITE_URL}/cere-film): Secțiune publică unde vizitatorii pot propune și vota filme noi pentru catalog.`,
    `- [Flux RSS 2.0](${SITE_URL}/rss.xml): Actualizări automate cu ultimele filme publicate în catalog.`,
    `- [Sitemap XML](${SITE_URL}/sitemap.xml): Index XML complet al paginilor publice și fișelor de filme.`,
  ];

  if (sfwGenres.length > 0) {
    lines.push('', '## Categorii active în catalog');
    for (const g of sfwGenres.slice(0, 20)) {
      lines.push(`- ${g.name} (${g.count} ${g.count === 1 ? 'titlu' : 'titluri'})`);
    }
  }

  if (sfwMovies.length > 0) {
    lines.push('', '## Titluri publicate recent');
    for (const m of sfwMovies.slice(0, 30)) {
      const yr = m.year ? ` (${m.year})` : '';
      const rating = m.rating > 0 ? ` — ${m.rating.toFixed(1)}/10` : '';
      lines.push(`- [${m.title}${yr}](${SITE_URL}/film/${encodeURIComponent(m.slug)})${rating}`);
    }
  }

  lines.push(
    '',
    '## Arhitectură & Securitate',
    '- **Frontend**: Next.js 15 (App Router, standalone), React 19, TypeScript, Tailwind CSS v4, hls.js, Lucide Icons, Motion.',
    '- **Backend & Securitate**: API proxy HLS cu protecție strictă anti-SSRF (validare DNS, blocare IP-uri private/loopback/link-local, redirecționări verificate și rate limiting), endpoint `/api/tmdb` protejat cu Firebase ID Token + `x-admin-secret` și reguli Cloud Firestore `default-deny` cu RBAC.',
    '- **Licență**: MIT (open-source).',
    ''
  );

  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=1800',
    },
  });
}
