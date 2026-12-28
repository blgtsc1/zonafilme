'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  MessageCircle,
  Pencil,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { LiveStatsSnapshot } from '@/lib/liveStatsTypes';
import { markChatSeen } from '@/lib/useChatActivity';
import { useUserAuth } from './UserAuthProvider';
import { ErrorBoundary } from './ErrorBoundary';
import { LiveStatsBar } from './LiveStatsBar';
import { BottomNav, SiteFooter, SiteHeader } from './SiteChrome';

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

const QUICK_EMOJIS = ['😂', '🔥', '🍿', '🎬', '❤️', '👍', '😎', '⭐'];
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

export function ChatPageClient({
  initialMessages,
  initialLiveStats,
}: {
  initialMessages: ChatMessage[];
  initialLiveStats?: LiveStatsSnapshot;
}) {
  const { user, isAdmin, openAuthModal, getIdToken } = useUserAuth();
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [guestName, setGuestName] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(GUEST_NAME_KEY);
      if (saved) setGuestName(saved);
    } catch {
      // ignore
    }
  }, []);

  const refreshMessages = useCallback(async () => {
    try {
      const res = await fetch('/api/chat', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { messages?: ChatMessage[] };
        if (Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refreshMessages();
    }, 3500);
    return () => window.clearInterval(timer);
  }, [refreshMessages]);

  useEffect(() => {
    const latest = messages.length > 0 ? messages[messages.length - 1].createdAt : 0;
    markChatSeen(latest);
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, messages]);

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
      const data = (await res.json()) as { messages?: ChatMessage[]; error?: string };
      if (!res.ok) {
        setError(data.error || 'Nu s-a putut trimite mesajul.');
        return;
      }
      if (Array.isArray(data.messages)) setMessages(data.messages);
      setText('');
    } catch {
      setError('Eroare de conexiune. Încearcă din nou.');
    } finally {
      setSending(false);
    }
  };

  const handleAdminEditSave = async (id: string) => {
    const token = await getIdToken();
    if (!token || !editingText.trim()) return;
    const res = await fetch('/api/admin/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'edit', id, text: editingText.trim() }),
    });
    if (res.ok) {
      setEditingId(null);
      setEditingText('');
      void refreshMessages();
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
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[var(--zf-bg)] text-[var(--zf-text)]">
        <SiteHeader activeNav="chat" />
        <LiveStatsBar initialStats={initialLiveStats} />

        <main className="flex-1 w-full max-w-[960px] mx-auto px-3 sm:px-6 pt-6 pb-10 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--zf-accent-text)]">
                COMUNITATE LIVE
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-2.5 mt-0.5">
                <MessageCircle className="w-6 h-6 text-[var(--zf-accent-text)]" />
                Chat ZonaFilme
              </h1>
              <p className="text-xs sm:text-sm text-[var(--zf-muted)] mt-1">
                Vorbește cu alți iubitori de filme și seriale — poți scrie direct, cu sau fără cont.
              </p>
            </div>
            {!user && (
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="self-start sm:self-auto px-3.5 py-2 rounded-xl border border-[var(--zf-border)] bg-[var(--zf-surface)] hover:border-[#f5b800]/60 text-xs font-semibold text-[var(--zf-text)] cursor-pointer shrink-0"
              >
                Intră în cont pentru badge verificat
              </button>
            )}
          </div>

          <section className="rounded-2xl border border-[var(--zf-border)] bg-[var(--zf-surface)] overflow-hidden flex flex-col h-[540px] sm:h-[600px]">
            {/* Messages list */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-[var(--zf-muted)] space-y-2">
                  <MessageCircle className="w-10 h-10 opacity-40" />
                  <p className="text-sm font-semibold text-[var(--zf-text)]">
                    Chatul este liber — spune salut!
                  </p>
                  <p className="text-xs max-w-xs">
                    Recomandă un film, întreabă de subtitrări sau discută cu comunitatea.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const initials = (msg.author || 'V').slice(0, 2).toUpperCase();
                  return (
                    <div
                      key={msg.id}
                      className="flex items-start gap-3 group rounded-xl px-2.5 py-2 hover:bg-[var(--zf-surface-2)]/60 transition-colors"
                    >
                      <div
                        className={`w-9 h-9 rounded-full border flex items-center justify-center text-xs font-extrabold shrink-0 ${msg.avatarColor}`}
                      >
                        {initials}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs sm:text-sm font-bold text-[var(--zf-text)]">
                            {msg.author}
                          </span>
                          {msg.isAdmin ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-extrabold uppercase">
                              <ShieldCheck className="w-2.5 h-2.5" />
                              ADMIN
                            </span>
                          ) : !msg.isGuest ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-[9px] font-bold uppercase">
                              Cont
                            </span>
                          ) : (
                            <span className="text-[10px] text-[var(--zf-muted)]">Vizitator</span>
                          )}
                          <span className="text-[10px] text-[var(--zf-muted)] font-mono">
                            {formatTime(msg.createdAt)}
                          </span>
                          {msg.editedAt && (
                            <span className="text-[10px] text-[var(--zf-muted)] italic">
                              (editat)
                            </span>
                          )}
                        </div>

                        {editingId === msg.id ? (
                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                              className="flex-1 px-3 py-1.5 rounded-lg bg-[var(--zf-surface-2)] border border-[var(--zf-border-strong)] text-sm text-[var(--zf-text)]"
                            />
                            <button
                              type="button"
                              onClick={() => void handleAdminEditSave(msg.id)}
                              className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-1.5 rounded-lg bg-[var(--zf-surface-2)] text-[var(--zf-muted)] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <p className="text-sm text-[var(--zf-text-soft)] break-words whitespace-pre-wrap leading-relaxed">
                            {msg.text}
                          </p>
                        )}
                      </div>

                      {isAdmin && editingId !== msg.id && (
                        <div className="flex items-center gap-1 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(msg.id);
                              setEditingText(msg.text);
                            }}
                            title="Editează mesaj"
                            className="p-1.5 rounded-lg hover:bg-[var(--zf-surface-hover)] text-[var(--zf-muted)] hover:text-[var(--zf-text)] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleAdminDelete(msg.id)}
                            title="Șterge mesaj"
                            className="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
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
              className="border-t border-[var(--zf-border)] bg-[var(--zf-surface-2)]/50 p-3 sm:p-4 space-y-2.5"
            >
              {error && <p className="text-xs text-rose-400 font-medium">{error}</p>}

              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setText((prev) => `${prev}${em}`)}
                    className="w-8 h-8 rounded-lg hover:bg-[var(--zf-surface-hover)] text-base cursor-pointer transition-colors"
                  >
                    {em}
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                {!user && (
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Numele tău (opțional)"
                    maxLength={28}
                    className="sm:w-44 h-11 px-3.5 rounded-xl bg-[var(--zf-surface)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
                  />
                )}
                <div className="flex gap-2 flex-1 min-w-0">
                  <input
                    type="text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={
                      user
                        ? `Scrie ca ${user.displayName || user.email?.split('@')[0] || 'Membru'}...`
                        : 'Scrie un mesaj în chat...'
                    }
                    maxLength={500}
                    className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[var(--zf-surface)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
                  />
                  <button
                    type="submit"
                    disabled={sending || !text.trim()}
                    className="h-11 px-4 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-sm font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {sending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">Trimite</span>
                  </button>
                </div>
              </div>
            </form>
          </section>
        </main>

        <SiteFooter />
        <BottomNav activeTab="chat" />
      </div>
    </ErrorBoundary>
  );
}
