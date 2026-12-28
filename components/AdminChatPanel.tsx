'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Ban, Check, Loader2, MessagesSquare, Pencil, Trash2, X } from 'lucide-react';

interface AdminChatMessage {
  id: string;
  author: string;
  text: string;
  isGuest: boolean;
  isAdmin: boolean;
  ipHash: string;
  createdAt: number;
  editedAt?: number;
}

export function AdminChatPanel({
  user,
  onNotify,
}: {
  user: User;
  onNotify: (type: 'success' | 'error', text: string) => void;
}) {
  const [messages, setMessages] = useState<AdminChatMessage[]>([]);
  const [mutedHashes, setMutedHashes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  const authHeaders = useCallback(async () => {
    const token = await user.getIdToken();
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  }, [user]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/chat', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        messages?: AdminChatMessage[];
        mutedHashes?: string[];
      };
      if (res.ok) {
        setMessages(data.messages || []);
        setMutedHashes(data.mutedHashes || []);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const mutate = async (payload: Record<string, unknown>) => {
    const headers = await authHeaders();
    const res = await fetch('/api/admin/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      messages?: AdminChatMessage[];
      mutedHashes?: string[];
      message?: string;
      error?: string;
    };
    if (!res.ok) {
      onNotify('error', data.error || 'Eroare la moderare.');
      return;
    }
    if (data.messages) setMessages(data.messages);
    if (data.mutedHashes) setMutedHashes(data.mutedHashes);
    if (data.message) onNotify('success', data.message);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-zinc-100 flex items-center gap-2">
            <MessagesSquare className="w-5 h-5 text-amber-400" />
            Moderare Chat Public
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Editează, șterge mesaje sau restricționează temporar utilizatori abuzivi.
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => void mutate({ action: 'clearAll' })}
            className="px-3.5 py-2 rounded-lg bg-rose-600/20 border border-rose-500/35 text-rose-300 text-xs font-bold hover:bg-rose-600/30 cursor-pointer shrink-0"
          >
            Golește tot chatul
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-12 flex justify-center text-zinc-400 text-sm">
          <Loader2 className="w-4 h-4 animate-spin mr-2" /> Se încarcă...
        </div>
      ) : messages.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#111318] p-8 text-center text-xs text-zinc-400">
          Nu există mesaje în chat.
        </div>
      ) : (
        <div className="space-y-2">
          {messages.map((m) => {
            const isMuted = mutedHashes.includes(m.ipHash);
            return (
              <div
                key={m.id}
                className="rounded-xl bg-[#111318] border border-white/[0.08] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-zinc-100">{m.author}</span>
                    <span className="text-[10px] font-mono text-zinc-500">#{m.ipHash}</span>
                    <span className="text-[10px] text-zinc-500">
                      {new Date(m.createdAt).toLocaleString('ro-RO')}
                    </span>
                    {isMuted && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 text-[10px] font-bold">
                        BLOCAT
                      </span>
                    )}
                  </div>
                  {editingId === m.id ? (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-[#171A21] border border-white/[0.1] text-sm text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await mutate({ action: 'edit', id: m.id, text: editingText });
                          setEditingId(null);
                        }}
                        className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-1.5 rounded-lg bg-[#171A21] text-zinc-400 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <p className="text-sm text-zinc-300 break-words">{m.text}</p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void mutate({ action: isMuted ? 'unmute' : 'mute', ipHash: m.ipHash })
                    }
                    title={isMuted ? 'Deblochează' : 'Restricționează'}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer inline-flex items-center gap-1 ${
                      isMuted
                        ? 'bg-emerald-600/20 border-emerald-500/30 text-emerald-300'
                        : 'bg-[#171A21] border-white/[0.08] text-zinc-300'
                    }`}
                  >
                    <Ban className="w-3.5 h-3.5" />
                    {isMuted ? 'Unmute' : 'Mute'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(m.id);
                      setEditingText(m.text);
                    }}
                    className="p-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-zinc-300 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void mutate({ action: 'delete', id: m.id })}
                    className="p-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
