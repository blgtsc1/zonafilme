'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BarChart2,
  Heart,
  History,
  Home,
  LayoutGrid,
  Loader2,
  MessageSquarePlus,
  Moon,
  Search,
  Star,
  Sun,
  Tv,
  User,
  X,
} from 'lucide-react';
import { applyTheme, getStoredTheme, THEME_CHANGE_EVENT } from '@/lib/userLibrary';

export type BottomNavTab = 'home' | 'series' | 'genres' | 'top' | 'favorites' | 'history' | 'request' | 'none';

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

export function SiteHeader({
  searchQuery,
  onSearchChange,
  onResetHome,
  activeNav,
}: SiteHeaderProps) {
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(Boolean(searchQuery));
  const [localSearch, setLocalSearch] = useState(searchQuery || '');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const syncTheme = () => setTheme(getStoredTheme());
    const id = window.requestAnimationFrame(syncTheme);
    const onThemeChange = (e: Event) => {
      const detail = (e as CustomEvent<'dark' | 'light'>).detail;
      if (detail === 'light' || detail === 'dark') {
        setTheme(detail);
      } else {
        setTheme(getStoredTheme());
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => {
      window.cancelAnimationFrame(id);
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
    };
  }, []);

  useEffect(() => {
    if (searchOpen) {
      inputRef.current?.focus();
    }
  }, [searchOpen]);

  const effectiveQuery = onSearchChange ? searchQuery ?? '' : localSearch;

  // Debounced auto-suggest search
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
        .catch(() => {
          // ignore abort
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSuggestLoading(false);
          }
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [effectiveQuery, searchOpen]);

  // Close suggestions when clicking outside or pressing Escape
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSuggestOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSuggestOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleToggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
  };

  const handleSearchInput = (val: string) => {
    if (onSearchChange) {
      onSearchChange(val);
    } else {
      setLocalSearch(val);
    }
    if (val.trim().length >= 2) {
      setSuggestOpen(true);
    } else {
      setSuggestOpen(false);
    }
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

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--zf-border)] bg-[var(--zf-header-bg)] backdrop-blur-md">
      <div className="max-w-[1280px] mx-auto h-14 sm:h-16 px-3 sm:px-6 flex items-center justify-between gap-1.5 sm:gap-3">
        {/* Brand Wordmark */}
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
          className="hidden lg:flex items-center gap-6 text-sm font-medium text-[var(--zf-muted)]"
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
            Cere un film
          </Link>
        </nav>

        {/* Right utility actions (sized cleanly to never overflow 360px+ viewports) */}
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

          <Link
            href="/admin"
            aria-label="Panou Admin / Cont"
            title="Panou Admin / Cont"
            className="w-10 h-10 inline-flex items-center justify-center rounded-full text-[var(--zf-text-soft)] hover:text-[var(--zf-accent-text)] hover:bg-[var(--zf-surface-2)] transition-colors shrink-0"
          >
            <User className="w-[18px] h-[18px]" />
          </Link>

          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={theme === 'dark' ? 'Comută la tema deschisă' : 'Comută la tema întunecată'}
            title={theme === 'dark' ? 'Tema deschisă' : 'Tema întunecată'}
            className="w-10 h-10 inline-flex items-center justify-center rounded-full text-[var(--zf-text-soft)] hover:text-[var(--zf-accent-text)] hover:bg-[var(--zf-surface-2)] transition-colors cursor-pointer shrink-0"
          >
            {theme === 'dark' ? (
              <Sun className="w-[18px] h-[18px]" />
            ) : (
              <Moon className="w-[18px] h-[18px]" />
            )}
          </button>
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

          {/* Auto-suggest dropdown */}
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
                                SERIAL{typeof item.episodeCount === 'number' ? ` · ${item.episodeCount} EP` : ''}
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
  return (
    <footer className="border-t border-[var(--zf-border)] bg-[var(--zf-surface)] mt-14 pb-24 lg:pb-10 pt-10">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-3">
            <Link href="/" className="inline-block">
              <BrandMark />
            </Link>
            <p className="text-xs sm:text-sm text-[var(--zf-muted)] leading-relaxed max-w-sm">
              Portal modern de filme online organizate pe genuri, cu filtrare după an și notă IMDb,
              comentarii ale vizitatorilor, cereri de filme și player HLS cu subtitrări în română.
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
              <li>
                <Link href="/admin" className="hover:text-[var(--zf-accent-text)] transition-colors">
                  Panou Admin
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--zf-text)]">
              Resurse & Open-Source
            </h3>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs sm:text-sm text-[var(--zf-muted)]">
              <a href="/llms.txt" className="hover:text-[var(--zf-accent-text)] transition-colors">
                llms.txt
              </a>
              <a href="/rss.xml" className="hover:text-[var(--zf-accent-text)] transition-colors">
                RSS
              </a>
              <a href="/sitemap.xml" className="hover:text-[var(--zf-accent-text)] transition-colors">
                Sitemap
              </a>
              <a
                href="https://github.com/blgtsc1/zonafilme"
                target="_blank"
                rel="me noopener noreferrer"
                className="hover:text-[var(--zf-accent-text)] transition-colors"
              >
                GitHub
              </a>
              <a
                href="https://huggingface.co/zonafilme"
                target="_blank"
                rel="me noopener noreferrer"
                className="hover:text-[var(--zf-accent-text)] transition-colors"
              >
                Hugging Face
              </a>
              <a
                href="https://huggingface.co/spaces/zonafilme/zonafilme"
                target="_blank"
                rel="me noopener noreferrer"
                className="hover:text-[var(--zf-accent-text)] transition-colors"
              >
                HF Space
              </a>
              <a
                href="https://deepwiki.com/blgtsc1/zonafilme"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[var(--zf-accent-text)] transition-colors"
              >
                DeepWiki
              </a>
            </div>
          </div>
        </div>

        <div className="pt-5 border-t border-[var(--zf-border)] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--zf-muted)]">
          <p>© {new Date().getFullYear()} ZonaFilme.com — Licență MIT.</p>
          <p>Proiect web open-source · Catalog filme & player HLS</p>
        </div>
      </div>
    </footer>
  );
}
