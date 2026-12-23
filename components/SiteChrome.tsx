'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BarChart2,
  Clapperboard,
  Heart,
  History,
  Home,
  LayoutGrid,
  MessageSquarePlus,
  Moon,
  Search,
  Sun,
  User,
  X,
} from 'lucide-react';
import { applyTheme, getStoredTheme } from '@/lib/userLibrary';

export type BottomNavTab = 'home' | 'genres' | 'top' | 'favorites' | 'history' | 'request';

interface SiteHeaderProps {
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  onResetHome?: () => void;
  activeNav?: BottomNavTab;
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
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const syncTheme = () => setTheme(getStoredTheme());
    const id = window.requestAnimationFrame(syncTheme);
    return () => window.cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      inputRef.current?.focus();
    }
  }, [searchOpen]);

  const effectiveQuery = onSearchChange ? searchQuery ?? '' : localSearch;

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
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = effectiveQuery.trim();
    if (!onSearchChange) {
      router.push(q ? `/?q=${encodeURIComponent(q)}` : '/');
      setSearchOpen(false);
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--zf-border)] bg-[var(--zf-header-bg)] backdrop-blur-md">
      <div className="max-w-[1280px] mx-auto h-14 sm:h-16 px-4 sm:px-6 flex items-center justify-between gap-3">
        {/* Brand Wordmark (SiteFilme-style clean cinema identity) */}
        {onResetHome ? (
          <button
            type="button"
            onClick={onResetHome}
            className="inline-flex items-center gap-2 font-display text-lg sm:text-xl font-extrabold tracking-tight cursor-pointer shrink-0"
          >
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#12141b] border border-[#f5b800]/50 text-[#f5b800] text-sm font-black shadow-sm">
              Z
            </span>
            <span>
              <span className="text-[var(--zf-text)]">Zona</span>
              <span className="text-[#f5b800]">Filme</span>
              <span className="text-[var(--zf-muted)] font-semibold text-sm sm:text-base">.com</span>
            </span>
          </button>
        ) : (
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-display text-lg sm:text-xl font-extrabold tracking-tight shrink-0"
          >
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#12141b] border border-[#f5b800]/50 text-[#f5b800] text-sm font-black shadow-sm">
              Z
            </span>
            <span>
              <span className="text-[var(--zf-text)]">Zona</span>
              <span className="text-[#f5b800]">Filme</span>
              <span className="text-[var(--zf-muted)] font-semibold text-sm sm:text-base">.com</span>
            </span>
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
            className={`transition-colors hover:text-[#f5b800] ${
              activeNav === 'home' ? 'text-[#f5b800] font-semibold' : ''
            }`}
          >
            Acasă
          </Link>
          <Link
            href="/#genuri"
            className={`transition-colors hover:text-[#f5b800] ${
              activeNav === 'genres' ? 'text-[#f5b800] font-semibold' : ''
            }`}
          >
            Genuri
          </Link>
          <Link
            href="/#top"
            className={`transition-colors hover:text-[#f5b800] ${
              activeNav === 'top' ? 'text-[#f5b800] font-semibold' : ''
            }`}
          >
            Top
          </Link>
          <Link
            href="/?view=favorites"
            className={`transition-colors hover:text-[#f5b800] ${
              activeNav === 'favorites' ? 'text-[#f5b800] font-semibold' : ''
            }`}
          >
            Favorite
          </Link>
          <Link
            href="/?view=history"
            className={`transition-colors hover:text-[#f5b800] ${
              activeNav === 'history' ? 'text-[#f5b800] font-semibold' : ''
            }`}
          >
            Istoric
          </Link>
          <Link
            href="/cere-film"
            className={`inline-flex items-center gap-1.5 transition-colors hover:text-[#f5b800] ${
              activeNav === 'request' ? 'text-[#f5b800] font-semibold' : ''
            }`}
          >
            <MessageSquarePlus className="w-4 h-4" />
            Cere un film
          </Link>
        </nav>

        {/* Right utility actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <Link
            href="/cere-film"
            className={`lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              activeNav === 'request'
                ? 'bg-[#f5b800] text-[#111318] border-[#f5b800]'
                : 'bg-[var(--zf-surface)] text-[var(--zf-text)] border-[var(--zf-border)] hover:border-[#f5b800]/60'
            }`}
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>Cere film</span>
          </Link>

          <button
            type="button"
            onClick={() => setSearchOpen((prev) => !prev)}
            aria-label="Caută filme"
            title="Caută filme"
            className={`p-2 rounded-full transition-colors cursor-pointer ${
              searchOpen || Boolean(effectiveQuery)
                ? 'text-[#f5b800] bg-[#f5b800]/10'
                : 'text-[var(--zf-text-soft)] hover:text-[#f5b800] hover:bg-[var(--zf-surface-2)]'
            }`}
          >
            <Search className="w-5 h-5" />
          </button>

          <Link
            href="/admin"
            aria-label="Panou Admin / Cont"
            title="Panou Admin / Cont"
            className="p-2 rounded-full text-[var(--zf-text-soft)] hover:text-[#f5b800] hover:bg-[var(--zf-surface-2)] transition-colors"
          >
            <User className="w-5 h-5" />
          </Link>

          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={theme === 'dark' ? 'Comută la tema deschisă' : 'Comută la tema întunecată'}
            title={theme === 'dark' ? 'Tema deschisă' : 'Tema întunecată'}
            className="p-2 rounded-full text-[var(--zf-text-soft)] hover:text-[#f5b800] hover:bg-[var(--zf-surface-2)] transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Expandable Search Bar */}
      {searchOpen && (
        <div className="border-t border-[var(--zf-border)] bg-[var(--zf-surface)]">
          <form
            onSubmit={handleSearchSubmit}
            className="max-w-[1280px] mx-auto px-4 sm:px-6 py-2.5 flex items-center gap-2"
          >
            <Search className="w-4 h-4 text-[var(--zf-muted)] shrink-0" />
            <input
              ref={inputRef}
              type="search"
              value={effectiveQuery}
              onChange={(e) => handleSearchInput(e.target.value)}
              placeholder="Caută după titlu, actor, gen sau an..."
              aria-label="Caută filme"
              className="flex-1 bg-transparent text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none"
            />
            {effectiveQuery && (
              <button
                type="button"
                onClick={() => handleSearchInput('')}
                aria-label="Șterge căutarea"
                className="p-1 text-[var(--zf-muted)] hover:text-[var(--zf-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            {!onSearchChange && (
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-xs font-bold transition-colors cursor-pointer"
              >
                Caută
              </button>
            )}
          </form>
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
                isActive ? 'text-[#f5b800]' : 'text-[var(--zf-muted)] hover:text-[var(--zf-text)]'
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
            <Link
              href="/"
              className="inline-flex items-center gap-2 font-display text-lg font-extrabold tracking-tight"
            >
              <Clapperboard className="w-5 h-5 text-[#f5b800]" />
              <span>
                <span className="text-[var(--zf-text)]">Zona</span>
                <span className="text-[#f5b800]">Filme</span>
                <span className="text-[var(--zf-muted)] font-semibold text-sm">.com</span>
              </span>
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
                <Link href="/" className="hover:text-[#f5b800] transition-colors">
                  Filme noi
                </Link>
              </li>
              <li>
                <Link href="/cere-film" className="hover:text-[#f5b800] transition-colors">
                  Cere un film
                </Link>
              </li>
              <li>
                <Link href="/#top" className="hover:text-[#f5b800] transition-colors">
                  Cele mai vizionate
                </Link>
              </li>
              <li>
                <Link href="/#top" className="hover:text-[#f5b800] transition-colors">
                  Cele mai apreciate
                </Link>
              </li>
              <li>
                <Link href="/?view=favorites" className="hover:text-[#f5b800] transition-colors">
                  Favorite
                </Link>
              </li>
              <li>
                <Link href="/?view=history" className="hover:text-[#f5b800] transition-colors">
                  Istoric
                </Link>
              </li>
              <li>
                <Link href="/admin" className="hover:text-[#f5b800] transition-colors">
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
              <a href="/llms.txt" className="hover:text-[#f5b800] transition-colors">
                llms.txt
              </a>
              <a href="/rss.xml" className="hover:text-[#f5b800] transition-colors">
                RSS
              </a>
              <a href="/sitemap.xml" className="hover:text-[#f5b800] transition-colors">
                Sitemap
              </a>
              <a
                href="https://github.com/blgtsc1/zonafilme"
                target="_blank"
                rel="me noopener noreferrer"
                className="hover:text-[#f5b800] transition-colors"
              >
                GitHub
              </a>
              <a
                href="https://huggingface.co/zonafilme"
                target="_blank"
                rel="me noopener noreferrer"
                className="hover:text-[#f5b800] transition-colors"
              >
                Hugging Face
              </a>
              <a
                href="https://huggingface.co/spaces/zonafilme/zonafilme"
                target="_blank"
                rel="me noopener noreferrer"
                className="hover:text-[#f5b800] transition-colors"
              >
                HF Space
              </a>
              <a
                href="https://deepwiki.com/blgtsc1/zonafilme"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#f5b800] transition-colors"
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
