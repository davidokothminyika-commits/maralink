/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from './api';
import { useAuth } from './auth';

export function useCompanies() {
  const { user } = useAuth();
  const [companies, setCompanies] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = user?.role === 'ADMINISTRATOR';
  const isPlatform = user?.role === 'ADMINISTRATOR' || user?.role === 'FINANCE';
  const isOperations = user?.role === 'OPERATIONS';

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const data = await api('/companies');
      const list = Array.isArray(data) ? data : [];
      setCompanies(list);
      setSelectedId((prev) => {
        if (prev && list.some((c: any) => c.id === prev)) return prev;
        // Operators always work in the company linked to their account.
        if (user?.companyId && list.some((c: any) => c.id === user.companyId)) {
          return user.companyId;
        }
        return list.length > 0 ? list[0].id : '';
      });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!user) {
      setCompanies([]);
      setSelectedId('');
      setError(null);
      setLoading(false);
      return;
    }
    load();
  }, [user?.id, user?.userId, user?.companyId, user?.role]);

  const selectedCompany = companies.find((c: any) => c.id === selectedId) ?? null;

  return {
    companies,
    selectedId,
    setSelectedId,
    selectedCompany,
    isAdmin,
    isPlatform,
    isOperations,
    loading,
    error,
    reload: load,
  };
}

