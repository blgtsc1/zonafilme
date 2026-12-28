'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BarChart2,
  Bell,
  BellOff,
  Check,
  Copy,
  Heart,
  History,
  Home,
  LayoutGrid,
  Loader2,
  LogOut,
  MessageCircle,
  MessageSquarePlus,
  Moon,
  Palette,
  Search,
  Share2,
  Shield,
  Star,
  Sun,
  Tv,
  User,
  X,
} from 'lucide-react';
import {
  applyTheme,
  getStoredTheme,
  type SiteTheme,
  THEME_CHANGE_EVENT,
} from '@/lib/userLibrary';
import { useChatActivity } from '@/lib/useChatActivity';
import { useUserAuth } from './UserAuthProvider';

export type BottomNavTab =
  | 'home'
  | 'series'
  | 'chat'
  | 'genres'
  | 'top'
  | 'favorites'
  | 'history'
  | 'request'
  | 'none';

interface SearchSuggestion {
  kind?: 'movie' | 'series';
  href?: string;
  slug: string;
  title: string;
  year: number;
  rating: number;
  posterUrl: string;
  genres: string[];
  hasSubtitle?: boolean;
  episodeCount?: number;
}

interface SiteHeaderProps {
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  onResetHome?: () => void;
  activeNav?: BottomNavTab;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

async function subscribeBrowserPush(): Promise<'subscribed' | 'denied' | 'unsupported' | 'error'> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return 'unsupported';
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return 'denied';
    const annRes = await fetch('/api/announcements', { cache: 'no-store' });
    const annData = (await annRes.json()) as { vapidPublicKey?: string };
    if (!annData.vapidPublicKey) return 'error';

    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(annData.vapidPublicKey),
    });
    const saveRes = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: sub.toJSON() }),
    });
    return saveRes.ok ? 'subscribed' : 'error';
  } catch {
    return 'error';
  }
}

async function unsubscribeBrowserPush(): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await fetch('/api/push/subscribe', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
      await sub.unsubscribe();
    }
    return true;
  } catch {
    return false;
  }
}

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 sm:gap-2 font-display text-base sm:text-xl font-extrabold tracking-tight shrink-0">
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#12141b] border border-[#f5b800]/60 text-[#f5b800] text-sm font-black shadow-sm shrink-0">
        Z
      </span>
      <span className="whitespace-nowrap">
        <span className="text-[var(--zf-text)]">Zona</span>
        <span className="text-[var(--zf-accent-text)]">Filme</span>
        <span
          className={
            compact
              ? 'hidden min-[380px]:inline text-[var(--zf-muted)] font-semibold text-xs sm:text-base'
              : 'text-[var(--zf-muted)] font-semibold text-sm sm:text-base'
          }
        >
          .com
        </span>
      </span>
    </span>
  );
}

const THEME_OPTIONS: Array<{
  id: SiteTheme;
  label: string;
  desc: string;
  swatch: string;
}> = [
  {
    id: 'dark',
    label: 'ZonaFilme',
    desc: 'Principal · Dark & Auriu',
    swatch: 'bg-[#f5b800]',
  },
  {
    id: 'netflix',
    label: 'Netflix',
    desc: 'Negru Cinema & Roșu',
    swatch: 'bg-[#e50914]',
  },
  {
    id: 'light',
    label: 'Luminos',
    desc: 'Mod zi (Light)',
    swatch: 'bg-white border border-slate-400',
  },
];

