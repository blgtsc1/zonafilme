'use client';

import React, { useCallback, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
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
import type { RemoteSubtitleCandidate, SubtitlePublicInfo } from '@/lib/subtitleTypes';

interface SubtitleManagerModalProps {
  movie: Movie | null;
  currentSubtitle: SubtitlePublicInfo | null;
  onClose: () => void;
  onSubtitleUpdated: (slug: string, subtitle: SubtitlePublicInfo | null) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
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
}: SubtitleManagerModalProps) {
  const [searchTitle, setSearchTitle] = useState(movie?.title || '');
  const [searchYear, setSearchYear] = useState(movie?.year ? String(movie.year) : '');
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [matchedInfo, setMatchedInfo] = useState<{ imdbId: string | null; matchedTitle: string | null }>({
    imdbId: null,
    matchedTitle: null,
  });
  const [candidates, setCandidates] = useState<RemoteSubtitleCandidate[]>([]);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [savingOffset, setSavingOffset] = useState(false);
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

  const handleSearch = async (titleOverride?: string, yearOverride?: string) => {
    const qTitle = (titleOverride ?? searchTitle).trim();
    const qYear = Number((yearOverride ?? searchYear).trim()) || undefined;
    if (!qTitle) return;

    setSearching(true);
    setLocalError(null);
    try {
      const data = await callAdminSubtitlesApi({
        action: 'search',
        title: qTitle,
        year: qYear,
        tmdbId: movie?.tmdbId || '',
      });
      setCandidates(
        Array.isArray(data.candidates) ? (data.candidates as RemoteSubtitleCandidate[]) : []
      );
      setMatchedInfo({
        imdbId: typeof data.imdbId === 'string' ? data.imdbId : null,
        matchedTitle: typeof data.matchedTitle === 'string' ? data.matchedTitle : null,
      });
      setHasSearched(true);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Căutarea subtitrărilor a eșuat.');
    } finally {
      setSearching(false);
    }
  };

  if (!movie) return null;

  const handleApplyCandidate = async (candidate: RemoteSubtitleCandidate) => {
    setApplyingId(candidate.id);
    setLocalError(null);
    try {
      const data = await callAdminSubtitlesApi({
        action: 'select_candidate',
        slug: movie.slug,
        url: candidate.url,
        language: candidate.lang,
        releaseName: candidate.releaseName,
        imdbId: matchedInfo.imdbId || undefined,
      });
      const sub = (data.subtitle as SubtitlePublicInfo | null) ?? null;
      onSubtitleUpdated(movie.slug, sub);
      onNotify(
        'success',
        typeof data.message === 'string' ? data.message : 'Subtitrarea a fost salvată.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Nu s-a putut descărca subtitrarea.';
      setLocalError(msg);
      onNotify('error', msg);
    } finally {
      setApplyingId(null);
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
        slug: movie.slug,
        filename: file.name,
        language: manualLang,
        contentBase64,
      });
      const sub = (data.subtitle as SubtitlePublicInfo | null) ?? null;
      onSubtitleUpdated(movie.slug, sub);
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
        slug: movie.slug,
        offsetSec: rounded,
      });
      const sub = (data.subtitle as SubtitlePublicInfo | null) ?? null;
      onSubtitleUpdated(movie.slug, sub);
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
        slug: movie.slug,
      });
      onSubtitleUpdated(movie.slug, null);
      onNotify('success', `Subtitrarea pentru „${movie.title}” a fost ștearsă.`);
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
              Subtitrare — {movie.title}
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Caută automat subtitrare online sau încarcă manual un fișier .srt / .vtt.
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
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Active Subtitle Card */}
          <div className="rounded-xl bg-[#171A21] border border-white/[0.08] p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {currentSubtitle ? (
                <>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-medium">
                        <CheckCircle2 className="w-3 h-3" />
                        {currentSubtitle.label} (
                        {currentSubtitle.source === 'manual' ? 'Manual' : 'Auto'})
                      </span>
                      {currentSubtitle.offsetSec !== 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono text-[11px]">
                          <Clock className="w-3 h-3" />
                          Decalaj:{' '}
                          {currentSubtitle.offsetSec > 0
                            ? `+${currentSubtitle.offsetSec}s`
                            : `${currentSubtitle.offsetSec}s`}
                        </span>
                      )}
                    </div>
                    <p
                      className="text-xs font-mono text-zinc-300 truncate"
                      title={currentSubtitle.releaseName}
                    >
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
                </>
              ) : (
                <p className="text-xs text-zinc-400">
                  Acest film nu are încă o subtitrare salvată. Caută automat mai jos sau încarcă un
                  fișier <code className="text-zinc-200">.srt</code> /{' '}
                  <code className="text-zinc-200">.vtt</code>.
                </p>
              )}
            </div>

            {currentSubtitle && (
              <div className="border-t border-white/[0.08] pt-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-200 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    Sincronizare permanentă (pentru toți vizitatorii)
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
            )}
          </div>

          {localError && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-200">
              {localError}
            </div>
          )}

          {/* Section 1: Automatic Search */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-zinc-200 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-rose-400" />
                1. Căutare automată (OpenSubtitles)
              </h4>
              {matchedInfo.imdbId && (
                <span className="text-[11px] font-mono text-zinc-500">
                  IMDb: {matchedInfo.imdbId}
                </span>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSearch();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                value={searchTitle}
                onChange={(e) => setSearchTitle(e.target.value)}
                placeholder="Titlu film (ex: Inception)"
                className="flex-1 h-9 px-3 bg-[#171A21] border border-white/[0.08] rounded-lg text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60"
              />
              <input
                type="number"
                value={searchYear}
                onChange={(e) => setSearchYear(e.target.value)}
                placeholder="An"
                className="sm:w-24 h-9 px-3 bg-[#171A21] border border-white/[0.08] rounded-lg text-xs font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60"
              />
              <button
                type="submit"
                disabled={searching || !searchTitle.trim()}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg cursor-pointer disabled:opacity-50 shrink-0"
              >
                {searching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
                Caută subtitrări
              </button>
            </form>

            {hasSearched && candidates.length === 0 && (
              <div className="rounded-lg bg-[#171A21] border border-white/[0.06] px-4 py-4 text-xs text-zinc-400">
                Nu s-au găsit subtitrări automate pentru „{searchTitle}”. Încearcă titlul original
                în engleză sau încarcă manual un fișier <code className="text-zinc-200">.srt</code>{' '}
                mai jos.
              </div>
            )}

            {candidates.length > 0 && (
              <div className="max-h-56 overflow-y-auto divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#0E1015]">
                {candidates.map((cand) => {
                  const isBusy = applyingId === cand.id;
                  return (
                    <div
                      key={cand.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-white/[0.02]"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                              cand.lang === 'ro'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-sky-500/15 text-sky-300'
                            }`}
                          >
                            {cand.langLabel}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-500 uppercase">
                            {cand.format}
                          </span>
                          {cand.fps && (
                            <span className="text-[10px] font-mono text-zinc-500">
                              · {cand.fps}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-200 truncate" title={cand.releaseName}>
                          {cand.releaseName}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(applyingId)}
                        onClick={() => void handleApplyCandidate(cand)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        Aplică
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 2: Manual Upload */}
          <div className="border-t border-white/[0.08] pt-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h4 className="text-sm font-semibold text-zinc-200 flex items-center gap-2">
                <Upload className="w-4 h-4 text-sky-400" />
                2. Încărcare manuală (.srt / .vtt)
              </h4>

              <div className="inline-flex p-0.5 bg-[#171A21] border border-white/[0.08] rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setManualLang('ro')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    manualLang === 'ro'
                      ? 'bg-emerald-500/20 text-emerald-300 font-medium'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Română
                </button>
                <button
                  type="button"
                  onClick={() => setManualLang('en')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    manualLang === 'en'
                      ? 'bg-sky-500/20 text-sky-300 font-medium'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Engleză
                </button>
              </div>
            </div>

            <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.15] hover:border-rose-500/50 bg-[#171A21]/70 hover:bg-[#171A21] px-4 py-6 text-center transition-colors cursor-pointer">
              {uploading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin text-rose-400" />
                  <span className="text-xs text-zinc-300">Se convertește și se salvează...</span>
                </>
              ) : (
                <>
                  <Upload className="w-5 h-5 text-zinc-400" />
                  <span className="text-xs font-medium text-zinc-200">
                    Click pentru a alege un fișier .srt sau .vtt din calculator
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    Conversie automată UTF-8 / Windows-1250 cu diacritice românești (max 4 MB)
                  </span>
                </>
              )}
              <input
                type="file"
                accept=".srt,.vtt,text/vtt,application/x-subrip,text/plain"
                disabled={uploading}
                onChange={handleManualFileChange}
                className="sr-only"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
