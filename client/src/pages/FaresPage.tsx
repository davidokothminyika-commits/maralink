/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useCompanies } from '../useCompanies';

export default function FaresPage() {
  const {
    companies,
    selectedId: companyId,
    setSelectedId: setCompanyId,
    selectedCompany,
    isPlatform,
    loading: cLoading,
    error: cError,
  } = useCompanies();
  const [fares, setFares] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [routeId, setRouteId] = useState('');
  const [origin, setOrigin] = useState('');
  const [dest, setDest] = useState('');
  const [amount, setAmount] = useState(1000);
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
      setFares(await api(`/companies/${companyId}/fares`));
      setRoutes(await api(`/companies/${companyId}/routes`));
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
      await api(`/companies/${companyId}/fares`, {
        method: 'POST',
        body: JSON.stringify({
          routeId,
          originLocationId: origin,
          destinationLocationId: dest,
          amount,
          currency: 'KES',
        }),
      });
      setMsg('Fare created');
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
      await api(`/fares/${id}/${a}`, { method: 'POST' });
      setMsg(`Fare ${a} done`);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusyId('');
    }
  }

  const locMap = new Map<string, any>();
  for (const r of routes) {
    for (const l of [r.originLocation, r.destinationLocation]) {
      if (l && !locMap.has(l.id)) locMap.set(l.id, l);
    }
  }
  const locs = Array.from(locMap.values());

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Fares</h1>
      <div>
        {isPlatform ? (
          <>
            <label className="text-sm" htmlFor="fares-company">
              Company
            </label>
            <select
              id="fares-company"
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
      <div className="flex flex-wrap gap-2">
        <select
          className="rounded border p-2"
          aria-label="Route"
          value={routeId}
          onChange={(e) => setRouteId(e.target.value)}
        >
          <option value="">Route</option>
          {routes.map((r: any) => (
            <option key={r.id} value={r.id}>
              {r.originLocation?.name}→{r.destinationLocation?.name}
            </option>
          ))}
        </select>
        <select
          className="rounded border p-2"
          aria-label="Origin"
          value={origin}
          onChange={(e) => setOrigin(e.target.value)}
        >
          <option value="">Origin</option>
          {locs.map((l: any) => (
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
          {locs.map((l: any) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <input
          type="number"
          className="rounded border p-2"
          aria-label="Amount (KES)"
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
        />
        <button
          onClick={create}
          disabled={saving || !companyId || !routeId || !origin || !dest || !(amount > 0)}
          className="rounded bg-brand px-4 py-2 text-white disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Create fare'}
        </button>
      </div>
      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {fares.map((f: any) => (
          <li key={f.id} className="rounded border p-3">
            <div>
              {f.originLocation?.name} → {f.destinationLocation?.name}: KES {f.amount}{' '}
              <span className="text-xs text-muted">({f.status})</span>
            </div>
            {(f.status === 'SUBMITTED' || f.status === 'UNDER_REVIEW') && (
              <div className="text-xs text-muted mt-1">
                Waiting for Maralink review / Inasubiri ukaguzi wa Maralink
              </div>
            )}
            {f.submittedByUserId && (
              <div className="text-xs text-muted">
                Submitted by: {f.submittedByUserId}
                {f.submittedAt ? ` · ${new Date(f.submittedAt).toLocaleString()}` : ''}
              </div>
            )}
            {f.reviewedByUserId && (
              <div className="text-xs text-muted">
                Decision by: {f.reviewedByUserId}
                {f.reviewedAt ? ` · ${new Date(f.reviewedAt).toLocaleString()}` : ''}
                {f.decisionReason ? ` · ${f.decisionReason}` : ''}
              </div>
            )}
            <div className="mt-2 flex gap-2 text-sm">
              {f.status === 'DRAFT' && (
                <button
                  onClick={() => action(f.id, 'submit')}
                  disabled={busyId === f.id + 'submit'}
                  className="rounded border px-2 py-1 disabled:opacity-50"
                >
                  Submit
                </button>
              )}
              {(f.status === 'APPROVED' || f.status === 'REJECTED') && (
                <span className="text-xs text-muted">No actions available</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
