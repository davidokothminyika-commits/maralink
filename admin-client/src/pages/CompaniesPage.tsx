/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';

export default function CompaniesPage() {
  const { refreshMe } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setItems(await api('/companies'));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  async function create() {
    setSaving(true);
    setMsg('');
    setError('');
    try {
      await api('/companies', { method: 'POST', body: JSON.stringify({ name }) });
      setName('');
      setMsg('Company created');
      await refreshMe();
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
      await api(`/companies/${id}/${a}`, { method: 'POST' });
      setMsg(`Company ${a} done`);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Companies</h1>
      <div className="flex gap-2">
        <input className="rounded border p-2" placeholder="Company name" value={name} onChange={e => setName(e.target.value)} />
        <button onClick={create} disabled={saving || !name.trim()} className="rounded bg-brand px-4 py-2 text-white disabled:opacity-50">{saving ? 'Saving...' : 'Create'}</button>
      </div>
      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {items.map((c: any) => (
          <li key={c.id} className="rounded border p-3">
            <div className="flex items-center justify-between">
              <span className="font-medium">{c.name}</span>
              <span className="text-sm text-muted">{c.status}</span>
            </div>
            <div className="mt-2 flex gap-2 text-sm">
              <button onClick={() => action(c.id, 'submit')} disabled={busyId === c.id + 'submit'} className="rounded border px-2 py-1 disabled:opacity-50">Submit</button>
              <button onClick={() => action(c.id, 'review')} disabled={busyId === c.id + 'review'} className="rounded border px-2 py-1 disabled:opacity-50">Review</button>
              <button onClick={() => action(c.id, 'approve')} disabled={busyId === c.id + 'approve'} className="rounded border px-2 py-1 disabled:opacity-50">Approve</button>
              <button onClick={() => action(c.id, 'reject')} disabled={busyId === c.id + 'reject'} className="rounded border px-2 py-1 disabled:opacity-50">Reject</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
