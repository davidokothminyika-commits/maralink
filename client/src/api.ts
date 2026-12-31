/* eslint-disable @typescript-eslint/no-explicit-any */
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ??
  (import.meta.env.DEV ? '/api/v1' : 'http://127.0.0.1:4000/api/v1');

const TOKEN_KEY = 'maralink_token';
const REFRESH_KEY = 'maralink_refresh_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(t: string | null) {
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
}
export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_KEY);
}
export function setRefreshToken(t: string | null) {
  if (t) localStorage.setItem(REFRESH_KEY, t);
  else localStorage.removeItem(REFRESH_KEY);
}
export function clearAuth() {
  setToken(null);
  setRefreshToken(null);
}

function redirectToLogin() {
  clearAuth();
  if (typeof window !== 'undefined') window.location.href = '/login';
}

let refreshPromise: Promise<string | null> | null = null;

async function tryRefresh(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const rt = getRefreshToken();
    if (!rt) return null;
    try {
      const res = await fetch(`${API_BASE_URL}${pathJoin('/auth/refresh')}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: rt }),
      });
      if (!res.ok) return null;
      const body = await res.json().catch(() => ({}));
      const data = (body as any)?.data;
      if (!data?.accessToken) return null;
      setToken(data.accessToken);
      if (data.refreshToken) setRefreshToken(data.refreshToken);
      return data.accessToken as string;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

function pathJoin(p: string): string {
  // API_BASE_URL may already end with /api/v1; ensure single slash.
  return p.startsWith('/') ? p : '/' + p;
}

export async function api(path: string, options: RequestInit = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers as any) },
  });

  if (res.status === 401) {
    if (getRefreshToken()) {
      const newToken = await tryRefresh();
      if (newToken) {
        const retryHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
        retryHeaders['Authorization'] = `Bearer ${newToken}`;
        res = await fetch(`${API_BASE_URL}${path}`, {
          ...options,
          headers: { ...retryHeaders, ...(options.headers as any) },
        });
      } else {
        redirectToLogin();
        throw new Error('Session expired');
      }
    } else {
      redirectToLogin();
      throw new Error('Session expired');
    }
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (body as any)?.error?.message ?? res.statusText;
    if (res.status === 401) {
      redirectToLogin();
    }
    const error = new Error(err) as Error & { status?: number; code?: string };
    error.status = res.status;
    error.code = (body as any)?.error?.code;
    throw error;
  }
  return (body as any)?.data;
}

/**
 * Download an authenticated binary response (e.g. a ticket PDF) and save it.
 * The auth token lives in localStorage, so a plain <a href> cannot authenticate.
 */
export async function downloadFile(path: string, filename: string): Promise<void> {
  const token = getToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
