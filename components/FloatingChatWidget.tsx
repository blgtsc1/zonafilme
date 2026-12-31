'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Loader2,
  Maximize2,
  MessageCircle,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { markChatSeen, useChatActivity } from '@/lib/useChatActivity';
import { useUserAuth } from './UserAuthProvider';

interface ChatMessage {
  id: string;
  author: string;
  text: string;
  isGuest: boolean;
  isAdmin: boolean;
  avatarColor: string;
  createdAt: number;
  editedAt?: number;
}

const QUICK_EMOJIS = ['😂', '🔥', '🍿', '🎬', '❤️', '👍'];
const GUEST_NAME_KEY = 'zf_chat_nick_v1';

function formatTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('ro-RO', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function FloatingChatWidget() {
  const pathname = usePathname();
  const { user, isAdmin, openAuthModal, getIdToken } = useUserAuth();
  const { unreadCount, hasPulse } = useChatActivity();

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const hiddenRoute =
    !pathname ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/chat') ||
    pathname.startsWith('/embed');

  // Hydrate saved guest nickname without synchronous setState inside effect
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem(GUEST_NAME_KEY);
        if (saved) setGuestName(saved);
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const refreshMessages = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await fetch('/api/chat', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { messages?: ChatMessage[] };
        if (Array.isArray(data.messages)) {
          setMessages(data.messages);
          const latest = data.messages.length > 0 ? data.messages[data.messages.length - 1].createdAt : 0;
          markChatSeen(latest);
        }
      }
    } catch {
      // ignore transient network errors
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  // Poll messages only while the chat drawer is open
  useEffect(() => {
    if (!open || hiddenRoute) return;
    const initTimer = window.setTimeout(() => {
      void refreshMessages(messages.length === 0);
      inputRef.current?.focus();
    }, 0);
    const interval = window.setInterval(() => {
      void refreshMessages(false);
    }, 4000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hiddenRoute, refreshMessages]);

  useEffect(() => {
    if (!open) return;
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [open, messages.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (hiddenRoute) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = text.trim();
    if (!trimmed) return;

    if (!user && guestName.trim()) {
      try {
        localStorage.setItem(GUEST_NAME_KEY, guestName.trim().slice(0, 28));
      } catch {
        // ignore
      }
    }

    setSending(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          author: guestName.trim() || 'Vizitator',
          text: trimmed,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        messages?: ChatMessage[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Nu s-a putut trimite mesajul.');
        return;
      }
      if (Array.isArray(data.messages)) {
        setMessages(data.messages);
        const latest =
          data.messages.length > 0 ? data.messages[data.messages.length - 1].createdAt : 0;
        markChatSeen(latest);
      }
      setText('');
    } catch {
      setError('Eroare de conexiune. Încearcă din nou.');
    } finally {
      setSending(false);
    }
  };

  const handleAdminDelete = async (id: string) => {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch('/api/admin/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'delete', id }),
    });
    if (res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== id));
    }
  };

  return (
    <div
      ref={wrapRef}
      className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-40 flex flex-col items-end gap-3"
    >
      {open && (
        <div
          role="dialog"
          aria-label="Chat ZonaFilme"
          className="w-[calc(100vw-2rem)] sm:w-[370px] h-[460px] sm:h-[500px] max-h-[72vh] rounded-2xl border border-[#f5b800]/35 bg-[var(--zf-surface)]/95 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.72)] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--zf-border)] bg-[var(--zf-surface-2)]/80 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-sm font-extrabold text-[var(--zf-text)] truncate leading-tight">
                  Chat ZonaFilme
                </p>
                <p className="text-[11px] text-[var(--zf-muted)] truncate leading-tight">
                  Scrie cu sau fără cont
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <Link
                href="/chat"
                onClick={() => setOpen(false)}
                title="Deschide chatul pe toată pagina"
                aria-label="Deschide chatul pe toată pagina"
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--zf-muted)] hover:text-[var(--zf-text)] hover:bg-[var(--zf-surface)] transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Minimizează chatul"
                aria-label="Minimizează chatul"
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--zf-muted)] hover:text-[var(--zf-text)] hover:bg-[var(--zf-surface)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5">
            {loading && messages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[var(--zf-muted)]">
                <Loader2 className="w-6 h-6 animate-spin text-[#f5b800]" />
              </div>
            ) : messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-[var(--zf-muted)] space-y-1.5 px-4">
                <MessageCircle className="w-8 h-8 opacity-40" />
                <p className="text-xs font-semibold text-[var(--zf-text)]">
                  Chatul este liber — spune salut!
                </p>
                <p className="text-[11px]">
                  Recomandă un film sau cere o subtitrare comunității.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const initials = (msg.author || 'V').slice(0, 2).toUpperCase();
                return (
                  <div
                    key={msg.id}
                    className="flex items-start gap-2.5 group rounded-xl px-2 py-1.5 hover:bg-[var(--zf-surface-2)]/60 transition-colors"
                  >
                    <div
                      className={`w-7 h-7 rounded-full border flex items-center justify-center text-[10px] font-extrabold shrink-0 ${msg.avatarColor}`}
                    >
                      {initials}
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-[var(--zf-text)] truncate max-w-[140px]">
                          {msg.author}
                        </span>
                        {msg.isAdmin ? (
                          <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-rose-600 text-white text-[8px] font-extrabold uppercase">
                            <ShieldCheck className="w-2.5 h-2.5" />
                            ADMIN
                          </span>
                        ) : !msg.isGuest ? (
                          <span className="px-1 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-[8px] font-bold uppercase">
                            Cont
                          </span>
                        ) : null}
                        <span className="text-[10px] text-[var(--zf-muted)] font-mono">
                          {formatTime(msg.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--zf-text-soft)] break-words whitespace-pre-wrap leading-relaxed">
                        {msg.text}
                      </p>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => void handleAdminDelete(msg.id)}
                        title="Șterge mesaj"
                        className="p-1 rounded-md opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-rose-500/15 text-rose-400 cursor-pointer shrink-0 transition-opacity"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
            <div ref={listEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSend}
            className="border-t border-[var(--zf-border)] bg-[var(--zf-surface-2)]/65 p-2.5 space-y-2 shrink-0"
          >
            {error && <p className="text-[11px] text-rose-400 font-medium px-1">{error}</p>}

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-0.5">
                {QUICK_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setText((prev) => `${prev}${em}`)}
                    className="w-7 h-7 rounded-md hover:bg-[var(--zf-surface)] text-sm cursor-pointer transition-colors"
                  >
                    {em}
                  </button>
                ))}
              </div>
              {!user && (
                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  className="text-[10px] font-semibold text-[#f5b800] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Intră în cont
                </button>
              )}
            </div>

            {!user && (
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Numele tău (opțional)"
                maxLength={28}
                className="w-full h-8 px-2.5 rounded-lg bg-[var(--zf-surface)] border border-[var(--zf-border)] text-xs text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
              />
            )}

            <div className="flex items-center gap-1.5">
              <input
                ref={inputRef}
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Scrie un mesaj în chat..."
                maxLength={500}
                className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-[var(--zf-surface)] border border-[var(--zf-border)] text-xs text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
              />
              <button
                type="submit"
                disabled={sending || !text.trim()}
                aria-label="Trimite mesaj"
                className="h-9 px-3 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] font-extrabold inline-flex items-center justify-center disabled:opacity-50 cursor-pointer shrink-0 transition-colors"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Minimized Chat Pill Button */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Minimizează chatul' : 'Deschide chatul'}
        title="Chat ZonaFilme"
        className="relative inline-flex items-center gap-2 pl-3 pr-4 py-2.5 rounded-full bg-[var(--zf-surface)]/95 hover:bg-[var(--zf-surface-2)] text-[var(--zf-text)] border border-[#f5b800]/50 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-xl font-extrabold text-xs sm:text-sm cursor-pointer transition-all hover:scale-[1.03] active:scale-95"
      >
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#f5b800] text-[#111318] shrink-0">
          {open ? <X className="w-3.5 h-3.5" /> : <MessageCircle className="w-3.5 h-3.5" />}
        </span>
        <span className="whitespace-nowrap">Chat</span>

        {!open && unreadCount > 0 && (
          <span
            className={`absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold inline-flex items-center justify-center border-2 border-[var(--zf-bg)] shadow ${
              hasPulse ? 'animate-pulse' : ''
            }`}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
    </div>
  );
}
