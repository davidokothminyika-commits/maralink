/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function CompaniesPage() {
  const [items, setItems] = useState<any[]>([]);
  const [name, setName] = useState('');

  async function load() {
    setItems(await api('/companies'));
  }
  useEffect(() => { load(); }, []);

  async function create() {
    await api('/companies', { method: 'POST', body: JSON.stringify({ name }) });
    setName('');
    load();
  }
  async function action(id: string, a: string) {
    await api(`/companies/${id}/${a}`, { method: 'POST' });
    load();
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Companies</h1>
      <div className="flex gap-2">
        <input className="rounded border p-2" placeholder="Company name" value={name} onChange={e => setName(e.target.value)} />
        <button onClick={create} className="rounded bg-brand px-4 py-2 text-white">Create</button>
      </div>
      <ul className="space-y-2">
        {items.map((c: any) => (
          <li key={c.id} className="rounded border p-3">
            <div className="flex items-center justify-between">
              <span className="font-medium">{c.name}</span>
              <span className="text-sm text-muted">{c.status}</span>
            </div>
            <div className="mt-2 flex gap-2 text-sm">
              <button onClick={() => action(c.id, 'submit')} className="rounded border px-2 py-1">Submit</button>
              <button onClick={() => action(c.id, 'review')} className="rounded border px-2 py-1">Review</button>
              <button onClick={() => action(c.id, 'approve')} className="rounded border px-2 py-1">Approve</button>
              <button onClick={() => action(c.id, 'reject')} className="rounded border px-2 py-1">Reject</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}