export function extractYouTubeEmbedUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    let videoId: string | null = null;
    if (host === 'youtu.be') {
      videoId = parsed.pathname.slice(1).split('/')[0] || null;
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        videoId = parsed.searchParams.get('v');
      } else if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.replace('/embed/', '').split('/')[0] || null;
      } else if (parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.replace('/shorts/', '').split('/')[0] || null;
      }
    }

    if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
    }
    return null;
  } catch {
    return null;
  }
}

export function isSafeExternalUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function extractSafeOrigin(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export type WatchSourceType = 'hls' | 'video' | 'youtube' | 'embed' | 'none';

export function detectWatchSourceType(url: string): WatchSourceType {
  const trimmed = url.trim();
  if (!trimmed) return 'none';

  // Recognize opaque tokenized same-origin stream proxy URLs
  if (trimmed.startsWith('/api/hls-proxy?')) {
    const lower = trimmed.toLowerCase();
    return lower.includes('ext=.mp4') ? 'video' : 'hls';
  }

  if (!isSafeExternalUrl(trimmed)) return 'none';

  if (extractYouTubeEmbedUrl(trimmed)) {
    return 'youtube';
  }

  try {
    const parsed = new URL(trimmed);
    const pathname = parsed.pathname.toLowerCase();
    const fullLower = trimmed.toLowerCase();

    if (pathname === '/api/hls-proxy') {
      if (fullLower.includes('ext=.mp4')) return 'video';
      if (fullLower.includes('ext=.m3u8') || parsed.searchParams.has('t')) return 'hls';
    }

    if (
      pathname.endsWith('.m3u8') ||
      pathname.includes('.m3u8') ||
      fullLower.includes('format=m3u8') ||
      fullLower.includes('.m3u8?')
    ) {
      return 'hls';
    }

    if (
      pathname.endsWith('.mp4') ||
      pathname.endsWith('.webm') ||
      pathname.endsWith('.ogg') ||
      pathname.endsWith('.mov') ||
      pathname.endsWith('.m4v')
    ) {
      return 'video';
    }

    return 'embed';
  } catch {
    return 'none';
  }
}

export type TmdbImagePreset = 'poster_sm' | 'poster_lg' | 'backdrop';

export function getTmdbImageProps(
  rawUrl: string,
  preset: TmdbImagePreset
): { src: string; srcSet?: string; sizes?: string } {
  const url = (rawUrl || '').trim();
  if (!url) return { src: '' };
  const match = url.match(/^https:\/\/image\.tmdb\.org\/t\/p\/(?:w\d+|original)\/(.+)$/i);
  if (!match || !match[1]) {
    return { src: url };
  }
  const suffix = match[1];
  const base = 'https://image.tmdb.org/t/p';
  if (preset === 'poster_sm') {
    return {
      src: `${base}/w185/${suffix}`,
      srcSet: `${base}/w92/${suffix} 92w, ${base}/w185/${suffix} 185w`,
      sizes: '64px',
    };
  }
  if (preset === 'poster_lg') {
    return {
      src: `${base}/w342/${suffix}`,
      srcSet: `${base}/w185/${suffix} 185w, ${base}/w342/${suffix} 342w, ${base}/w500/${suffix} 500w`,
      sizes: '(max-width: 640px) 44vw, (max-width: 1024px) 24vw, 220px',
    };
  }
  return {
    src: `${base}/w780/${suffix}`,
    srcSet: `${base}/w780/${suffix} 780w, ${base}/w1280/${suffix} 1280w`,
    sizes: '(max-width: 768px) 100vw, 1280px',
  };
}
