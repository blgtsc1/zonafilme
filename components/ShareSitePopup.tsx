'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Check, Copy, Share2, X } from 'lucide-react';

const DEFAULT_SHARE_URL = 'https://zonafilme.com/';
const DEFAULT_SHARE_TEXT =
  'Descoperă filme online subtitrate în română HD pe ZonaFilme.com!';

function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M13.5 22v-8.5h2.85l.43-3.32H13.5V8.06c0-.96.27-1.62 1.65-1.62h1.76V3.47a23.6 23.6 0 0 0-2.57-.13c-2.54 0-4.28 1.55-4.28 4.4v2.44H7.18v3.32h2.88V22h3.44Z" />
    </svg>
  );
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12.04 2a9.9 9.9 0 0 0-8.48 15.02L2 22l5.12-1.52A9.9 9.9 0 1 0 12.04 2Zm5.78 14.08c-.24.67-1.4 1.29-1.93 1.37-.5.07-1.13.1-1.82-.12-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.8-4.18-4.95-4.38-.14-.2-1.18-1.57-1.18-3s.75-2.12 1.02-2.41c.27-.29.59-.36.79-.36h.57c.18 0 .43-.07.67.51.24.58.82 2 .89 2.15.07.15.12.32.02.51-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.3-.13.6.17.29.75 1.24 1.62 2.01 1.11.99 2.05 1.3 2.34 1.44.29.15.46.12.63-.07.17-.2.73-.85.92-1.14.2-.29.39-.24.65-.15.27.1 1.69.8 1.98.94.29.15.49.22.56.34.07.12.07.7-.17 1.38Z" />
    </svg>
  );
}

function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function TelegramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M21.44 4.18a1 1 0 0 0-1.08-.15L3.1 11.42a1 1 0 0 0 .06 1.86l4.48 1.46 1.68 5.2a.75.75 0 0 0 1.27.28l2.5-2.64 4.46 3.28a1 1 0 0 0 1.56-.59l3-14.94a1 1 0 0 0-.67-1.15ZM8.95 14.12l8.53-5.38-6.75 6.84-.27 3.04-1.51-4.5Z" />
    </svg>
  );
}

function XIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M18.9 2h3.1l-6.77 7.74L23.2 22h-6.24l-4.88-6.38L6.5 22H3.4l7.24-8.28L.8 2h6.4l4.41 5.83L18.9 2Zm-1.09 18.14h1.72L6.26 3.76H4.42l13.39 16.38Z" />
    </svg>
  );
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function ShareSitePopup() {
  const pathname = usePathname() || '/';
  const isExcluded = pathname.startsWith('/admin') || pathname.startsWith('/api');

  const [isOpen, setIsOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [shareUrl, setShareUrl] = useState(DEFAULT_SHARE_URL);
  const [shareText, setShareText] = useState(DEFAULT_SHARE_TEXT);
  const [copied, setCopied] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);

  // Open on every fresh site entry/reload (component state only, no localStorage suppression)
  useEffect(() => {
    if (isExcluded || dismissed) return;

    const timer = window.setTimeout(() => {
      try {
        const cleanUrl = window.location.href.split('#')[0] || DEFAULT_SHARE_URL;
        setShareUrl(cleanUrl);
        if (window.location.pathname.startsWith('/film/') && document.title) {
          setShareText(`${document.title.replace(/\s*\|\s*ZonaFilme\s*$/i, '')} — pe ZonaFilme.com`);
        } else {
          setShareText(DEFAULT_SHARE_TEXT);
        }
        setCanNativeShare(
          typeof navigator !== 'undefined' && typeof navigator.share === 'function'
        );
      } catch {
        // Keep defaults
      }
      setIsOpen(true);
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [isExcluded, dismissed]);

  const handleClose = useCallback(() => {
    setIsOpen(false);
    setDismissed(true);
    setStatusNote(null);
  }, []);

  // Close with Escape key
  useEffect(() => {
    if (!isOpen || isExcluded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isExcluded, handleClose]);

  const handleCopy = async (note?: string) => {
    const ok = await copyTextSafe(shareUrl);
    if (ok) {
      setCopied(true);
      setStatusNote(note || 'Linkul a fost copiat! Îl poți trimite oriunde.');
      window.setTimeout(() => setCopied(false), 2500);
    } else {
      setStatusNote('Nu am putut copia automat. Selectează linkul de mai sus.');
    }
  };

  const handleInstagram = async () => {
    const ok = await copyTextSafe(shareUrl);
    if (ok) setCopied(true);
    setStatusNote(
      ok
        ? 'Link copiat! Lipește-l pe Instagram (Story, Bio sau mesaj).'
        : 'Copiază linkul de mai sus și lipește-l pe Instagram (Story, Bio sau mesaj).'
    );
    window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
    if (ok) window.setTimeout(() => setCopied(false), 3000);
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: 'ZonaFilme.com',
        text: shareText,
        url: shareUrl,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  if (isExcluded || !isOpen) {
    return null;
  }

  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedText = encodeURIComponent(shareText);
  const encodedWhatsApp = encodeURIComponent(`${shareText} ${shareUrl}`);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="zf-share-popup-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={handleClose}
    >
      <div
        className="relative w-full max-w-[440px] rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border-strong)] shadow-2xl p-5 sm:p-6 space-y-5 text-[var(--zf-text)] max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          type="button"
          onClick={handleClose}
          aria-label="Închide fereastra de distribuire"
          className="absolute top-3.5 right-3.5 w-9 h-9 inline-flex items-center justify-center rounded-full text-[var(--zf-muted)] hover:text-[var(--zf-text)] hover:bg-[var(--zf-surface-2)] transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="space-y-2 pr-8">
          <div className="inline-flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#12141b] border border-[#f5b800]/60 text-[#f5b800] text-sm font-black shadow-sm shrink-0">
              Z
            </span>
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-[var(--zf-accent-text)]">
              Distribuie ZonaFilme
            </span>
          </div>

          <h2
            id="zf-share-popup-title"
            className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--zf-text)] [text-wrap:balance]"
          >
            Îți place site-ul? Spune-le și prietenilor!
          </h2>

          <p className="text-xs sm:text-sm text-[var(--zf-muted)] leading-relaxed">
            Ajută-ne să creștem comunitatea — distribuie pagina pe rețelele tale preferate.
          </p>
        </div>

        {/* Share buttons grid */}
        <div className="grid grid-cols-2 gap-2.5">
          <a
            href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 h-11 px-3 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
          >
            <FacebookIcon className="w-4 h-4 shrink-0" />
            <span>Facebook</span>
          </a>

          <a
            href={`https://api.whatsapp.com/send?text=${encodedWhatsApp}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 h-11 px-3 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-[#0B1F11] text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap"
          >
            <WhatsAppIcon className="w-4 h-4 shrink-0" />
            <span>WhatsApp</span>
          </a>

          <button
            type="button"
            onClick={handleInstagram}
            className="inline-flex items-center justify-center gap-2 h-11 px-3 rounded-xl bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] hover:opacity-95 text-white text-xs sm:text-sm font-bold transition-opacity whitespace-nowrap cursor-pointer"
          >
            <InstagramIcon className="w-4 h-4 shrink-0" />
            <span>Instagram</span>
          </button>

          <a
            href={`https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 h-11 px-3 rounded-xl bg-[#229ED9] hover:bg-[#1C8EC4] text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
          >
            <TelegramIcon className="w-4 h-4 shrink-0" />
            <span>Telegram</span>
          </a>

          <a
            href={`https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 h-11 px-3 rounded-xl bg-[#111318] hover:bg-[#1b1f29] border border-white/15 text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
          >
            <XIcon className="w-4 h-4 shrink-0" />
            <span>X (Twitter)</span>
          </a>

          <button
            type="button"
            onClick={() => handleCopy()}
            className={`inline-flex items-center justify-center gap-2 h-11 px-3 rounded-xl text-xs sm:text-sm font-bold border transition-colors whitespace-nowrap cursor-pointer ${
              copied
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500'
                : 'bg-[var(--zf-surface-2)] hover:bg-[var(--zf-surface-hover)] border-[var(--zf-border-strong)] text-[var(--zf-text)]'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 shrink-0" />
                <span>Copiat!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 shrink-0" />
                <span>Copiază link</span>
              </>
            )}
          </button>
        </div>

        {/* Native mobile/desktop share sheet button (when supported) */}
        {canNativeShare && (
          <button
            type="button"
            onClick={handleNativeShare}
            className="w-full inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-sm font-extrabold transition-colors cursor-pointer"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>Distribuie rapid (alte aplicații)</span>
          </button>
        )}

        {/* Live URL preview bar */}
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)]">
          <span className="flex-1 min-w-0 truncate font-mono text-[11px] sm:text-xs text-[var(--zf-muted)]">
            {shareUrl}
          </span>
          <button
            type="button"
            onClick={() => handleCopy()}
            aria-label="Copiază linkul"
            className="text-[11px] font-bold text-[var(--zf-accent-text)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? 'Copiat' : 'Copiază'}
          </button>
        </div>

        {statusNote && (
          <p className="text-xs font-semibold text-emerald-500 text-center leading-snug">
            {statusNote}
          </p>
        )}

        {/* Dismiss footer action */}
        <button
          type="button"
          onClick={handleClose}
          className="w-full h-10 rounded-xl bg-transparent hover:bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-xs sm:text-sm font-semibold text-[var(--zf-muted)] hover:text-[var(--zf-text)] transition-colors cursor-pointer"
        >
          Continuă pe site
        </button>
      </div>
    </div>
  );
}
