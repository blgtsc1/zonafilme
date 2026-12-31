'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertCircle,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getTmdbImageProps } from '@/lib/mediaUrl';

export interface ExternalSubtitleTrack {
  url: string;
  label: string;
  language?: string;
  offsetSec?: number;
}

interface HlsVideoPlayerProps {
  src: string;
  poster?: string;
  backdrop?: string;
  title: string;
  sourceType: 'hls' | 'video';
  externalSubtitle?: ExternalSubtitleTrack | null;
  initialTimeSec?: number;
  initialTimeReady?: boolean;
  onProgressUpdate?: (currentTime: number, duration: number) => void;
  onPlaybackStart?: () => void;
  onPlaybackStateChange?: (playing: boolean) => void;
  onDurationDetected?: (durationSeconds: number) => void;
  onReloadRequest?: () => void;
}

interface WebkitFullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitFullscreenElement extends HTMLDivElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface WebkitFullscreenVideo extends HTMLVideoElement {
  webkitSupportsFullscreen?: boolean;
  webkitDisplayingFullscreen?: boolean;
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
}

interface VttCue {
  start: number;
  end: number;
  text: string;
}

function parseVttTimestamp(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return Number(clean) || 0;
}

function parseVttCues(vttText: string): VttCue[] {
  const lines = vttText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const cues: VttCue[] = [];
  const tsRegex = /^(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})/;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    const m = tsRegex.exec(line);
    if (m) {
      const start = parseVttTimestamp(m[1]);
      const end = parseVttTimestamp(m[2]);
      const textLines: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== '') {
        const cleaned = lines[i].replace(/<[^>]+>/g, '').trim();
        if (cleaned) textLines.push(cleaned);
        i += 1;
      }
      if (textLines.length > 0 && Number.isFinite(start) && Number.isFinite(end) && end >= start) {
        cues.push({ start, end, text: textLines.join('\n') });
      }
      continue;
    }
    i += 1;
  }
  cues.sort((a, b) => a.start - b.start);
  return cues;
}

function formatVttTimestamp(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const totalMs = Math.round(clamped * 1000);
  const hrs = Math.floor(totalMs / 3_600_000);
  const mins = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function buildShiftedVttText(cues: VttCue[], shiftSec: number): string {
  const lines = ['WEBVTT', ''];
  for (const cue of cues) {
    const start = Math.max(0, cue.start + shiftSec);
    const end = Math.max(start + 0.05, cue.end + shiftSec);
    lines.push(`${formatVttTimestamp(start)} --> ${formatVttTimestamp(end)}`);
    lines.push(cue.text);
    lines.push('');
  }
  return lines.join('\n');
}

function findActiveCueText(cues: VttCue[], time: number): string {
  if (cues.length === 0) return '';
  let lo = 0;
  let hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid].start <= time) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const matches: string[] = [];
  for (let i = lo - 1; i >= 0; i--) {
    const cue = cues[i];
    if (time <= cue.end) {
      matches.push(cue.text);
    } else if (time - cue.start > 30) {
      break;
    }
  }
  if (matches.length <= 1) return matches[0] || '';
  return matches.reverse().join('\n');
}

interface QualityLevel {
  index: number;
  label: string;
  height: number;
}

interface SubtitleOption {
  index: number;
  label: string;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function isTokenizedProxyUrl(rawUrl: string): boolean {
  return rawUrl.startsWith('/api/hls-proxy?');
}

function shouldStartWithProxy(rawUrl: string, sourceType: 'hls' | 'video'): boolean {
  if (sourceType !== 'hls' || !rawUrl) return false;
  // Already a same-origin encrypted stream token URL — never double-wrap
  if (isTokenizedProxyUrl(rawUrl)) return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    // Hosts known to send locked CORS (Access-Control-Allow-Origin: https://sitefilme.com)
    // require our same-origin proxy & Nginx HLS cache.
    if (/^stf\d+\.vip$/.test(host) || host === 'filmm.link' || host.endsWith('.filmm.link')) {
      return true;
    }
    // Other HLS hosts (e.g. SprintCDN edge.*) often allow open CORS (*) from home IPs
    // while blocking datacenter/VPS proxy IPs with HTTP 403 — play directly first!
    return false;
  } catch {
    return true;
  }
}

