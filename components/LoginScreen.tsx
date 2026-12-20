'use client';

import React, { useState } from 'react';
import { signInWithEmailAndPassword, signInWithPopup } from 'firebase/auth';
import { AlertCircle, Eye, EyeOff, Film, Loader2, Lock, Mail } from 'lucide-react';
import { auth, googleProvider } from '@/lib/firebase';

function mapAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Adresa de email sau parola este incorectă.';
    case 'auth/invalid-email':
      return 'Adresa de email nu are un format valid.';
    case 'auth/too-many-requests':
      return 'Prea multe încercări eșuate. Încearcă din nou peste câteva minute.';
    case 'auth/user-disabled':
      return 'Acest cont a fost dezactivat.';
    case 'auth/operation-not-allowed':
      return 'Autentificarea cu email și parolă nu este încă activată în consola Firebase (Authentication → Sign-in method → Email/Password). Poți folosi butonul „Continuă cu Google” sau activa providerul în Firebase Console.';
    case 'auth/popup-closed-by-user':
      return 'Fereastra de autentificare a fost închisă înainte de finalizare.';
    case 'auth/network-request-failed':
      return 'Eroare de conexiune la rețea. Verifică internetul și încearcă din nou.';
    default:
      return 'Autentificarea a eșuat. Verifică datele introduse și încearcă din nou.';
  }
}

export function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Completează atât adresa de email, cât și parola.');
      return;
    }

    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const isBusy = submitting || googleLoading;

  return (
    <div className="min-h-screen bg-[#0A0B0E] flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[#111318] border border-white/[0.08] mb-4">
            <Film className="w-5 h-5 text-rose-500" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-100">
            ZonaFilme
          </h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            Autentificare în panoul de administrare
          </p>
        </div>

        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-6 sm:p-8">
          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-lg bg-rose-500/10 border border-rose-500/25 px-3.5 py-3 text-sm text-rose-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{error}</span>
            </div>
          )}

          <form onSubmit={handleEmailLogin} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="admin-email"
                className="block text-sm font-medium text-zinc-300 mb-1.5"
              >
                Email administrator
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="admin-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isBusy}
                  placeholder="admin@zonafilme.ro"
                  className="w-full h-11 pl-10 pr-3.5 bg-[#171A21] border border-white/[0.08] rounded-lg text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 focus:border-rose-500/60 transition-colors disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-sm font-medium text-zinc-300 mb-1.5"
              >
                Parolă
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isBusy}
                  placeholder="••••••••••••"
                  className="w-full h-11 pl-10 pr-11 bg-[#171A21] border border-white/[0.08] rounded-lg text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 focus:border-rose-500/60 transition-colors disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ascunde parola' : 'Arată parola'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="w-full h-11 mt-2 inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 active:bg-rose-700 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/70 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Se verifică datele...
                </>
              ) : (
                'Autentificare'
              )}
            </button>
          </form>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center" aria-hidden="true">
              <div className="w-full border-t border-white/[0.08]" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-[#111318] px-3 text-zinc-500">sau</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={isBusy}
            className="w-full h-11 inline-flex items-center justify-center gap-2.5 px-4 text-sm font-medium text-zinc-200 bg-[#171A21] hover:bg-[#1E222B] border border-white/[0.08] rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {googleLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Se conectează cu Google...
              </>
            ) : (
              'Continuă cu Google'
            )}
          </button>
        </div>

        <p className="mt-6 text-center text-xs text-zinc-500">
          Acces rezervat exclusiv administratorului autorizat ZonaFilme.
        </p>
      </div>
    </div>
  );
}