export function SiteHeader({
  searchQuery,
  onSearchChange,
  onResetHome,
  activeNav,
}: SiteHeaderProps) {
  const router = useRouter();
  const { user, isAdmin, openAuthModal, signOutUser } = useUserAuth();
  const chatActivity = useChatActivity();
  const [searchOpen, setSearchOpen] = useState(Boolean(searchQuery));
  const [localSearch, setLocalSearch] = useState(searchQuery || '');
  const [theme, setTheme] = useState<SiteTheme>('dark');
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const themeWrapRef = useRef<HTMLDivElement | null>(null);
  const accountWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const syncTheme = () => setTheme(getStoredTheme());
    const id = window.requestAnimationFrame(syncTheme);
    const onThemeChange = (e: Event) => {
      const detail = (e as CustomEvent<SiteTheme>).detail;
      if (detail === 'light' || detail === 'netflix' || detail === 'dark') {
        setTheme(detail);
      } else {
        setTheme(getStoredTheme());
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);

    if ('serviceWorker' in navigator && 'PushManager' in window) {
      navigator.serviceWorker
        .getRegistration('/sw.js')
        .then((reg) => reg?.pushManager.getSubscription())
        .then((sub) => setPushSubscribed(Boolean(sub)))
        .catch(() => undefined);
    }

    return () => {
      window.cancelAnimationFrame(id);
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
    };
  }, []);

  useEffect(() => {
    if (searchOpen) inputRef.current?.focus();
  }, [searchOpen]);

  const effectiveQuery = onSearchChange ? searchQuery ?? '' : localSearch;

  useEffect(() => {
    const q = effectiveQuery.trim();
    if (!searchOpen || q.length < 2) {
      setSuggestions([]);
      setSuggestLoading(false);
      return;
    }

    const controller = new AbortController();
    setSuggestLoading(true);
    const timer = window.setTimeout(() => {
      fetch(`/api/movies/search?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
        cache: 'no-store',
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { results?: SearchSuggestion[] } | null) => {
          if (data && Array.isArray(data.results)) {
            setSuggestions(data.results);
            setSuggestOpen(true);
          }
        })
        .catch(() => undefined)
        .finally(() => {
          if (!controller.signal.aborted) setSuggestLoading(false);
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [effectiveQuery, searchOpen]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchWrapRef.current && !searchWrapRef.current.contains(target)) {
        setSuggestOpen(false);
      }
      if (themeWrapRef.current && !themeWrapRef.current.contains(target)) {
        setThemeMenuOpen(false);
      }
      if (accountWrapRef.current && !accountWrapRef.current.contains(target)) {
        setAccountMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSuggestOpen(false);
        setThemeMenuOpen(false);
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleSelectTheme = (next: SiteTheme) => {
    setTheme(next);
    applyTheme(next);
    setThemeMenuOpen(false);
  };

  const handleTogglePush = async () => {
    setPushBusy(true);
    try {
      if (pushSubscribed) {
        const ok = await unsubscribeBrowserPush();
        if (ok) setPushSubscribed(false);
      } else {
        const result = await subscribeBrowserPush();
        if (result === 'subscribed') setPushSubscribed(true);
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleSearchInput = (val: string) => {
    if (onSearchChange) {
      onSearchChange(val);
    } else {
      setLocalSearch(val);
    }
    setSuggestOpen(val.trim().length >= 2);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSuggestOpen(false);
    const q = effectiveQuery.trim();
    if (!onSearchChange) {
      router.push(q ? `/?q=${encodeURIComponent(q)}` : '/');
      setSearchOpen(false);
    }
  };

  const userInitial = user
    ? (user.displayName || user.email || 'U').slice(0, 1).toUpperCase()
    : '';

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--zf-border)] bg-[var(--zf-header-bg)] backdrop-blur-md">
      <div className="max-w-[1280px] mx-auto h-14 sm:h-16 px-3 sm:px-6 flex items-center justify-between gap-1.5 sm:gap-3">
        {onResetHome ? (
          <button
            type="button"
            onClick={onResetHome}
            className="cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5b800] rounded-lg"
          >
            <BrandMark compact />
          </button>
        ) : (
          <Link
            href="/"
            className="shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5b800] rounded-lg"
          >
            <BrandMark compact />
          </Link>
        )}

        {/* Desktop quick links */}
        <nav
          aria-label="Navigare principală"
          className="hidden lg:flex items-center gap-5 text-sm font-medium text-[var(--zf-muted)]"
        >
          <Link
            href="/"
            onClick={(e) => {
              if (onResetHome) {
                e.preventDefault();
                onResetHome();
              }
            }}
            className={`transition-colors hover:text-[var(--zf-accent-text)] ${
              activeNav === 'home' ? 'text-[var(--zf-accent-text)] font-semibold' : ''
            }`}
          >
            Acasă
          </Link>
          <Link
            href="/seriale"
            className={`inline-flex items-center gap-1.5 transition-colors hover:text-[var(--zf-accent-text)] ${
              activeNav === 'series' ? 'text-[var(--zf-accent-text)] font-semibold' : ''
            }`}
          >
            <Tv className="w-4 h-4" />
            Seriale
          </Link>
          <Link
            href="/chat"
            className={`inline-flex items-center gap-1.5 transition-colors ${
              activeNav === 'chat'
                ? 'text-[var(--zf-accent-text)] font-semibold'
                : chatActivity.hasPulse
                  ? 'px-2.5 py-1 rounded-full border zf-chat-pulse font-bold'
                  : 'hover:text-[var(--zf-accent-text)]'
            }`}
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>Chat</span>
            {activeNav !== 'chat' && chatActivity.hasPulse && (
              <span className="inline-flex items-center gap-1 ml-0.5">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
                </span>
                <span className="text-[10px] font-mono font-extrabold tabular-nums leading-none">
                  {chatActivity.unreadCount > 9 ? '9+' : chatActivity.unreadCount}
                </span>
              </span>
            )}
          </Link>
          <Link
            href="/#genuri"
            className={`transition-colors hover:text-[var(--zf-accent-text)] ${
              activeNav === 'genres' ? 'text-[var(--zf-accent-text)] font-semibold' : ''
            }`}
          >
            Genuri
          </Link>
          <Link
            href="/#top"
            className={`transition-colors hover:text-[var(--zf-accent-text)] ${
              activeNav === 'top' ? 'text-[var(--zf-accent-text)] font-semibold' : ''
            }`}
          >
            Top
          </Link>
          <Link
            href="/?view=favorites"
            className={`transition-colors hover:text-[var(--zf-accent-text)] ${
              activeNav === 'favorites' ? 'text-[var(--zf-accent-text)] font-semibold' : ''
            }`}
          >
            Favorite
          </Link>
          <Link
            href="/?view=history"
            className={`transition-colors hover:text-[var(--zf-accent-text)] ${
              activeNav === 'history' ? 'text-[var(--zf-accent-text)] font-semibold' : ''
            }`}
          >
            Istoric
          </Link>
          <Link
            href="/cere-film"
            className={`inline-flex items-center gap-1.5 transition-colors hover:text-[var(--zf-accent-text)] ${
              activeNav === 'request' ? 'text-[var(--zf-accent-text)] font-semibold' : ''
            }`}
          >
            <MessageSquarePlus className="w-4 h-4" />
            Cere
          </Link>
        </nav>

        {/* Right utility actions */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <Link
            href="/cere-film"
            className={`lg:hidden inline-flex items-center gap-1 px-2.5 h-9 rounded-full text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 ${
              activeNav === 'request'
                ? 'bg-[#f5b800] text-[#111318] border-[#f5b800]'
                : 'bg-[var(--zf-surface)] text-[var(--zf-text)] border-[var(--zf-border)] hover:border-[#f5b800]/60'
            }`}
          >
            <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
            <span>Cere</span>
          </Link>

          <button
            type="button"
            onClick={() => setSearchOpen((prev) => !prev)}
            aria-label="Caută filme"
            title="Caută filme"
            className={`w-10 h-10 inline-flex items-center justify-center rounded-full transition-colors cursor-pointer shrink-0 ${
              searchOpen || Boolean(effectiveQuery)
                ? 'text-[var(--zf-accent-text)] bg-[var(--zf-accent-soft)]'
                : 'text-[var(--zf-text-soft)] hover:text-[var(--zf-accent-text)] hover:bg-[var(--zf-surface-2)]'
            }`}
          >
            <Search className="w-[18px] h-[18px]" />
          </button>

          {/* Account Menu / Sign In (Admin link hidden from public!) */}
          <div ref={accountWrapRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  openAuthModal('login');
                } else {
                  setAccountMenuOpen((v) => !v);
                  setThemeMenuOpen(false);
                }
              }}
              aria-label={user ? 'Contul meu' : 'Conectare sau cont nou'}
              title={user ? user.displayName || user.email || 'Contul meu' : 'Conectare / Cont nou'}
              className={`w-10 h-10 inline-flex items-center justify-center rounded-full transition-colors cursor-pointer shrink-0 ${
                user
                  ? 'bg-[#f5b800] text-[#111318] font-extrabold text-sm'
                  : 'text-[var(--zf-text-soft)] hover:text-[var(--zf-accent-text)] hover:bg-[var(--zf-surface-2)]'
              }`}
            >
              {user ? userInitial : <User className="w-[18px] h-[18px]" />}
            </button>

            {user && accountMenuOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-[var(--zf-border-strong)] bg-[var(--zf-surface)] shadow-2xl p-2 z-50 space-y-1">
                <div className="px-3 py-2 border-b border-[var(--zf-border)]">
                  <p className="text-sm font-bold text-[var(--zf-text)] truncate">
                    {user.displayName || 'Utilizator ZonaFilme'}
                  </p>
                  <p className="text-[11px] text-[var(--zf-muted)] truncate">{user.email}</p>
                </div>

                <Link
                  href="/?view=favorites"
                  onClick={() => setAccountMenuOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--zf-text-soft)] hover:bg-[var(--zf-surface-2)]"
                >
                  <Heart className="w-4 h-4 text-[var(--zf-accent-text)]" />
                  Favoritele mele (sincronizate)
                </Link>
                <Link
                  href="/?view=history"
                  onClick={() => setAccountMenuOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--zf-text-soft)] hover:bg-[var(--zf-surface-2)]"
                >
                  <History className="w-4 h-4" />
                  Istoric & Reluare
                </Link>
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleTogglePush()}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--zf-text-soft)] hover:bg-[var(--zf-surface-2)] cursor-pointer text-left"
                >
                  {pushSubscribed ? (
                    <BellOff className="w-4 h-4 text-[var(--zf-muted)]" />
                  ) : (
                    <Bell className="w-4 h-4 text-[var(--zf-accent-text)]" />
                  )}
                  {pushSubscribed ? 'Dezactivează notificări' : 'Activează notificări Push'}
                </button>

                {isAdmin && (
                  <Link
                    href="/admin"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-400 hover:bg-rose-500/10"
                  >
                    <Shield className="w-4 h-4" />
                    Administrare
                  </Link>
                )}

                <div className="pt-1 border-t border-[var(--zf-border)]">
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      void signOutUser();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--zf-muted)] hover:text-[var(--zf-text)] hover:bg-[var(--zf-surface-2)] cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Deconectare
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 3-Theme Switcher Popover */}
          <div ref={themeWrapRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setThemeMenuOpen((v) => !v);
                setAccountMenuOpen(false);
              }}
              aria-label="Alege tema site-ului"
              title="Schimbă tema (ZonaFilme / Netflix / Luminos)"
              className="w-10 h-10 inline-flex items-center justify-center rounded-full text-[var(--zf-text-soft)] hover:text-[var(--zf-accent-text)] hover:bg-[var(--zf-surface-2)] transition-colors cursor-pointer shrink-0"
            >
              {theme === 'light' ? (
                <Moon className="w-[18px] h-[18px]" />
              ) : theme === 'netflix' ? (
                <Palette className="w-[18px] h-[18px] text-[#e50914]" />
              ) : (
                <Sun className="w-[18px] h-[18px]" />
              )}
            </button>

            {themeMenuOpen && (
              <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-[var(--zf-border-strong)] bg-[var(--zf-surface)] shadow-2xl p-1.5 z-50 space-y-0.5">
                <p className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--zf-muted)]">
                  Alege tema
                </p>
                {THEME_OPTIONS.map((opt) => {
                  const selected = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectTheme(opt.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--zf-accent-soft)] text-[var(--zf-text)]'
                          : 'hover:bg-[var(--zf-surface-2)] text-[var(--zf-text-soft)]'
                      }`}
                    >
                      <span className={`w-4 h-4 rounded-full shrink-0 ${opt.swatch}`} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-xs font-bold">{opt.label}</span>
                        <span className="block text-[10px] text-[var(--zf-muted)]">{opt.desc}</span>
                      </span>
                      {selected && <Check className="w-3.5 h-3.5 text-[var(--zf-accent-text)] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Expandable Search Bar with Live Auto-Suggest Dropdown */}
      {searchOpen && (
        <div
          ref={searchWrapRef}
          className="relative border-t border-[var(--zf-border)] bg-[var(--zf-surface)]"
        >
          <form
            onSubmit={handleSearchSubmit}
            className="max-w-[1280px] mx-auto px-3 sm:px-6 py-2.5 flex items-center gap-2"
          >
            <Search className="w-4 h-4 text-[var(--zf-muted)] shrink-0" />
            <input
              ref={inputRef}
              type="search"
              value={effectiveQuery}
              onFocus={() => {
                if (effectiveQuery.trim().length >= 2) setSuggestOpen(true);
              }}
              onChange={(e) => handleSearchInput(e.target.value)}
              placeholder="Caută după titlu, actor, gen sau an..."
              aria-label="Caută filme"
              className="flex-1 min-w-0 bg-transparent text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none"
            />
            {suggestLoading && (
              <Loader2 className="w-4 h-4 text-[var(--zf-accent-text)] animate-spin shrink-0" />
            )}
            {effectiveQuery && (
              <button
                type="button"
                onClick={() => {
                  handleSearchInput('');
                  setSuggestions([]);
                  setSuggestOpen(false);
                }}
                aria-label="Șterge căutarea"
                className="p-1.5 text-[var(--zf-muted)] hover:text-[var(--zf-text)] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            {!onSearchChange && (
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-xs font-bold transition-colors cursor-pointer shrink-0"
              >
                Caută
              </button>
            )}
          </form>

          {suggestOpen && effectiveQuery.trim().length >= 2 && (
            <div className="max-w-[1280px] mx-auto px-3 sm:px-6 pb-2">
              <div className="rounded-xl border border-[var(--zf-border-strong)] bg-[var(--zf-surface)] shadow-2xl overflow-hidden">
                {suggestions.length === 0 && !suggestLoading ? (
                  <p className="px-4 py-3 text-xs text-[var(--zf-muted)]">
                    Nicio sugestie rapidă pentru „{effectiveQuery.trim()}”.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--zf-border)]">
                    {suggestions.map((item) => (
                      <li key={`${item.kind || 'movie'}-${item.slug}`}>
                        <Link
                          href={
                            item.href ||
                            (item.kind === 'series'
                              ? `/seriale/${encodeURIComponent(item.slug)}`
                              : `/film/${encodeURIComponent(item.slug)}`)
                          }
                          onClick={() => {
                            setSuggestOpen(false);
                            setSearchOpen(false);
                          }}
                          className="flex items-center gap-3 px-3.5 py-2 hover:bg-[var(--zf-surface-2)] transition-colors"
                        >
                          <div className="w-8 h-12 rounded bg-[var(--zf-surface-2)] overflow-hidden shrink-0 border border-[var(--zf-border)]">
                            {item.posterUrl ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={item.posterUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : null}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-[var(--zf-text)] truncate">
                              {item.title}
                            </p>
                            <p className="text-xs text-[var(--zf-muted)] flex items-center gap-1.5 flex-wrap">
                              {item.year > 0 && <span>{item.year}</span>}
                              {item.genres.length > 0 && (
                                <>
                                  <span>·</span>
                                  <span>{item.genres.join(', ')}</span>
                                </>
                              )}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.kind === 'series' && (
                              <span className="px-1.5 py-0.5 rounded bg-[var(--zf-accent-soft)] border border-[#f5b800]/40 text-[var(--zf-accent-text)] text-[10px] font-bold">
                                SERIAL
                                {typeof item.episodeCount === 'number'
                                  ? ` · ${item.episodeCount} EP`
                                  : ''}
                              </span>
                            )}
                            {item.hasSubtitle && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 text-[10px] font-bold">
                                SUB RO
                              </span>
                            )}
                            {item.rating > 0 && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--zf-accent-soft)] text-[var(--zf-accent-text)] text-[11px] font-bold font-mono tabular-nums">
                                <Star className="w-2.5 h-2.5 fill-current" />
                                {item.rating.toFixed(1)}
                              </span>
                            )}
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </header>
  );
}

interface BottomNavProps {
  activeTab?: BottomNavTab;
  onSelectTab?: (tab: 'home' | 'genres' | 'top' | 'favorites' | 'history') => void;
}

export function BottomNav({ activeTab = 'home', onSelectTab }: BottomNavProps) {
  const items: Array<{
    key: 'home' | 'genres' | 'top' | 'favorites' | 'history';
    label: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'home', label: 'Acasă', href: '/', icon: Home },
    { key: 'genres', label: 'Genuri', href: '/#genuri', icon: LayoutGrid },
    { key: 'top', label: 'Top', href: '/#top', icon: BarChart2 },
    { key: 'favorites', label: 'Favorite', href: '/?view=favorites', icon: Heart },
    { key: 'history', label: 'Istoric', href: '/?view=history', icon: History },
  ];

  return (
    <nav
      aria-label="Navigare rapidă"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 border-t border-[var(--zf-border)] bg-[var(--zf-header-bg)] backdrop-blur-md"
    >
      <div className="max-w-[760px] mx-auto h-full grid grid-cols-5">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.key;
          const content = (
            <span
              className={`flex flex-col items-center justify-center gap-1 h-full text-[11px] font-medium transition-colors ${
                isActive
                  ? 'text-[var(--zf-accent-text)] font-semibold'
                  : 'text-[var(--zf-muted)] hover:text-[var(--zf-text)]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </span>
          );

          if (onSelectTab) {
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectTab(item.key)}
                className="cursor-pointer focus:outline-none"
              >
                {content}
              </button>
            );
          }

          return (
            <Link key={item.key} href={item.href}>
              {content}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function SiteFooter() {
  const [copied, setCopied] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushStatus, setPushStatus] = useState<string>('');

  useEffect(() => {
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      navigator.serviceWorker
        .getRegistration('/sw.js')
        .then((reg) => reg?.pushManager.getSubscription())
        .then((sub) => setPushSubscribed(Boolean(sub)))
        .catch(() => undefined);
    }
  }, []);

  const shareUrl = 'https://zonafilme.com';
  const shareText = 'Descoperă filme și seriale online subtitrate în română pe ZonaFilme.com!';

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleFooterPush = async () => {
    setPushStatus('');
    if (pushSubscribed) {
      const ok = await unsubscribeBrowserPush();
      if (ok) {
        setPushSubscribed(false);
        setPushStatus('Dezactivat.');
      }
      return;
    }
    const res = await subscribeBrowserPush();
    if (res === 'subscribed') {
      setPushSubscribed(true);
      setPushStatus('Notificări activate!');
    } else if (res === 'denied') {
      setPushStatus('Blocate din browser.');
    } else if (res === 'unsupported') {
      setPushStatus('Nesuportat pe acest device.');
    } else {
      setPushStatus('Nu s-au putut activa.');
    }
  };

  return (
    <footer className="border-t border-[var(--zf-border)] bg-[var(--zf-surface)] mt-14 pb-24 lg:pb-10 pt-10">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-8">
        {/* Discreet Share & Push Strip (replaces intrusive entry popup) */}
        <div className="rounded-2xl border border-[var(--zf-border)] bg-[var(--zf-surface-2)]/60 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Share2 className="w-4 h-4 text-[var(--zf-accent-text)] shrink-0" />
            <p className="text-xs sm:text-sm font-medium text-[var(--zf-text-soft)]">
              Îți place ZonaFilme? Distribuie site-ul prietenilor:
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#1877F2]/15 hover:bg-[#1877F2]/25 border border-[#1877F2]/30 text-xs font-semibold text-[#5ea1ff]"
            >
              Facebook
            </a>
            <a
              href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#25D366]/15 hover:bg-[#25D366]/25 border border-[#25D366]/30 text-xs font-semibold text-emerald-500"
            >
              WhatsApp
            </a>
            <a
              href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-xs font-semibold text-sky-400"
            >
              Telegram
            </a>
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--zf-surface)] border border-[var(--zf-border)] hover:border-[#f5b800]/60 text-xs font-semibold text-[var(--zf-text)] cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copiat!' : 'Copiază link'}
            </button>
            <button
              type="button"
              onClick={() => void handleFooterPush()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--zf-accent-soft)] border border-[#f5b800]/40 text-xs font-bold text-[var(--zf-accent-text)] cursor-pointer"
            >
              {pushSubscribed ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
              {pushSubscribed ? 'Oprește alertele' : 'Alerte filme noi'}
            </button>
            {pushStatus && (
              <span className="text-[11px] text-[var(--zf-muted)]">{pushStatus}</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-3">
            <Link href="/" className="inline-block">
              <BrandMark />
            </Link>
            <p className="text-xs sm:text-sm text-[var(--zf-muted)] leading-relaxed max-w-sm">
              Portal modern de filme și seriale online organizate pe genuri, cu filtrare rapidă,
              conturi sincronizate, chat live și player HLS cu subtitrări în română.
            </p>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--zf-text)]">
              Navigare
            </h3>
            <ul className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs sm:text-sm text-[var(--zf-muted)]">
              <li>
                <Link href="/" className="hover:text-[var(--zf-accent-text)] transition-colors">
                  Acasă
                </Link>
              </li>
              <li>
                <Link href="/seriale" className="hover:text-[var(--zf-accent-text)] transition-colors">
                  Seriale
                </Link>
              </li>
              <li>
                <Link href="/chat" className="hover:text-[var(--zf-accent-text)] transition-colors">
                  Chat
                </Link>
              </li>
              <li>
                <Link href="/cere-film" className="hover:text-[var(--zf-accent-text)] transition-colors">
                  Cere un film
                </Link>
              </li>
              <li>
                <Link href="/?view=favorites" className="hover:text-[var(--zf-accent-text)] transition-colors">
                  Favorite
                </Link>
              </li>
              <li>
                <Link href="/?view=history" className="hover:text-[var(--zf-accent-text)] transition-colors">
                  Istoric
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--zf-text)]">
              Informații & Legal
            </h3>
            <ul className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs sm:text-sm text-[var(--zf-muted)]">
              <li>
                <Link href="/contact" className="hover:text-[var(--zf-accent-text)] transition-colors">
                  Contact
                </Link>
              </li>
              <li>
                <Link href="/dmca" className="hover:text-[var(--zf-accent-text)] transition-colors">
                  DMCA
                </Link>
              </li>
              <li>
                <Link href="/confidentialitate" className="hover:text-[var(--zf-accent-text)] transition-colors">
                  Confidențialitate
                </Link>
              </li>
              <li>
                <a href="/sitemap.xml" className="hover:text-[var(--zf-accent-text)] transition-colors">
                  Sitemap
                </a>
              </li>
              <li>
                <a href="/rss.xml" className="hover:text-[var(--zf-accent-text)] transition-colors">
                  RSS
                </a>
              </li>
              <li>
                <a href="/llms.txt" className="hover:text-[var(--zf-accent-text)] transition-colors">
                  llms.txt
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-5 border-t border-[var(--zf-border)] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--zf-muted)]">
          <p>© {new Date().getFullYear()} ZonaFilme.com — Toate drepturile rezervate.</p>
          <p>Filme & seriale online · Player HLS rapid</p>
        </div>
      </div>
    </footer>
  );
}
