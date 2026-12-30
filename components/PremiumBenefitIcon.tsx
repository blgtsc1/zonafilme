'use client';

import React from 'react';
import {
  Bell,
  Bookmark,
  Cloud,
  Crown,
  Flame,
  Heart,
  History,
  Play,
  Shield,
  Sparkles,
  Star,
  Tv,
} from 'lucide-react';
import type { PremiumIconKey } from '@/lib/premiumConfigTypes';

export function PremiumBenefitIcon({
  icon,
  className = 'w-4 h-4',
}: {
  icon: PremiumIconKey;
  className?: string;
}) {
  switch (icon) {
    case 'history':
      return <History className={className} />;
    case 'heart':
      return <Heart className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'bell':
      return <Bell className={className} />;
    case 'crown':
      return <Crown className={className} />;
    case 'play':
      return <Play className={className} />;
    case 'cloud':
      return <Cloud className={className} />;
    case 'star':
      return <Star className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'tv':
      return <Tv className={className} />;
    case 'bookmark':
      return <Bookmark className={className} />;
    case 'sparkles':
    default:
      return <Sparkles className={className} />;
  }
}
