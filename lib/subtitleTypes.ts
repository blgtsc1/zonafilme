export interface SubtitlePublicInfo {
  slug: string;
  url: string;
  label: string;
  language: string;
  source: 'manual' | 'auto';
  releaseName: string;
  offsetSec: number;
  updatedAt: number;
}
