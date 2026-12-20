export interface SubtitlePublicInfo {
  slug: string;
  url: string;
  label: string;
  language: string;
  source: 'auto' | 'manual';
  releaseName: string;
  imdbId?: string;
  updatedAt: number;
}

export interface RemoteSubtitleCandidate {
  id: string;
  url: string;
  lang: string;
  langLabel: string;
  releaseName: string;
  format: string;
  score: number;
  provider: string;
}