export function HlsVideoPlayer({
  src,
  poster,
  backdrop,
  title,
  sourceType,
  externalSubtitle,
  initialTimeSec = 0,
  initialTimeReady = true,
  onProgressUpdate,
  onPlaybackStart,
  onPlaybackStateChange,
  onDurationDetected,
  onReloadRequest,
}: HlsVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const nativeTrackRef = useRef<HTMLTrackElement | null>(null);
  const isNativeIosFsRef = useRef(false);
  const hlsRef = useRef<Hls | null>(null);
  const hideControlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onPlaybackStartRef = useRef(onPlaybackStart);
  const onPlaybackStateChangeRef = useRef(onPlaybackStateChange);
  const onDurationDetectedRef = useRef(onDurationDetected);
  const onProgressUpdateRef = useRef(onProgressUpdate);
  const initialTimeSecRef = useRef(initialTimeSec);
  const hasReportedPlayRef = useRef(false);
  const hasAppliedInitialSeekRef = useRef(false);
  const lastProgressSavedAtRef = useRef(0);
  const [resumeBannerSec, setResumeBannerSec] = useState<number>(0);
  const wantPlayRef = useRef(false);
  const isResettingRef = useRef(false);
  const controlsVisibleRef = useRef(true);
  const lastTimeUpdateRef = useRef(0);
  const lastBufferedUpdateRef = useRef(0);
  const lastMoveTsRef = useRef(0);
  const lastCueTextRef = useRef('');

  useEffect(() => {
    onPlaybackStartRef.current = onPlaybackStart;
  }, [onPlaybackStart]);

  useEffect(() => {
    onPlaybackStateChangeRef.current = onPlaybackStateChange;
  }, [onPlaybackStateChange]);

  useEffect(() => {
    onDurationDetectedRef.current = onDurationDetected;
  }, [onDurationDetected]);

  useEffect(() => {
    onProgressUpdateRef.current = onProgressUpdate;
  }, [onProgressUpdate]);

  useEffect(() => {
    initialTimeSecRef.current = initialTimeSec;
  }, [initialTimeSec]);

  useEffect(() => {
    hasReportedPlayRef.current = false;
    hasAppliedInitialSeekRef.current = false;
    lastProgressSavedAtRef.current = 0;
  }, [src]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [slowBuffering, setSlowBuffering] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const isAnyFullscreen = isFullscreen || pseudoFullscreen;
  const [showControls, setShowControls] = useState(true);

  const [qualities, setQualities] = useState<QualityLevel[]>([]);
  const [activeQuality, setActiveQuality] = useState<number>(-1); // -1 = Auto
  const [subtitles, setSubtitles] = useState<SubtitleOption[]>([]);
  const [activeSubtitle, setActiveSubtitle] = useState<number>(-1); // -1 = Off
  const [loadedSubUrl, setLoadedSubUrl] = useState<string>('');
  const [externalCues, setExternalCues] = useState<VttCue[]>([]);
  const [externalSubtitleEnabled, setExternalSubtitleEnabled] = useState<boolean>(true);
  const [subtitleOffsetState, setSubtitleOffsetState] = useState<{ url: string; sec: number }>({
    url: '',
    sec: 0,
  });
  const [nativeHlsStartState, setNativeHlsStartState] = useState<{ src: string; sec: number }>({
    src: '',
    sec: 0,
  });
  const [subtitleOsdText, setSubtitleOsdText] = useState<string>('');
  const [activeCueText, setActiveCueText] = useState<string>('');
  const [subtitleSize, setSubtitleSize] = useState<'sm' | 'md' | 'lg' | 'xl'>(() => {
    if (typeof window === 'undefined') return 'md';
    try {
      const saved = window.localStorage.getItem('zf_sub_size_v1');
      if (saved === 'sm' || saved === 'md' || saved === 'lg' || saved === 'xl') return saved;
    } catch {
      // ignore
    }
    return 'md';
  });
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [openMenu, setOpenMenu] = useState<'none' | 'settings' | 'subtitles'>('none');
  const osdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const externalSubUrl = externalSubtitle?.url || '';
  const defaultOffsetSec = Number.isFinite(externalSubtitle?.offsetSec)
    ? Number(externalSubtitle?.offsetSec)
    : 0;
  const subtitleOffsetSec =
    subtitleOffsetState.url === externalSubUrl ? subtitleOffsetState.sec : defaultOffsetSec;
  const externalSubPreferredRef = useRef(Boolean(externalSubUrl && externalSubtitleEnabled));

  useEffect(() => {
    externalSubPreferredRef.current = Boolean(externalSubUrl && externalSubtitleEnabled);
  }, [externalSubUrl, externalSubtitleEnabled]);

  const showSubtitleOsd = useCallback((text: string) => {
    setSubtitleOsdText(text);
    if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
    osdTimerRef.current = setTimeout(() => {
      setSubtitleOsdText('');
    }, 1800);
  }, []);

  const adjustSubtitleOffset = useCallback(
    (delta: number, reset = false) => {
      setSubtitleOffsetState((prev) => {
        const currentSec = prev.url === externalSubUrl ? prev.sec : defaultOffsetSec;
        const next = reset
          ? currentSec === defaultOffsetSec
            ? 0
            : defaultOffsetSec
          : Math.max(-600, Math.min(600, Math.round((currentSec + delta) * 10) / 10));
        showSubtitleOsd(
          next === 0
            ? 'Sincronizare subtitrare: 0.0s'
            : `Sincronizare subtitrare: ${next > 0 ? `+${next.toFixed(1)}s` : `${next.toFixed(1)}s`}`
        );
        return { url: externalSubUrl, sec: next };
      });
    },
    [defaultOffsetSec, externalSubUrl, showSubtitleOsd]
  );

  const handleSubtitleSizeChange = useCallback((nextSize: 'sm' | 'md' | 'lg' | 'xl') => {
    setSubtitleSize(nextSize);
    try {
      window.localStorage.setItem('zf_sub_size_v1', nextSize);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!externalSubUrl) return;
    let active = true;
    fetch(externalSubUrl, { cache: 'no-store' })
      .then((res) => (res.ok ? res.text() : ''))
      .then((text) => {
        if (!active) return;
        setExternalCues(text ? parseVttCues(text) : []);
        setLoadedSubUrl(externalSubUrl);
      })
      .catch(() => {
        if (!active) return;
        setExternalCues([]);
        setLoadedSubUrl(externalSubUrl);
      });
    return () => {
      active = false;
    };
  }, [externalSubUrl]);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (errorMessage) {
      onPlaybackStateChangeRef.current?.(false);
    }
  }, [errorMessage]);

  useEffect(() => {
    if (!hasStarted || !isBuffering || errorMessage) {
      return;
    }
    const resetTimer = window.setTimeout(() => {
      setSlowBuffering(false);
    }, 0);
    const timer = window.setTimeout(() => {
      setSlowBuffering(true);
    }, 8000);
    return () => {
      window.clearTimeout(resetTimer);
      window.clearTimeout(timer);
    };
  }, [hasStarted, isBuffering, errorMessage]);
  const showSlowBuffering = slowBuffering && hasStarted && isBuffering && !errorMessage;
  const [errorHint, setErrorHint] = useState<string | null>(null);
  // Locked-CORS hosts (stf*.vip, filmm.link) start via /api/hls-proxy; open-CORS CDN
  // hosts (edge.rrfzaqyu.com etc.) play directly first to avoid datacenter HTTP 403.
  const sourceKey = `${src}|${sourceType}`;
  const [proxyOverride, setProxyOverride] = useState<{ key: string; value: boolean } | null>(null);
  const useProxy =
    proxyOverride?.key === sourceKey ? proxyOverride.value : shouldStartWithProxy(src, sourceType);
  const setUseProxy = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setProxyOverride((prev) => {
        const cur = prev?.key === sourceKey ? prev.value : shouldStartWithProxy(src, sourceType);
        const val = typeof next === 'function' ? next(cur) : next;
        return { key: sourceKey, value: val };
      });
    },
    [sourceKey, src, sourceType]
  );
  const triedProxyRef = useRef(false);
  const triedDirectRef = useRef(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    triedProxyRef.current = false;
    triedDirectRef.current = false;
  }, [src, sourceType]);

  const tokenizedSource = isTokenizedProxyUrl(src);
  const effectiveSrc = tokenizedSource
    ? src
    : useProxy
      ? `/api/hls-proxy?url=${encodeURIComponent(src)}`
      : src;
  const effectiveSrcRef = useRef(effectiveSrc);
  const sourceTypeRef = useRef(sourceType);
  useEffect(() => {
    effectiveSrcRef.current = effectiveSrc;
    sourceTypeRef.current = sourceType;
  }, [effectiveSrc, sourceType]);
  const nativeHlsStartSec =
    nativeHlsStartState.src === effectiveSrc ? nativeHlsStartState.sec : 0;
  const totalCueShiftSec = nativeHlsStartSec + subtitleOffsetSec;

  // Wait briefly for client localStorage resume position before loading segment 0 so we don't
  // waste megabytes fetching 00:00 when the viewer is resuming at e.g. 02:04.
  const startPosForSource =
    initialTimeReady && initialTimeSec >= 15 ? Math.floor(initialTimeSec) : -1;

  // HLS goes through /api/hls-proxy (CORS). Direct files try the URL first, then the proxy.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src || !initialTimeReady) return;

    if (useProxy) {
      triedProxyRef.current = true;
    } else {
      triedDirectRef.current = true;
    }

    let destroyed = false;
    let hls: Hls | null = null;
    let lastMediaRecoveryAt = 0;
    let lastAudioSwapAt = 0;
    let lastGapNudgeAt = 0;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const diagnoseProxyFailure = async () => {
      try {
        const probeUrl = tokenizedSource ? src : `/api/hls-proxy?url=${encodeURIComponent(src)}`;
        const res = await fetch(probeUrl, {
          cache: 'no-store',
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as {
            error?: string;
            restrictedOrigin?: string | null;
            isCloudflare?: boolean;
          } | null;
          if (!destroyed && data?.error) {
            setErrorMessage(data.error);
            if (res.status === 403) {
              setErrorHint(
                'Sesiunea de redare a expirat sau a fost blocată. Apasă „Reîncearcă” sau reîncarcă pagina pentru un link nou.'
              );
            } else if (data.restrictedOrigin || data.isCloudflare) {
              setErrorHint(
                'Acest link nu poate fi redat pe alt site deoarece este protejat anti-hotlink. Folosește un link .m3u8 propriu/public, un fișier .mp4 sau un link de tip embed (iframe) al serverului.'
              );
            } else {
              setErrorHint(
                'Verifică în Panoul Admin dacă linkul de vizionare este încă activ sau încearcă o altă sursă.'
              );
            }
            return;
          }
        }
      } catch {
        // fallback message below
      }

      if (!destroyed) {
        setErrorMessage(
          'Nu s-a putut încărca fluxul video nici direct, nici prin proxy-ul serverului.'
        );
        setErrorHint(
          'Linkul poate fi expirat, protejat anti-hotlink de domeniul original sau inaccesibil.'
        );
      }
    };

    const handleNativeError = () => {
      if (destroyed || isResettingRef.current) return;
      if (!tokenizedSource && !useProxy && !triedProxyRef.current) {
        setUseProxy(true);
        return;
      }
      if (!tokenizedSource && useProxy && !triedDirectRef.current) {
        setUseProxy(false);
        return;
      }
      setIsBuffering(false);
      diagnoseProxyFailure();
    };

    if (sourceType === 'hls') {
      if (Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          // Stream chunks via FetchLoader as bytes arrive for sub-second first-frame startup,
          // while keeping comfortable forward buffer & resilient gap nudging.
          progressive: true,
          testBandwidth: false,
          startFragPrefetch: true,
          autoStartLoad: true,
          startPosition: startPosForSource,
          startLevel: -1,
          capLevelToPlayerSize: true,
          capLevelOnFPSDrop: true,
          abrEwmaDefaultEstimate: 2_500_000,
          abrBandWidthFactor: 0.95,
          abrBandWidthUpFactor: 0.7,
          maxBufferLength: 20,
          maxMaxBufferLength: 40,
          maxBufferSize: 60 * 1000 * 1000,
          backBufferLength: 20,
          maxBufferHole: 0.5,
          maxFragLookUpTolerance: 0.25,
          maxStarvationDelay: 2,
          maxLoadingDelay: 3,
          highBufferWatchdogPeriod: 2,
          nudgeOffset: 0.1,
          nudgeMaxRetry: 8,
          manifestLoadingTimeOut: 15_000,
          manifestLoadingMaxRetry: useProxy ? 1 : 2,
          fragLoadPolicy: {
            default: {
              maxTimeToFirstByteMs: 12_000,
              maxLoadTimeMs: 90_000,
              timeoutRetry: {
                maxNumRetry: 4,
                retryDelayMs: 300,
                maxRetryDelayMs: 3_000,
              },
              errorRetry: {
                maxNumRetry: 6,
                retryDelayMs: 400,
                maxRetryDelayMs: 4_000,
              },
            },
          },
          levelLoadingTimeOut: 15_000,
          levelLoadingMaxRetry: 2,
        });
        hlsRef.current = hls;

        hls.loadSource(effectiveSrc);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
          if (destroyed) return;
          setErrorMessage(null);
          setErrorHint(null);
          if (!wantPlayRef.current || video.readyState >= 3) {
            setIsBuffering(false);
          }

          const seenHeights = new Set<number>();
          const parsedLevels: QualityLevel[] = [];
          data.levels.forEach((lvl, idx) => {
            const h = lvl.height || 0;
            if (h > 0 && !seenHeights.has(h)) {
              seenHeights.add(h);
              parsedLevels.push({ index: idx, height: h, label: `${h}p` });
            }
          });
          parsedLevels.sort((a, b) => b.height - a.height);
          setQualities(parsedLevels);
          setActiveQuality(-1);

          if (wantPlayRef.current && video.paused) {
            video.play().catch(() => {});
          }
        });

        hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_event, data) => {
          if (destroyed) return;
          const tracks: SubtitleOption[] = data.subtitleTracks.map((track, idx) => ({
            index: idx,
            label: track.name || track.lang || `Subtitrare ${idx + 1}`,
          }));
          setSubtitles(tracks);

          // Prevent embedded HLS subtitles (e.g. default English track) from overlapping
          // with our external Romanian subtitle overlay. If no external subtitle is set,
          // automatically select a Romanian embedded track if available; otherwise keep off.
          if (externalSubPreferredRef.current) {
            if (hls) hls.subtitleTrack = -1;
            setActiveSubtitle(-1);
            for (let i = 0; i < video.textTracks.length; i += 1) {
              video.textTracks[i].mode = 'disabled';
            }
          } else {
            const roIdx = data.subtitleTracks.findIndex((track) => {
              const lang = (track.lang || '').toLowerCase();
              const name = (track.name || '').toLowerCase();
              return (
                lang === 'ro' ||
                lang === 'rum' ||
                lang === 'ron' ||
                name.includes('român') ||
                name.includes('roman')
              );
            });
            if (hls) hls.subtitleTrack = roIdx;
            setActiveSubtitle(roIdx);
            if (roIdx === -1) {
              for (let i = 0; i < video.textTracks.length; i += 1) {
                video.textTracks[i].mode = 'disabled';
              }
            }
          }
        });

        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (destroyed) return;
          if (!data.fatal) {
            if (data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR && video.buffered.length > 0) {
              const now = Date.now();
              if (now - lastGapNudgeAt > 2000) {
                const cur = video.currentTime || 0;
                for (let i = 0; i < video.buffered.length; i++) {
                  const start = video.buffered.start(i);
                  if (start > cur + 0.05 && start - cur <= 1.2) {
                    lastGapNudgeAt = now;
                    try {
                      video.currentTime = start + 0.02;
                    } catch {
                      // ignore seek error
                    }
                    break;
                  }
                }
              }
            }
            return;
          }
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            if (!tokenizedSource && !useProxy && !triedProxyRef.current) {
              // Direct failed (e.g. locked CORS) — silently switch to server-side proxy
              hls?.destroy();
              hlsRef.current = null;
              setUseProxy(true);
              return;
            }
            if (!tokenizedSource && useProxy && !triedDirectRef.current) {
              // Proxy failed (e.g. CDN HTTP 403 blocking VPS IP) — silently fall back to direct
              hls?.destroy();
              hlsRef.current = null;
              setUseProxy(false);
              return;
            }
            setIsBuffering(false);
            hls?.destroy();
            hlsRef.current = null;
            diagnoseProxyFailure();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            const now = Date.now();
            if (now - lastMediaRecoveryAt > 3000) {
              lastMediaRecoveryAt = now;
              hls?.recoverMediaError();
            } else if (now - lastAudioSwapAt > 5000) {
              lastAudioSwapAt = now;
              hls?.swapAudioCodec();
              hls?.recoverMediaError();
            } else {
              setIsBuffering(false);
              setErrorMessage('A apărut o eroare la decodarea fluxului video.');
              setErrorHint('Încearcă să reîncarci playerul sau verifică sursa filmului.');
              hls?.destroy();
              hlsRef.current = null;
            }
          } else {
            setIsBuffering(false);
            setErrorMessage('A apărut o eroare la decodarea fluxului video.');
            setErrorHint('Încearcă să reîncarci playerul sau verifică sursa filmului.');
            hls?.destroy();
          }
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        // Native HLS (Safari / iOS)
        video.src = effectiveSrc;
        video.addEventListener('error', handleNativeError);
      } else {
        queueMicrotask(() => {
          if (!destroyed) {
            setIsBuffering(false);
            setErrorMessage('Browserul tău nu suportă redarea fluxurilor HLS (.m3u8).');
            setErrorHint(null);
          }
        });
      }
    } else {
      // Direct MP4 / WebM / OGG
      video.src = effectiveSrc;
      video.addEventListener('error', handleNativeError);
    }

    return () => {
      destroyed = true;
      isResettingRef.current = true;
      video.removeEventListener('error', handleNativeError);
      if (hls) {
        hls.destroy();
        hlsRef.current = null;
      }
      video.removeAttribute('src');
      video.load();
      isResettingRef.current = false;
    };
  }, [src, effectiveSrc, sourceType, tokenizedSource, useProxy, setUseProxy, reloadNonce, initialTimeReady, startPosForSource]);

  useEffect(() => {
    controlsVisibleRef.current = showControls || !isPlaying;
  }, [showControls, isPlaying]);

  // Video element events
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const syncTimelineFromVideo = () => {
      const nextTime = video.currentTime || 0;
      lastTimeUpdateRef.current = nextTime;
      setCurrentTime(nextTime);
      if (video.buffered.length > 0) {
        const nextBuffered = video.buffered.end(video.buffered.length - 1);
        lastBufferedUpdateRef.current = nextBuffered;
        setBufferedEnd(nextBuffered);
      }
    };

    const onPlay = () => {
      setIsPlaying(true);
      setHasStarted(true);
      onPlaybackStateChangeRef.current?.(true);
    };
    const flushProgressNow = () => {
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      const cur = video.currentTime || 0;
      if (dur >= 60 && cur >= 15) {
        onProgressUpdateRef.current?.(cur, dur);
      }
    };
    const onPause = () => {
      if (!isResettingRef.current) {
        wantPlayRef.current = false;
        onPlaybackStateChangeRef.current?.(false);
        flushProgressNow();
      }
      setIsPlaying(false);
      syncTimelineFromVideo();
    };
    const onEnded = () => {
      wantPlayRef.current = false;
      setIsPlaying(false);
      setIsBuffering(false);
      onPlaybackStateChangeRef.current?.(false);
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      if (dur >= 60) onProgressUpdateRef.current?.(dur, dur);
      syncTimelineFromVideo();
    };
    const onWaiting = () => setIsBuffering(true);
    const onPlaying = () => {
      setIsBuffering(false);
      setErrorMessage(null);
      onPlaybackStateChangeRef.current?.(true);
      if (!hasReportedPlayRef.current) {
        hasReportedPlayRef.current = true;
        onPlaybackStartRef.current?.();
      }
    };
    const onCanPlay = () => {
      setIsBuffering(false);
      if (wantPlayRef.current && video.paused) {
        video.play().catch(() => {});
      }
    };
    const onTimeUpdate = () => {
      const next = video.currentTime || 0;
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      const nowMs = Date.now();
      if (dur >= 60 && next >= 15 && nowMs - lastProgressSavedAtRef.current >= 5000) {
        lastProgressSavedAtRef.current = nowMs;
        onProgressUpdateRef.current?.(next, dur);
      }
      if (!controlsVisibleRef.current) return;
      if (Math.abs(next - lastTimeUpdateRef.current) >= 0.5) {
        lastTimeUpdateRef.current = next;
        setCurrentTime(next);
      }
    };
    const onLoadedMetadata = () => {
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      setDuration(dur);
      if (dur > 0) onDurationDetectedRef.current?.(dur);
      // Native Safari HLS (iPhone/iPad) preserves non-zero MPEG-TS initial PTS (e.g. 1.46s)
      if (!hlsRef.current && sourceTypeRef.current === 'hls' && video.seekable.length > 0) {
        const s0 = video.seekable.start(0);
        if (Number.isFinite(s0) && s0 > 0.05 && s0 < 30) {
          setNativeHlsStartState({ src: effectiveSrcRef.current, sec: s0 });
        }
      }
      const initialSeek = initialTimeSecRef.current;
      if (
        !hasAppliedInitialSeekRef.current &&
        initialSeek >= 15 &&
        dur > 60 &&
        initialSeek < dur * 0.95
      ) {
        hasAppliedInitialSeekRef.current = true;
        try {
          if (Math.abs((video.currentTime || 0) - initialSeek) > 2) {
            video.currentTime = initialSeek;
          }
          lastTimeUpdateRef.current = initialSeek;
          setCurrentTime(initialSeek);
          setResumeBannerSec(initialSeek);
        } catch {
          // ignore seek error before buffer ready
        }
      }
      if (!wantPlayRef.current || video.readyState >= 3) {
        setIsBuffering(false);
      }
      if (wantPlayRef.current && video.paused) {
        video.play().catch(() => {});
      }
    };
    const onDurationChange = () => {
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      setDuration(dur);
      if (dur > 0) onDurationDetectedRef.current?.(dur);
    };
    const onProgress = () => {
      if (!controlsVisibleRef.current || video.buffered.length === 0) return;
      const next = video.buffered.end(video.buffered.length - 1);
      if (Math.abs(next - lastBufferedUpdateRef.current) >= 1 || next >= (video.duration || 0)) {
        lastBufferedUpdateRef.current = next;
        setBufferedEnd(next);
      }
    };
    const onVolumeChange = () => {
      setVolume(video.volume);
      setIsMuted(video.muted || video.volume === 0);
    };

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('ended', onEnded);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('durationchange', onDurationChange);
    video.addEventListener('progress', onProgress);
    video.addEventListener('volumechange', onVolumeChange);

    window.addEventListener('pagehide', flushProgressNow);

    return () => {
      window.removeEventListener('pagehide', flushProgressNow);
      flushProgressNow();
      onPlaybackStateChangeRef.current?.(false);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('durationchange', onDurationChange);
      video.removeEventListener('progress', onProgress);
      video.removeEventListener('volumechange', onVolumeChange);
    };
  }, []);

  // Fullscreen listeners (standard, webkit, and iOS native <video> fullscreen + subtitle handoff)
  useEffect(() => {
    const doc = document as WebkitFullscreenDocument;
    const video = videoRef.current as WebkitFullscreenVideo | null;

    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    const onIosBeginFs = () => {
      isNativeIosFsRef.current = true;
      setIsFullscreen(true);
      const nativeTrack = nativeTrackRef.current?.track;
      if (nativeTrack && externalSubPreferredRef.current) {
        nativeTrack.mode = 'showing';
      }
    };
    const onIosEndFs = () => {
      isNativeIosFsRef.current = false;
      setIsFullscreen(false);
      const nativeTrack = nativeTrackRef.current?.track;
      if (nativeTrack) {
        nativeTrack.mode = 'disabled';
      }
    };

    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    video?.addEventListener('webkitbeginfullscreen', onIosBeginFs);
    video?.addEventListener('webkitendfullscreen', onIosEndFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      video?.removeEventListener('webkitbeginfullscreen', onIosBeginFs);
      video?.removeEventListener('webkitendfullscreen', onIosEndFs);
    };
  }, []);

  // Lock body scroll and listen for Escape while in CSS pseudo-fullscreen fallback
  useEffect(() => {
    if (!pseudoFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPseudoFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pseudoFullscreen]);

  const revealControlsTemporarily = useCallback(() => {
    const now = performance.now();
    if (controlsVisibleRef.current && now - lastMoveTsRef.current < 150) {
      return;
    }
    lastMoveTsRef.current = now;

    if (!controlsVisibleRef.current && videoRef.current) {
      const nextTime = videoRef.current.currentTime || 0;
      lastTimeUpdateRef.current = nextTime;
      setCurrentTime(nextTime);
      if (videoRef.current.buffered.length > 0) {
        const nextBuffered = videoRef.current.buffered.end(videoRef.current.buffered.length - 1);
        lastBufferedUpdateRef.current = nextBuffered;
        setBufferedEnd(nextBuffered);
      }
    }

    controlsVisibleRef.current = true;
    setShowControls(true);
    if (hideControlsTimerRef.current) {
      clearTimeout(hideControlsTimerRef.current);
    }
    hideControlsTimerRef.current = setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        controlsVisibleRef.current = false;
        setShowControls(false);
        setOpenMenu('none');
      }
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (hideControlsTimerRef.current) {
        clearTimeout(hideControlsTimerRef.current);
      }
      if (osdTimerRef.current) {
        clearTimeout(osdTimerRef.current);
      }
    };
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused && !wantPlayRef.current) {
      wantPlayRef.current = true;
      setHasStarted(true);
      if (video.readyState < 3) {
        setIsBuffering(true);
      }
      video.play().catch(() => {
        // Auto-resumes from MANIFEST_PARSED / canplay if still loading
      });
    } else {
      wantPlayRef.current = false;
      setIsBuffering(false);
      video.pause();
    }
    revealControlsTemporarily();
  }, [revealControlsTemporarily]);

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const video = videoRef.current;
      if (!video) return;
      const target = Math.max(0, Math.min(video.duration || 0, (video.currentTime || 0) + deltaSeconds));
      video.currentTime = target;
      lastTimeUpdateRef.current = target;
      setCurrentTime(target);
      revealControlsTemporarily();
    },
    [revealControlsTemporarily]
  );

  const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const nextTime = Number(e.target.value);
    video.currentTime = nextTime;
    lastTimeUpdateRef.current = nextTime;
    setCurrentTime(nextTime);
  };

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.muted || video.volume === 0) {
      video.muted = false;
      if (video.volume === 0) video.volume = 0.8;
    } else {
      video.muted = true;
    }
  }, []);

  const handleVolumeSlider = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const nextVol = Number(e.target.value);
    video.volume = nextVol;
    video.muted = nextVol === 0;
  };

  const toggleFullscreen = useCallback(() => {
    const doc = document as WebkitFullscreenDocument;
    const container = containerRef.current as WebkitFullscreenElement | null;
    const video = videoRef.current as WebkitFullscreenVideo | null;
    if (!container) return;

    if (pseudoFullscreen) {
      setPseudoFullscreen(false);
      return;
    }

    if (document.fullscreenElement || doc.webkitFullscreenElement) {
      if (typeof document.exitFullscreen === 'function') {
        document.exitFullscreen().catch(() => {});
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        doc.webkitExitFullscreen();
      }
      return;
    }

    if (video?.webkitDisplayingFullscreen) {
      try {
        video.webkitExitFullscreen?.();
      } catch {
        // ignore
      }
      return;
    }

    const enterIosOrPseudoFullscreen = () => {
      if (video && typeof video.webkitEnterFullscreen === 'function') {
        const nativeTrack = nativeTrackRef.current?.track;
        if (nativeTrack && externalSubPreferredRef.current) {
          nativeTrack.mode = 'showing';
        }
        if (video.paused && !hasStarted) {
          wantPlayRef.current = true;
          setHasStarted(true);
          video.play().catch(() => {});
        }
        try {
          video.webkitEnterFullscreen();
          return;
        } catch {
          if (video.readyState >= 1) {
            setPseudoFullscreen(true);
            return;
          }
          const onReady = () => {
            try {
              video.webkitEnterFullscreen?.();
            } catch {
              setPseudoFullscreen(true);
            }
          };
          video.addEventListener('loadedmetadata', onReady, { once: true });
          return;
        }
      }
      setPseudoFullscreen(true);
    };

    if (typeof container.requestFullscreen === 'function') {
      container.requestFullscreen().catch(() => enterIosOrPseudoFullscreen());
    } else if (typeof container.webkitRequestFullscreen === 'function') {
      try {
        const maybePromise = container.webkitRequestFullscreen();
        if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
          (maybePromise as Promise<void>).catch(() => enterIosOrPseudoFullscreen());
        }
      } catch {
        enterIosOrPseudoFullscreen();
      }
    } else {
      enterIosOrPseudoFullscreen();
    }
  }, [hasStarted, pseudoFullscreen]);

  const handleQualityChange = (levelIndex: number) => {
    setActiveQuality(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
    setOpenMenu('none');
  };

  const handleSubtitleChange = (trackIndex: number) => {
    setActiveSubtitle(trackIndex);
    if (trackIndex >= 0) {
      setExternalSubtitleEnabled(false);
    } else {
      setExternalSubtitleEnabled(false);
    }
    if (hlsRef.current) {
      hlsRef.current.subtitleTrack = trackIndex;
    }
    setOpenMenu('none');
  };

  const handleEnableExternalSubtitle = () => {
    setExternalSubtitleEnabled(true);
    setActiveSubtitle(-1);
    if (hlsRef.current) {
      hlsRef.current.subtitleTrack = -1;
    }
    setOpenMenu('none');
  };

  const activeExternalCues = useMemo(
    () => (externalSubUrl && loadedSubUrl === externalSubUrl ? externalCues : []),
    [externalSubUrl, loadedSubUrl, externalCues]
  );
  const hasExternalSubtitle = Boolean(externalSubtitle && activeExternalCues.length > 0);
  const isExternalSubActive = hasExternalSubtitle && externalSubtitleEnabled && activeSubtitle === -1;

  // Whenever our external subtitle overlay is active, ensure embedded HLS / native textTracks stay hidden
  // (keep native <track> enabled while inside iOS native fullscreen so subtitles stay visible on iPhone)
  useEffect(() => {
    if (!isExternalSubActive) return;
    if (hlsRef.current && hlsRef.current.subtitleTrack !== -1) {
      hlsRef.current.subtitleTrack = -1;
    }
    const video = videoRef.current;
    const nativeTrack = nativeTrackRef.current?.track;
    if (video) {
      for (let i = 0; i < video.textTracks.length; i += 1) {
        const tr = video.textTracks[i];
        if (isNativeIosFsRef.current && nativeTrack && tr === nativeTrack) {
          continue;
        }
        if (tr.mode !== 'disabled') {
          tr.mode = 'disabled';
        }
      }
    }
  }, [isExternalSubActive, subtitles.length]);

  // Keep native iOS fullscreen <track> synchronized with MPEG-TS start offset & user/admin offset
  useEffect(() => {
    const trackEl = nativeTrackRef.current;
    if (!trackEl || !externalSubUrl) return;

    if (activeExternalCues.length === 0 || Math.abs(totalCueShiftSec) < 0.01) {
      if (trackEl.getAttribute('src') !== externalSubUrl) {
        trackEl.src = externalSubUrl;
      }
      return;
    }

    const blob = new Blob([buildShiftedVttText(activeExternalCues, totalCueShiftSec)], {
      type: 'text/vtt;charset=utf-8',
    });
    const blobUrl = URL.createObjectURL(blob);
    trackEl.src = blobUrl;
    if (isNativeIosFsRef.current && externalSubPreferredRef.current && trackEl.track) {
      trackEl.track.mode = 'showing';
    }
    return () => {
      URL.revokeObjectURL(blobUrl);
    };
  }, [activeExternalCues, externalSubUrl, totalCueShiftSec]);

  // High-precision 60fps subtitle clock without React re-render spam:
  // checks video.currentTime every frame via O(log n) lookup and ONLY triggers a React state
  // update when the displayed subtitle line actually changes.
  useEffect(() => {
    if (!isExternalSubActive) {
      if (lastCueTextRef.current !== '') {
        lastCueTextRef.current = '';
        setActiveCueText('');
      }
      return;
    }

    const syncCueNow = () => {
      const video = videoRef.current;
      const t = (video ? video.currentTime : 0) - totalCueShiftSec;
      const next = findActiveCueText(activeExternalCues, t);
      if (next !== lastCueTextRef.current) {
        lastCueTextRef.current = next;
        setActiveCueText(next);
      }
    };

    syncCueNow();

    const video = videoRef.current;
    video?.addEventListener('seeked', syncCueNow);

    if (!isPlaying) {
      return () => {
        video?.removeEventListener('seeked', syncCueNow);
      };
    }

    let rafId = 0;
    const tick = () => {
      syncCueNow();
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      video?.removeEventListener('seeked', syncCueNow);
    };
  }, [isPlaying, isExternalSubActive, activeExternalCues, totalCueShiftSec]);

  const displayedCueText = isExternalSubActive ? activeCueText : '';

  const subtitleTextSizeClass = isAnyFullscreen
    ? subtitleSize === 'sm'
      ? 'text-xl sm:text-2xl'
      : subtitleSize === 'lg'
        ? 'text-4xl sm:text-5xl'
        : subtitleSize === 'xl'
          ? 'text-5xl sm:text-6xl'
          : 'text-3xl sm:text-4xl'
    : subtitleSize === 'sm'
      ? 'text-base sm:text-lg'
      : subtitleSize === 'lg'
        ? 'text-2xl sm:text-3xl md:text-[34px]'
        : subtitleSize === 'xl'
          ? 'text-3xl sm:text-4xl md:text-[42px]'
          : 'text-xl sm:text-2xl md:text-[28px]';

  const handleSpeedChange = (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
    setOpenMenu('none');
  };

  const handleRetry = () => {
    wantPlayRef.current = true;
    triedProxyRef.current = false;
    triedDirectRef.current = false;
    setErrorMessage(null);
    setErrorHint(null);
    if (tokenizedSource && onReloadRequest) {
      setIsBuffering(true);
      onReloadRequest();
      return;
    }
    if (!tokenizedSource) {
      setUseProxy((prev) => !prev);
    }
    setIsBuffering(true);
    setReloadNonce((n) => n + 1);
  };

  // Keyboard shortcuts when player is focused
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) {
      return;
    }
    if (e.key === ' ' || e.key.toLowerCase() === 'k') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      seekBy(10);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      seekBy(-10);
    } else if (e.key.toLowerCase() === 'm') {
      e.preventDefault();
      toggleMute();
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.key === '[') {
      e.preventDefault();
      adjustSubtitleOffset(e.shiftKey ? -5 : -0.5);
    } else if (e.key === ']') {
      e.preventDefault();
      adjustSubtitleOffset(e.shiftKey ? 5 : 0.5);
    } else if (e.key.toLowerCase() === 'c' && hasExternalSubtitle) {
      e.preventDefault();
      setExternalSubtitleEnabled((prev) => {
        showSubtitleOsd(prev ? 'Subtitrare: Oprită' : 'Subtitrare: Pornită');
        return !prev;
      });
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseMove={revealControlsTemporarily}
      onTouchStart={revealControlsTemporarily}
      onMouseLeave={() => {
        if (isPlaying) {
          controlsVisibleRef.current = false;
          setShowControls(false);
          setOpenMenu('none');
        }
      }}
      className={`${
        pseudoFullscreen
          ? 'fixed inset-0 z-[9999] w-screen h-[100dvh] rounded-none'
          : 'relative w-full aspect-video rounded-xl'
      } bg-black overflow-hidden select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/70 group`}
    >
      <video
        ref={videoRef}
        poster={poster || undefined}
        playsInline
        preload="auto"
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        aria-label={`Player video ${title}`}
        className="w-full h-full object-contain bg-black cursor-pointer transform-gpu"
      >
        {externalSubUrl && (
          <track
            ref={nativeTrackRef}
            kind="subtitles"
            src={externalSubUrl}
            srcLang={externalSubtitle?.language || 'ro'}
            label={externalSubtitle?.label || 'Română'}
          />
        )}
      </video>

      {/* Temporary Subtitle Sync / Toggle OSD Badge */}
      {subtitleOsdText && !errorMessage && (
        <div className="absolute top-4 right-4 z-20 pointer-events-none px-3.5 py-1.5 rounded-lg bg-black/80 border border-white/15 text-xs sm:text-sm font-mono font-semibold text-white shadow-xl">
          {subtitleOsdText}
        </div>
      )}

      {/* Custom External Subtitle Overlay */}
      {displayedCueText && !errorMessage && (
        <div
          aria-live="off"
          className={`absolute inset-x-4 sm:inset-x-8 z-15 flex justify-center pointer-events-none transition-all duration-200 ${
            showControls || !isPlaying ? 'bottom-20 sm:bottom-24' : 'bottom-6 sm:bottom-10'
          }`}
        >
          <span
            className={`max-w-[92%] px-4 py-2 rounded-lg bg-black/75 text-white font-semibold tracking-wide text-center leading-snug whitespace-pre-line [text-shadow:0_2px_4px_rgba(0,0,0,0.95)] ${subtitleTextSizeClass}`}
          >
            {displayedCueText}
          </span>
        </div>
      )}

      {/* Center Play Overlay before first play — crisp landscape backdrop or ambient blurred poster (no raw pillarboxes!) */}
      {!hasStarted && !errorMessage && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label={`Redă ${title}`}
          className="absolute inset-0 z-10 flex items-center justify-center bg-black overflow-hidden cursor-pointer group/cover"
        >
          {backdrop ? (
            (() => {
              const bd = getTmdbImageProps(backdrop, 'backdrop');
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={bd.src || backdrop}
                  srcSet={bd.srcSet}
                  sizes={bd.sizes}
                  alt={title}
                  width={1280}
                  height={720}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-85 group-hover/cover:opacity-95 transition-opacity"
                />
              );
            })()
          ) : poster ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={getTmdbImageProps(poster, 'poster_sm').src || poster}
                alt=""
                width={300}
                height={450}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-40 blur-2xl scale-125 pointer-events-none"
              />
              {(() => {
                const p = getTmdbImageProps(poster, 'poster_lg');
                return (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={p.src || poster}
                    srcSet={p.srcSet}
                    sizes={p.sizes}
                    alt={title}
                    width={300}
                    height={450}
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="relative h-[88%] max-w-[46%] object-contain rounded-lg shadow-2xl border border-white/15"
                  />
                );
              })()}
            </>
          ) : null}
          <span className="absolute inset-0 bg-black/30 group-hover/cover:bg-black/20 transition-colors" />
          <span className="relative z-10 w-16 h-16 rounded-full bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] flex items-center justify-center shadow-2xl transition-transform group-hover/cover:scale-105">
            <Play className="w-7 h-7 fill-current ml-1" />
          </span>
        </button>
      )}

      {/* Resume playback notification pill */}
      {resumeBannerSec >= 15 && !errorMessage && (
        <div className="absolute top-3 left-3 z-20 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-black/80 border border-white/15 text-xs text-white shadow-xl">
          <span>Reluat de la {formatTime(resumeBannerSec)}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (videoRef.current) {
                videoRef.current.currentTime = 0;
                lastTimeUpdateRef.current = 0;
                setCurrentTime(0);
              }
              setResumeBannerSec(0);
            }}
            className="text-[#f5b800] font-bold hover:underline cursor-pointer"
          >
            De la început
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setResumeBannerSec(0);
            }}
            aria-label="Închide notificarea"
            className="text-zinc-400 hover:text-white cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* Buffering spinner */}
      {hasStarted && isBuffering && !errorMessage && (
        <div
          className={`absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none px-4 transition-all duration-150 ${
            showControls ? 'pb-16 sm:pb-14' : ''
          }`}
        >
          <div className="w-12 h-12 rounded-full bg-black/65 flex items-center justify-center">
            <Loader2 className="w-6 h-6 text-rose-500 animate-spin" />
          </div>
          {showSlowBuffering && (
            <span className="mt-2.5 rounded-full bg-black/75 border border-white/10 px-3 py-1 text-[11px] font-medium text-zinc-200 shadow-lg text-center">
              Conexiune lentă (1080p) — se încarcă bufferul…
            </span>
          )}
        </div>
      )}

      {/* Error overlay */}
      {errorMessage && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0A0B0E]/95 p-6">
          <div className="max-w-lg text-center space-y-4">
            <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-400">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="space-y-2">
              <p className="font-display text-base font-semibold text-zinc-100">
                Nu s-a putut reda filmul
              </p>
              <p className="text-sm text-zinc-300 leading-relaxed">{errorMessage}</p>
              {errorHint && (
                <p className="text-xs text-zinc-500 leading-relaxed">{errorHint}</p>
              )}
            </div>
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reîncearcă redarea
            </button>
          </div>
        </div>
      )}

      {/* Bottom Controls Bar */}
      {!errorMessage && (
        <div
          className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/75 to-transparent pt-10 pb-3 px-4 transition-opacity duration-200 ${
            showControls || !isPlaying ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Timeline scrubber */}
          <div className="relative h-5 flex items-center group/seek mb-1">
            <div className="w-full h-1 group-hover/seek:h-1.5 transition-all rounded-full bg-white/20 overflow-hidden relative">
              <div
                className="absolute inset-y-0 left-0 bg-white/35"
                style={{ width: `${bufferedPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-rose-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <input
              type="range"
              aria-label="Derulează filmul"
              min={0}
              max={duration || 0}
              step={0.5}
              value={currentTime}
              onChange={handleSeekChange}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>

          {/* Controls row */}
          <div className="flex items-center justify-between gap-3">
            {/* Left controls */}
            <div className="flex items-center gap-1.5 sm:gap-2.5">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pauză' : 'Redă'}
                className="p-2 text-zinc-100 hover:text-rose-400 transition-colors cursor-pointer"
              >
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />}
              </button>

              <button
                type="button"
                onClick={() => seekBy(-10)}
                aria-label="Înapoi 10 secunde"
                title="Înapoi 10s"
                className="p-1.5 text-zinc-300 hover:text-white transition-colors cursor-pointer hidden sm:inline-flex"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => seekBy(10)}
                aria-label="Înainte 10 secunde"
                title="Înainte 10s"
                className="p-1.5 text-zinc-300 hover:text-white transition-colors cursor-pointer hidden sm:inline-flex"
              >
                <RotateCw className="w-4 h-4" />
              </button>

              {/* Volume */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Activează sunetul' : 'Dezactivează sunetul'}
                  className="p-1.5 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  aria-label="Volum"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeSlider}
                  className="w-16 sm:w-20 accent-rose-500 h-1 cursor-pointer hidden sm:block"
                />
              </div>

              {/* Timestamp */}
              <span className="ml-1 font-mono tabular-nums text-xs text-zinc-300 whitespace-nowrap">
                {formatTime(currentTime)}
                <span className="text-zinc-500 mx-1">/</span>
                {formatTime(duration)}
              </span>
            </div>

            {/* Right controls: Subtitles, Settings (Quality + Speed), Fullscreen */}
            <div className="flex items-center gap-1 relative">
              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenu((prev) => (prev === 'subtitles' ? 'none' : 'subtitles'))
                  }
                  aria-label="Subtitrări"
                  title={
                    hasExternalSubtitle
                      ? 'Subtitrare RO disponibilă'
                      : subtitles.length > 0
                        ? 'Subtitrări disponibile'
                        : 'Fără subtitrare atașată'
                  }
                  className={`p-2 transition-colors cursor-pointer inline-flex items-center gap-1 ${
                    isExternalSubActive || activeSubtitle >= 0
                      ? 'text-[#f5b800]'
                      : hasExternalSubtitle || subtitles.length > 0
                        ? 'text-zinc-200 hover:text-white'
                        : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  <Subtitles className="w-4 h-4" />
                  {hasExternalSubtitle && (
                    <span className="text-[10px] font-extrabold leading-none">RO</span>
                  )}
                </button>

                  {openMenu === 'subtitles' && (
                    <div className="absolute bottom-11 right-0 w-64 bg-[#111318]/95 border border-white/[0.1] rounded-lg p-2.5 shadow-2xl space-y-2.5">
                      <div className="space-y-0.5">
                        <p className="px-2 py-0.5 text-[11px] font-medium text-zinc-500">
                          Subtitrări
                        </p>
                        {!hasExternalSubtitle && subtitles.length === 0 && (
                          <p className="px-2.5 py-1.5 text-[11px] text-zinc-400">
                            Nu există subtitrare separată pentru acest film.
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => handleSubtitleChange(-1)}
                          className={`w-full text-left px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer ${
                            !isExternalSubActive && activeSubtitle === -1
                              ? 'bg-rose-600/20 text-rose-300'
                              : 'text-zinc-300 hover:bg-white/[0.06]'
                          }`}
                        >
                          Oprite
                        </button>
                        {hasExternalSubtitle && externalSubtitle && (
                          <button
                            type="button"
                            onClick={handleEnableExternalSubtitle}
                            className={`w-full text-left px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer truncate ${
                              isExternalSubActive
                                ? 'bg-rose-600/20 text-rose-300'
                                : 'text-zinc-300 hover:bg-white/[0.06]'
                            }`}
                          >
                            {externalSubtitle.label || 'Română'}
                          </button>
                        )}
                        {subtitles.map((sub) => (
                          <button
                            key={sub.index}
                            type="button"
                            onClick={() => handleSubtitleChange(sub.index)}
                            className={`w-full text-left px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer truncate ${
                              activeSubtitle === sub.index
                                ? 'bg-rose-600/20 text-rose-300'
                                : 'text-zinc-300 hover:bg-white/[0.06]'
                            }`}
                          >
                            {sub.label}
                          </button>
                        ))}
                      </div>

                      {isExternalSubActive && (
                        <>
                          <div className="border-t border-white/[0.08] pt-2 space-y-1.5">
                            <div className="flex items-center justify-between px-1">
                              <span className="text-[11px] text-zinc-400">Sincronizare</span>
                              <span className="text-[11px] font-mono font-semibold text-zinc-200">
                                {subtitleOffsetSec > 0
                                  ? `+${subtitleOffsetSec.toFixed(1)}s`
                                  : `${subtitleOffsetSec.toFixed(1)}s`}
                              </span>
                            </div>
                            <div className="grid grid-cols-5 gap-1">
                              <button
                                type="button"
                                onClick={() => adjustSubtitleOffset(-1)}
                                className="py-1 text-[11px] font-mono text-zinc-200 bg-white/[0.06] hover:bg-white/[0.12] rounded cursor-pointer"
                              >
                                -1s
                              </button>
                              <button
                                type="button"
                                onClick={() => adjustSubtitleOffset(-0.5)}
                                className="py-1 text-[11px] font-mono text-zinc-200 bg-white/[0.06] hover:bg-white/[0.12] rounded cursor-pointer"
                              >
                                -0.5
                              </button>
                              <button
                                type="button"
                                onClick={() => adjustSubtitleOffset(0, true)}
                                className="py-1 text-[11px] font-mono text-rose-300 bg-rose-500/15 hover:bg-rose-500/25 rounded cursor-pointer"
                              >
                                0s
                              </button>
                              <button
                                type="button"
                                onClick={() => adjustSubtitleOffset(0.5)}
                                className="py-1 text-[11px] font-mono text-zinc-200 bg-white/[0.06] hover:bg-white/[0.12] rounded cursor-pointer"
                              >
                                +0.5
                              </button>
                              <button
                                type="button"
                                onClick={() => adjustSubtitleOffset(1)}
                                className="py-1 text-[11px] font-mono text-zinc-200 bg-white/[0.06] hover:bg-white/[0.12] rounded cursor-pointer"
                              >
                                +1s
                              </button>
                            </div>
                            <div className="grid grid-cols-4 gap-1">
                              <button
                                type="button"
                                onClick={() => adjustSubtitleOffset(-10)}
                                className="py-1 text-[11px] font-mono text-zinc-300 bg-white/[0.04] hover:bg-white/[0.1] rounded cursor-pointer"
                              >
                                -10s
                              </button>
                              <button
                                type="button"
                                onClick={() => adjustSubtitleOffset(-5)}
                                className="py-1 text-[11px] font-mono text-zinc-300 bg-white/[0.04] hover:bg-white/[0.1] rounded cursor-pointer"
                              >
                                -5s
                              </button>
                              <button
                                type="button"
                                onClick={() => adjustSubtitleOffset(5)}
                                className="py-1 text-[11px] font-mono text-zinc-300 bg-white/[0.04] hover:bg-white/[0.1] rounded cursor-pointer"
                              >
                                +5s
                              </button>
                              <button
                                type="button"
                                onClick={() => adjustSubtitleOffset(10)}
                                className="py-1 text-[11px] font-mono text-zinc-300 bg-white/[0.04] hover:bg-white/[0.1] rounded cursor-pointer"
                              >
                                +10s
                              </button>
                            </div>
                            <p className="px-1 text-[10px] text-zinc-500">
                              - mai devreme · + mai târziu (taste [ / ])
                            </p>
                          </div>

                          <div className="border-t border-white/[0.08] pt-2 space-y-1">
                            <p className="px-1 text-[11px] text-zinc-400">Mărime text</p>
                            <div className="grid grid-cols-4 gap-1">
                              {(
                                [
                                  ['sm', 'Mic'],
                                  ['md', 'Normal'],
                                  ['lg', 'Mare'],
                                  ['xl', 'XL'],
                                ] as const
                              ).map(([sz, lbl]) => (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() => handleSubtitleSizeChange(sz)}
                                  className={`py-1 text-[11px] rounded cursor-pointer ${
                                    subtitleSize === sz
                                      ? 'bg-rose-600 text-white font-medium'
                                      : 'text-zinc-300 bg-white/[0.06] hover:bg-white/[0.12]'
                                  }`}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                  {!hasExternalSubtitle && subtitles.length === 0 && openMenu === 'subtitles' && null}
                </div>
              {/* Quality & Speed menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenu((prev) => (prev === 'settings' ? 'none' : 'settings'))
                  }
                  aria-label="Setări calitate și viteză"
                  className="p-2 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                >
                  <Settings className="w-4 h-4" />
                </button>

                {openMenu === 'settings' && (
                  <div className="absolute bottom-11 right-0 w-48 bg-[#111318]/95 border border-white/[0.1] rounded-lg p-2 shadow-2xl space-y-2.5">
                    {qualities.length > 0 && (
                      <div className="space-y-0.5">
                        <p className="px-2 py-0.5 text-[11px] font-medium text-zinc-500">
                          Calitate video
                        </p>
                        <button
                          type="button"
                          onClick={() => handleQualityChange(-1)}
                          className={`w-full text-left px-2 py-1 text-xs rounded transition-colors cursor-pointer ${
                            activeQuality === -1
                              ? 'bg-rose-600/20 text-rose-300'
                              : 'text-zinc-300 hover:bg-white/[0.06]'
                          }`}
                        >
                          Auto
                        </button>
                        {qualities.map((lvl) => (
                          <button
                            key={lvl.index}
                            type="button"
                            onClick={() => handleQualityChange(lvl.index)}
                            className={`w-full text-left px-2 py-1 text-xs font-mono tabular-nums rounded transition-colors cursor-pointer ${
                              activeQuality === lvl.index
                                ? 'bg-rose-600/20 text-rose-300'
                                : 'text-zinc-300 hover:bg-white/[0.06]'
                            }`}
                          >
                            {lvl.label}
                          </button>
                        ))}
                      </div>
                    )}

                    <div
                      className={`space-y-0.5 ${qualities.length > 0 ? 'border-t border-white/[0.08] pt-2' : ''}`}
                    >
                      <p className="px-2 py-0.5 text-[11px] font-medium text-zinc-500">
                        Viteză redare
                      </p>
                      <div className="grid grid-cols-5 gap-1 px-1">
                        {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                          <button
                            key={rate}
                            type="button"
                            onClick={() => handleSpeedChange(rate)}
                            className={`py-1 text-[11px] font-mono tabular-nums rounded transition-colors cursor-pointer ${
                              playbackRate === rate
                                ? 'bg-rose-600 text-white'
                                : 'text-zinc-300 hover:bg-white/[0.08]'
                            }`}
                          >
                            {rate}x
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isAnyFullscreen ? 'Ieși din ecran complet' : 'Ecran complet'}
                className="p-2 text-zinc-300 hover:text-white transition-colors cursor-pointer"
              >
                {isAnyFullscreen ? (
                  <Minimize className="w-4 h-4" />
                ) : (
                  <Maximize className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
