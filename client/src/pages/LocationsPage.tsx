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
    try { setItems(await api('/locations')); } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function create() {
    setSaving(true); setMsg(''); setError('');
    try {
      await api('/locations', { method: 'POST', body: JSON.stringify({ name }) });
      setName(''); setMsg('Location created'); await load();
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }
  // Admin approval/rejection is handled in the admin client, not the public client.

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Locations</h1>
      <div className="flex gap-2">
        <input className="rounded border p-2" placeholder="New location" value={name} onChange={e => setName(e.target.value)} />
        <button onClick={create} disabled={saving} className="rounded bg-brand px-4 py-2 text-white disabled:opacity-50">{saving ? 'Saving...' : 'Create'}</button>
      </div>
      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {items.map((l: any) => (
          <li key={l.id} className="flex items-center justify-between rounded border p-3">
            <span>{l.name} <span className="text-xs text-muted">({l.status})</span></span>
            <span className="text-xs text-muted">{l.status === 'PENDING' ? 'Pending approval' : ''}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}