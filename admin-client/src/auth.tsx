/* eslint-disable @typescript-eslint/no-explicit-any */
import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { api, setToken, getToken, setRefreshToken, clearAuth } from './api';

interface AuthState {
  token: string | null;
  user: any;
  login: (phone: string, code: string, totpCode?: string, recoveryCode?: string) => Promise<any>;
  logout: () => void;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(getToken());
  const [user, setUser] = useState<any>(null);

  async function refreshMe() {
    const currentToken = getToken();
    if (!currentToken) {
      setUser(null);
      return;
    }
    try {
      const me = await api('/auth/me');
      const latestToken = getToken();
      if (latestToken && latestToken !== currentToken) {
        // The API wrapper refreshed the access token while loading /me.
        setTokenState(latestToken);
      }
      setUser(me);
    } catch {
      if (getToken() !== currentToken) return;
      clearAuth();
      setTokenState(null);
      setUser(null);
    }
  }

  useEffect(() => {
    refreshMe();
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
    return data;
  }

  function logout() {
    api('/auth/logout', { method: 'POST' }).catch(() => {});
    clearAuth();
    setTokenState(null);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ token, user, login, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
