import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, extractClientIp, requireAdminOrSecret } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';

// Map TMDB genre IDs to clean Romanian genre labels used in ZonaFilme
const TMDB_GENRE_MAP: Record<number, string> = {
  28: 'Acțiune',
  12: 'Aventură',
  16: 'Animație',
  35: 'Comedie',
  80: 'Crimă',
  99: 'Documentar',
  18: 'Dramă',
  10751: 'Familie',
  14: 'Fantezie',
  36: 'Istoric',
  27: 'Horror',
  10402: 'Muzical',
  9648: 'Mister',
  10749: 'Romantic',
  878: 'SF',
  10770: 'Film TV',
  53: 'Thriller',
  10752: 'Război',
  37: 'Western',
  10759: 'Acțiune',
  10762: 'Familie',
  10763: 'Știri',
  10764: 'Reality',
  10765: 'SF',
  10766: 'Dramă',
  10767: 'Talk',
  10768: 'Război',
};

const TMDB_COUNTRY_MAP: Record<string, string> = {
  US: 'SUA',
  GB: 'Marea Britanie',
  UK: 'Marea Britanie',
  RO: 'România',
  FR: 'Franța',
  ES: 'Spania',
  KR: 'Coreea de Sud',
  JP: 'Japonia',
  CA: 'Canada',
  DE: 'Germania',
  IT: 'Italia',
  AU: 'Australia',
  IN: 'India',
  CN: 'China',
  MX: 'Mexic',
  BR: 'Brazilia',
  SE: 'Suedia',
  NO: 'Norvegia',
  DK: 'Danemarca',
  NL: 'Olanda',
  BE: 'Belgia',
  IE: 'Irlanda',
  PL: 'Polonia',
  CZ: 'Cehia',
  NZ: 'Noua Zeelandă',
  TR: 'Turcia',
  HU: 'Ungaria',
  RU: 'Rusia',
  AT: 'Austria',
  CH: 'Elveția',
  PT: 'Portugalia',
  AR: 'Argentina',
  TH: 'Thailanda',
  HK: 'Hong Kong',
  TW: 'Taiwan',
  ZA: 'Africa de Sud',
};

const TMDB_LANG_MAP: Record<string, string> = {
  en: 'Engleză',
  ro: 'Română',
  es: 'Spaniolă',
  fr: 'Franceză',
  ko: 'Coreeană',
  ja: 'Japoneză',
  de: 'Germană',
  it: 'Italiană',
  hi: 'Hindi',
  zh: 'Chineză',
  cn: 'Chineză',
  pt: 'Portugheză',
  ru: 'Rusă',
  tr: 'Turcă',
  pl: 'Poloneză',
  sv: 'Suedeză',
  no: 'Norvegiană',
  da: 'Daneză',
  nl: 'Olandeză',
  hu: 'Maghiară',
  th: 'Thailandeză',
  ar: 'Arabă',
};

function extractTmdbId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Direct numeric ID
  if (/^\d+$/.test(trimmed)) {
    return trimmed;
  }

  // TMDB URL formats:
  // https://www.themoviedb.org/movie/27205-inception
  // https://www.themoviedb.org/movie/27205
  // https://themoviedb.org/movie/27205?language=ro-RO
  const match = trimmed.match(/themoviedb\.org\/(movie|tv)\/(\d+)/i);
  if (match && match[2]) {
    return match[2];
  }

  return null;
}

interface TmdbVideo {
  key?: string;
  site?: string;
  type?: string;
  official?: boolean;
}

interface TmdbCastMember {
  name?: string;
}

interface TmdbGenre {
  id: number;
  name: string;
}

interface TmdbMovieResponse {
  id: number;
  adult?: boolean;
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  original_language?: string;
  production_countries?: Array<{ iso_3166_1?: string; name?: string }>;
  origin_country?: string[];
  runtime?: number | null;
  episode_run_time?: number[];
  number_of_seasons?: number;
  number_of_episodes?: number;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  genres?: TmdbGenre[];
  credits?: {
    cast?: TmdbCastMember[];
  };
  videos?: {
    results?: TmdbVideo[];
  };
  external_ids?: {
    imdb_id?: string | null;
  };
}

async function fetchTmdb(path: string, apiKey: string): Promise<Response> {
  const isBearerToken = apiKey.startsWith('eyJ') && apiKey.length > 60;
  const separator = path.includes('?') ? '&' : '?';
  const url = isBearerToken
    ? `${TMDB_BASE}${path}`
    : `${TMDB_BASE}${path}${separator}api_key=${encodeURIComponent(apiKey)}`;

  const headers: HeadersInit = {
    Accept: 'application/json',
  };
  if (isBearerToken) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  return fetch(url, { headers, cache: 'no-store' });
}

