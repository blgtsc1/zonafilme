'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  getContinueWatchingList,
  getFavoriteSlugs,
  getWatchHistory,
  LIBRARY_CHANGED_EVENT,
  LIBRARY_SYNCED_EVENT,
  replaceLocalLibrary,
} from '@/lib/userLibrary';

export interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isAdmin: boolean;
  openAuthModal: (initialMode?: 'login' | 'register') => void;
  closeAuthModal: () => void;
  signOutUser: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: false,
  isAdmin: false,
  openAuthModal: () => undefined,
  closeAuthModal: () => undefined,
  signOutUser: async () => undefined,
  getIdToken: async () => null,
});

export function useUserAuth(): AuthContextValue {
  return useContext(AuthContext);
}

function mapUserAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Adresa de email sau parola este incorectă.';
    case 'auth/email-already-in-use':
      return 'Există deja un cont cu această adresă de email. Încearcă să te conectezi.';
    case 'auth/weak-password':
      return 'Parola trebuie să aibă cel puțin 6 caractere.';
    case 'auth/invalid-email':
      return 'Adresa de email nu are un format valid.';
    case 'auth/popup-closed-by-user':
      return 'Fereastra Google a fost închisă înainte de finalizare.';
    case 'auth/too-many-requests':
      return 'Prea multe încercări. Încearcă peste câteva minute.';
    case 'auth/operation-not-allowed':
      return 'Înregistrarea cu email/parolă nu este încă activată în Firebase Console (Authentication → Sign-in method → Email/Password). Poți folosi „Continuă cu Google”.';
    case 'auth/network-request-failed':
      return 'Eroare de conexiune. Verifică internetul și încearcă din nou.';
    default:
      return 'Autentificarea a eșuat. Încearcă din nou.';
  }
}

