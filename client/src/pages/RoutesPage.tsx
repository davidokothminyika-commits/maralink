/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useCompanies } from '../useCompanies';

export default function RoutesPage() {
  const {
    companies,
    selectedId: companyId,
    setSelectedId: setCompanyId,
    selectedCompany,
    isPlatform,
    loading: cLoading,
    error: cError,
  } = useCompanies();
  const [routes, setRoutes] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [origin, setOrigin] = useState('');
  const [dest, setDest] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      setRoutes(await api(`/companies/${companyId}/routes`));
      setLocations(await api('/locations'));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, [companyId]);

  async function create() {
    setSaving(true);
    setMsg('');
    setError('');
    try {
      const route = await api(`/companies/${companyId}/routes`, {
        method: 'POST',
        body: JSON.stringify({ originLocationId: origin, destinationLocationId: dest }),
      });
      // Add origin and destination stops automatically.
      await api(`/routes/${route.id}/stops`, {
        method: 'POST',
        body: JSON.stringify({ locationId: origin, sequence: 1, stopType: 'ORIGIN' }),
      });
      await api(`/routes/${route.id}/stops`, {
        method: 'POST',
        body: JSON.stringify({ locationId: dest, sequence: 2, stopType: 'DESTINATION' }),
      });
      setOrigin('');
      setDest('');
      setMsg('Route created');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  async function action(id: string, a: string) {
    setBusyId(id + a);
    setMsg('');
    setError('');
    try {
      await api(`/routes/${id}/${a}`, { method: 'POST' });
      setMsg(`Route ${a} done`);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Routes</h1>
      <div>
        {isPlatform ? (
          <>
            <label className="text-sm" htmlFor="routes-company">
              Company
            </label>
            <select
              id="routes-company"
              className="ml-2 rounded border p-2"
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
            >
              <option value="">Select company</option>
              {companies.map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </>
        ) : (
          <p className="text-sm">
            Company: {selectedCompany?.name ?? (cLoading ? 'Loading...' : 'No company')}
          </p>
        )}
        {cLoading && <span className="ml-2 text-sm text-muted">Loading companies...</span>}
        {cError && <p className="text-sm text-red-600">{cError}</p>}
      </div>
      <div className="flex gap-2">
        <select
          className="rounded border p-2"
          aria-label="Origin"
          value={origin}
          onChange={(e) => setOrigin(e.target.value)}
        >
          <option value="">Origin</option>
          {locations.map((l: any) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <select
          className="rounded border p-2"
          aria-label="Destination"
          value={dest}
          onChange={(e) => setDest(e.target.value)}
        >
          <option value="">Destination</option>
          {locations.map((l: any) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <button
          onClick={create}
          disabled={saving || !companyId || !origin || !dest}
          className="rounded bg-brand px-4 py-2 text-white disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Create route'}
        </button>
      </div>
      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {routes.map((r: any) => (
          <li key={r.id} className="rounded border p-3">
            <div>
              {r.originLocation?.name} → {r.destinationLocation?.name}{' '}
              <span className="text-xs text-muted">({r.status})</span>
            </div>
            {(r.status === 'SUBMITTED' || r.status === 'UNDER_REVIEW') && (
              <div className="text-xs text-muted mt-1">
                Waiting for Maralink review / Inasubiri ukaguzi wa Maralink
              </div>
            )}
            {r.submittedByUserId && (
              <div className="text-xs text-muted">
                Submitted by: {r.submittedByUserId}
                {r.submittedAt ? ` · ${new Date(r.submittedAt).toLocaleString()}` : ''}
              </div>
            )}
            {r.reviewedByUserId && (
              <div className="text-xs text-muted">
                Decision by: {r.reviewedByUserId}
                {r.reviewedAt ? ` · ${new Date(r.reviewedAt).toLocaleString()}` : ''}
                {r.decisionReason ? ` · ${r.decisionReason}` : ''}
              </div>
            )}
            <div className="mt-2 flex gap-2 text-sm">
              {r.status === 'DRAFT' && (
                <button
                  onClick={() => action(r.id, 'submit')}
                  disabled={busyId === r.id + 'submit'}
                  className="rounded border px-2 py-1 disabled:opacity-50"
                >
                  Submit
                </button>
              )}
              {r.status === 'APPROVED' && (
                <button
                  onClick={() => action(r.id, 'publish')}
                  disabled={busyId === r.id + 'publish'}
                  className="rounded border px-2 py-1 disabled:opacity-50"
                >
                  Publish
                </button>
              )}
              {(r.status === 'REJECTED' || r.status === 'PUBLISHED') && (
                <span className="text-xs text-muted">No actions available</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
