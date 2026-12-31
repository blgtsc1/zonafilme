'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  Crown,
  ExternalLink,
  HandHeart,
  Mail,
  MessagesSquare,
  Film,
  Flag,
  LayoutList,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  MessageSquarePlus,
  Palette,
  Plus,
  Tags,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { auth } from '@/lib/firebase';
import {
  checkAdminAccess,
  createMovie,
  deleteMovie,
  fetchAllMovies,
  mergeMoviesIntoServer,
  toggleMovieStatus,
  tryRecoverFromFirestoreOnce,
  updateMovie,
} from '@/lib/movieService';
import { isEroticMovie, MOVIE_CONSTRAINTS, type Movie, type MovieFormData } from '@/lib/movieTypes';
import type { SubtitlePublicInfo } from '@/lib/subtitleTypes';
import { enrichSingleMovieFromTmdb } from '@/lib/tmdbEnrichClient';
import { applyTheme, type SiteTheme } from '@/lib/userLibrary';
import { AccessDeniedScreen } from './AccessDeniedScreen';
import { AdminAnalyticsPanel } from './AdminAnalyticsPanel';
import { AdminLiveUsersPanel } from './AdminLiveUsersPanel';
import { AdminCategoriesPanel } from './AdminCategoriesPanel';
import { AdminCommentsPanel } from './AdminCommentsPanel';
import { AdminReportsPanel } from './AdminReportsPanel';
import { AdminRequestsPanel } from './AdminRequestsPanel';
import { AdminAnnouncementsPanel } from './AdminAnnouncementsPanel';
import { AdminChatPanel } from './AdminChatPanel';
import { AdminContactPanel } from './AdminContactPanel';
import { AdminDonationsPanel } from './AdminDonationsPanel';
import { AdminPremiumPanel } from './AdminPremiumPanel';
import { AdminSeriesPanel } from './AdminSeriesPanel';
import { AdminUsersPanel } from './AdminUsersPanel';
import { AdminTmdbEnricherModal } from './AdminTmdbEnricherModal';
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { ErrorBoundary } from './ErrorBoundary';
import { LoginScreen } from './LoginScreen';
import { MovieDashboard } from './MovieDashboard';
import { MovieForm, type MovieSubmitSubtitleOptions } from './MovieForm';
import { readFileAsBase64, SubtitleManagerModal } from './SubtitleManagerModal';
import { ToastNotification, type ToastMessage } from './ToastNotification';

type ActiveView = 'dashboard' | 'series' | 'announcements' | 'premium' | 'donations' | 'chat' | 'users' | 'live-users' | 'contact' | 'categories' | 'comments' | 'requests' | 'reports' | 'analytics' | 'create' | 'edit';
type AdminStatus = 'idle' | 'checking' | 'authorized' | 'denied';

function extractFriendlyError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message);
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return 'Permisiuni insuficiente în Firestore. Verifică dacă acest cont este autorizat ca administrator.';
      }
      return parsed.error;
    }
  } catch {
    // plain message
  }
  return err.message || fallback;
}

