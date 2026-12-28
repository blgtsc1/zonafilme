'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Loader2, Mail, Trash2 } from 'lucide-react';

interface ContactMsg {
  id: string;
  name: string;
  email: string;
  subject: string;
  category: 'general' | 'dmca' | 'tehnic' | 'parteneriat';
  message: string;
  read: boolean;
  createdAt: number;
}

export function AdminContactPanel({
  user,
  onNotify,
  onUnreadChange,
}: {
  user: User;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onUnreadChange?: (count: number) => void;
}) {
  const [items, setItems] = useState<ContactMsg[]>([]);
  const [loading, setLoading] = useState(true);

  const authHeaders = useCallback(async () => {
    const token = await user.getIdToken();
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  }, [user]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/contact', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = (await res.json()) as { items?: ContactMsg[]; unreadCount?: number };
      if (res.ok) {
        setItems(data.items || []);
        onUnreadChange?.(data.unreadCount || 0);
      }
    } finally {
      setLoading(false);
    }
  }, [user, onUnreadChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const mutate = async (payload: Record<string, unknown>) => {
    const headers = await authHeaders();
    const res = await fetch('/api/admin/contact', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      items?: ContactMsg[];
      unreadCount?: number;
      message?: string;
    };
    if (res.ok) {
      setItems(data.items || []);
      onUnreadChange?.(data.unreadCount || 0);
      if (data.message) onNotify('success', data.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-zinc-100 flex items-center gap-2">
          <Mail className="w-5 h-5 text-amber-400" />
          Mesaje Contact & DMCA
        </h2>
        <p className="text-xs text-zinc-400 mt-1">
          Mesaje trimise de vizitatori prin pagina /contact.
        </p>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center text-zinc-400 text-sm">
          <Loader2 className="w-4 h-4 animate-spin mr-2" /> Se încarcă...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#111318] p-8 text-center text-xs text-zinc-400">
          Nu există mesaje de contact momentan.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl bg-[#111318] border p-4 space-y-2 ${
                item.read ? 'border-white/[0.08]' : 'border-amber-500/40'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      item.category === 'dmca'
                        ? 'bg-rose-500/20 text-rose-400'
                        : 'bg-sky-500/20 text-sky-400'
                    }`}
                  >
                    {item.category}
                  </span>
                  <h4 className="font-bold text-sm text-zinc-100">{item.subject}</h4>
                  {!item.read && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-zinc-950 text-[9px] font-extrabold uppercase">
                      NOU
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {!item.read && (
                    <button
                      type="button"
                      onClick={() => void mutate({ action: 'markRead', id: item.id, read: true })}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/30 text-emerald-300 text-xs cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Citit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void mutate({ action: 'delete', id: item.id })}
                    className="p-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <p className="text-xs text-zinc-400">
                De la <strong className="text-zinc-200">{item.name}</strong> ({item.email}) ·{' '}
                {new Date(item.createdAt).toLocaleString('ro-RO')}
              </p>
              <p className="text-sm text-zinc-300 whitespace-pre-wrap">{item.message}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
