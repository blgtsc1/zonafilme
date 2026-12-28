'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Bell, Eye, EyeOff, Loader2, Pencil, Plus, Send, Trash2 } from 'lucide-react';

interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'promo' | 'urgent';
  linkUrl: string;
  active: boolean;
  pushSentCount: number;
  createdAt: number;
}

export function AdminAnnouncementsPanel({
  user,
  onNotify,
  autoPushOnNewMovie = true,
  onToggleAutoPush,
  configSaving = false,
}: {
  user: User;
  onNotify: (type: 'success' | 'error', text: string) => void;
  autoPushOnNewMovie?: boolean;
  onToggleAutoPush?: () => void;
  configSaving?: boolean;
}) {
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [subscriberCount, setSubscriberCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pushingId, setPushingId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [type, setType] = useState<'info' | 'promo' | 'urgent'>('info');
  const [linkUrl, setLinkUrl] = useState('');
  const [sendPushNow, setSendPushNow] = useState(false);

  const authHeaders = useCallback(async () => {
    const token = await user.getIdToken();
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  }, [user]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/announcements', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        announcements?: AnnouncementItem[];
        subscriberCount?: number;
      };
      if (res.ok) {
        setItems(data.announcements || []);
        setSubscriberCount(data.subscriberCount || 0);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setMessage('');
    setType('info');
    setLinkUrl('');
    setSendPushNow(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/admin/announcements', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: editingId ? 'update' : 'create',
          ...(editingId ? { id: editingId } : { sendPush: sendPushNow }),
          title: title.trim(),
          message: message.trim(),
          type,
          linkUrl: linkUrl.trim(),
        }),
      });
      const data = (await res.json()) as {
        announcements?: AnnouncementItem[];
        subscriberCount?: number;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Eroare la salvarea anunțului.');
        return;
      }
      if (data.announcements) setItems(data.announcements);
      if (typeof data.subscriberCount === 'number') setSubscriberCount(data.subscriberCount);
      onNotify('success', data.message || 'Anunț salvat.');
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item: AnnouncementItem) => {
    const headers = await authHeaders();
    const res = await fetch('/api/admin/announcements', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'update', id: item.id, active: !item.active }),
    });
    const data = (await res.json()) as { announcements?: AnnouncementItem[] };
    if (res.ok && data.announcements) setItems(data.announcements);
  };

  const handleDelete = async (id: string) => {
    const headers = await authHeaders();
    const res = await fetch('/api/admin/announcements', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'delete', id }),
    });
    const data = (await res.json()) as { announcements?: AnnouncementItem[]; message?: string };
    if (res.ok && data.announcements) {
      setItems(data.announcements);
      onNotify('success', data.message || 'Anunț șters.');
    }
  };

  const handleSendPush = async (id: string) => {
    setPushingId(id);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/admin/announcements', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'sendPush', id }),
      });
      const data = (await res.json()) as {
        announcements?: AnnouncementItem[];
        subscriberCount?: number;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Eroare la trimiterea push.');
        return;
      }
      if (data.announcements) setItems(data.announcements);
      if (typeof data.subscriberCount === 'number') setSubscriberCount(data.subscriberCount);
      onNotify('success', data.message || 'Push trimis!');
    } finally {
      setPushingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-zinc-100 flex items-center gap-2">
            <Bell className="w-5 h-5 text-amber-400" />
            Anunțuri & Notificări Push
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Publică bannere pe site și trimite notificări push în browser/telefon.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onToggleAutoPush && (
            <button
              type="button"
              disabled={configSaving}
              onClick={onToggleAutoPush}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60 ${
                autoPushOnNewMovie
                  ? 'bg-[#e50914]/15 border-[#e50914]/50 text-red-200'
                  : 'bg-[#111318] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${autoPushOnNewMovie ? 'bg-[#e50914]' : 'bg-zinc-600'}`}
              />
              Auto-Push la film nou: {autoPushOnNewMovie ? 'ON' : 'OFF'}
            </button>
          )}
          <div className="px-3.5 py-2 rounded-xl bg-[#111318] border border-white/[0.08] text-xs font-semibold text-zinc-200">
            Abonați Push: <span className="text-amber-400 font-mono">{subscriberCount}</span>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-[#111318] border border-white/[0.08] p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-zinc-100">
            {editingId ? 'Editează anunț' : 'Creează anunț nou'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-zinc-400 hover:text-white cursor-pointer"
            >
              Anulează
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Titlu anunț (ex: Film nou adăugat!)"
            className="sm:col-span-2 px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as typeof type)}
            className="px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
          >
            <option value="info">Info (Standard)</option>
            <option value="promo">Promo (Auriu)</option>
            <option value="urgent">Urgent (Roșu)</option>
          </select>
        </div>

        <textarea
          rows={2}
          required
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Textul anunțului / notificării push..."
          className="w-full px-3.5 py-2.5 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <input
            type="text"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="Link opțional (ex: /seriale sau /film/...)"
            className="flex-1 px-3.5 py-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-xs font-mono text-zinc-100"
          />
          {!editingId && (
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={sendPushNow}
                onChange={(e) => setSendPushNow(e.target.checked)}
                className="accent-amber-500"
              />
              Trimite și notificare Push imediat
            </label>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer disabled:opacity-60 shrink-0"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            {editingId ? 'Salvează' : 'Publică anunțul'}
          </button>
        </div>
      </form>

      {loading ? (
        <div className="py-10 flex justify-center text-zinc-400 text-sm">
          <Loader2 className="w-4 h-4 animate-spin mr-2" /> Se încarcă...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#111318] p-8 text-center text-xs text-zinc-400">
          Nu ai publicat încă niciun anunț.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      item.type === 'urgent'
                        ? 'bg-rose-500/20 text-rose-400'
                        : item.type === 'promo'
                          ? 'bg-amber-500/20 text-amber-400'
                          : 'bg-sky-500/20 text-sky-400'
                    }`}
                  >
                    {item.type}
                  </span>
                  <h4 className="font-semibold text-sm text-zinc-100">{item.title}</h4>
                  <span className="text-[11px] text-zinc-500">
                    {item.active ? 'Activ' : 'Ascuns'} · Push trimis: {item.pushSentCount}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">{item.message}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={pushingId === item.id}
                  onClick={() => void handleSendPush(item.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {pushingId === item.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Push
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggle(item)}
                  className="p-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-zinc-300 cursor-pointer"
                  title={item.active ? 'Ascunde' : 'Activează'}
                >
                  {item.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(item.id);
                    setTitle(item.title);
                    setMessage(item.message);
                    setType(item.type);
                    setLinkUrl(item.linkUrl || '');
                  }}
                  className="p-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-zinc-300 cursor-pointer"
                  title="Editează"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(item.id)}
                  className="p-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-rose-400 cursor-pointer"
                  title="Șterge"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
