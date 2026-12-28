export function normalizeRoText(value: string): string {
  return String(value || '')
    .replace(/[ăâĂÂ]/g, 'a')
    .replace(/[îÎ]/g, 'i')
    .replace(/[șşȘŞ]/g, 's')
    .replace(/[țţȚŢ]/g, 't')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function genreToSlug(genre: string): string {
  return normalizeRoText(genre)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function slugToGenre(slug: string, availableGenres: string[]): string | null {
  const target = genreToSlug(decodeURIComponent(slug || ''));
  if (!target) return null;
  for (const g of availableGenres) {
    if (genreToSlug(g) === target) return g;
  }
  return null;
}

export function extractCanonicalGenres(
  rawGenres: string[],
  allowedMatchers: Array<{ genre: string; norm: string }>
): string[] {
  const matched = new Set<string>();
  for (const raw of rawGenres) {
    const norm = normalizeRoText(raw);
    if (!norm) continue;
    for (const item of allowedMatchers) {
      if (norm === item.norm || norm.split(/[\s,/|·•-]+/).includes(item.norm)) {
        matched.add(item.genre);
      }
    }
  }
  return Array.from(matched);
}

/**
 * Smart search relevance score for Romanian movie catalog:
 * - Strongly prioritizes title matches (exact, prefix, whole word, boundary substring)
 * - Never matches substrings inside genres (so "die" does NOT match "Comedie")
 */
export function scoreMovieSearchMatch(
  movie: { title: string; slug?: string; cast?: string; genres?: string[]; year?: number },
  rawQuery: string
): number {
  const q = normalizeRoText(rawQuery);
  if (!q) return 1;

  const title = normalizeRoText(movie.title);
  const titleWords = title.split(/[^a-z0-9]+/).filter(Boolean);
  const queryTokens = q.split(/\s+/).filter(Boolean);

  if (title === q) return 200;
  if (title.startsWith(q)) return 140;

  if (
    queryTokens.length > 0 &&
    queryTokens.every((tok) => titleWords.some((w) => w === tok || w.startsWith(tok)))
  ) {
    return 110;
  }

  if (titleWords.some((w) => w === q)) return 95;

  if (title.includes(q)) {
    const escaped = q.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
    const boundaryRe = new RegExp(`(^|[^a-z0-9])${escaped}`);
    return boundaryRe.test(title) ? 80 : 45;
  }

  if (movie.year && /^\d{3,4}$/.test(q) && String(movie.year).startsWith(q)) {
    return 55;
  }

  const genres = movie.genres || [];
  for (const g of genres) {
    const gn = normalizeRoText(g);
    if (gn === q) return 40;
    if (q.length >= 3 && gn.startsWith(q)) return 30;
  }

  if (movie.cast) {
    const castNorm = normalizeRoText(movie.cast);
    const castWords = castNorm.split(/[^a-z0-9]+/).filter(Boolean);
    if (
      queryTokens.length > 0 &&
      queryTokens.every((tok) => castWords.some((w) => w.startsWith(tok)))
    ) {
      return 35;
    }
  }

  return 0;
}


const LOWER_RO_WORDS = new Set([
  'a', 'al', 'ale', 'ai', 'cu', 'de', 'din', 'in', 'în', 'la', 'pe', 'si', 'și', 'un', 'o', 'the', 'of', 'to', 'and',
]);

export function formatDisplayTitle(rawTitle: string, year?: number): string {
  let clean = String(rawTitle || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  // Remove duplicate trailing year (e.g., "(2026)", "[2026]", "- 2026", or bare " 2026")
  if (year && year >= 1900 && year <= 2100) {
    const y = String(year);
    const reParen = new RegExp(`\\s*[\\(\\[]${y}[\\)\\]]\\s*$`);
    const reDash = new RegExp(`\\s*[-–—]\\s*${y}\\s*$`);
    const reSpace = new RegExp(`\\s+${y}\\s*$`);
    clean = clean.replace(reParen, '').replace(reDash, '').replace(reSpace, '').trim();
  }
  // Remove any remaining duplicate trailing (19xx)/(20xx)
  clean = clean.replace(/\s*\((?:19|20)\d{2}\)\s*$/g, '').trim();

  // If entire title is lowercase (e.g., "digger", "omul cu desaga"), apply clean Title Case
  const hasUpper = /[A-ZĂÂÎȘȚ]/.test(clean);
  if (!hasUpper) {
    const parts = clean.split(' ');
    return parts
      .map((word, idx) => {
        if (!word) return word;
        const lower = word.toLowerCase();
        if (idx > 0 && LOWER_RO_WORDS.has(lower)) return lower;
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }

  // Otherwise ensure first alphabetic character is capitalized
  return clean.replace(/^[a-zăâîșț]/, (ch) => ch.toUpperCase());
}