function splitIntoTranslationChunks(text: string, maxLen = 450): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const sentences = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [clean];
  const chunks: string[] = [];
  let current = '';

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    if ((current ? `${current} ${sentence}` : sentence).length <= maxLen) {
      current = current ? `${current} ${sentence}` : sentence;
      continue;
    }
    if (current) {
      chunks.push(current);
      current = '';
    }
    if (sentence.length <= maxLen) {
      current = sentence;
    } else {
      for (let i = 0; i < sentence.length; i += maxLen) {
        chunks.push(sentence.slice(i, i + maxLen).trim());
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function translateEnToRo(text: string): Promise<string> {
  const chunks = splitIntoTranslationChunks(text, 450);
  if (chunks.length === 0) return text;

  const translated: string[] = [];
  for (const chunk of chunks) {
    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=en|ro`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(6_000),
      });
      if (!res.ok) {
        translated.push(chunk);
        continue;
      }
      const data = (await res.json()) as {
        responseStatus?: number;
        quotaFinished?: boolean;
        responseData?: { translatedText?: string };
      };
      const out = data?.responseData?.translatedText?.trim();
      if (data?.responseStatus === 200 && !data?.quotaFinished && out) {
        translated.push(out);
      } else {
        translated.push(chunk);
      }
    } catch {
      translated.push(chunk);
    }
  }

  return translated.join(' ').trim() || text;
}

function pickYouTubeTrailer(videos?: TmdbVideo[]): string {
  if (!videos || videos.length === 0) return '';
  const youtubeVideos = videos.filter(
    (v) => v.site?.toLowerCase() === 'youtube' && typeof v.key === 'string' && v.key.length > 0
  );
  if (youtubeVideos.length === 0) return '';

  const preferred =
    youtubeVideos.find((v) => v.type === 'Trailer' && v.official) ||
    youtubeVideos.find((v) => v.type === 'Trailer') ||
    youtubeVideos.find((v) => v.type === 'Teaser') ||
    youtubeVideos[0];

  return preferred?.key ? `https://www.youtube.com/watch?v=${preferred.key}` : '';
}

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit('tmdb', clientIp, 300, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Prea multe cereri către TMDB. Încearcă din nou în câteva secunde.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const authCheck = await requireAdminOrSecret(req);
  if (!authCheck.authorized) {
    return NextResponse.json(
      { error: authCheck.error || 'Acces neautorizat.' },
      { status: authCheck.status }
    );
  }

  const apiKey = process.env.TMDB_API_KEY || process.env.VITE_TMDB_API_KEY || '';
  if (!apiKey || apiKey === 'CHEIA_TA_TMDB') {
    return NextResponse.json(
      {
        error:
          'Cheia TMDB lipsește. Configurează variabila de mediu TMDB_API_KEY (sau VITE_TMDB_API_KEY) în setările serverului / .env.local.',
      },
      { status: 500 }
    );
  }

  const input = req.nextUrl.searchParams.get('input') || '';
  const queryTitle = (req.nextUrl.searchParams.get('query') || '').trim();
  const queryYear = (req.nextUrl.searchParams.get('year') || '').trim();
  const mediaTypeParam = (req.nextUrl.searchParams.get('mediaType') || '').trim().toLowerCase();
  const includeAdultParam = req.nextUrl.searchParams.get('includeAdult') === '1';
  const isTv = mediaTypeParam === 'tv' || /themoviedb\.org\/tv\/\d+/i.test(input);
  const tmdbKind = isTv ? 'tv' : 'movie';
  const yearFilterKey = isTv ? 'first_air_date_year' : 'year';
  let tmdbId = extractTmdbId(input);

  // Support searching TMDB by movie title (used by bulk TMDB enricher & MovieForm)
  if (!tmdbId && queryTitle) {
    const candidates = Array.from(
      new Set(
        [
          queryTitle.replace(/\(\d{4}\)/g, '').trim(),
          queryTitle.split(/\s+[-–—:]\s+/)[0]?.replace(/\(\d{4}\)/g, '').trim() || '',
        ].filter((c) => c.length >= 2)
      )
    );

    const parsedYear = /^\d{4}$/.test(queryYear) && Number(queryYear) < 2027 ? queryYear : '';
    const adultPassValues = includeAdultParam ? ['true'] : ['false', 'true'];

    outerSearch: for (const adultFlag of adultPassValues) {
      for (const candidate of candidates) {
        const yearParam = parsedYear ? `&${yearFilterKey}=${encodeURIComponent(parsedYear)}` : '';
        const searchRes = await fetchTmdb(
          `/search/${tmdbKind}?query=${encodeURIComponent(candidate)}&language=ro-RO&include_adult=${adultFlag}${yearParam}`,
          apiKey
        );
        if (searchRes.ok) {
          const searchData = (await searchRes.json()) as {
            results?: Array<{ id?: number }>;
          };
          if (searchData.results?.[0]?.id) {
            tmdbId = String(searchData.results[0].id);
            break outerSearch;
          }
        }
        if (parsedYear) {
          const fallbackRes = await fetchTmdb(
            `/search/${tmdbKind}?query=${encodeURIComponent(candidate)}&language=ro-RO&include_adult=${adultFlag}`,
            apiKey
          );
          if (fallbackRes.ok) {
            const fallbackData = (await fallbackRes.json()) as {
              results?: Array<{ id?: number }>;
            };
            if (fallbackData.results?.[0]?.id) {
              tmdbId = String(fallbackData.results[0].id);
              break outerSearch;
            }
          }
        }
      }
    }
  }

  if (!tmdbId) {
    return NextResponse.json(
      {
        error: queryTitle
          ? `Nu a fost găsit niciun film pe TMDB pentru „${queryTitle}”.`
          : 'Link sau ID TMDB invalid. Introdu un ID numeric (ex: 27205) sau un link valid (ex: https://www.themoviedb.org/movie/27205-inception).',
      },
      { status: queryTitle ? 404 : 400 }
    );
  }

  try {
    const roRes = await fetchTmdb(
      `/${tmdbKind}/${tmdbId}?language=ro-RO&append_to_response=credits,videos,external_ids`,
      apiKey
    );

    if (roRes.status === 401) {
      return NextResponse.json(
        { error: 'Cheia API TMDB este invalidă sau expirată.' },
        { status: 401 }
      );
    }

    if (roRes.status === 429) {
      const retryAfter = roRes.headers.get('retry-after') || '3';
      return NextResponse.json(
        { error: 'Limita TMDB a fost atinsă temporar. Se reîncearcă...' },
        { status: 429, headers: { 'Retry-After': retryAfter } }
      );
    }

    if (roRes.status === 404) {
      return NextResponse.json(
        { error: `Nu a fost găsit niciun ${isTv ? 'serial' : 'film'} pe TMDB cu ID-ul ${tmdbId}.` },
        { status: 404 }
      );
    }

    if (!roRes.ok) {
      return NextResponse.json(
        { error: `Eroare la comunicarea cu TMDB (cod ${roRes.status}).` },
        { status: 502 }
      );
    }

    const roData = (await roRes.json()) as TmdbMovieResponse;

    let overview = roData.overview?.trim() || '';
    let trailerUrl = pickYouTubeTrailer(roData.videos?.results);

    // Fallback to English for overview or trailer if missing in Romanian
    if (!overview || !trailerUrl) {
      const enRes = await fetchTmdb(
        `/${tmdbKind}/${tmdbId}?language=en-US&append_to_response=videos`,
        apiKey
      );
      if (enRes.ok) {
        const enData = (await enRes.json()) as TmdbMovieResponse;
        if (!overview && enData.overview?.trim()) {
          overview = await translateEnToRo(enData.overview.trim());
        }
        if (!trailerUrl) {
          trailerUrl = pickYouTubeTrailer(enData.videos?.results);
        }
      }
    }

    const yearStr = (isTv ? roData.first_air_date : roData.release_date)?.slice(0, 4) || '';
    const parsedYear = /^\d{4}$/.test(yearStr) ? Number(yearStr) : new Date().getFullYear();

    const isAdult = Boolean(roData.adult);
    const rawGenres = (roData.genres || [])
      .map((g) => TMDB_GENRE_MAP[g.id] || g.name)
      .filter((name): name is string => Boolean(name && name.trim()));
    if ((isAdult || includeAdultParam) && !rawGenres.includes('Erotic 18+')) {
      rawGenres.unshift('Erotic 18+');
    }
    const genres = Array.from(new Set(rawGenres)).slice(0, 10);

    const cast = (roData.credits?.cast || [])
      .slice(0, 8)
      .map((member) => member.name?.trim())
      .filter((name): name is string => Boolean(name))
      .join(', ');

    const rating =
      typeof roData.vote_average === 'number'
        ? Math.round(roData.vote_average * 10) / 10
        : 0;

    const resolvedTitle = isTv
      ? roData.name || roData.original_name || roData.title || ''
      : roData.title || roData.original_title || roData.name || '';
    const resolvedDuration = isTv
      ? Array.isArray(roData.episode_run_time) && roData.episode_run_time[0] > 0
        ? Math.min(roData.episode_run_time[0], 1000)
        : 0
      : typeof roData.runtime === 'number' && roData.runtime > 0
        ? Math.min(roData.runtime, 1000)
        : 0;

    const reqSeason = Number(req.nextUrl.searchParams.get('season') || '0');
    const reqEpisode = Number(req.nextUrl.searchParams.get('episode') || '0');
    let episodeTitle = '';
    let episodeDuration = 0;
    if (isTv && reqSeason > 0 && reqEpisode > 0) {
      const s = Math.trunc(reqSeason);
      const e = Math.trunc(reqEpisode);
      const isGenericEpName = (name: string) =>
        /^(episod(?:ul|e)?\s*\d+|ep\.?\s*\d+)$/i.test(name.trim());
      try {
        const epRes = await fetchTmdb(`/tv/${tmdbId}/season/${s}/episode/${e}?language=ro-RO`, apiKey);
        let epFound = false;
        if (epRes.ok) {
          epFound = true;
          const epData = (await epRes.json()) as { name?: string; runtime?: number | null };
          episodeTitle = String(epData?.name || '').trim().slice(0, 200);
          episodeDuration =
            typeof epData?.runtime === 'number' && epData.runtime > 0
              ? Math.min(Math.trunc(epData.runtime), 1000)
              : 0;
        }
        // Fallback to en-US if Romanian episode title is empty/generic or runtime is missing
        if (!episodeTitle || isGenericEpName(episodeTitle) || episodeDuration === 0) {
          const epEnRes = await fetchTmdb(
            `/tv/${tmdbId}/season/${s}/episode/${e}?language=en-US`,
            apiKey
          );
          if (epEnRes.ok) {
            epFound = true;
            const epEnData = (await epEnRes.json()) as { name?: string; runtime?: number | null };
            const enName = String(epEnData?.name || '').trim().slice(0, 200);
            if ((!episodeTitle || isGenericEpName(episodeTitle)) && enName) {
              episodeTitle = enName;
            }
            if (
              episodeDuration === 0 &&
              typeof epEnData?.runtime === 'number' &&
              epEnData.runtime > 0
            ) {
              episodeDuration = Math.min(Math.trunc(epEnData.runtime), 1000);
            }
          }
        }
        if (epFound && episodeDuration === 0 && resolvedDuration > 0) {
          episodeDuration = resolvedDuration;
        }
      } catch {
        // optional episode metadata
      }
    }

    const imdbId =
      typeof roData.external_ids?.imdb_id === 'string' &&
      /^tt\d{5,12}$/i.test(roData.external_ids.imdb_id.trim())
        ? roData.external_ids.imdb_id.trim().toLowerCase()
        : '';

    return NextResponse.json({
      mediaType: tmdbKind,
      tmdbId: String(roData.id),
      imdbId,
      isAdult,
      title: resolvedTitle.slice(0, 200),
      year: parsedYear,
      genres,
      duration: resolvedDuration,
      description: overview.slice(0, 5000),
      cast: cast.slice(0, 1000),
      posterUrl: roData.poster_path ? `${TMDB_IMAGE_BASE}${roData.poster_path}` : '',
      backdropUrl: roData.backdrop_path ? `${TMDB_BACKDROP_BASE}${roData.backdrop_path}` : '',
      trailerUrl,
      rating: Math.max(0, Math.min(10, rating)),
      country: (() => {
        const iso =
          roData.production_countries?.[0]?.iso_3166_1?.toUpperCase() ||
          roData.origin_country?.[0]?.toUpperCase() ||
          '';
        return (iso && (TMDB_COUNTRY_MAP[iso] || roData.production_countries?.[0]?.name || iso)) || '';
      })(),
      audioLanguage: (() => {
        const lang = (roData.original_language || '').toLowerCase();
        return (lang && (TMDB_LANG_MAP[lang] || lang.toUpperCase())) || '';
      })(),
      releaseDate: (() => {
        const raw = isTv ? roData.first_air_date : roData.release_date;
        return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
      })(),
      ...(isTv
        ? {
            numberOfSeasons: roData.number_of_seasons || 0,
            numberOfEpisodes: roData.number_of_episodes || 0,
            ...(episodeTitle ? { episodeTitle } : {}),
            ...(episodeDuration > 0 ? { episodeDuration } : {}),
          }
        : {}),
    });
  } catch (err) {
    console.error('TMDB fetch error:', err);
    return NextResponse.json(
      { error: 'Eroare de rețea la preluarea datelor din TMDB. Încearcă din nou.' },
      { status: 500 }
    );
  }
}
