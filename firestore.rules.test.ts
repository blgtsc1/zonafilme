/**
 * ZonaFilme — Firestore Security Rules Test Suite (Phase 0 Security TDD)
 *
 * Verifies all "Dirty Dozen" attack payloads return PERMISSION_DENIED
 * and valid admin / public-read operations succeed.
 *
 * Run against Firebase Emulator Suite with @firebase/rules-unit-testing.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  actor: 'anon' | 'nonAdmin' | 'unverifiedAdmin' | 'admin';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOW';
}

export const VALID_MOVIE_PAYLOAD = {
  title: 'Inception',
  slug: 'inception',
  year: 2010,
  genres: ['SF', 'Acțiune', 'Thriller'],
  duration: 148,
  description: 'Un hoț care fură secrete prin tehnologia viselor.',
  cast: 'Leonardo DiCaprio, Joseph Gordon-Levitt, Elliot Page',
  posterUrl: 'https://image.tmdb.org/t/p/w500/example.jpg',
  trailerUrl: 'https://www.youtube.com/watch?v=YoHD9XEInc0',
  watchUrl: 'https://zonafilme.example/watch/inception',
  rating: 8.8,
  status: 'publicat',
  tmdbId: '27205',
  createdBy: 'admin-uid-001',
};

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated write to movies',
    actor: 'anon',
    operation: 'create',
    path: 'movies/movie-01',
    payload: VALID_MOVIE_PAYLOAD,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Non-admin authenticated write to movies',
    actor: 'nonAdmin',
    operation: 'create',
    path: 'movies/movie-02',
    payload: { ...VALID_MOVIE_PAYLOAD, createdBy: 'user-123' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified admin email spoofing attempt',
    actor: 'unverifiedAdmin',
    operation: 'create',
    path: 'movies/movie-03',
    payload: VALID_MOVIE_PAYLOAD,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Draft leakage via direct get by non-admin',
    actor: 'nonAdmin',
    operation: 'get',
    path: 'movies/draft-movie-01',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unfiltered list scraping of drafts by anon',
    actor: 'anon',
    operation: 'list',
    path: 'movies',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Self-admin privilege escalation in /admins',
    actor: 'nonAdmin',
    operation: 'create',
    path: 'admins/user-123',
    payload: { role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Shadow field injection on movie create',
    actor: 'admin',
    operation: 'create',
    path: 'movies/movie-07',
    payload: { ...VALID_MOVIE_PAYLOAD, isFeaturedOverride: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Value poisoning with invalid status and out-of-range rating',
    actor: 'admin',
    operation: 'update',
    path: 'movies/movie-01',
    payload: { status: 'arhivat', rating: 999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable createdBy tampering during update',
    actor: 'admin',
    operation: 'update',
    path: 'movies/movie-01',
    payload: { createdBy: 'other-uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client-forged createdAt timestamp on create',
    actor: 'admin',
    operation: 'create',
    path: 'movies/movie-10',
    payload: { ...VALID_MOVIE_PAYLOAD, createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Malicious javascript: URL and malformed slug',
    actor: 'admin',
    operation: 'create',
    path: 'movies/movie-11',
    payload: {
      ...VALID_MOVIE_PAYLOAD,
      slug: 'Invalid Slug!!',
      posterUrl: 'javascript:alert(1)',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Resource exhaustion via >10 genres and oversized title',
    actor: 'admin',
    operation: 'create',
    path: 'movies/movie-12',
    payload: {
      ...VALID_MOVIE_PAYLOAD,
      title: 'A'.repeat(250),
      genres: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'],
    },
    expected: 'PERMISSION_DENIED',
  },
];
