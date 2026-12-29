'use client';

import React, { useState } from 'react';
import { Film } from 'lucide-react';
import { getTmdbImageProps } from '@/lib/mediaUrl';

interface PosterThumbnailProps {
  src?: string;
  alt: string;
  size?: 'sm' | 'lg';
  priority?: boolean;
}

export function PosterThumbnail({
  src,
  alt,
  size = 'sm',
  priority = false,
}: PosterThumbnailProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const trimmed = src?.trim() || '';
  const showImage = Boolean(trimmed && failedSrc !== trimmed);

  const dimensions =
    size === 'lg'
      ? 'w-full aspect-[2/3] rounded-lg'
      : 'w-10 h-[60px] rounded-md shrink-0';

  if (!showImage) {
    return (
      <div
        className={`${dimensions} bg-[var(--zf-surface-2)] border border-[var(--zf-border)] flex flex-col items-center justify-center text-[var(--zf-muted)] select-none overflow-hidden px-2 text-center`}
      >
        <Film className={size === 'lg' ? 'w-8 h-8 text-zinc-600 mb-2' : 'w-4 h-4 text-zinc-600'} />
        {size === 'lg' && (
          <span className="text-xs text-zinc-500 leading-snug line-clamp-2">
            {alt || 'Fără poster'}
          </span>
        )}
      </div>
    );
  }

  const tmdbImg = getTmdbImageProps(
    trimmed,
    size === 'sm' ? 'poster_sm' : 'poster_lg'
  );

  return (
    <div
      className={`${dimensions} bg-[var(--zf-surface-2)] border border-[var(--zf-border)] overflow-hidden relative`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={tmdbImg.src || trimmed}
        srcSet={tmdbImg.srcSet}
        sizes={tmdbImg.sizes}
        alt={alt}
        width={size === 'lg' ? 300 : 80}
        height={size === 'lg' ? 450 : 120}
        referrerPolicy="no-referrer"
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        onError={() => setFailedSrc(trimmed)}
        className="w-full h-full object-cover"
      />
    </div>
  );
}
