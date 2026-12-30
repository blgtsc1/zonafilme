'use client';

import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowUp,
  Crown,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_PREMIUM_CONFIG,
  PREMIUM_ICON_OPTIONS,
  type PremiumBenefitItem,
  type PremiumConfig,
  type PremiumIconKey,
} from '@/lib/premiumConfigTypes';
import { PremiumBenefitIcon } from './PremiumBenefitIcon';

const COOLDOWN_PRESETS: ReadonlyArray<{ hours: number; label: string }> = [
  { hours: 0, label: 'Sesiune (0h)' },
  { hours: 6, label: '6 ore' },
  { hours: 12, label: '12 ore' },
  { hours: 24, label: '24 ore' },
  { hours: 72, label: '3 zile' },
  { hours: 168, label: '7 zile' },
];

export function AdminPremiumPanel({
  user,
  onNotify,
}: {
  user: User;
  onNotify: (type: 'success' | 'error', text: string) => void;
}) {
  const [config, setConfig] = useState<PremiumConfig>(DEFAULT_PREMIUM_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  const [newIcon, setNewIcon] = useState<PremiumIconKey>('sparkles');
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/admin/premium-config', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!active) return;
        if (res.ok) {
          const data = (await res.json()) as { config?: PremiumConfig };
          if (active && data.config) setConfig(data.config);
        }
      } catch {
        if (active) onNotify('error', 'Nu s-au putut încărca setările Premium Gratuit.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [onNotify, user]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/premium-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ config }),
      });
      const data = (await res.json()) as { config?: PremiumConfig; message?: string; error?: string };
      if (!res.ok) {
        onNotify('error', data.error || 'Eroare la salvarea setărilor Premium.');
        return;
      }
      if (data.config) setConfig(data.config);
      onNotify('success', data.message || 'Setările Premium Gratuit au fost salvate.');
    } catch {
      onNotify('error', 'Eroare de rețea la salvarea setărilor.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/premium-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'reset' }),
      });
      const data = (await res.json()) as { config?: PremiumConfig; message?: string; error?: string };
      if (!res.ok) {
        onNotify('error', data.error || 'Eroare la resetare.');
        return;
      }
      if (data.config) setConfig(data.config);
      onNotify('success', data.message || 'Setările au fost resetate.');
    } catch {
      onNotify('error', 'Eroare de rețea la resetare.');
    } finally {
      setResetting(false);
    }
  };

  const handleAddBenefit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newTitle.trim();
    if (!cleanTitle) {
      onNotify('error', 'Introdu titlul beneficiului.');
      return;
    }
    if (config.benefits.length >= 12) {
      onNotify('error', 'Poți adăuga maximum 12 beneficii.');
      return;
    }
    const item: PremiumBenefitItem = {
      id: `ben-${Date.now().toString(36)}`,
      icon: newIcon,
      title: cleanTitle.slice(0, 90),
      description: newDesc.trim().slice(0, 240),
      enabled: true,
    };
    setConfig((prev) => ({ ...prev, benefits: [...prev.benefits, item] }));
    setNewTitle('');
    setNewDesc('');
    setNewIcon('sparkles');
  };

  const updateBenefit = (id: string, patch: Partial<PremiumBenefitItem>) => {
    setConfig((prev) => ({
      ...prev,
      benefits: prev.benefits.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));
  };

  const moveBenefit = (idx: number, dir: -1 | 1) => {
    setConfig((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.benefits.length) return prev;
      const copy = [...prev.benefits];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return { ...prev, benefits: copy };
    });
  };

  const removeBenefit = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      benefits: prev.benefits.filter((b) => b.id !== id),
    }));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-zinc-400 gap-2.5">
        <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
        Se încarcă setările Premium Gratuit...
      </div>
    );
  }

  const previewBenefits = config.benefits.filter((b) => b.enabled).slice(0, 6);

  return (
    <div className="space-y-6 pb-10">
      {/* Header + Save actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-amber-400">
            <Crown className="w-5 h-5" />
            <h2 className="font-display text-xl font-bold text-zinc-100">
              Premium Gratuit & Popup Acasă
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-zinc-400">
            Configurează beneficiile afișate pe pagina <span className="font-mono text-zinc-300">/premium</span> și în mesajul centrat de pe pagina principală (Acasă). Nu apare niciodată la filme sau în player.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving || resetting}
            onClick={() => void handleReset()}
            className="h-10 px-3.5 rounded-lg bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {resetting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
            Resetează
          </button>
          <button
            type="button"
            disabled={saving || resetting}
            onClick={() => void handleSave()}
            className="h-10 px-4 rounded-lg bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Salvează modificările
          </button>
        </div>
      </div>

      {/* Section 1: Activation & Popup Trigger */}
      <section className="rounded-2xl bg-[#111318] border border-white/[0.08] p-5 space-y-5">
        <h3 className="text-sm font-bold text-zinc-100">1. Activare & Declanșare Popup (doar Acasă)</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-start justify-between gap-3 p-4 rounded-xl bg-[#171A21] border border-white/[0.06] cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-zinc-100">Secțiune Premium activă</p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Activează afișarea mesajului de promovare și beneficiilor.
              </p>
            </div>
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => setConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
              className="mt-1 w-4 h-4 accent-[#f5b800]"
            />
          </label>

          <label className="flex items-start justify-between gap-3 p-4 rounded-xl bg-[#171A21] border border-white/[0.06] cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-zinc-100">Popup centrat la scroll</p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Apare exclusiv pe Acasă pentru vizitatorii fără cont.
              </p>
            </div>
            <input
              type="checkbox"
              checked={config.popupEnabled}
              onChange={(e) => setConfig((prev) => ({ ...prev, popupEnabled: e.target.checked }))}
              className="mt-1 w-4 h-4 accent-[#f5b800]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="prem-scroll" className="font-semibold text-zinc-200">
                Prag scroll pentru afișare (%)
              </label>
              <span className="font-mono font-bold text-amber-400">{config.scrollTriggerPercent}%</span>
            </div>
            <div className="flex items-center gap-3">
              <input
                id="prem-scroll"
                type="range"
                min={10}
                max={80}
                step={5}
                value={config.scrollTriggerPercent}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, scrollTriggerPercent: Number(e.target.value) }))
                }
                className="flex-1 accent-[#f5b800]"
              />
              <input
                type="number"
                min={10}
                max={80}
                value={config.scrollTriggerPercent}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    scrollTriggerPercent: Math.max(10, Math.min(80, Number(e.target.value) || 30)),
                  }))
                }
                className="w-16 h-9 px-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-center font-mono text-xs text-zinc-100"
              />
            </div>
            <p className="text-[11px] text-zinc-500">
              Cât de mult trebuie să scroleze vizitatorul pe pagina principală până apare mesajul.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="prem-cooldown" className="font-semibold text-zinc-200">
                Interval reapariție (ore)
              </label>
              <span className="font-mono font-bold text-amber-400">
                {config.cooldownHours === 0 ? 'O dată / sesiune' : `${config.cooldownHours}h`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="prem-cooldown"
                type="number"
                min={0}
                max={720}
                value={config.cooldownHours}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    cooldownHours: Math.max(0, Math.min(720, Number(e.target.value) || 0)),
                  }))
                }
                className="w-24 h-9 px-3 rounded-lg bg-[#171A21] border border-white/[0.08] font-mono text-xs text-zinc-100"
              />
              <div className="flex flex-wrap gap-1.5">
                {COOLDOWN_PRESETS.map((p) => (
                  <button
                    key={p.hours}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, cooldownHours: p.hours }))}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
                      config.cooldownHours === p.hours
                        ? 'bg-[#f5b800]/20 text-amber-300 border-[#f5b800]/50'
                        : 'bg-[#171A21] text-zinc-400 border-white/[0.08] hover:text-zinc-200'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11px] text-zinc-500">
              După ce închide popup-ul, cât timp nu îi mai apare. 0 = o dată pe sesiune (tab).
            </p>
          </div>
        </div>
      </section>

      {/* Section 2: Texts */}
      <section className="rounded-2xl bg-[#111318] border border-white/[0.08] p-5 space-y-4">
        <h3 className="text-sm font-bold text-zinc-100">2. Texte Popup & Pagina /premium</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-zinc-300">Badge (etichetă sus)</span>
            <input
              type="text"
              maxLength={60}
              value={config.badge}
              onChange={(e) => setConfig((prev) => ({ ...prev, badge: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-zinc-300">Titlu principal</span>
            <input
              type="text"
              maxLength={120}
              value={config.title}
              onChange={(e) => setConfig((prev) => ({ ...prev, title: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
            />
          </label>

          <label className="space-y-1.5 block md:col-span-2">
            <span className="text-xs font-medium text-zinc-300">Subtitlu / descriere</span>
            <textarea
              rows={2}
              maxLength={320}
              value={config.subtitle}
              onChange={(e) => setConfig((prev) => ({ ...prev, subtitle: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100 resize-y"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-zinc-300">Text buton principal (CTA)</span>
            <input
              type="text"
              maxLength={50}
              value={config.ctaText}
              onChange={(e) => setConfig((prev) => ({ ...prev, ctaText: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-zinc-300">Text link secundar (/premium)</span>
            <input
              type="text"
              maxLength={50}
              value={config.secondaryText}
              onChange={(e) => setConfig((prev) => ({ ...prev, secondaryText: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
            />
          </label>

          <label className="space-y-1.5 block md:col-span-2">
            <span className="text-xs font-medium text-zinc-300">Notă jos (sub buton)</span>
            <input
              type="text"
              maxLength={140}
              value={config.footerNote}
              onChange={(e) => setConfig((prev) => ({ ...prev, footerNote: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg bg-[#171A21] border border-white/[0.08] text-sm text-zinc-100"
            />
          </label>
        </div>
      </section>

      {/* Section 3: Benefits CRUD */}
      <section className="rounded-2xl bg-[#111318] border border-white/[0.08] p-5 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-zinc-100">
            3. Beneficiile utilizatorilor ({config.benefits.length}/12)
          </h3>
          <span className="text-[11px] text-zinc-400">
            Popup-ul afișează primele 6 beneficii active; pagina /premium le afișează pe toate.
          </span>
        </div>

        {/* Add new benefit form */}
        <form
          onSubmit={handleAddBenefit}
          className="rounded-xl bg-[#171A21] border border-white/[0.08] p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <label className="md:col-span-3 space-y-1 block">
            <span className="text-[11px] font-medium text-zinc-400">Iconiță</span>
            <select
              value={newIcon}
              onChange={(e) => setNewIcon(e.target.value as PremiumIconKey)}
              className="w-full h-9 px-2.5 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-zinc-100"
            >
              {PREMIUM_ICON_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="md:col-span-3 space-y-1 block">
            <span className="text-[11px] font-medium text-zinc-400">Titlu beneficiu</span>
            <input
              type="text"
              maxLength={90}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Ex: Liste personalizate"
              className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-zinc-100"
            />
          </label>

          <label className="md:col-span-4 space-y-1 block">
            <span className="text-[11px] font-medium text-zinc-400">Descriere scurtă</span>
            <input
              type="text"
              maxLength={240}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Ex: Organizezi filmele preferate pe colecții."
              className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-zinc-100"
            />
          </label>

          <div className="md:col-span-2">
            <button
              type="submit"
              className="w-full h-9 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Adaugă
            </button>
          </div>
        </form>

        {/* List of benefits */}
        <div className="space-y-2.5">
          {config.benefits.map((b, idx) => (
            <div
              key={b.id}
              className={`rounded-xl border p-3.5 transition-colors ${
                b.enabled
                  ? 'bg-[#171A21] border-white/[0.08]'
                  : 'bg-[#111318] border-white/[0.04] opacity-60'
              }`}
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                <div className="lg:col-span-3 flex items-center gap-2">
                  <span className="w-8 h-8 rounded-lg bg-[#f5b800]/15 border border-[#f5b800]/30 text-[#f5b800] flex items-center justify-center shrink-0">
                    <PremiumBenefitIcon icon={b.icon} className="w-4 h-4" />
                  </span>
                  <select
                    aria-label="Iconiță beneficiu"
                    value={b.icon}
                    onChange={(e) => updateBenefit(b.id, { icon: e.target.value as PremiumIconKey })}
                    className="flex-1 h-8 px-2 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-zinc-100"
                  >
                    {PREMIUM_ICON_OPTIONS.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <input
                  type="text"
                  maxLength={90}
                  value={b.title}
                  onChange={(e) => updateBenefit(b.id, { title: e.target.value })}
                  aria-label="Titlu beneficiu"
                  className="lg:col-span-3 h-8 px-2.5 rounded-lg bg-[#111318] border border-white/[0.08] text-xs font-semibold text-zinc-100"
                />

                <input
                  type="text"
                  maxLength={240}
                  value={b.description}
                  onChange={(e) => updateBenefit(b.id, { description: e.target.value })}
                  aria-label="Descriere beneficiu"
                  className="lg:col-span-4 h-8 px-2.5 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-zinc-300"
                />

                <div className="lg:col-span-2 flex items-center justify-end gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveBenefit(idx, -1)}
                    title="Mută mai sus"
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === config.benefits.length - 1}
                    onClick={() => moveBenefit(idx, 1)}
                    title="Mută mai jos"
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateBenefit(b.id, { enabled: !b.enabled })}
                    title={b.enabled ? 'Ascunde beneficiul' : 'Activează beneficiul'}
                    className={`p-1.5 rounded-lg cursor-pointer ${
                      b.enabled
                        ? 'text-emerald-400 hover:bg-emerald-500/15'
                        : 'text-zinc-500 hover:bg-white/[0.06]'
                    }`}
                  >
                    {b.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeBenefit(b.id)}
                    title="Șterge beneficiul"
                    className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 4: Live Preview */}
      <section className="rounded-2xl bg-[#111318] border border-white/[0.08] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-zinc-100">4. Previzualizare live (popup centrat Acasă)</h3>
          <span className="text-[11px] text-zinc-400">
            Apare la {config.scrollTriggerPercent}% scroll · interval{' '}
            {config.cooldownHours === 0 ? 'sesiune' : `${config.cooldownHours}h`}
          </span>
        </div>

        <div className="rounded-2xl bg-black/50 p-4 sm:p-8 flex justify-center">
          <div className="w-full max-w-lg rounded-2xl border border-[#f5b800]/40 bg-[#14161D] shadow-2xl overflow-hidden">
            <div className="h-1 w-full bg-gradient-to-r from-[#f5b800]/60 via-[#f5b800] to-amber-300/80" />
            <div className="p-5 space-y-4">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#f5b800]/15 border border-[#f5b800]/35 text-[10px] font-extrabold text-[#f5b800]">
                  <Crown className="w-3 h-3" />
                  {config.badge}
                </span>
                <h4 className="font-display text-lg font-extrabold text-zinc-100">
                  {config.title}
                </h4>
                {config.subtitle && (
                  <p className="text-xs text-zinc-400 leading-relaxed">{config.subtitle}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {previewBenefits.map((b) => (
                  <div
                    key={`prev-${b.id}`}
                    className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#1B1E27] border border-white/[0.06]"
                  >
                    <span className="w-7 h-7 rounded-lg bg-[#f5b800]/15 text-[#f5b800] flex items-center justify-center shrink-0">
                      <PremiumBenefitIcon icon={b.icon} className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-zinc-100 leading-snug">{b.title}</p>
                      {b.description && (
                        <p className="text-[10px] text-zinc-400 leading-snug line-clamp-2">
                          {b.description}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="h-10 rounded-xl bg-[#f5b800] text-[#111318] text-xs font-extrabold flex items-center justify-center gap-1.5">
                  <Crown className="w-3.5 h-3.5" />
                  {config.ctaText}
                </div>
                {config.footerNote && (
                  <p className="text-center text-[10px] text-zinc-500">{config.footerNote}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
