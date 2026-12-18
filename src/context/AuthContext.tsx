import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, firebaseLogOut, signInWithGoogle } from '../lib/firebase';
import { apiFetch, getMemorySessionToken, setMemorySessionToken } from '../lib/api';
import type { AuthUser, UserRole, VerificationNotice } from '../types/trustlend';

export interface PendingGoogleProfile {
  email: string;
  fullName: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  pendingGoogle: PendingGoogleProfile | null;
  initialVerificationNotice: VerificationNotice | null;
  clearVerificationNotice: () => void;
  setUserDirect: (user: AuthUser | null) => void;
  refreshUser: () => Promise<AuthUser | null>;
  login: (identifier: string, password: string, expectedRole?: UserRole) => Promise<AuthUser>;
  register: (payload: Record<string, unknown>) => Promise<AuthUser>;
  claimPrivileged: (role: 'admin' | 'auditor', email: string, password: string, confirmPassword: string) => Promise<AuthUser>;
  loginWithGoogle: () => Promise<{ status: 'authenticated'; user: AuthUser } | { status: 'needs_onboarding' }>;
  completeGoogleOnboarding: (payload: {
    role: 'borrower' | 'lender';
    fullName: string;
    phone: string;
    address: string;
    occupation: string;
    lenderCategory?: 'individual' | 'institution';
  }) => Promise<AuthUser>;
  cancelGoogleOnboarding: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingGoogle, setPendingGoogle] = useState<PendingGoogleProfile | null>(null);
  const [initialVerificationNotice, setInitialVerificationNotice] = useState<VerificationNotice | null>(null);

  const syncFirebaseUser = useCallback(async (idToken: string) => {
    const res = await apiFetch<
      | { status: 'authenticated'; user: AuthUser }
      | { status: 'needs_onboarding'; email: string; fullName: string }
    >('/api/auth/firebase-sync', {
      method: 'POST',
      body: {},
      tokenOverride: idToken,
    });
    if (res.status === 'authenticated') {
      setPendingGoogle(null);
      setUser(res.user);
    } else {
      setUser(null);
      setPendingGoogle({ email: res.email, fullName: res.fullName });
    }
    return res;
  }, []);

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (getMemorySessionToken()) {
        setLoading(false);
        return;
      }
      if (!fbUser) {
        setUser(null);
        setPendingGoogle(null);
        setLoading(false);
        return;
      }
      try {
        const token = await fbUser.getIdToken();
        if (active) await syncFirebaseUser(token);
      } catch (err) {
        console.error('Firebase session sync failed:', err);
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [syncFirebaseUser]);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/me');
      setUser(res.user);
      return res.user;
    } catch {
      return null;
    }
  }, []);

  const login = useCallback(async (identifier: string, password: string, expectedRole?: UserRole) => {
    const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: { identifier, password, expectedRole },
      tokenOverride: null,
    });
    setMemorySessionToken(res.token);
    setPendingGoogle(null);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(async (payload: Record<string, unknown>) => {
    const res = await apiFetch<{ token: string; user: AuthUser; verificationNotice?: VerificationNotice }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: payload,
        tokenOverride: null,
      },
    );
    setMemorySessionToken(res.token);
    setPendingGoogle(null);
    setUser(res.user);
    if (res.verificationNotice) {
      setInitialVerificationNotice(res.verificationNotice);
    }
    return res.user;
  }, []);

  const claimPrivileged = useCallback(
    async (role: 'admin' | 'auditor', email: string, password: string, confirmPassword: string) => {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/claim-privileged', {
        method: 'POST',
        body: { role, email, password, confirmPassword },
        tokenOverride: null,
      });
      setMemorySessionToken(res.token);
      setPendingGoogle(null);
      setUser(res.user);
      return res.user;
    },
    [],
  );

  const loginWithGoogle = useCallback(async () => {
    setMemorySessionToken(null);
    const cred = await signInWithGoogle();
    const idToken = await cred.user.getIdToken();
    const res = await syncFirebaseUser(idToken);
    if (res.status === 'authenticated') {
      return { status: 'authenticated' as const, user: res.user };
    }
    return { status: 'needs_onboarding' as const };
  }, [syncFirebaseUser]);

  const completeGoogleOnboarding = useCallback(
    async (payload: {
      role: 'borrower' | 'lender';
      fullName: string;
      phone: string;
      address: string;
      occupation: string;
      lenderCategory?: 'individual' | 'institution';
    }) => {
      const fbUser = auth.currentUser;
      if (!fbUser) throw new Error('Google sign-in session expired. Please try again.');
      const idToken = await fbUser.getIdToken();
      const res = await apiFetch<{ status: 'authenticated'; user: AuthUser }>('/api/auth/firebase-sync', {
        method: 'POST',
        body: payload,
        tokenOverride: idToken,
      });
      setPendingGoogle(null);
      setUser(res.user);
      return res.user;
    },
    [],
  );

  const cancelGoogleOnboarding = useCallback(async () => {
    setPendingGoogle(null);
    setMemorySessionToken(null);
    try {
      await firebaseLogOut();
    } catch {
      // ignore
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      if (getMemorySessionToken() || auth.currentUser) {
        await apiFetch('/api/auth/logout', { method: 'POST' });
      }
    } catch {
      // ignore network failure on sign-out
    }
    setMemorySessionToken(null);
    setPendingGoogle(null);
    setInitialVerificationNotice(null);
    setUser(null);
    try {
      await firebaseLogOut();
    } catch {
      // ignore
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        pendingGoogle,
        initialVerificationNotice,
        clearVerificationNotice: () => setInitialVerificationNotice(null),
        setUserDirect: setUser,
        refreshUser,
        login,
        register,
        claimPrivileged,
        loginWithGoogle,
        completeGoogleOnboarding,
        cancelGoogleOnboarding,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
