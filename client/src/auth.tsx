/* eslint-disable @typescript-eslint/no-explicit-any */
import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { api, setToken, getToken, setRefreshToken, clearAuth } from './api';
import type { AppUser } from './access';

interface AuthState {
  token: string | null;
  user: (AppUser & { phone?: string | null }) | null;
  loading: boolean;
  login: (phone: string, code: string) => Promise<{ user: AppUser & { phone?: string | null } }>;
  logout: () => void;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

function normalizeUser(me: any): AppUser & { phone?: string | null } {
  return {
    userId: me?.userId ?? me?.id ?? me?.user?.id,
    phone: me?.phone ?? me?.user?.phone ?? null,
    role: me?.role,
    permissions: Array.isArray(me?.permissions) ? me.permissions : [],
    companyId: me?.companyId ?? me?.company?.id ?? null,
    company: me?.company ?? null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(getToken());
  const [user, setUser] = useState<(AppUser & { phone?: string | null }) | null>(null);
  const [loading, setLoading] = useState<boolean>(!!getToken());

  async function refreshMe() {
    const currentToken = getToken();
    if (!currentToken) {
      setUser(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const me = await api('/auth/me');
      if (getToken() !== currentToken) return;
      setUser(normalizeUser(me));
    } catch {
      if (getToken() !== currentToken) return;
      clearAuth();
      setTokenState(null);
      setUser(null);
    } finally {
      if (getToken() === currentToken) setLoading(false);
    }
  }

  useEffect(() => {
    void refreshMe();
  }, [token]);

  async function login(phone: string, code: string) {
    const data = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone, code }),
    });
    setToken(data.accessToken);
    setRefreshToken(data.refreshToken);
    setTokenState(data.accessToken);
    // Fetch /auth/me as the source of truth (includes company status).
    const me = await api('/auth/me', { method: 'GET' });
    const normalized = normalizeUser(me);
    setUser(normalized);
    setLoading(false);
    return { user: normalized };
  }

  function logout() {
    api('/auth/logout', { method: 'POST' }).catch(() => {});
    clearAuth();
    setTokenState(null);
    setUser(null);
    setLoading(false);
  }

  return (
    <AuthContext.Provider value={{ token, user, loading, login, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