function AdminAppInner() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [adminStatus, setAdminStatus] = useState<AdminStatus>('idle');
  const [adminDenyReason, setAdminDenyReason] = useState<'not-admin' | 'unverified-email' | undefined>(
    undefined
  );

  // Single-page state navigation (no router)
  const [view, setView] = useState<ActiveView>('dashboard');
  const [editingMovie, setEditingMovie] = useState<Movie | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Movies data & mutation states
  const [movies, setMovies] = useState<Movie[]>([]);
  const [subtitlesMap, setSubtitlesMap] = useState<Record<string, SubtitlePublicInfo>>({});
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);
  const [openReportsCount, setOpenReportsCount] = useState(0);
  const [seriesCount, setSeriesCount] = useState(0);
  const [unreadContactCount, setUnreadContactCount] = useState(0);
  const [usersCount, setUsersCount] = useState(0);
  const [pushSubscribersCount, setPushSubscribersCount] = useState(0);
  const [siteTheme, setSiteTheme] = useState<SiteTheme>('netflix');
  const [autoPushOnNewMovie, setAutoPushOnNewMovie] = useState(true);
  const [configSaving, setConfigSaving] = useState(false);
  const [showTmdbEnricher, setShowTmdbEnricher] = useState(false);
  const [subtitleMovie, setSubtitleMovie] = useState<Movie | null>(null);
  const [moviesLoading, setMoviesLoading] = useState(false);
  const [syncingSilTv, setSyncingSilTv] = useState(false);
  const [syncSilTvLabel, setSyncSilTvLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [formServerError, setFormServerError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [enrichingId, setEnrichingId] = useState<string | null>(null);
  const [movieToDelete, setMovieToDelete] = useState<Movie | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [liveUsersCount, setLiveUsersCount] = useState(0);

  // Toast feedback
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = Date.now();
    setToast({ id, type, text });
    setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 4500);
  }, []);

  const loadSubtitlesMap = useCallback(async (firebaseUser?: User | null) => {
    const activeUser = firebaseUser ?? auth.currentUser;
    if (!activeUser) return;
    try {
      const token = await activeUser.getIdToken();
      const res = await fetch('/api/admin/subtitles', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as { subtitles?: Record<string, SubtitlePublicInfo> };
        if (data.subtitles) setSubtitlesMap(data.subtitles);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  const loadCustomCategories = useCallback(async (firebaseUser?: User | null) => {
    const activeUser = firebaseUser ?? auth.currentUser;
    if (!activeUser) return;
    try {
      const token = await activeUser.getIdToken();
      const res = await fetch('/api/admin/categories', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as { custom?: string[] };
        if (Array.isArray(data.custom)) setCustomCategories(data.custom);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  const handleAddCustomCategory = useCallback(
    async (name: string): Promise<string | null> => {
      const activeUser = auth.currentUser;
      if (!activeUser) return null;
      try {
        const token = await activeUser.getIdToken();
        const res = await fetch('/api/admin/categories', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action: 'add', name }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          name?: string;
          custom?: string[];
          message?: string;
          error?: string;
        };
        if (!res.ok) {
          showToast('error', data.error || 'Nu s-a putut adăuga categoria.');
          return null;
        }
        if (Array.isArray(data.custom)) setCustomCategories(data.custom);
        if (data.message) showToast('success', data.message);
        return data.name || name.trim();
      } catch {
        showToast('error', 'Eroare la salvarea categoriei.');
        return null;
      }
    },
    [showToast]
  );

  const handleDeleteCustomCategory = useCallback(
    async (name: string): Promise<boolean> => {
      const activeUser = auth.currentUser;
      if (!activeUser) return false;
      try {
        const token = await activeUser.getIdToken();
        const res = await fetch('/api/admin/categories', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action: 'delete', name }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          custom?: string[];
          message?: string;
          error?: string;
        };
        if (!res.ok) {
          showToast('error', data.error || 'Nu s-a putut șterge categoria.');
          return false;
        }
        if (Array.isArray(data.custom)) setCustomCategories(data.custom);
        if (data.message) showToast('success', data.message);
        return true;
      } catch {
        showToast('error', 'Eroare la ștergerea categoriei.');
        return false;
      }
    },
    [showToast]
  );

  const toCatalogSnapshot = (movie: Movie) => ({
    id: movie.id,
    title: movie.title.trim(),
    slug: movie.slug.trim(),
    year: Number(movie.year) || new Date().getFullYear(),
    genres: Array.isArray(movie.genres) ? movie.genres : [],
    duration: Number(movie.duration) || 0,
    description: movie.description || '',
    cast: movie.cast || '',
    posterUrl: movie.posterUrl || '',
    trailerUrl: movie.trailerUrl || '',
    watchUrl: (movie.watchUrl || '').trim(),
    rating: Number(movie.rating) || 0,
    tmdbId: movie.tmdbId || '',
    status: movie.status,
    createdAtIso:
      movie.createdAt?.toDate?.()?.toISOString?.() || movie.createdAtIso || undefined,
    updatedAtIso:
      movie.updatedAt?.toDate?.()?.toISOString?.() ||
      movie.updatedAtIso ||
      new Date().toISOString(),
  });

  const syncFullCatalogToServer = useCallback(async (movieList: Movie[]) => {
    const activeUser = auth.currentUser;
    if (!activeUser) return;
    const published = movieList
      .filter((m) => m.status === 'publicat' && m.slug.trim() && m.title.trim())
      .map(toCatalogSnapshot);
    if (published.length === 0) return;
    try {
      const token = await activeUser.getIdToken();
      await fetch('/api/admin/movie-extras', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ catalogSync: published }),
      });
    } catch {
      // ignore
    }
  }, []);

  const loadMovies = useCallback(async () => {
    setMoviesLoading(true);
    try {
      const list = await fetchAllMovies();
      setMovies(list);
      void loadSubtitlesMap();
      void syncFullCatalogToServer(list);
    } catch (err) {
      showToast('error', extractFriendlyError(err, 'Nu s-a putut încărca lista de filme.'));
    } finally {
      setMoviesLoading(false);
    }
  }, [loadSubtitlesMap, showToast, syncFullCatalogToServer]);

  // Auth listener + admin authorization + initial catalog fetch
  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!active) return;

      setUser(firebaseUser);
      setAuthReady(true);

      if (!firebaseUser) {
        setAdminStatus('idle');
        setAdminDenyReason(undefined);
        setMovies([]);
        setMoviesLoading(false);
        setView('dashboard');
        setEditingMovie(null);
        return;
      }

      setAdminStatus('checking');
      checkAdminAccess(firebaseUser)
        .then((res) => {
          if (!active) return;
          if (res.isAdmin) {
            setAdminStatus('authorized');
            setAdminDenyReason(undefined);
            // Automatically register the admin's current IP so their own traffic is excluded from analytics
            firebaseUser
              .getIdToken()
              .then((token) =>
                fetch('/api/admin/analytics?days=1', {
                  headers: { Authorization: `Bearer ${token}` },
                  cache: 'no-store',
                })
              )
              .catch(() => {
                // Non-fatal
              });
            void loadSubtitlesMap(firebaseUser);
            void loadCustomCategories(firebaseUser);
            firebaseUser
              .getIdToken()
              .then((token) =>
                fetch('/api/admin/announcements', {
                  headers: { Authorization: `Bearer ${token}` },
                  cache: 'no-store',
                })
              )
              .then((r) => (r.ok ? r.json() : null))
              .then((d: { subscriberCount?: number } | null) => {
                if (active && typeof d?.subscriberCount === 'number') {
                  setPushSubscribersCount(d.subscriberCount);
                }
              })
              .catch(() => undefined);
            firebaseUser
              .getIdToken()
              .then((token) =>
                fetch('/api/admin/site-config', {
                  headers: { Authorization: `Bearer ${token}` },
                  cache: 'no-store',
                })
              )
              .then((r) => (r.ok ? r.json() : null))
              .then((d: { config?: { defaultTheme?: SiteTheme; autoPushOnNewMovie?: boolean } } | null) => {
                if (active && d?.config) {
                  if (
                    d.config.defaultTheme === 'netflix' ||
                    d.config.defaultTheme === 'streamit' ||
                    d.config.defaultTheme === 'dark' ||
                    d.config.defaultTheme === 'light'
                  ) {
                    setSiteTheme(d.config.defaultTheme);
                  }
                  if (typeof d.config.autoPushOnNewMovie === 'boolean') {
                    setAutoPushOnNewMovie(d.config.autoPushOnNewMovie);
                  }
                }
              })
              .catch(() => undefined);
            firebaseUser
              .getIdToken()
              .then((token) =>
                fetch('/api/admin/requests', {
                  headers: { Authorization: `Bearer ${token}` },
                  cache: 'no-store',
                })
              )
              .then((r) => (r.ok ? r.json() : null))
              .then((d: { counts?: { pending?: number } } | null) => {
                if (active && typeof d?.counts?.pending === 'number') {
                  setPendingRequestsCount(d.counts.pending);
                }
              })
              .catch(() => undefined);
            firebaseUser
              .getIdToken()
              .then((token) =>
                fetch('/api/admin/users', {
                  headers: { Authorization: `Bearer ${token}` },
                  cache: 'no-store',
                })
              )
              .then((r) => (r.ok ? r.json() : null))
              .then((d: { total?: number } | null) => {
                if (active && typeof d?.total === 'number') {
                  setUsersCount(d.total);
                }
              })
              .catch(() => undefined);
            firebaseUser
              .getIdToken()
              .then((token) =>
                fetch('/api/admin/contact', {
                  headers: { Authorization: `Bearer ${token}` },
                  cache: 'no-store',
                })
              )
              .then((r) => (r.ok ? r.json() : null))
              .then((d: { unreadCount?: number } | null) => {
                if (active && typeof d?.unreadCount === 'number') {
                  setUnreadContactCount(d.unreadCount);
                }
              })
              .catch(() => undefined);
            firebaseUser
              .getIdToken()
              .then((token) =>
                fetch('/api/admin/series', {
                  headers: { Authorization: `Bearer ${token}` },
                  cache: 'no-store',
                })
              )
              .then((r) => (r.ok ? r.json() : null))
              .then((d: { series?: unknown[] } | null) => {
                if (active && Array.isArray(d?.series)) {
                  setSeriesCount(d.series.length);
                }
              })
              .catch(() => undefined);
            firebaseUser
              .getIdToken()
              .then((token) =>
                fetch('/api/admin/live-users', {
                  headers: { Authorization: `Bearer ${token}` },
                  cache: 'no-store',
                })
              )
              .then((r) => (r.ok ? r.json() : null))
              .then((d: { onlineCount?: number } | null) => {
                if (active && typeof d?.onlineCount === 'number') {
                  setLiveUsersCount(d.onlineCount);
                }
              })
              .catch(() => undefined);
            firebaseUser
              .getIdToken()
              .then((token) =>
                fetch('/api/admin/reports', {
                  headers: { Authorization: `Bearer ${token}` },
                  cache: 'no-store',
                })
              )
              .then((r) => (r.ok ? r.json() : null))
              .then((d: { openCount?: number } | null) => {
                if (active && typeof d?.openCount === 'number') {
                  setOpenReportsCount(d.openCount);
                }
              })
              .catch(() => undefined);
            setMoviesLoading(true);
            fetchAllMovies()
              .then(async (list) => {
                if (!active) return;
                setMovies(list);
                // Best-effort silent recovery of any legacy Firestore movies missing from local VPS store
                const localSlugs = new Set(list.map((m) => m.slug.toLowerCase()));
                const legacy = await tryRecoverFromFirestoreOnce();
                if (!active || legacy.length === 0) return;
                const missing = legacy.filter(
                  (m) => m.slug && !localSlugs.has(m.slug.toLowerCase())
                );
                if (missing.length > 0) {
                  const merged = await mergeMoviesIntoServer(missing).catch(() => null);
                  if (active && merged && merged.added > 0) {
                    setMovies(merged.movies);
                    showToast(
                      'success',
                      `S-au recuperat și mutat pe VPS ${merged.added} filme din Firestore!`
                    );
                  }
                }
              })
              .catch((err) => {
                if (!active) return;
                showToast('error', extractFriendlyError(err, 'Nu s-a putut încărca lista de filme.'));
              })
              .finally(() => {
                if (active) setMoviesLoading(false);
              });
          } else {
            setAdminStatus('denied');
            setAdminDenyReason(res.reason);
          }
        })
        .catch(() => {
          if (!active) return;
          setAdminStatus('denied');
          setAdminDenyReason('not-admin');
        });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadCustomCategories, loadSubtitlesMap, showToast]);

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setMobileMenuOpen(false);
    } catch {
      showToast('error', 'Eroare la deconectare. Încearcă din nou.');
    }
  };

  const openDashboard = () => {
    setView('dashboard');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const openLiveUsers = () => {
    setView('live-users');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const openAnalytics = () => {
    setView('analytics');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const openAnnouncements = () => {
    setView('announcements');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const openPremium = () => {
    setView('premium');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const openDonations = () => {
    setView('donations');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const openChatMod = () => {
    setView('chat');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const openUsers = () => {
    setView('users');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const openContactInbox = () => {
    setView('contact');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const openSeries = () => {
    setView('series');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const openCategories = () => {
    setView('categories');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const openComments = () => {
    setView('comments');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const openRequests = () => {
    setView('requests');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const openReports = () => {
    setView('reports');
    setEditingMovie(null);
    setFormServerError(null);
    setMobileMenuOpen(false);
  };

  const invalidateCatalogCache = useCallback(
    async (movieSnapshot?: {
      id: string;
      title: string;
      slug: string;
      year: number;
      genres: string[];
      duration: number;
      description: string;
      cast: string;
      posterUrl: string;
      trailerUrl: string;
      watchUrl: string;
      rating: number;
      tmdbId: string;
      status?: string;
      createdAtIso?: string;
    }) => {
      const activeUser = auth.currentUser;
      if (!activeUser) return;
      try {
        const token = await activeUser.getIdToken();
        await fetch('/api/admin/movie-extras', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(
            movieSnapshot ? { movieSnapshot } : { invalidateOnly: true }
          ),
        });
      } catch {
        // ignore
      }
    },
    []
  );

  const removeMovieFromServerCache = useCallback(
    async (target: { id: string; slug: string }) => {
      const activeUser = auth.currentUser;
      if (!activeUser) return;
      try {
        const token = await activeUser.getIdToken();
        await fetch('/api/admin/movie-extras', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ removeMovie: target }),
        });
      } catch {
        // ignore
      }
    },
    []
  );

  const openCreateForm = () => {
    setEditingMovie(null);
    setFormServerError(null);
    setView('create');
    setMobileMenuOpen(false);
  };

  const openEditForm = (movie: Movie) => {
    setEditingMovie(movie);
    setFormServerError(null);
    setView('edit');
    setMobileMenuOpen(false);
  };

  const syncMoviesToSilTv = useCallback(
    async (
      moviePayloads: Array<{
        title: string;
        slug: string;
        year: number | string;
        genres: string[];
        duration: number | string;
        description: string;
        cast: string;
        posterUrl: string;
        trailerUrl: string;
        watchUrl: string;
        rating: number | string;
        status: string;
      }>,
      firebaseUser?: User | null
    ): Promise<{
      ok: boolean;
      skipped?: boolean;
      created?: number;
      updated?: number;
      subtitlesSynced?: number;
      errors?: string[];
      message?: string;
      error?: string;
    }> => {
      const activeUser = firebaseUser ?? auth.currentUser;
      if (!activeUser || moviePayloads.length === 0) return { ok: false, skipped: true };
      try {
        const token = await activeUser.getIdToken();
        const res = await fetch("/api/admin/sync-siltv", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ movies: moviePayloads }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          skipped?: boolean;
          created?: number;
          updated?: number;
          subtitlesSynced?: number;
          errors?: string[];
          message?: string;
          error?: string;
        } | null;
        return {
          ok: Boolean(res.ok && data?.ok),
          skipped: data?.skipped,
          created: Number(data?.created || 0),
          updated: Number(data?.updated || 0),
          subtitlesSynced: Number(data?.subtitlesSynced || 0),
          errors: Array.isArray(data?.errors) ? data.errors : [],
          message: data?.message,
          error: data?.error || (!res.ok ? `Eroare HTTP ${res.status}` : undefined),
        };
      } catch {
        return { ok: false, error: "Nu s-a putut contacta serverul SilTV." };
      }
    },
    []
  );

  const handleBulkSyncSilTv = useCallback(async () => {
    const syncable = movies.filter((m) => m.watchUrl.trim().length > 0);
    if (syncable.length === 0) {
      showToast("error", "Nu există filme cu link video pentru sincronizare pe SilTV.");
      return;
    }
    setSyncingSilTv(true);
    setSyncSilTvLabel(`0/${syncable.length}`);
    const BATCH_SIZE = 5;
    let totalCreated = 0;
    let totalUpdated = 0;
    let totalSubs = 0;
    const allErrors: string[] = [];

    try {
      for (let i = 0; i < syncable.length; i += BATCH_SIZE) {
        const chunk = syncable.slice(i, i + BATCH_SIZE);
        setSyncSilTvLabel(`${Math.min(i + chunk.length, syncable.length)}/${syncable.length}`);
        const result = await syncMoviesToSilTv(
          chunk.map((m) => ({
            title: m.title,
            slug: m.slug,
            year: m.year,
            genres: m.genres,
            duration: m.duration,
            description: m.description,
            cast: m.cast,
            posterUrl: m.posterUrl,
            trailerUrl: m.trailerUrl,
            watchUrl: m.watchUrl,
            rating: m.rating,
            status: m.status,
          }))
        );
        if (result.skipped) {
          showToast("error", result.message || "SILTV_SYNC_URL nu este configurat pe server.");
          return;
        }
        totalCreated += result.created || 0;
        totalUpdated += result.updated || 0;
        totalSubs += result.subtitlesSynced || 0;
        if (result.errors && result.errors.length > 0) {
          allErrors.push(...result.errors);
        } else if (!result.ok && result.error) {
          allErrors.push(result.error);
        }
      }

      const syncedTotal = totalCreated + totalUpdated;
      if (syncedTotal > 0) {
        showToast(
          "success",
          `Sincronizare SilTV completă: ${totalCreated} adăugate, ${totalUpdated} actualizate${totalSubs > 0 ? `, ${totalSubs} subtitrări` : ""}${allErrors.length > 0 ? `, ${allErrors.length} erori` : ""}.`
        );
      } else {
        showToast("error", allErrors[0] || "Sincronizarea pe SilTV nu a reușit.");
      }
    } finally {
      setSyncingSilTv(false);
      setSyncSilTvLabel("");
    }
  }, [movies, showToast, syncMoviesToSilTv]);

  const handleSubtitleUpdated = useCallback(
    (slug: string, sub: SubtitlePublicInfo | null) => {
      const key = slug.trim().toLowerCase();
      setSubtitlesMap((prev) => {
        const next = { ...prev };
        if (sub) next[key] = sub;
        else delete next[key];
        return next;
      });
      if (sub) {
        const target = movies.find((m) => m.slug.trim().toLowerCase() === key);
        if (target && target.watchUrl.trim()) {
          void syncMoviesToSilTv([
            {
              title: target.title,
              slug: target.slug,
              year: target.year,
              genres: target.genres,
              duration: target.duration,
              description: target.description,
              cast: target.cast,
              posterUrl: target.posterUrl,
              trailerUrl: target.trailerUrl,
              watchUrl: target.watchUrl,
              rating: target.rating,
              status: target.status,
            },
          ]);
        }
      }
    },
    [movies, syncMoviesToSilTv]
  );

  const updateSiteConfigRemote = useCallback(
    async (patch: { defaultTheme?: SiteTheme; autoPushOnNewMovie?: boolean }) => {
      if (!user) return;
      setConfigSaving(true);
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/admin/site-config', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(patch),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          config?: { defaultTheme?: SiteTheme; autoPushOnNewMovie?: boolean };
          message?: string;
          error?: string;
        };
        if (!res.ok) {
          showToast('error', data.error || 'Nu s-au putut salva setările site-ului.');
          return;
        }
        if (data.config) {
          if (
            data.config.defaultTheme === 'netflix' ||
            data.config.defaultTheme === 'streamit' ||
            data.config.defaultTheme === 'dark' ||
            data.config.defaultTheme === 'light'
          ) {
            setSiteTheme(data.config.defaultTheme);
            applyTheme(data.config.defaultTheme);
          }
          if (typeof data.config.autoPushOnNewMovie === 'boolean') {
            setAutoPushOnNewMovie(data.config.autoPushOnNewMovie);
          }
        }
        if (data.message) showToast('success', data.message);
      } catch {
        showToast('error', 'Eroare de rețea la salvarea setărilor.');
      } finally {
        setConfigSaving(false);
      }
    },
    [showToast, user]
  );

  const handleToggleAutoPush = useCallback(() => {
    void updateSiteConfigRemote({ autoPushOnNewMovie: !autoPushOnNewMovie });
  }, [autoPushOnNewMovie, updateSiteConfigRemote]);

  const handleSaveMovie = async (
    data: MovieFormData,
    subtitleOptions: MovieSubmitSubtitleOptions
  ) => {
    if (!user) return;
    setSaving(true);
    setFormServerError(null);

    try {
      let preparedData = data;
      let resolvedExtras = subtitleOptions.tmdbExtras;
      const isAdultFilm = isEroticMovie(data);

      // Auto-enrich missing TMDB metadata + IMDb rating on Save if omitted in form
      if (
        (!preparedData.tmdbId.trim() ||
          !preparedData.posterUrl.trim() ||
          !preparedData.description.trim()) &&
        preparedData.title.trim().length >= 2
      ) {
        try {
          const token = await user.getIdToken();
          const params = new URLSearchParams();
          if (preparedData.tmdbId.trim()) {
            params.set('input', preparedData.tmdbId.trim());
          } else {
            params.set('query', preparedData.title.trim());
            if (/^\d{4}$/.test(preparedData.year.trim())) {
              params.set('year', preparedData.year.trim());
            }
          }
          if (isAdultFilm) {
            params.set('includeAdult', '1');
          }
          const tmdbRes = await fetch(`/api/tmdb?${params.toString()}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (tmdbRes.ok) {
            const tmdb = (await tmdbRes.json()) as {
              tmdbId?: string;
              year?: number;
              genres?: string[];
              duration?: number;
              description?: string;
              cast?: string;
              posterUrl?: string;
              backdropUrl?: string;
              trailerUrl?: string;
              rating?: number;
              country?: string;
              audioLanguage?: string;
              releaseDate?: string;
            };
            const mergedGenres =
              Array.isArray(tmdb.genres) && tmdb.genres.length > 0 && preparedData.genres.length === 0
                ? tmdb.genres.slice(0, MOVIE_CONSTRAINTS.GENRES_MAX)
                : preparedData.genres;
            preparedData = {
              ...preparedData,
              year:
                subtitleOptions.autoYearPlaceholder || !preparedData.year.trim()
                  ? tmdb.year
                    ? String(tmdb.year)
                    : preparedData.year
                  : preparedData.year.trim(),
              genres: isAdultFilm
                ? Array.from(new Set(['Erotic 18+', ...mergedGenres])).slice(
                    0,
                    MOVIE_CONSTRAINTS.GENRES_MAX
                  )
                : mergedGenres,
              duration:
                Number(preparedData.duration) > 0
                  ? preparedData.duration
                  : String(tmdb.duration || 0),
              description: (preparedData.description.trim() || tmdb.description || '').slice(
                0,
                MOVIE_CONSTRAINTS.DESCRIPTION_MAX
              ),
              cast: (preparedData.cast.trim() || tmdb.cast || '').slice(
                0,
                MOVIE_CONSTRAINTS.CAST_MAX
              ),
              posterUrl: (preparedData.posterUrl.trim() || tmdb.posterUrl || '').slice(
                0,
                MOVIE_CONSTRAINTS.URL_MAX
              ),
              trailerUrl: (preparedData.trailerUrl.trim() || tmdb.trailerUrl || '').slice(
                0,
                MOVIE_CONSTRAINTS.URL_MAX
              ),
              rating:
                Number(preparedData.rating) > 0
                  ? preparedData.rating
                  : String(tmdb.rating || 0),
              tmdbId: preparedData.tmdbId.trim() || tmdb.tmdbId || '',
            };
            if (!resolvedExtras) {
              resolvedExtras = {
                backdropUrl: tmdb.backdropUrl || undefined,
                country: tmdb.country || undefined,
                audioLanguage: tmdb.audioLanguage || undefined,
                releaseDate: tmdb.releaseDate || undefined,
              };
            }
          }
        } catch {
          // Proceed saving the form even if TMDB auto-lookup fails
        }
      }

      let successMsg = '';
      if (view === 'edit' && editingMovie) {
        await updateMovie(editingMovie.id, preparedData);
        successMsg = `Filmul „${preparedData.title.trim()}” a fost actualizat.`;
      } else {
        await createMovie(preparedData, user.uid);
        successMsg = `Filmul „${preparedData.title.trim()}” a fost adăugat în catalog.`;
        if (
          preparedData.status === 'publicat' &&
          autoPushOnNewMovie &&
          preparedData.slug &&
          !isEroticMovie(preparedData)
        ) {
          try {
            const token = await user.getIdToken();
            const pushRes = await fetch('/api/admin/announcements', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                action: 'notifyNewMovie',
                title: preparedData.title.trim(),
                slug: preparedData.slug,
                year: preparedData.year,
              }),
            });
            if (pushRes.ok) {
              const pushData = (await pushRes.json()) as { skipped?: boolean };
              if (!pushData.skipped) {
                successMsg += ' Notificare push activată automat pentru vizitatori!';
              }
            }
          } catch {
            // Movie already saved cleanly
          }
        }
      }

      if (
        preparedData.slug &&
        resolvedExtras &&
        (resolvedExtras.backdropUrl ||
          resolvedExtras.country ||
          resolvedExtras.audioLanguage ||
          resolvedExtras.releaseDate)
      ) {
        try {
          const token = await user.getIdToken();
          await fetch('/api/admin/movie-extras', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              slug: preparedData.slug,
              ...resolvedExtras,
            }),
          });
        } catch {
          // optional extras
        }
      }

      if (preparedData.slug && subtitleOptions.manualSubtitleFile) {
        try {
          const token = await user.getIdToken();
          const contentBase64 = await readFileAsBase64(subtitleOptions.manualSubtitleFile);
          const upRes = await fetch('/api/admin/subtitles', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              action: 'upload',
              slug: preparedData.slug,
              filename: subtitleOptions.manualSubtitleFile.name,
              language: 'ro',
              contentBase64,
            }),
          });
          if (upRes.ok) {
            const upData = (await upRes.json()) as { subtitle?: SubtitlePublicInfo };
            if (upData.subtitle) handleSubtitleUpdated(preparedData.slug, upData.subtitle);
            successMsg += ' Subtitrarea a fost atașată.';
          }
        } catch {
          // Movie already saved cleanly; subtitle can be uploaded from Catalog anytime
        }
      } else if (preparedData.slug && subtitleOptions.autoFetchSubtitle) {
        try {
          const token = await user.getIdToken();
          const autoRes = await fetch('/api/admin/subtitles', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              action: 'auto_fetch',
              slug: preparedData.slug,
              title: preparedData.title.trim(),
              year: Number(preparedData.year) || undefined,
              tmdbId: preparedData.tmdbId.trim(),
              allowTranslateFallback: true,
            }),
          });
          if (autoRes.ok) {
            const autoData = (await autoRes.json()) as {
              found?: boolean;
              subtitle?: SubtitlePublicInfo | null;
              providerLabel?: string;
            };
            if (autoData.found && autoData.subtitle) {
              handleSubtitleUpdated(preparedData.slug, autoData.subtitle);
              successMsg += ` Subtitrare RO atașată automat (${autoData.providerLabel || 'online'})!`;
            } else {
              successMsg += ' (Nu s-a găsit subtitrare online momentan — o poți încărca din Catalog.)';
            }
          }
        } catch {
          // Movie already saved cleanly; subtitle can be fetched from Catalog anytime
        }
      }

      if (preparedData.watchUrl.trim()) {
        const syncRes = await syncMoviesToSilTv(
          [
            {
              title: preparedData.title.trim(),
              slug: preparedData.slug,
              year: preparedData.year,
              genres: preparedData.genres,
              duration: preparedData.duration,
              description: preparedData.description,
              cast: preparedData.cast,
              posterUrl: preparedData.posterUrl,
              trailerUrl: preparedData.trailerUrl,
              watchUrl: preparedData.watchUrl.trim(),
              rating: preparedData.rating,
              status: preparedData.status,
            },
          ],
          user
        );
        if (syncRes.ok) {
          successMsg += " Sincronizat automat și pe SilTV.";
        }
      }

      await invalidateCatalogCache({
        id: editingMovie?.id || preparedData.slug,
        title: preparedData.title.trim(),
        slug: preparedData.slug,
        year: Number(preparedData.year) || new Date().getFullYear(),
        genres: preparedData.genres,
        duration: Number(preparedData.duration) || 0,
        description: preparedData.description,
        cast: preparedData.cast,
        posterUrl: preparedData.posterUrl,
        trailerUrl: preparedData.trailerUrl,
        watchUrl: preparedData.watchUrl.trim(),
        rating: Number(preparedData.rating) || 0,
        tmdbId: preparedData.tmdbId,
        status: preparedData.status,
        createdAtIso: editingMovie
          ? editingMovie.createdAt?.toDate?.()?.toISOString?.() ||
            editingMovie.createdAtIso ||
            undefined
          : new Date().toISOString(),
      });
      showToast('success', successMsg);
      await loadMovies();
      openDashboard();
    } catch (err) {
      const msg = extractFriendlyError(err, 'Nu s-a putut salva filmul.');
      setFormServerError(msg);
      showToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleEnrichSingleMovie = async (movie: Movie) => {
    if (!user) return;
    setEnrichingId(movie.id);
    try {
      const token = await user.getIdToken();
      const result = await enrichSingleMovieFromTmdb(movie, token);
      const refreshedList = await fetchAllMovies();
      setMovies(refreshedList);
      void loadSubtitlesMap();
      const updated = refreshedList.find((m) => m.id === movie.id);
      if (updated) {
        await invalidateCatalogCache(toCatalogSnapshot(updated));
      }
      let silTvSuffix = '';
      if (updated && updated.watchUrl.trim()) {
        const syncRes = await syncMoviesToSilTv(
          [
            {
              title: updated.title,
              slug: updated.slug,
              year: updated.year,
              genres: updated.genres,
              duration: updated.duration,
              description: updated.description,
              cast: updated.cast,
              posterUrl: updated.posterUrl,
              trailerUrl: updated.trailerUrl,
              watchUrl: updated.watchUrl,
              rating: updated.rating,
              status: updated.status,
            },
          ],
          user
        );
        if (syncRes.ok) silTvSuffix = ' (+ sincronizat pe SilTV)';
      }
      showToast('success', `Actualizat „${movie.title}”: ${result.detail}${silTvSuffix}`);
    } catch (err) {
      showToast('error', extractFriendlyError(err, `Nu s-au putut prelua date din TMDB pentru „${movie.title}”.`));
    } finally {
      setEnrichingId(null);
    }
  };

  const handleToggleStatus = async (movie: Movie) => {
    const nextStatus = movie.status === 'publicat' ? 'ciorna' : 'publicat';
    setTogglingId(movie.id);
    try {
      await toggleMovieStatus(movie.id, nextStatus);
      setMovies((prev) =>
        prev.map((m) => (m.id === movie.id ? { ...m, status: nextStatus } : m))
      );
      if (movie.watchUrl.trim()) {
        void syncMoviesToSilTv([
          {
            title: movie.title,
            slug: movie.slug,
            year: movie.year,
            genres: movie.genres,
            duration: movie.duration,
            description: movie.description,
            cast: movie.cast,
            posterUrl: movie.posterUrl,
            trailerUrl: movie.trailerUrl,
            watchUrl: movie.watchUrl,
            rating: movie.rating,
            status: nextStatus,
          },
        ]);
      }
      await invalidateCatalogCache(toCatalogSnapshot({ ...movie, status: nextStatus }));
      showToast(
        'success',
        nextStatus === 'publicat'
          ? `Filmul „${movie.title}” a fost publicat.`
          : `Filmul „${movie.title}” a fost ascuns (mutat în ciorne).`
      );
    } catch (err) {
      showToast('error', extractFriendlyError(err, 'Nu s-a putut modifica statusul filmului.'));
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async (movie: Movie) => {
    setDeleting(true);
    try {
      await deleteMovie(movie.id);
      setMovies((prev) => prev.filter((m) => m.id !== movie.id));
      setMovieToDelete(null);
      await removeMovieFromServerCache({ id: movie.id, slug: movie.slug });
      showToast('success', `Filmul „${movie.title}” a fost șters definitiv.`);
    } catch (err) {
      showToast('error', extractFriendlyError(err, 'Nu s-a putut șterge filmul.'));
    } finally {
      setDeleting(false);
    }
  };

  // Gate 1: Auth loading
  if (!authReady || (user && (adminStatus === 'idle' || adminStatus === 'checking'))) {
    return (
      <div className="min-h-screen bg-[#0A0B0E] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-rose-500" />
          <span>Se verifică sesiunea de administrare...</span>
        </div>
      </div>
    );
  }

  // Gate 2: No authenticated user -> show ONLY login screen
  if (!user) {
    return <LoginScreen />;
  }

  // Gate 3: Non-admin or unverified user -> explicit access denied screen
  if (adminStatus === 'denied') {
    return <AccessDeniedScreen user={user} reason={adminDenyReason} />;
  }

  // Gate 4: Authorized admin workspace
  const breadcrumbLabel =
    view === 'dashboard'
      ? 'Catalog filme'
      : view === 'series'
        ? 'Seriale & Episoade'
      : view === 'announcements'
        ? 'Anunțuri & Push'
      : view === 'premium'
        ? 'Premium Gratuit'
      : view === 'donations'
        ? 'Donații & Metode de plată'
      : view === 'chat'
        ? 'Moderare Chat'
      : view === 'users'
        ? 'Utilizatori înregistrați'
      : view === 'live-users'
        ? 'Utilizatori activi (live)'
      : view === 'contact'
        ? 'Mesaje Contact'
      : view === 'categories'
        ? 'Categorii & Genuri'
        : view === 'comments'
          ? 'Comentarii'
          : view === 'requests'
            ? 'Cereri filme'
            : view === 'reports'
              ? 'Raportări filme'
            : view === 'analytics'
              ? 'Statistici utilizatori'
              : view === 'create'
                ? 'Adaugă film'
                : 'Editează film';

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-zinc-100 flex">
      {/* Mobile Sidebar Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-60 shrink-0 bg-[#111318] border-r border-white/[0.08] flex flex-col justify-between transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.08]">
            <button
              type="button"
              onClick={openDashboard}
              className="inline-flex items-center gap-2.5 font-display text-base font-bold tracking-tight text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Film className="w-4 h-4 text-rose-500 shrink-0" />
              ZonaFilme
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Închide meniul"
              className="p-1 text-zinc-400 hover:text-zinc-100 lg:hidden cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav aria-label="Navigare administrare" className="p-3 space-y-1">
            <button
              type="button"
              onClick={openDashboard}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'dashboard'
                  ? 'bg-white/[0.06] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <LayoutList className="w-4 h-4 shrink-0" />
              Catalog filme
            </button>

            <button
              type="button"
              onClick={openSeries}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'series'
                  ? 'bg-white/[0.06] text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Tv className="w-4 h-4 shrink-0" />
                Seriale
              </span>
              {seriesCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-[10px] font-extrabold font-mono tabular-nums">
                  {seriesCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={openAnnouncements}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'announcements'
                  ? 'bg-white/[0.06] text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <Bell className="w-4 h-4 shrink-0" />
              <span className="flex-1 text-left">Anunțuri & Push</span>
              {pushSubscribersCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold font-mono">
                  {pushSubscribersCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={openPremium}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'premium'
                  ? 'bg-white/[0.06] text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <Crown className="w-4 h-4 shrink-0 text-amber-400" />
              <span className="flex-1 text-left">Premium Gratuit</span>
            </button>

            <button
              type="button"
              onClick={openDonations}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'donations'
                  ? 'bg-white/[0.06] text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <HandHeart className="w-4 h-4 shrink-0 text-amber-400" />
              <span className="flex-1 text-left">Donații</span>
            </button>

            <button
              type="button"
              onClick={openChatMod}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'chat'
                  ? 'bg-white/[0.06] text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <MessagesSquare className="w-4 h-4 shrink-0" />
              Chat public
            </button>

            <button
              type="button"
              onClick={openUsers}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'users'
                  ? 'bg-white/[0.06] text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Users className="w-4 h-4 shrink-0" />
                Utilizatori
              </span>
              {usersCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-[10px] font-extrabold font-mono tabular-nums">
                  {usersCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={openContactInbox}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'contact'
                  ? 'bg-white/[0.06] text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Mail className="w-4 h-4 shrink-0" />
                Mesaje Contact
              </span>
              {unreadContactCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-zinc-950 text-[10px] font-extrabold font-mono tabular-nums">
                  {unreadContactCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={openCategories}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'categories'
                  ? 'bg-white/[0.06] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <Tags className="w-4 h-4 shrink-0" />
              Categorii & Genuri
            </button>

            <button
              type="button"
              onClick={openComments}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'comments'
                  ? 'bg-white/[0.06] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              Comentarii
            </button>

            <button
              type="button"
              onClick={openRequests}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'requests'
                  ? 'bg-white/[0.06] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <MessageSquarePlus className="w-4 h-4 shrink-0" />
                Cereri filme
              </span>
              {pendingRequestsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-zinc-950 text-[10px] font-extrabold font-mono tabular-nums">
                  {pendingRequestsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={openReports}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'reports'
                  ? 'bg-white/[0.06] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Flag className="w-4 h-4 shrink-0" />
                Raportări filme
              </span>
              {openReportsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold font-mono tabular-nums">
                  {openReportsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={openLiveUsers}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'live-users'
                  ? 'bg-white/[0.06] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="relative flex h-2.5 w-2.5 shrink-0 ml-0.5 mr-0.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                </span>
                <span className="truncate">Utilizatori activi</span>
              </span>
              {liveUsersCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-extrabold font-mono tabular-nums">
                  {liveUsersCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={openAnalytics}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'analytics'
                  ? 'bg-white/[0.06] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              Statistici utilizatori
            </button>

            <button
              type="button"
              onClick={openCreateForm}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                view === 'create'
                  ? 'bg-white/[0.06] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
              }`}
            >
              <Plus className="w-4 h-4 shrink-0" />
              Adaugă film
            </button>

            <div className="pt-3 mt-2 border-t border-white/[0.06] space-y-2.5 px-1">
              <div>
                <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500 px-2 mb-1.5">
                  <Palette className="w-3 h-3 text-[#e50914]" />
                  Temă site (global)
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    { id: 'netflix', label: 'Netflix', dot: 'bg-[#e50914]' },
                    { id: 'streamit', label: 'Streamit', dot: 'bg-[#e50914] ring-2 ring-[#ecba12]' },
                    { id: 'dark', label: 'Zona', dot: 'bg-[#f5b800]' },
                    { id: 'light', label: 'Luminos', dot: 'bg-white border border-zinc-400' },
                  ] as const).map((opt) => {
                    const activeOpt = siteTheme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={configSaving}
                        onClick={() => void updateSiteConfigRemote({ defaultTheme: opt.id })}
                        className={`flex flex-col items-center gap-1 px-1.5 py-1.5 rounded-lg border text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                          activeOpt
                            ? 'bg-white/[0.09] border-white/25 text-white'
                            : 'bg-[#171A21]/60 border-white/[0.06] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
                        }`}
                      >
                        <span className={`w-2.5 h-2.5 rounded-full ${opt.dot}`} />
                        <span className="truncate max-w-full">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                disabled={configSaving}
                onClick={handleToggleAutoPush}
                aria-pressed={autoPushOnNewMovie}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                  autoPushOnNewMovie
                    ? 'bg-[#e50914]/15 border-[#e50914]/45 text-red-100'
                    : 'bg-[#171A21]/60 border-white/[0.06] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span className="min-w-0">
                  <span className="block text-[11px] font-bold leading-tight">
                    Auto-Push la film nou
                  </span>
                  <span className="block text-[9px] text-zinc-400 leading-tight mt-0.5">
                    Alertă live fără accept + push
                  </span>
                </span>
                <span
                  className={`w-8 h-[18px] rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                    autoPushOnNewMovie ? 'bg-[#e50914] justify-end' : 'bg-zinc-700 justify-start'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow" />
                </span>
              </button>
            </div>

            <div className="pt-2 mt-2 border-t border-white/[0.06]">
              <Link
                href="/"
                className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03] rounded-lg transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-4 h-4 shrink-0" />
                Vezi site-ul public
              </Link>
            </div>
          </nav>
        </div>

        {/* Account & Sign Out */}
        <div className="p-4 border-t border-white/[0.08] space-y-3">
          <div className="min-w-0">
            <p className="text-xs text-zinc-500">Administrator</p>
            <p className="text-xs font-medium text-zinc-300 truncate mt-0.5" title={user.email || ''}>
              {user.email}
            </p>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-zinc-300 bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Deconectare
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header Bar (Contextual breadcrumb + 1 primary action) */}
        <header className="sticky top-0 z-30 h-16 bg-[#0A0B0E]/90 backdrop-blur-md border-b border-white/[0.08] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Deschide meniul"
              className="p-2 -ml-2 text-zinc-400 hover:text-zinc-100 lg:hidden cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-zinc-500 hidden sm:inline whitespace-nowrap">ZonaFilme</span>
              <span className="text-zinc-600 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-zinc-100 truncate">
                {breadcrumbLabel}
              </h1>
            </div>
          </div>

          <div className="shrink-0">
            {view === 'series' ? (
              <button
                type="button"
                onClick={openDashboard}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-zinc-200 bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Catalog filme
              </button>
            ) : view === 'dashboard' ||
            view === 'live-users' ||
            view === 'analytics' ||
            view === 'categories' ||
            view === 'comments' ||
            view === 'requests' ||
            view === 'reports' ? (
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 active:bg-rose-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Adaugă film
              </button>
            ) : (
              <button
                type="button"
                onClick={openDashboard}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-zinc-200 bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Înapoi la listă
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-8 py-6 sm:py-8">
          {view === 'dashboard' ? (
            <MovieDashboard
              movies={movies}
              subtitlesMap={subtitlesMap}
              loading={moviesLoading}
              syncingSilTv={syncingSilTv}
              syncSilTvLabel={syncSilTvLabel}
              togglingId={togglingId}
              enrichingId={enrichingId}
              onRefresh={loadMovies}
              onSyncSilTv={handleBulkSyncSilTv}
              onOpenTmdbEnricher={() => setShowTmdbEnricher(true)}
              onEnrichSingleMovie={handleEnrichSingleMovie}
              onManageSubtitle={setSubtitleMovie}
              onAddNew={openCreateForm}
              onEdit={openEditForm}
              onToggleStatus={handleToggleStatus}
              onRequestDelete={setMovieToDelete}
            />
          ) : view === 'announcements' ? (
            <AdminAnnouncementsPanel user={user} onNotify={showToast} autoPushOnNewMovie={autoPushOnNewMovie} onToggleAutoPush={handleToggleAutoPush} configSaving={configSaving} onSubscriberCountChange={setPushSubscribersCount} />
          ) : view === 'premium' ? (
            <AdminPremiumPanel user={user} onNotify={showToast} />
          ) : view === 'donations' ? (
            <AdminDonationsPanel user={user} onNotify={showToast} />
          ) : view === 'chat' ? (
            <AdminChatPanel user={user} onNotify={showToast} />
          ) : view === 'users' ? (
            <AdminUsersPanel user={user} onNotify={showToast} onCountChange={setUsersCount} />
          ) : view === 'contact' ? (
            <AdminContactPanel user={user} onNotify={showToast} onUnreadChange={setUnreadContactCount} />
          ) : view === 'series' ? (
            <AdminSeriesPanel
              user={user}
              onNotify={showToast}
              onCountChange={setSeriesCount}
            />
          ) : view === 'categories' ? (
            <AdminCategoriesPanel
              movies={movies}
              customCategories={customCategories}
              onAddCategory={handleAddCustomCategory}
              onDeleteCategory={handleDeleteCustomCategory}
            />
          ) : view === 'comments' ? (
            <AdminCommentsPanel onNotify={showToast} />
          ) : view === 'requests' ? (
            <AdminRequestsPanel
              movies={movies}
              onNotify={showToast}
              onPendingCountChange={setPendingRequestsCount}
            />
          ) : view === 'reports' ? (
            <AdminReportsPanel
              onNotify={showToast}
              onOpenCountChange={setOpenReportsCount}
            />
          ) : view === 'live-users' ? (
            <AdminLiveUsersPanel
              user={user}
              onNotify={showToast}
              onCountChange={setLiveUsersCount}
            />
          ) : view === 'analytics' ? (
            <AdminAnalyticsPanel onNotify={showToast} />
          ) : (
            <MovieForm
              key={editingMovie ? `edit-${editingMovie.id}` : 'create-new'}
              initialMovie={view === 'edit' ? editingMovie : null}
              currentSubtitle={
                view === 'edit' && editingMovie
                  ? subtitlesMap[editingMovie.slug.toLowerCase()] ?? null
                  : null
              }
              customCategories={customCategories}
              saving={saving}
              serverError={formServerError}
              onCancel={openDashboard}
              onAddCustomCategory={handleAddCustomCategory}
              onOpenSubtitleManager={setSubtitleMovie}
              onSubmit={handleSaveMovie}
            />
          )}
        </main>
      </div>

      {/* TMDB Bulk Enricher Modal */}
      {showTmdbEnricher && (
        <AdminTmdbEnricherModal
          movies={movies}
          onClose={() => setShowTmdbEnricher(false)}
          onFinished={loadMovies}
          onNotify={showToast}
        />
      )}

      {/* Subtitle Manager Modal */}
      {subtitleMovie && (
        <SubtitleManagerModal
          key={subtitleMovie.id}
          movie={subtitleMovie}
          currentSubtitle={subtitlesMap[subtitleMovie.slug.toLowerCase()] ?? null}
          onClose={() => setSubtitleMovie(null)}
          onSubtitleUpdated={handleSubtitleUpdated}
          onNotify={showToast}
        />
      )}

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        movie={movieToDelete}
        deleting={deleting}
        onCancel={() => setMovieToDelete(null)}
        onConfirm={handleConfirmDelete}
      />

      {/* Toast Feedback */}
      <ToastNotification toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export function AdminApp() {
  return (
    <ErrorBoundary>
      <AdminAppInner />
    </ErrorBoundary>
  );
}
