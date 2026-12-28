/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function LocationsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [name, setName] = useState('');
  async function load() { setItems(await api('/locations')); }
  useEffect(() => { load(); }, []);
  async function create() {
    await api('/locations', { method: 'POST', body: JSON.stringify({ name }) });
    setName(''); load();
  }
  const [msg, setMsg] = useState('');
  async function approve(id: string) { try { await api(`/locations/${id}/approve`, { method: 'POST' }); setMsg('Approved'); load(); } catch (e: any) { setMsg(e.message); } }
  async function reject(id: string) { try { await api(`/locations/${id}/reject`, { method: 'POST' }); setMsg('Rejected'); load(); } catch (e: any) { setMsg(e.message); } }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Locations</h1>
      <div className="flex gap-2">
        <input className="rounded border p-2" placeholder="New location" value={name} onChange={e => setName(e.target.value)} />
        <button onClick={create} className="rounded bg-brand px-4 py-2 text-white">Create (admin)</button>
      </div>
      <ul className="space-y-2">
        {items.map((l: any) => (
          <li key={l.id} className="flex items-center justify-between rounded border p-3">
            <span>{l.name} <span className="text-xs text-muted">({l.status})</span></span>
            <div className="flex gap-2 text-sm">
              <button onClick={() => approve(l.id)} className="rounded border px-2 py-1">Approve</button>
              <button onClick={() => reject(l.id)} className="rounded border px-2 py-1">Reject</button>
            </div>
          </li>
        ))}
      </ul>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
    </div>
  );
}