/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useCompanies } from '../useCompanies';

export default function LocationsPage() {
  const {
    companies,
    selectedId: companyId,
    setSelectedId: setCompanyId,
    selectedCompany,
    isPlatform,
    loading: cLoading,
    error: cError,
  } = useCompanies();
  const [items, setItems] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setItems(await api('/locations'));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function requestStop() {
    if (!companyId) {
      setError('Select a company first');
      return;
    }
    setSaving(true);
    setMsg('');
    setError('');
    try {
      await api('/locations/request', {
        method: 'POST',
        body: JSON.stringify({ name, companyId }),
      });
      setName('');
      setMsg('Stop request submitted. Waiting for Maralink review.');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Stops</h1>
      <p className="text-sm text-muted">Request a new stop/town. Maralink reviews stop requests.</p>
      <div>
        {isPlatform ? (
          <>
            <label className="text-sm" htmlFor="loc-company">
              Company
            </label>
            <select
              id="loc-company"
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
        {cError && <p className="text-sm text-red-600">{cError}</p>}
      </div>
      <div className="flex gap-2">
        <input
          className="rounded border p-2"
          placeholder="New stop/town name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          onClick={requestStop}
          disabled={saving || !name.trim()}
          className="rounded bg-brand px-4 py-2 text-white disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Request stop'}
        </button>
      </div>
      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {items.map((l: any) => (
          <li key={l.id} className="rounded border p-3">
            <div>
              {l.name} <span className="text-xs text-muted">({l.status})</span>
            </div>
            {l.status === 'PENDING' && (
              <div className="text-xs text-muted">
                Waiting for Maralink review / Inasubiri ukaguzi wa Maralink
              </div>
            )}
            {l.requestedByUserId && (
              <div className="text-xs text-muted">Requested by: {l.requestedByUserId}</div>
            )}
            {(l.approvedBy || l.rejectedByUserId) && (
              <div className="text-xs text-muted">
                Decision by: {l.approvedBy || l.rejectedByUserId}
                {l.approvedAt || l.rejectedAt
                  ? ` · ${new Date(l.approvedAt || l.rejectedAt).toLocaleString()}`
                  : ''}
                {l.decisionReason ? ` · ${l.decisionReason}` : ''}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
