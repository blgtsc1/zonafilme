'use client';

import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  HandHeart,
  Inbox,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Star,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_DONATIONS_CONFIG,
  DONATION_METHOD_TYPE_OPTIONS,
  type DonationMethodItem,
  type DonationMethodType,
  type DonationsConfig,
  type DonationSubmissionItem,
  type DonationSubmissionStatus,
} from '@/lib/donationsConfigTypes';

function parseAmountsCsv(raw: string): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const part of raw.split(',')) {
    const num = Math.round(Number(part.trim()));
    if (!Number.isFinite(num) || num <= 0 || num > 50_000 || seen.has(num)) continue;
    seen.add(num);
    out.push(num);
    if (out.length >= 6) break;
  }
  return out;
}

export function AdminDonationsPanel({
  user,
  onNotify,
}: {
  user: User;
  onNotify: (type: 'success' | 'error', text: string) => void;
}) {
  const [config, setConfig] = useState<DonationsConfig>(DEFAULT_DONATIONS_CONFIG);
  const [submissions, setSubmissions] = useState<DonationSubmissionItem[]>([]);
  const [amountsText, setAmountsText] = useState(
    DEFAULT_DONATIONS_CONFIG.suggestedAmounts.join(', ')
  );
  const [stepsText, setStepsText] = useState(DEFAULT_DONATIONS_CONFIG.steps.join('\n'));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busySubId, setBusySubId] = useState<string | null>(null);

  // Add new payment method form
  const [newType, setNewType] = useState<DonationMethodType>('revolut');
  const [newName, setNewName] = useState('');
  const [newBadge, setNewBadge] = useState('');
  const [newActionUrl, setNewActionUrl] = useState('');
  const [newActionLabel, setNewActionLabel] = useState('');
  const [newAccountDetails, setNewAccountDetails] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newInstructions, setNewInstructions] = useState('');
  const [newAcceptsPin, setNewAcceptsPin] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/admin/donations-config', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!active) return;
        if (res.ok) {
          const data = (await res.json()) as {
            config?: DonationsConfig;
            submissions?: DonationSubmissionItem[];
          };
          if (active && data.config) {
            setConfig(data.config);
            setAmountsText(data.config.suggestedAmounts.join(', '));
            setStepsText(data.config.steps.join('\n'));
          }
          if (active && Array.isArray(data.submissions)) {
            setSubmissions(data.submissions);
          }
        }
      } catch {
        if (active) onNotify('error', 'Nu s-au putut încărca setările pentru Donații.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [onNotify, user]);

  const persistConfig = async (nextConfig: DonationsConfig, successFallback: string) => {
    setSaving(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/donations-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ config: nextConfig }),
      });
      const data = (await res.json()) as {
        config?: DonationsConfig;
        submissions?: DonationSubmissionItem[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Eroare la salvarea setărilor Donații.');
        return false;
      }
      if (data.config) {
        setConfig(data.config);
        setAmountsText(data.config.suggestedAmounts.join(', '));
        setStepsText(data.config.steps.join('\n'));
      }
      if (Array.isArray(data.submissions)) setSubmissions(data.submissions);
      onNotify('success', data.message || successFallback);
      return true;
    } catch {
      onNotify('error', 'Eroare de rețea la salvare.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => {
    const parsedAmounts = parseAmountsCsv(amountsText);
    const parsedSteps = stepsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);
    const payload: DonationsConfig = {
      ...config,
      suggestedAmounts:
        parsedAmounts.length > 0 ? parsedAmounts : DEFAULT_DONATIONS_CONFIG.suggestedAmounts,
      steps: parsedSteps,
    };
    void persistConfig(payload, 'Setările Donații au fost salvate.');
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/donations-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'reset' }),
      });
      const data = (await res.json()) as {
        config?: DonationsConfig;
        submissions?: DonationSubmissionItem[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Eroare la resetare.');
        return;
      }
      if (data.config) {
        setConfig(data.config);
        setAmountsText(data.config.suggestedAmounts.join(', '));
        setStepsText(data.config.steps.join('\n'));
      }
      if (Array.isArray(data.submissions)) setSubmissions(data.submissions);
      onNotify('success', data.message || 'Setările au fost resetate.');
    } catch {
      onNotify('error', 'Eroare de rețea la resetare.');
    } finally {
      setResetting(false);
    }
  };

  const updateMethod = (id: string, patch: Partial<DonationMethodItem>) => {
    setConfig((prev) => ({
      ...prev,
      methods: prev.methods.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  };

  const moveMethod = (idx: number, dir: -1 | 1) => {
    setConfig((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.methods.length) return prev;
      const copy = [...prev.methods];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return { ...prev, methods: copy };
    });
  };

  const removeMethod = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      methods: prev.methods.filter((m) => m.id !== id),
    }));
  };

  const handleAddMethod = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) {
      onNotify('error', 'Introdu numele metodei de plată (ex: Revolut, BT, PayPal).');
      return;
    }
    if (config.methods.length >= 12) {
      onNotify('error', 'Poți adăuga maximum 12 metode de plată.');
      return;
    }
    const item: DonationMethodItem = {
      id: `method-${Date.now().toString(36)}`,
      type: newType,
      name: cleanName,
      badge: newBadge.trim(),
      description: newDesc.trim(),
      actionUrl: newActionUrl.trim(),
      actionLabel: newActionLabel.trim() || `Donează prin ${cleanName}`,
      accountDetails: newAccountDetails.trim(),
      instructions: newInstructions.trim(),
      acceptsPinSubmission: newAcceptsPin,
      highlighted: false,
      enabled: true,
    };
    const nextConfig: DonationsConfig = {
      ...config,
      methods: [...config.methods, item],
    };
    setConfig(nextConfig);
    setNewName('');
    setNewBadge('');
    setNewActionUrl('');
    setNewActionLabel('');
    setNewAccountDetails('');
    setNewDesc('');
    setNewInstructions('');
    setNewAcceptsPin(false);
    void persistConfig(nextConfig, `Metoda „${cleanName}” a fost adăugată și salvată.`);
  };

  const handleSubmissionStatus = async (id: string, status: DonationSubmissionStatus) => {
    setBusySubId(id);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/donations-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'submission-status', id, status }),
      });
      const data = (await res.json()) as {
        submissions?: DonationSubmissionItem[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Eroare la actualizarea statusului.');
        return;
      }
      if (Array.isArray(data.submissions)) setSubmissions(data.submissions);
      onNotify('success', data.message || 'Status actualizat.');
    } catch {
      onNotify('error', 'Eroare de rețea.');
    } finally {
      setBusySubId(null);
    }
  };

  const handleSubmissionDelete = async (id: string) => {
    setBusySubId(id);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/donations-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'submission-delete', id }),
      });
      const data = (await res.json()) as {
        submissions?: DonationSubmissionItem[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Eroare la ștergere.');
        return;
      }
      if (Array.isArray(data.submissions)) setSubmissions(data.submissions);
      onNotify('success', data.message || 'Confirmare ștearsă.');
    } catch {
      onNotify('error', 'Eroare de rețea.');
    } finally {
      setBusySubId(null);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-zinc-400 gap-2 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
        Se încarcă setările Donații...
      </div>
    );
  }

  const goalPct =
    config.goalTargetRon > 0
      ? Math.min(100, Math.round((config.goalCurrentRon / config.goalTargetRon) * 100))
      : 0;
  const newSubmissionsCount = submissions.filter((s) => s.status === 'noua').length;

  return (
    <div className="space-y-6">
      {/* Header action bar */}
      <div className="rounded-2xl border border-amber-500/25 bg-[#12141b] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
            <HandHeart className="w-5 h-5 text-amber-400" />
            Donații & Metode de plată
          </h2>
          <p className="text-xs text-zinc-400">
            Configurează linkul PayPal, Paysafecard sau adaugă orice metodă de plată nouă (Revolut, IBAN, Card, Crypto).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/doneaza"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-zinc-200 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
            Previzualizează /doneaza
          </a>
          <button
            type="button"
            disabled={resetting || saving}
            onClick={() => void handleReset()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-zinc-300 cursor-pointer disabled:opacity-60"
          >
            {resetting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
            Resetează
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#111318] text-xs font-extrabold cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Salvează tot
          </button>
        </div>
      </div>

      {/* Visibility & Floating Widget Settings */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12141b] p-5 space-y-4">
        <h3 className="text-sm font-bold text-white">Vizibilitate & Buton plutitor (Floating)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { key: 'enabled' as const, label: 'Pagină /doneaza activă' },
            { key: 'floatingEnabled' as const, label: 'Buton plutitor stânga-jos' },
            { key: 'navbarButtonEnabled' as const, label: 'Buton Donează în header' },
            { key: 'confirmationFormEnabled' as const, label: 'Formular PIN / confirmare' },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06] cursor-pointer"
            >
              <span className="text-xs font-semibold text-zinc-200">{item.label}</span>
              <input
                type="checkbox"
                checked={config[item.key]}
                onChange={(e) => setConfig((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                className="accent-amber-400 w-4 h-4 cursor-pointer"
              />
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-zinc-400">Text buton plutitor</span>
            <input
              type="text"
              value={config.floatingLabel}
              onChange={(e) => setConfig((prev) => ({ ...prev, floatingLabel: e.target.value }))}
              maxLength={28}
              className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-zinc-400">Tooltip buton plutitor</span>
            <input
              type="text"
              value={config.floatingHint}
              onChange={(e) => setConfig((prev) => ({ ...prev, floatingHint: e.target.value }))}
              maxLength={100}
              className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400"
            />
          </label>
        </div>
      </section>

      {/* Hero Texts & Monthly Server Goal */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12141b] p-5 space-y-4">
        <h3 className="text-sm font-bold text-white">Texte pagină & Obiectiv lunar servere</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-zinc-400">Badge sus</span>
            <input
              type="text"
              value={config.badge}
              onChange={(e) => setConfig((prev) => ({ ...prev, badge: e.target.value }))}
              maxLength={50}
              className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400"
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-[11px] font-semibold text-zinc-400">Titlu principal</span>
            <input
              type="text"
              value={config.title}
              onChange={(e) => setConfig((prev) => ({ ...prev, title: e.target.value }))}
              maxLength={120}
              className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-[11px] font-semibold text-zinc-400">Descriere principală</span>
          <textarea
            rows={2}
            value={config.subtitle}
            onChange={(e) => setConfig((prev) => ({ ...prev, subtitle: e.target.value }))}
            maxLength={360}
            className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-zinc-400">Notă încurajare (badge sub titlu)</span>
            <input
              type="text"
              value={config.perkNote}
              onChange={(e) => setConfig((prev) => ({ ...prev, perkNote: e.target.value }))}
              maxLength={240}
              className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-zinc-400">Sume sugerate (RON, separate cu virgulă)</span>
            <input
              type="text"
              value={amountsText}
              onChange={(e) => setAmountsText(e.target.value)}
              placeholder="10, 25, 50, 100"
              className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-sm text-white font-mono focus:outline-none focus:border-amber-400"
            />
          </label>
        </div>

        {/* Monthly Goal Box */}
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.04] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-300 cursor-pointer">
              <input
                type="checkbox"
                checked={config.goalEnabled}
                onChange={(e) => setConfig((prev) => ({ ...prev, goalEnabled: e.target.checked }))}
                className="accent-amber-400 w-4 h-4"
              />
              Afișează bara de obiectiv lunar ({goalPct}%)
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] font-semibold text-zinc-400">Text obiectiv</span>
              <input
                type="text"
                value={config.goalLabel}
                onChange={(e) => setConfig((prev) => ({ ...prev, goalLabel: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-zinc-400">Strâns (RON)</span>
              <input
                type="number"
                min={0}
                max={100000}
                value={config.goalCurrentRon}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    goalCurrentRon: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-sm font-mono text-white focus:outline-none focus:border-amber-400"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-zinc-400">Țintă (RON)</span>
              <input
                type="number"
                min={10}
                max={100000}
                value={config.goalTargetRon}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    goalTargetRon: Math.max(10, Number(e.target.value) || 10),
                  }))
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-sm font-mono text-white focus:outline-none focus:border-amber-400"
              />
            </label>
          </div>
          <div className="h-2 rounded-full bg-black/50 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-400 transition-all"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-zinc-400">Pași (câte unul pe linie)</span>
            <textarea
              rows={3}
              value={stepsText}
              onChange={(e) => setStepsText(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-zinc-400">Mesaj de mulțumire (jos)</span>
            <textarea
              rows={3}
              value={config.footerMessage}
              onChange={(e) => setConfig((prev) => ({ ...prev, footerMessage: e.target.value }))}
              maxLength={280}
              className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </label>
        </div>
      </section>

      {/* Existing Payment Methods CRUD */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12141b] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">
            Metode de plată configurate ({config.methods.length}/12)
          </h3>
          <span className="text-[11px] text-zinc-400">
            Apasă „Salvează tot” după editări.
          </span>
        </div>

        <div className="space-y-4">
          {config.methods.map((method, idx) => (
            <div
              key={method.id}
              className={`rounded-xl border p-4 space-y-3 ${
                method.enabled
                  ? method.highlighted
                    ? 'border-amber-400/45 bg-amber-500/[0.04]'
                    : 'border-white/10 bg-[#0d0f15]'
                  : 'border-white/5 bg-[#0a0b0f] opacity-65'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-zinc-500">#{idx + 1}</span>
                  <span className="text-sm font-extrabold text-white">{method.name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[10px] font-bold text-zinc-300">
                    {method.type}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => moveMethod(idx, -1)}
                    disabled={idx === 0}
                    title="Mută mai sus"
                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-zinc-300 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveMethod(idx, 1)}
                    disabled={idx === config.methods.length - 1}
                    title="Mută mai jos"
                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-zinc-300 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateMethod(method.id, { highlighted: !method.highlighted })}
                    title="Marchează Recomandat"
                    className={`p-1.5 rounded-lg cursor-pointer ${
                      method.highlighted
                        ? 'bg-amber-400/20 text-amber-300'
                        : 'bg-white/[0.04] text-zinc-400 hover:text-amber-300'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${method.highlighted ? 'fill-amber-300' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateMethod(method.id, { enabled: !method.enabled })}
                    title={method.enabled ? 'Ascunde metoda' : 'Activează metoda'}
                    className={`p-1.5 rounded-lg cursor-pointer ${
                      method.enabled
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-white/[0.04] text-zinc-500'
                    }`}
                  >
                    {method.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeMethod(method.id)}
                    title="Șterge metoda"
                    className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={method.name}
                  onChange={(e) => updateMethod(method.id, { name: e.target.value })}
                  placeholder="Nume (ex: PayPal)"
                  className="px-3 py-1.5 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                />
                <select
                  value={method.type}
                  onChange={(e) =>
                    updateMethod(method.id, { type: e.target.value as DonationMethodType })
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                >
                  {DONATION_METHOD_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={method.badge}
                  onChange={(e) => updateMethod(method.id, { badge: e.target.value })}
                  placeholder="Badge scurt (ex: Instant)"
                  className="px-3 py-1.5 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="url"
                  value={method.actionUrl}
                  onChange={(e) => updateMethod(method.id, { actionUrl: e.target.value })}
                  placeholder="Link plată (ex: https://paypal.me/numeleTau)"
                  className="px-3 py-1.5 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                />
                <input
                  type="text"
                  value={method.actionLabel}
                  onChange={(e) => updateMethod(method.id, { actionLabel: e.target.value })}
                  placeholder="Text buton (ex: Donează prin PayPal)"
                  className="px-3 py-1.5 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <input
                type="text"
                value={method.accountDetails}
                onChange={(e) => updateMethod(method.id, { accountDetails: e.target.value })}
                placeholder="Date copiabile (opțional: email PayPal, @revolut, IBAN, adresă crypto)"
                className="w-full px-3 py-1.5 rounded-lg bg-[#090b10] border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={method.description}
                  onChange={(e) => updateMethod(method.id, { description: e.target.value })}
                  placeholder="Descriere scurtă"
                  className="px-3 py-1.5 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                />
                <input
                  type="text"
                  value={method.instructions}
                  onChange={(e) => updateMethod(method.id, { instructions: e.target.value })}
                  placeholder="Instrucțiuni pentru utilizator"
                  className="px-3 py-1.5 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={method.acceptsPinSubmission}
                  onChange={(e) =>
                    updateMethod(method.id, { acceptsPinSubmission: e.target.checked })
                  }
                  className="accent-cyan-400 w-3.5 h-3.5"
                />
                Acceptă trimitere cod PIN (ex: Paysafecard 16 cifre) prin formular
              </label>
            </div>
          ))}
        </div>

        {/* Add new payment method form */}
        <form
          onSubmit={handleAddMethod}
          className="rounded-xl border border-dashed border-amber-400/35 bg-amber-500/[0.03] p-4 space-y-3"
        >
          <p className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5" />
            Adaugă o metodă de plată nouă
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nume metodă (ex: Revolut) *"
              className="px-3 py-2 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
            />
            <select
              value={newType}
              onChange={(e) => {
                const t = e.target.value as DonationMethodType;
                setNewType(t);
                if (t === 'paysafecard') setNewAcceptsPin(true);
              }}
              className="px-3 py-2 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              {DONATION_METHOD_TYPE_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newBadge}
              onChange={(e) => setNewBadge(e.target.value)}
              placeholder="Badge (ex: Instant / Fără comision)"
              className="px-3 py-2 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="url"
              value={newActionUrl}
              onChange={(e) => setNewActionUrl(e.target.value)}
              placeholder="Link extern de plată (https://...)"
              className="px-3 py-2 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
            />
            <input
              type="text"
              value={newActionLabel}
              onChange={(e) => setNewActionLabel(e.target.value)}
              placeholder="Text buton (opțional)"
              className="px-3 py-2 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>
          <input
            type="text"
            value={newAccountDetails}
            onChange={(e) => setNewAccountDetails(e.target.value)}
            placeholder="Date copiabile (IBAN, @revolut, email PayPal, wallet crypto)"
            className="w-full px-3 py-2 rounded-lg bg-[#090b10] border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Descriere scurtă"
              className="px-3 py-2 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
            />
            <input
              type="text"
              value={newInstructions}
              onChange={(e) => setNewInstructions(e.target.value)}
              placeholder="Instrucțiuni"
              className="px-3 py-2 rounded-lg bg-[#090b10] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={newAcceptsPin}
                onChange={(e) => setNewAcceptsPin(e.target.checked)}
                className="accent-cyan-400 w-3.5 h-3.5"
              />
              Acceptă trimitere cod PIN prin formular
            </label>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#111318] text-xs font-extrabold cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-3.5 h-3.5" />
              Adaugă metoda
            </button>
          </div>
        </form>
      </section>

      {/* Submissions Inbox (Paysafecard PINs & PayPal confirmations) */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12141b] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Inbox className="w-4 h-4 text-cyan-400" />
            Confirmări & Coduri Paysafecard primite
            {newSubmissionsCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-400 text-[#111318] text-[10px] font-extrabold">
                {newSubmissionsCount} noi
              </span>
            )}
          </h3>
          <span className="text-[11px] text-zinc-400">{submissions.length} total</span>
        </div>

        {submissions.length === 0 ? (
          <p className="text-xs text-zinc-500 py-6 text-center">
            Nu ai primit încă confirmări sau coduri Paysafecard.
          </p>
        ) : (
          <div className="space-y-2.5">
            {submissions.map((sub) => {
              const isBusy = busySubId === sub.id;
              const isCopied = copiedId === sub.id;
              return (
                <div
                  key={sub.id}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    sub.status === 'noua'
                      ? 'border-amber-400/35 bg-amber-500/[0.04]'
                      : sub.status === 'verificata'
                        ? 'border-emerald-500/25 bg-emerald-500/[0.03]'
                        : 'border-white/5 bg-[#0d0f15] opacity-70'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-white/10 font-bold text-white">
                        {sub.methodName}
                      </span>
                      {sub.amount && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 font-mono font-bold">
                          {sub.amount}
                        </span>
                      )}
                      {sub.donorName && <span className="text-zinc-200 font-semibold">{sub.donorName}</span>}
                      {sub.donorEmail && <span className="text-zinc-400">{sub.donorEmail}</span>}
                    </div>
                    <span className="text-[11px] text-zinc-500 font-mono">
                      {sub.createdAt ? new Date(sub.createdAt).toLocaleString('ro-RO') : ''}
                    </span>
                  </div>

                  <div className="flex items-start justify-between gap-2 rounded-lg bg-black/40 border border-white/10 px-3 py-2">
                    <code className="text-xs text-zinc-100 font-mono break-all whitespace-pre-wrap">
                      {sub.codeOrNote}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopy(sub.id, sub.codeOrNote)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[10px] font-bold text-zinc-200 shrink-0 cursor-pointer"
                    >
                      {isCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      {isCopied ? 'Copiat' : 'Copiază'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {(['noua', 'verificata', 'respinsa'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSubmissionStatus(sub.id, st)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase cursor-pointer transition-colors ${
                            sub.status === st
                              ? st === 'verificata'
                                ? 'bg-emerald-500 text-black'
                                : st === 'respinsa'
                                  ? 'bg-rose-500 text-white'
                                  : 'bg-amber-400 text-[#111318]'
                              : 'bg-white/[0.05] text-zinc-400 hover:text-white'
                          }`}
                        >
                          {st === 'noua' ? 'Nouă' : st === 'verificata' ? 'Verificată' : 'Respinsă'}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSubmissionDelete(sub.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Șterge
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
