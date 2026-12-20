'use client';

import React, { useState } from 'react';
import { signOut, type User } from 'firebase/auth';
import { Check, Copy, LogOut, ShieldAlert } from 'lucide-react';
import { auth } from '@/lib/firebase';

interface AccessDeniedScreenProps {
  user: User;
  reason?: 'not-admin' | 'unverified-email';
}

export function AccessDeniedScreen({ user, reason }: AccessDeniedScreenProps) {
  const [copied, setCopied] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut(auth);
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0B0E] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg bg-[#111318] border border-white/[0.08] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5 text-rose-400" />
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold text-zinc-100">
              Acces restricționat
            </h1>
            <p className="mt-1 text-sm text-zinc-400 leading-relaxed">
              {reason === 'unverified-email'
                ? 'Adresa de email a acestui cont nu este verificată. Pentru securitatea bazei de date, doar conturile de administrator cu email verificat pot accesa și modifica catalogul ZonaFilme.'
                : 'Contul cu care te-ai autentificat nu are permisiuni de administrator pentru ZonaFilme. Doar UID-ul de administrator autorizat are drept de scriere și acces la panou.'}
            </p>
          </div>
        </div>

        <div className="border-t border-white/[0.08] pt-5 space-y-3 text-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <span className="text-zinc-500">Cont conectat</span>
            <span className="text-zinc-200 font-medium truncate">{user.email || 'Necunoscut'}</span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-zinc-500">UID cont</span>
            <div className="flex items-center gap-2 min-w-0">
              <code className="font-mono text-xs text-zinc-300 bg-[#171A21] border border-white/[0.08] rounded px-2.5 py-1 truncate">
                {user.uid}
              </code>
              <button
                type="button"
                onClick={handleCopyUid}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-zinc-300 bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copiat
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiază
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        <div className="text-xs text-zinc-500 leading-relaxed border-t border-white/[0.08] pt-4">
          Dacă acesta este contul tău de administrator, adaugă un document în colecția Firestore{' '}
          <code className="font-mono text-zinc-300">admins/{user.uid}</code> cu câmpul{' '}
          <code className="font-mono text-zinc-300">{`{ "role": "admin" }`}</code> (și asigură-te că
          emailul este verificat).
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <LogOut className="w-4 h-4" />
            {signingOut ? 'Se deconectează...' : 'Deconectare'}
          </button>
        </div>
      </div>
    </div>
  );
}
