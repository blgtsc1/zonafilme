'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Globe,
  Languages,
  Loader2,
  Save,
  Search,
  Sparkles,
  Subtitles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { auth } from '@/lib/firebase';
import type { Movie } from '@/lib/movieTypes';
import type { SubtitlePublicInfo } from '@/lib/subtitleTypes';

interface OnlineCandidate {
  id: string;
  provider: 'opensubtitles' | 'subdl' | 'opensubtitles_public';
  providerLabel: string;
  language: 'ro' | 'en';
  releaseName: string;
  downloadRef: string;
  score: number;
  hearingImpaired?: boolean;
}

interface ProviderStatus {
  openSubtitlesApi: boolean;
  subdlApi: boolean;
  openSubtitlesPublic: boolean;
}

export interface SubtitleModalTarget {
  slug: string;
  title: string;
  year?: number;
  tmdbId?: string;
}

interface SubtitleManagerModalProps {
  movie: Movie | SubtitleModalTarget | null;
  currentSubtitle: SubtitlePublicInfo | null;
  onClose: () => void;
  onSubtitleUpdated: (slug: string, subtitle: SubtitlePublicInfo | null) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  mediaType?: 'movie' | 'tv';
  seasonNumber?: number;
  episodeNumber?: number;
  subtitleSlug?: string;
}

export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Nu s-a putut citi fișierul selectat.'));
    reader.readAsDataURL(file);
  });
}

