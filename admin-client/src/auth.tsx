/* eslint-disable @typescript-eslint/no-explicit-any */
import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { api, setToken, getToken, getRefreshToken, setRefreshToken, clearAuth } from './api';

interface AuthState {
  token: string | null;
  user: any;
  loading: boolean;
  login: (phone: string, code: string, totpCode?: string, recoveryCode?: string) => Promise<any>;
  logout: () => void;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

function isJwtExpired(token: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const payload = JSON.parse(atob(parts[1]!.replace(/-/g, '+').replace(/_/g, '/')));
    if (typeof payload.exp !== 'number') return false;
    return payload.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(getToken());
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(!!getToken());

  async function refreshMe() {
    const currentToken = getToken();
    if (!currentToken) {
      setUser(null);
      setLoading(false);
      return;
    }
    // On the login page, clear stale local auth without making API calls that
    // can produce browser console errors (401/500) for expired sessions.
    if (typeof window !== 'undefined' && window.location.pathname === '/login') {
      clearAuth();
      setTokenState(null);
      setUser(null);
      setLoading(false);
      return;
    }
    // Avoid a doomed /auth/me call when both tokens are clearly unusable.
    if (isJwtExpired(currentToken) && !getRefreshToken()) {
      clearAuth();
      setTokenState(null);
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api('/auth/me');
      const latestToken = getToken();
      if (latestToken && latestToken !== currentToken) {
        setTokenState(latestToken);
      }
      setUser(me);
    } catch {
      if (getToken() !== currentToken) return;
      clearAuth();
      setTokenState(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshMe();
  }, [token]);

  async function login(
    phone: string,
    code: string,
    totpCode?: string,
    recoveryCode?: string,
  ): Promise<any> {
    const data = await api('/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone, code, totpCode, recoveryCode }),
    });
    setToken(data.accessToken);
    setRefreshToken(data.refreshToken);
    setTokenState(data.accessToken);
    setUser({
      ...data.user,
      userId: data.user?.id,
      role: data.role,
      permissions: data.permissions,
      companyId: data.companyId ?? data.user?.companyId ?? null,
      officeId: data.officeId ?? data.user?.officeId ?? null,
      totpEnabled: data.totpEnabled,
      totpSetupRequired: data.totpSetupRequired,
    });
    setLoading(false);
    return data;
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
