/* eslint-disable @typescript-eslint/no-explicit-any */
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:4000/api/v1';

export function getToken(): string | null {
  return localStorage.getItem('maralink_token');
}
export function setToken(t: string | null) {
  if (t) localStorage.setItem('maralink_token', t);
  else localStorage.removeItem('maralink_token');
}

export async function api(path: string, options: RequestInit = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers: { ...headers, ...(options.headers as any) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (body as any)?.error?.message ?? res.statusText;
    throw new Error(err);
  }
  return (body as any)?.data;
}