export function UserAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const pushTimerRef = useRef<number | null>(null);
  const isSyncingRef = useRef(false);

  const mergeWithCloud = useCallback(async (firebaseUser: User, mode: 'merge' | 'replace' = 'merge') => {
    if (isSyncingRef.current) return;
    isSyncingRef.current = true;
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/user/library', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          favorites: getFavoriteSlugs(),
          history: getWatchHistory(),
          progress: getContinueWatchingList(),
          mode,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          library?: {
            favorites?: string[];
            history?: Array<{ slug: string; viewedAt: number }>;
            progress?: Array<{ slug: string; currentTime: number; duration: number; updatedAt: number }>;
          };
        };
        if (data.library && mode === 'merge') {
          replaceLocalLibrary({
            favorites: data.library.favorites || [],
            history: data.library.history || [],
            progress: data.library.progress || [],
          });
          window.dispatchEvent(new CustomEvent(LIBRARY_SYNCED_EVENT));
        }
      }

      const checkRes = await fetch('/api/user/library', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (checkRes.ok) {
        const info = (await checkRes.json()) as { isAdmin?: boolean };
        setIsAdmin(Boolean(info.isAdmin));
      }
    } catch {
      // non-fatal
    } finally {
      isSyncingRef.current = false;
    }
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    (async () => {
      try {
        const [{ auth }, { onAuthStateChanged }] = await Promise.all([
          import('@/lib/firebaseApp'),
          import('firebase/auth'),
        ]);
        if (!active) return;
        unsubscribe = onAuthStateChanged(auth, (fbUser) => {
          if (!active) return;
          setUser(fbUser);
          setLoading(false);
          if (fbUser) {
            void mergeWithCloud(fbUser, 'merge');
          } else {
            setIsAdmin(false);
          }
        });
      } catch {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, [mergeWithCloud]);

  // Push local changes to cloud when signed in (debounced)
  useEffect(() => {
    if (!user) return;
    const onChanged = () => {
      if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = window.setTimeout(() => {
        void mergeWithCloud(user, 'replace');
      }, 1500);
    };
    window.addEventListener(LIBRARY_CHANGED_EVENT, onChanged);
    return () => {
      window.removeEventListener(LIBRARY_CHANGED_EVENT, onChanged);
      if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
    };
  }, [user, mergeWithCloud]);

  const openAuthModal = useCallback((initialMode: 'login' | 'register' = 'login') => {
    setModalMode(initialMode);
    setAuthError(null);
    setModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setModalOpen(false);
    setAuthError(null);
  }, []);

  const signOutUser = useCallback(async () => {
    const [{ auth }, { signOut }] = await Promise.all([
      import('@/lib/firebaseApp'),
      import('firebase/auth'),
    ]);
    await signOut(auth);
    setIsAdmin(false);
  }, []);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    if (!user) return null;
    try {
      return await user.getIdToken();
    } catch {
      return null;
    }
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setAuthError('Completează emailul și parola.');
      return;
    }
    if (modalMode === 'register' && password.length < 6) {
      setAuthError('Parola trebuie să aibă cel puțin 6 caractere.');
      return;
    }
    setBusy(true);
    try {
      const [{ auth }, fbAuth] = await Promise.all([
        import('@/lib/firebaseApp'),
        import('firebase/auth'),
      ]);
      if (modalMode === 'register') {
        const cred = await fbAuth.createUserWithEmailAndPassword(auth, trimmedEmail, password);
        if (name.trim()) {
          await fbAuth.updateProfile(cred.user, { displayName: name.trim().slice(0, 40) });
          void mergeWithCloud(cred.user, 'replace');
        }
      } else {
        await fbAuth.signInWithEmailAndPassword(auth, trimmedEmail, password);
      }
      setModalOpen(false);
      setPassword('');
    } catch (err) {
      setAuthError(mapUserAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setAuthError(null);
    setGoogleBusy(true);
    try {
      const [{ auth, googleProvider }, { signInWithPopup }] = await Promise.all([
        import('@/lib/firebaseApp'),
        import('firebase/auth'),
      ]);
      await signInWithPopup(auth, googleProvider);
      setModalOpen(false);
    } catch (err) {
      setAuthError(mapUserAuthError(err));
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, isAdmin, openAuthModal, closeAuthModal, signOutUser, getIdToken }}
    >
      {children}

      {modalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={closeAuthModal}
          role="dialog"
          aria-modal="true"
          aria-label="Autentificare cont ZonaFilme"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--zf-border-strong)] bg-[var(--zf-surface)] p-6 shadow-2xl relative space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={closeAuthModal}
              aria-label="Închide"
              className="absolute top-4 right-4 p-1.5 rounded-full text-[var(--zf-muted)] hover:text-[var(--zf-text)] hover:bg-[var(--zf-surface-2)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1 pr-8">
              <h2 className="font-display text-xl font-extrabold text-[var(--zf-text)]">
                {modalMode === 'login' ? 'Intră în contul tău' : 'Creează cont gratuit'}
              </h2>
              <p className="text-xs text-[var(--zf-muted)]">
                Salvează filmele la favorite și continuă vizionarea de pe orice dispozitiv.
              </p>
            </div>

            {/* Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)]">
              <button
                type="button"
                onClick={() => {
                  setModalMode('login');
                  setAuthError(null);
                }}
                className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  modalMode === 'login'
                    ? 'bg-[#f5b800] text-[#111318]'
                    : 'text-[var(--zf-muted)] hover:text-[var(--zf-text)]'
                }`}
              >
                Conectare
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalMode('register');
                  setAuthError(null);
                }}
                className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  modalMode === 'register'
                    ? 'bg-[#f5b800] text-[#111318]'
                    : 'text-[var(--zf-muted)] hover:text-[var(--zf-text)]'
                }`}
              >
                Cont nou
              </button>
            </div>

            {authError && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2.5 text-xs text-rose-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="button"
              disabled={busy || googleBusy}
              onClick={handleGoogle}
              className="w-full h-11 inline-flex items-center justify-center gap-2.5 rounded-xl bg-[var(--zf-surface-2)] hover:bg-[var(--zf-surface-hover)] border border-[var(--zf-border-strong)] text-sm font-semibold text-[var(--zf-text)] transition-colors cursor-pointer disabled:opacity-60"
            >
              {googleBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                </svg>
              )}
              Continuă cu Google
            </button>

            <div className="relative flex items-center">
              <div className="flex-1 border-t border-[var(--zf-border)]" />
              <span className="px-3 text-[11px] text-[var(--zf-muted)]">sau cu email</span>
              <div className="flex-1 border-t border-[var(--zf-border)]" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              {modalMode === 'register' && (
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[var(--zf-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nume afișat (ex: Andrei)"
                    className="w-full h-11 pl-10 pr-3 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
                  />
                </div>
              )}

              <div className="relative">
                <Mail className="w-4 h-4 text-[var(--zf-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Adresa ta de email"
                  autoComplete="email"
                  className="w-full h-11 pl-10 pr-3 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
                />
              </div>

              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--zf-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={modalMode === 'register' ? 'Parolă (min. 6 caractere)' : 'Parolă'}
                  autoComplete={modalMode === 'register' ? 'new-password' : 'current-password'}
                  className="w-full h-11 pl-10 pr-10 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((p) => !p)}
                  aria-label="Arată sau ascunde parola"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--zf-muted)] hover:text-[var(--zf-text)] cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <button
                type="submit"
                disabled={busy || googleBusy}
                className="w-full h-11 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {modalMode === 'login' ? 'Conectează-te' : 'Creează cont'}
              </button>
            </form>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
}
