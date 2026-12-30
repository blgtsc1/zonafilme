export type PremiumIconKey =
  | 'history'
  | 'heart'
  | 'flame'
  | 'bell'
  | 'sparkles'
  | 'crown'
  | 'play'
  | 'cloud'
  | 'star'
  | 'shield'
  | 'tv'
  | 'bookmark';

export interface PremiumBenefitItem {
  id: string;
  icon: PremiumIconKey;
  title: string;
  description: string;
  enabled: boolean;
}

export interface PremiumConfig {
  enabled: boolean;
  popupEnabled: boolean;
  badge: string;
  title: string;
  subtitle: string;
  ctaText: string;
  secondaryText: string;
  footerNote: string;
  scrollTriggerPercent: number;
  cooldownHours: number;
  benefits: PremiumBenefitItem[];
  updatedAt: number;
}

export const PREMIUM_ICON_OPTIONS: ReadonlyArray<{ key: PremiumIconKey; label: string }> = [
  { key: 'history', label: 'Istoric / Reluare' },
  { key: 'heart', label: 'Favorite' },
  { key: 'flame', label: 'Adult Zone / Popular' },
  { key: 'bell', label: 'Notificări' },
  { key: 'sparkles', label: 'Comunitate / Nou' },
  { key: 'crown', label: 'Premium' },
  { key: 'play', label: 'Redare video' },
  { key: 'cloud', label: 'Sincronizare cloud' },
  { key: 'star', label: 'Rating / Top' },
  { key: 'shield', label: 'Siguranță' },
  { key: 'tv', label: 'Smart TV / Seriale' },
  { key: 'bookmark', label: 'Listă vizionare' },
];

export const ALLOWED_PREMIUM_ICON_KEYS: ReadonlySet<string> = new Set(
  PREMIUM_ICON_OPTIONS.map((opt) => opt.key)
);

export const DEFAULT_PREMIUM_CONFIG: PremiumConfig = {
  enabled: true,
  popupEnabled: true,
  badge: 'CONT PREMIUM GRATUIT · 0 LEI',
  title: 'Deblochează toate beneficiile gratuit',
  subtitle:
    'Creează un cont gratuit în 10 secunde și gestionează-ți filmele, lista de favorite și istoricul de vizionare de pe orice dispozitiv.',
  ctaText: 'Creează cont gratuit',
  secondaryText: 'Vezi toate beneficiile',
  footerNote: 'Fără card bancar · Fără abonament plătit · Activare instant',
  scrollTriggerPercent: 30,
  cooldownHours: 24,
  benefits: [
    {
      id: 'ben-history',
      icon: 'history',
      title: 'Istoric & Reluare automată',
      description: 'Reiei orice film sau episod exact de la minutul la care ai rămas, fără să cauți din nou.',
      enabled: true,
    },
    {
      id: 'ben-favorites',
      icon: 'heart',
      title: 'Gestionare Favorite sincronizate',
      description: 'Îți salvezi și organizezi filmele și serialele preferate pe telefon, laptop și TV.',
      enabled: true,
    },
    {
      id: 'ben-adult',
      icon: 'flame',
      title: 'Acces complet Adult Zone (18+)',
      description: 'Deblochezi redarea filmelor din secțiunea Adult Zone disponibilă exclusiv membrilor înregistrați.',
      enabled: true,
    },
    {
      id: 'ben-alerts',
      icon: 'bell',
      title: 'Alerte filme noi & cereri',
      description: 'Primești notificări când apar filme HD noi sau titlurile cerute de tine.',
      enabled: true,
    },
    {
      id: 'ben-community',
      icon: 'sparkles',
      title: 'Chat live & Comunitate',
      description: 'Participi în chat-ul live, lași comentarii și votezi topul filmelor ZonaFilme.',
      enabled: true,
    },
    {
      id: 'ben-free',
      icon: 'crown',
      title: '100% Gratuit, fără card',
      description: 'Toate beneficiile Premium sunt gratuite — îți faci cont în 10 secunde cu Google sau Email.',
      enabled: true,
    },
  ],
  updatedAt: 0,
};
