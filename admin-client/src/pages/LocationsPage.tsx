/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function LocationsPage() {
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

  async function create() {
    setSaving(true);
    setMsg('');
    setError('');
    try {
      await api('/locations', { method: 'POST', body: JSON.stringify({ name }) });
      setName('');
      setMsg('Location created');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  async function approve(id: string) {
    setMsg('');
    setError('');
    try {
      const reason = window.prompt('Reason (optional)') ?? undefined;
      await api(`/locations/${id}/approve`, { method: 'POST', body: JSON.stringify({ reason }) });
      setMsg('Approved');
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function reject(id: string) {
    setMsg('');
    setError('');
    try {
      const reason = window.prompt('Reason (optional)') ?? undefined;
      await api(`/locations/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) });
      setMsg('Rejected');
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Locations / Stops</h1>
      <p className="text-sm text-muted">
        Admins may add towns/stops directly. Stop requests from operators require review.
      </p>
      <div className="flex gap-2">
        <input
          className="rounded border p-2"
          placeholder="New location"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          onClick={create}
          disabled={saving}
          className="rounded bg-brand px-4 py-2 text-white disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Create'}
        </button>
      </div>
      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {items.map((l: any) => (
          <li key={l.id} className="rounded border p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <span>
                  {l.name} <span className="text-xs text-muted">({l.status})</span>
                </span>
                {l.requestedByUserId && (
                  <div className="text-xs text-muted">
                    Requested by: {l.requestedByUserId}
                    {l.requestedByCompanyId ? ` (company ${l.requestedByCompanyId})` : ''}
                  </div>
                )}
                {l.createdByUserId && (
                  <div className="text-xs text-muted">Created by admin: {l.createdByUserId}</div>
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
              </div>
              <div className="flex gap-2">
                {l.status === 'PENDING' && (
                  <>
                    <button onClick={() => approve(l.id)} className="rounded border px-2 py-1">
                      Approve
                    </button>
                    <button onClick={() => reject(l.id)} className="rounded border px-2 py-1">
                      Reject
                    </button>
                  </>
                )}
                {l.status !== 'PENDING' && (
                  <span className="text-xs text-muted">No actions available</span>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
