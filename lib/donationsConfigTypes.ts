export type DonationMethodType =
  | 'paypal'
  | 'paysafecard'
  | 'revolut'
  | 'bank'
  | 'card'
  | 'crypto'
  | 'custom';

export interface DonationMethodItem {
  id: string;
  type: DonationMethodType;
  name: string;
  badge: string;
  description: string;
  actionUrl: string;
  actionLabel: string;
  accountDetails: string;
  instructions: string;
  acceptsPinSubmission: boolean;
  highlighted: boolean;
  enabled: boolean;
}

export interface DonationsConfig {
  enabled: boolean;
  floatingEnabled: boolean;
  floatingLabel: string;
  floatingHint: string;
  navbarButtonEnabled: boolean;
  badge: string;
  title: string;
  subtitle: string;
  perkNote: string;
  goalEnabled: boolean;
  goalLabel: string;
  goalTargetRon: number;
  goalCurrentRon: number;
  suggestedAmounts: number[];
  steps: string[];
  footerMessage: string;
  confirmationFormEnabled: boolean;
  methods: DonationMethodItem[];
  updatedAt: number;
}

export type DonationSubmissionStatus = 'noua' | 'verificata' | 'respinsa';

export interface DonationSubmissionItem {
  id: string;
  methodId: string;
  methodName: string;
  donorName: string;
  donorEmail: string;
  amount: string;
  codeOrNote: string;
  status: DonationSubmissionStatus;
  createdAt: number;
}

export const DONATION_METHOD_TYPE_OPTIONS: ReadonlyArray<{
  key: DonationMethodType;
  label: string;
}> = [
  { key: 'paypal', label: 'PayPal' },
  { key: 'paysafecard', label: 'Paysafecard' },
  { key: 'revolut', label: 'Revolut' },
  { key: 'bank', label: 'Transfer Bancar (IBAN)' },
  { key: 'card', label: 'Card Bancar / Link' },
  { key: 'crypto', label: 'Crypto' },
  { key: 'custom', label: 'Altă metodă' },
];

export const ALLOWED_DONATION_METHOD_TYPES = new Set<string>(
  DONATION_METHOD_TYPE_OPTIONS.map((o) => o.key)
);

export const DEFAULT_DONATIONS_CONFIG: DonationsConfig = {
  enabled: true,
  floatingEnabled: true,
  floatingLabel: 'Donează',
  floatingHint: 'Susține serverele ZonaFilme · PayPal & Paysafecard',
  navbarButtonEnabled: true,
  badge: 'Susține ZonaFilme',
  title: 'Ajută ZonaFilme să rămână rapid și gratuit',
  subtitle:
    'Donațiile tale acoperă costurile lunare pentru servere, stocare rapidă și subtitrări în română — astfel încât filmele să pornească instant și să adăugăm mereu titluri noi.',
  perkNote:
    'Donațiile tale ne ajută să nu avem reclame enervante ca pe alte site-uri și să păstrăm filmele rapide și gratuite!',
  goalEnabled: true,
  goalLabel: 'Cost lunar servere, stocare & streaming rapid',
  goalTargetRon: 500,
  goalCurrentRon: 165,
  suggestedAmounts: [10, 25, 50, 100],
  steps: [
    'Alege suma dorită (sau orice sumă preferi tu) și metoda de plată: PayPal, Paysafecard sau o altă metodă activă.',
    'Dacă donezi prin PayPal, deschide pagina securizată. Dacă folosești Paysafecard, cumpără un cod PIN de 16 cifre și trimite-l prin formularul securizat de mai jos.',
    'După confirmare, primești răspunsul și recunoștința noastră direct pe cont sau prin email — îți mulțumim că susții comunitatea!',
  ],
  footerMessage:
    'Donația este 100% benevolă. Dacă nu poți dona acum, ne ajuți enorm și dacă le spui prietenilor despre ZonaFilme. Îți mulțumim!',
  confirmationFormEnabled: true,
  methods: [
    {
      id: 'method-paypal',
      type: 'paypal',
      name: 'PayPal',
      badge: 'Instant & Securizat',
      description: 'Donează simplu în câteva secunde cu contul PayPal sau direct cu cardul.',
      actionUrl: '',
      actionLabel: 'Donează prin PayPal',
      accountDetails: '',
      instructions:
        'Configurează linkul PayPal.me / PayPal Donate sau emailul din Panoul Admin → Donații.',
      acceptsPinSubmission: false,
      highlighted: true,
      enabled: true,
    },
    {
      id: 'method-paysafecard',
      type: 'paysafecard',
      name: 'Paysafecard',
      badge: 'Fără card bancar',
      description:
        'Cumpără un cod Paysafecard de la orice magazin (PayPoint, benzinării, supermarket) și trimite-l securizat.',
      actionUrl: '',
      actionLabel: 'Trimite cod Paysafecard',
      accountDetails: '',
      instructions:
        'Cumpără un cod PIN Paysafecard (16 cifre) și trimite-l rapid prin formularul securizat de mai jos.',
      acceptsPinSubmission: true,
      highlighted: false,
      enabled: true,
    },
  ],
  updatedAt: 0,
};
