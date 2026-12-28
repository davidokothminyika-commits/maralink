/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function FaresPage() {
  const [companyId, setCompanyId] = useState('');
  const [fares, setFares] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [routeId, setRouteId] = useState('');
  const [origin, setOrigin] = useState('');
  const [dest, setDest] = useState('');
  const [amount, setAmount] = useState(1000);

  async function load() {
    if (!companyId) return;
    setFares(await api(`/companies/${companyId}/fares`));
    setRoutes(await api(`/companies/${companyId}/routes`));
  }
  useEffect(() => { load(); }, [companyId]);

  async function create() {
    await api(`/companies/${companyId}/fares`, { method: 'POST', body: JSON.stringify({ routeId, originLocationId: origin, destinationLocationId: dest, amount }) });
    load();
  }
  async function action(id: string, a: string) {
    await api(`/fares/${id}/${a}`, { method: 'POST' });
    load();
  }

  const locs = routes.flatMap((r: any) => [r.originLocation, r.destinationLocation]).filter(Boolean);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Fares</h1>
      <input className="rounded border p-2" placeholder="Company ID" value={companyId} onChange={e => setCompanyId(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <select className="rounded border p-2" value={routeId} onChange={e => setRouteId(e.target.value)}>
          <option value="">Route</option>
          {routes.map((r: any) => <option key={r.id} value={r.id}>{r.originLocation?.name}→{r.destinationLocation?.name}</option>)}
        </select>
        <select className="rounded border p-2" value={origin} onChange={e => setOrigin(e.target.value)}>
          <option value="">Origin</option>
          {locs.map((l: any) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <select className="rounded border p-2" value={dest} onChange={e => setDest(e.target.value)}>
          <option value="">Destination</option>
          {locs.map((l: any) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <input type="number" className="rounded border p-2" value={amount} onChange={e => setAmount(Number(e.target.value))} />
        <button onClick={create} className="rounded bg-brand px-4 py-2 text-white">Create fare</button>
      </div>
      <ul className="space-y-2">
        {fares.map((f: any) => (
          <li key={f.id} className="rounded border p-3">
            <div>{f.originLocation?.name} → {f.destinationLocation?.name}: KES {f.amount} <span className="text-xs text-muted">({f.status})</span></div>
            <div className="mt-2 flex gap-2 text-sm">
              <button onClick={() => action(f.id, 'submit')} className="rounded border px-2 py-1">Submit</button>
              <button onClick={() => action(f.id, 'review')} className="rounded border px-2 py-1">Review</button>
              <button onClick={() => action(f.id, 'approve')} className="rounded border px-2 py-1">Approve</button>
              <button onClick={() => action(f.id, 'reject')} className="rounded border px-2 py-1">Reject</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}