export function SubtitleManagerModal({
  movie,
  currentSubtitle,
  onClose,
  onSubtitleUpdated,
  onNotify,
  mediaType = 'movie',
  seasonNumber,
  episodeNumber,
  subtitleSlug,
}: SubtitleManagerModalProps) {
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [savingOffset, setSavingOffset] = useState(false);
  const [autoFetching, setAutoFetching] = useState(false);
  const [searching, setSearching] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<OnlineCandidate[] | null>(null);
  const [providers, setProviders] = useState<ProviderStatus | null>(null);
  const [resolvedImdb, setResolvedImdb] = useState<string>('');
  const [offsetInput, setOffsetInput] = useState<string>(
    currentSubtitle ? String(currentSubtitle.offsetSec ?? 0) : '0'
  );
  const [manualLang, setManualLang] = useState<'ro' | 'en'>('ro');
  const [localError, setLocalError] = useState<string | null>(null);

  const callAdminSubtitlesApi = useCallback(async (payload: Record<string, unknown>) => {
    const user = auth.currentUser;
    const token = user ? await user.getIdToken() : null;
    const res = await fetch('/api/admin/subtitles', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(typeof data.error === 'string' ? data.error : 'Operația a eșuat.');
    }
    return data;
  }, []);

  useEffect(() => {
    let active = true;
    const loadProviders = async () => {
      try {
        const user = auth.currentUser;
        const token = user ? await user.getIdToken() : null;
        const res = await fetch('/api/admin/subtitles', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as { providers?: ProviderStatus };
        if (active && data.providers) setProviders(data.providers);
      } catch {
        // non-fatal
      }
    };
    void loadProviders();
    return () => {
      active = false;
    };
  }, []);

  if (!movie) return null;

  const effectiveSlug = subtitleSlug || movie.slug;
  const tvExtra =
    mediaType === 'tv' && seasonNumber && episodeNumber
      ? { mediaType: 'tv' as const, seasonNumber, episodeNumber }
      : {};
  const displayTitle =
    mediaType === 'tv' && seasonNumber && episodeNumber
      ? `${movie.title} · S${String(seasonNumber).padStart(2, '0')}E${String(episodeNumber).padStart(2, '0')}`
      : movie.title;

  const handleAutoFetch = async () => {
    setAutoFetching(true);
    setLocalError(null);
    try {
      const data = await callAdminSubtitlesApi({
        action: 'auto_fetch',
        slug: effectiveSlug,
        title: movie.title,
        year: movie.year || undefined,
        tmdbId: movie.tmdbId || '',
        allowTranslateFallback: true,
        ...tvExtra,
      });
      if (data.found && data.subtitle) {
        setOffsetInput('0');
        onSubtitleUpdated(effectiveSlug, data.subtitle as SubtitlePublicInfo);
        onNotify('success', typeof data.message === 'string' ? data.message : 'Subtitrarea a fost atașată automat.');
      } else {
        const msg =
          typeof data.message === 'string'
            ? data.message
            : 'Nu s-a găsit o subtitrare validă online momentan.';
        setLocalError(msg);
        onNotify('error', msg);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Eroare la descărcarea automată.';
      setLocalError(msg);
      onNotify('error', msg);
    } finally {
      setAutoFetching(false);
    }
  };

  const handleSearchOnline = async () => {
    setSearching(true);
    setLocalError(null);
    try {
      const data = await callAdminSubtitlesApi({
        action: 'search_online',
        title: movie.title,
        year: movie.year || undefined,
        tmdbId: movie.tmdbId || '',
        includeEnglish: true,
        ...tvExtra,
      });
      setCandidates((data.candidates as OnlineCandidate[]) || []);
      if (data.providers) setProviders(data.providers as ProviderStatus);
      if (typeof data.imdbId === 'string') setResolvedImdb(data.imdbId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Eroare la căutarea online.';
      setLocalError(msg);
    } finally {
      setSearching(false);
    }
  };

  const handleInstallCandidate = async (item: OnlineCandidate, translateToRo = false) => {
    setInstallingId(`${item.id}-${translateToRo ? 'tr' : 'raw'}`);
    setLocalError(null);
    try {
      const data = await callAdminSubtitlesApi({
        action: 'install_online',
        slug: effectiveSlug,
        provider: item.provider,
        downloadRef: item.downloadRef,
        releaseName: item.releaseName,
        language: item.language,
        translateToRo,
        ...tvExtra,
      });
      const sub = (data.subtitle as SubtitlePublicInfo | null) ?? null;
      setOffsetInput('0');
      onSubtitleUpdated(effectiveSlug, sub);
      onNotify('success', typeof data.message === 'string' ? data.message : 'Subtitrare instalată.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Nu s-a putut instala subtitrarea.';
      setLocalError(msg);
      onNotify('error', msg);
    } finally {
      setInstallingId(null);
    }
  };

  const handleManualFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 4 * 1024 * 1024) {
      setLocalError('Fișierul depășește limita maximă de 4 MB.');
      return;
    }

    setUploading(true);
    setLocalError(null);
    try {
      const contentBase64 = await readFileAsBase64(file);
      const data = await callAdminSubtitlesApi({
        action: 'upload',
        slug: effectiveSlug,
        filename: file.name,
        language: manualLang,
        contentBase64,
      });
      const sub = (data.subtitle as SubtitlePublicInfo | null) ?? null;
      setOffsetInput('0');
      onSubtitleUpdated(effectiveSlug, sub);
      onNotify(
        'success',
        typeof data.message === 'string' ? data.message : 'Subtitrarea a fost încărcată.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Nu s-a putut încărca fișierul.';
      setLocalError(msg);
      onNotify('error', msg);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveOffset = async (explicitValue?: number) => {
    const val = explicitValue !== undefined ? explicitValue : Number(offsetInput.replace(',', '.'));
    if (!Number.isFinite(val)) {
      setLocalError('Introdu o valoare numerică validă în secunde (ex: -3.5 sau 2).');
      return;
    }
    const rounded = Math.max(-600, Math.min(600, Math.round(val * 10) / 10));
    setOffsetInput(String(rounded));
    setSavingOffset(true);
    setLocalError(null);
    try {
      const data = await callAdminSubtitlesApi({
        action: 'set_offset',
        slug: effectiveSlug,
        offsetSec: rounded,
      });
      const sub = (data.subtitle as SubtitlePublicInfo | null) ?? null;
      onSubtitleUpdated(effectiveSlug, sub);
      onNotify(
        'success',
        typeof data.message === 'string' ? data.message : 'Decalajul permanent a fost salvat.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Nu s-a putut salva decalajul.';
      setLocalError(msg);
      onNotify('error', msg);
    } finally {
      setSavingOffset(false);
    }
  };

  const handleDeleteSubtitle = async () => {
    setDeleting(true);
    setLocalError(null);
    try {
      await callAdminSubtitlesApi({
        action: 'delete',
        slug: effectiveSlug,
      });
      setOffsetInput('0');
      onSubtitleUpdated(effectiveSlug, null);
      onNotify('success', `Subtitrarea pentru „${displayTitle}” a fost ștearsă.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Nu s-a putut șterge subtitrarea.';
      setLocalError(msg);
      onNotify('error', msg);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="subtitle-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#111318] border border-white/[0.1] rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3
              id="subtitle-modal-title"
              className="font-display text-base font-semibold text-zinc-100 flex items-center gap-2 truncate"
            >
              <Subtitles className="w-4 h-4 text-rose-500 shrink-0" />
              Subtitrare — {displayTitle}
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Caută și atașează automat de pe net (OpenSubtitles / SubDL) sau încarcă manual .srt / .vtt.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Închide"
            className="p-1.5 text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {localError && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-200">
              {localError}
            </div>
          )}

          {/* Auto Online Search Section */}
          <div className="rounded-xl bg-[#171A21]/90 border border-white/[0.08] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-400" />
                Căutare automată online
              </h4>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                  OS Public: Activ
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full border ${
                    providers?.openSubtitlesApi
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                      : 'bg-white/[0.04] border-white/[0.08] text-zinc-500'
                  }`}
                >
                  OS API: {providers?.openSubtitlesApi ? 'Activ' : 'Fără cheie'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full border ${
                    providers?.subdlApi
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                      : 'bg-white/[0.04] border-white/[0.08] text-zinc-500'
                  }`}
                >
                  SubDL: {providers?.subdlApi ? 'Activ' : 'Fără cheie'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={autoFetching || searching || Boolean(installingId)}
                onClick={() => void handleAutoFetch()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#e50914] hover:bg-[#f40612] text-white text-xs font-bold cursor-pointer disabled:opacity-60 transition-colors"
              >
                {autoFetching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Auto-atașează subtitrare RO
              </button>

              <button
                type="button"
                disabled={searching || autoFetching || Boolean(installingId)}
                onClick={() => void handleSearchOnline()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#111318] hover:bg-white/[0.08] border border-white/[0.12] text-zinc-100 text-xs font-semibold cursor-pointer disabled:opacity-60 transition-colors"
              >
                {searching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5 text-amber-400" />
                )}
                Caută variante online
              </button>

              {resolvedImdb && (
                <span className="text-[11px] font-mono text-zinc-500 ml-auto">
                  IMDb: {resolvedImdb}
                </span>
              )}
            </div>

            {candidates !== null && (
              candidates.length === 0 ? (
                <p className="text-xs text-zinc-400 pt-1">
                  Nu au fost găsite subtitrări online pentru acest titlu. Poți încărca manual un fișier .srt/.vtt mai jos.
                </p>
              ) : (
                <div className="max-h-60 overflow-y-auto divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#111318]">
                  {candidates.map((item) => {
                    const isRawBusy = installingId === `${item.id}-raw`;
                    const isTrBusy = installingId === `${item.id}-tr`;
                    return (
                      <div
                        key={item.id}
                        className="px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                item.language === 'ro'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-sky-500/20 text-sky-300'
                              }`}
                            >
                              {item.language}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] text-zinc-400">
                              {item.providerLabel}
                            </span>
                            {item.hearingImpaired && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] text-amber-300">
                                HI
                              </span>
                            )}
                          </div>
                          <p className="text-zinc-200 font-mono text-[11px] truncate" title={item.releaseName}>
                            {item.releaseName}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.language === 'en' && (
                            <button
                              type="button"
                              disabled={Boolean(installingId)}
                              onClick={() => void handleInstallCandidate(item, true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {isTrBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Languages className="w-3 h-3" />
                              )}
                              Traduce RO
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={Boolean(installingId)}
                            onClick={() => void handleInstallCandidate(item, false)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {isRawBusy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Download className="w-3 h-3" />
                            )}
                            Instalează
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}
          </div>

          {/* Manual Upload */}
          <div className="space-y-3 border-t border-white/[0.08] pt-4">
            <div className="flex items-center justify-between gap-3">
              <h4 className="text-sm font-semibold text-zinc-200 flex items-center gap-2">
                <Upload className="w-4 h-4 text-rose-400" />
                {currentSubtitle ? 'Încarcă manual altă subtitrare (.srt / .vtt)' : 'Încarcă manual (.srt / .vtt)'}
              </h4>
              <select
                value={manualLang}
                onChange={(e) => setManualLang(e.target.value as 'ro' | 'en')}
                className="h-8 px-2.5 rounded-lg bg-[#171A21] border border-white/[0.1] text-xs text-zinc-200"
              >
                <option value="ro">Română (RO)</option>
                <option value="en">Engleză (EN)</option>
              </select>
            </div>

            <label
              className={`flex flex-col items-center justify-center gap-2 py-5 px-4 rounded-xl border border-dashed border-white/[0.15] bg-[#171A21]/60 hover:border-rose-500/50 transition-colors cursor-pointer ${
                uploading ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              {uploading ? (
                <Loader2 className="w-5 h-5 text-rose-400 animate-spin" />
              ) : (
                <Upload className="w-5 h-5 text-zinc-400" />
              )}
              <span className="text-xs font-medium text-zinc-200">
                {uploading ? 'Se încarcă și se convertește...' : 'Click pentru a alege un fișier .srt sau .vtt'}
              </span>
              <input
                type="file"
                accept=".srt,.vtt,text/vtt,application/x-subrip,text/plain"
                onChange={handleManualFileChange}
                className="sr-only"
              />
            </label>
          </div>

          {/* Current active subtitle & permanent offset */}
          {currentSubtitle && (
            <div className="rounded-xl bg-[#171A21] border border-emerald-500/25 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-sm font-semibold text-zinc-100">
                      Subtitrare activă: {currentSubtitle.label}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] text-zinc-400 uppercase">
                      {currentSubtitle.source === 'auto' ? 'Auto' : 'Manual'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-zinc-400 truncate" title={currentSubtitle.releaseName}>
                    {currentSubtitle.releaseName}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={currentSubtitle.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 bg-[#111318] hover:bg-white/[0.06] border border-white/[0.08] rounded-lg"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Vezi .vtt
                  </a>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteSubtitle}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {deleting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    Șterge
                  </button>
                </div>
              </div>

              <div className="border-t border-white/[0.08] pt-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-200 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    Sincronizare permanentă (opțional)
                  </span>
                  <span className="text-[11px] text-zinc-500">- mai devreme · + mai târziu</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {[-5, -1, -0.5, 0.5, 1, 5].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      disabled={savingOffset}
                      onClick={() => {
                        const base = Number(offsetInput.replace(',', '.')) || 0;
                        const next = Math.round((base + delta) * 10) / 10;
                        setOffsetInput(String(next));
                      }}
                      className="px-2 py-1 text-[11px] font-mono text-zinc-200 bg-[#111318] hover:bg-white/[0.08] border border-white/[0.08] rounded cursor-pointer disabled:opacity-50"
                    >
                      {delta > 0 ? `+${delta}s` : `${delta}s`}
                    </button>
                  ))}

                  <input
                    type="number"
                    step="0.5"
                    value={offsetInput}
                    onChange={(e) => setOffsetInput(e.target.value)}
                    aria-label="Decalaj în secunde"
                    className="w-20 h-7 px-2 bg-[#111318] border border-white/[0.12] rounded text-xs font-mono text-zinc-100 text-center"
                  />

                  <button
                    type="button"
                    disabled={savingOffset}
                    onClick={() => void handleSaveOffset()}
                    className="inline-flex items-center gap-1 h-7 px-3 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded cursor-pointer disabled:opacity-50"
                  >
                    {savingOffset ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Save className="w-3 h-3" />
                    )}
                    Salvează
                  </button>

                  {currentSubtitle.offsetSec !== 0 && (
                    <button
                      type="button"
                      disabled={savingOffset}
                      onClick={() => void handleSaveOffset(0)}
                      className="h-7 px-2.5 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      Resetează 0s
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
