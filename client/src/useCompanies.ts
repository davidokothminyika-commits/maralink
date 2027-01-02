/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from './api';
import { useAuth } from './auth';
import { hasAnyPermission } from './access';

export function useCompanies() {
  const { user } = useAuth();
  const [companies, setCompanies] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isPlatform = false;
  // S4: OPERATIONS needs company context for routes/trips/fleet/fare/assignments; allow any company-work read.
  const canList = hasAnyPermission(user, [
    'operator:read',
    'system:read',
    'staff:read',
    'fleet:read',
    'company_document:read',
    'route:propose',
    'route:approve',
    'fare:propose',
    'fare:approve',
    'trip:manage',
    'trip:read',
    'trip:assign',
    'location:manage',
  ]);

  async function load() {
    if (!canList) {
      setCompanies([]);
      setSelectedId('');
      return;
    }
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
    void load();
  }, [user?.userId, user?.companyId, user?.role, canList]);

  const selectedCompany = companies.find((c: any) => c.id === selectedId) ?? null;

  return {
    companies,
    selectedId,
    setSelectedId,
    selectedCompany,
    isPlatform,
    loading,
    error,
    reload: load,
  };
}
