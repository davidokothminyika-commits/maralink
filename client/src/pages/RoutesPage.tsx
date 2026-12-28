/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function RoutesPage() {
  const [companyId, setCompanyId] = useState('');
  const [routes, setRoutes] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [origin, setOrigin] = useState('');
  const [dest, setDest] = useState('');

  async function load() {
    if (!companyId) return;
    setRoutes(await api(`/companies/${companyId}/routes`));
    setLocations(await api('/locations'));
  }
  useEffect(() => { load(); }, [companyId]);

  async function create() {
    await api(`/companies/${companyId}/routes`, { method: 'POST', body: JSON.stringify({ originLocationId: origin, destinationLocationId: dest }) });
    load();
  }
  async function action(id: string, a: string) {
    await api(`/routes/${id}/${a}`, { method: 'POST' });
    load();
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Routes</h1>
      <input className="rounded border p-2" placeholder="Company ID" value={companyId} onChange={e => setCompanyId(e.target.value)} />
      <div className="flex gap-2">
        <select className="rounded border p-2" value={origin} onChange={e => setOrigin(e.target.value)}>
          <option value="">Origin</option>
          {locations.map((l: any) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <select className="rounded border p-2" value={dest} onChange={e => setDest(e.target.value)}>
          <option value="">Destination</option>
          {locations.map((l: any) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <button onClick={create} className="rounded bg-brand px-4 py-2 text-white">Create route</button>
      </div>
      <ul className="space-y-2">
        {routes.map((r: any) => (
          <li key={r.id} className="rounded border p-3">
            <div>{r.originLocation?.name} → {r.destinationLocation?.name} <span className="text-xs text-muted">({r.status})</span></div>
            <div className="mt-2 flex gap-2 text-sm">
              <button onClick={() => action(r.id, 'submit')} className="rounded border px-2 py-1">Submit</button>
              <button onClick={() => action(r.id, 'review')} className="rounded border px-2 py-1">Review</button>
              <button onClick={() => action(r.id, 'approve')} className="rounded border px-2 py-1">Approve</button>
              <button onClick={() => action(r.id, 'reject')} className="rounded border px-2 py-1">Reject</button>
              <button onClick={() => action(r.id, 'publish')} className="rounded border px-2 py-1">Publish</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}