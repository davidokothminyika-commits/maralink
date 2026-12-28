/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function TripsPage() {
  const [companyId, setCompanyId] = useState('');
  const [trips, setTrips] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [layouts, setLayouts] = useState<any[]>([]);
  const [routeId, setRouteId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [layoutId, setLayoutId] = useState('');
  const [departure, setDeparture] = useState('');

  async function load() {
    if (!companyId) return;
    setTrips(await api(`/companies/${companyId}/trips`));
    setRoutes(await api(`/companies/${companyId}/routes`));
    setVehicles(await api(`/companies/${companyId}/vehicles`));
    setLayouts(await api(`/companies/${companyId}/seat-layouts`));
  }
  useEffect(() => { load(); }, [companyId]);

  async function create() {
    await api(`/companies/${companyId}/trips`, { method: 'POST', body: JSON.stringify({ routeId, vehicleId, seatLayoutId: layoutId, departureAt: departure }) });
    load();
  }
  async function publish(id: string) {
    await api(`/trips/${id}/publish`, { method: 'POST' });
    load();
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Trips</h1>
      <input className="rounded border p-2" placeholder="Company ID" value={companyId} onChange={e => setCompanyId(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <select className="rounded border p-2" value={routeId} onChange={e => setRouteId(e.target.value)}>
          <option value="">Route</option>
          {routes.map((r: any) => <option key={r.id} value={r.id}>{r.originLocation?.name}→{r.destinationLocation?.name}</option>)}
        </select>
        <select className="rounded border p-2" value={vehicleId} onChange={e => setVehicleId(e.target.value)}>
          <option value="">Vehicle</option>
          {vehicles.map((v: any) => <option key={v.id} value={v.id}>{v.registrationNumber}</option>)}
        </select>
        <select className="rounded border p-2" value={layoutId} onChange={e => setLayoutId(e.target.value)}>
          <option value="">Seat layout</option>
          {layouts.map((l: any) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <input className="rounded border p-2" placeholder="Departure ISO" value={departure} onChange={e => setDeparture(e.target.value)} />
        <button onClick={create} className="rounded bg-brand px-4 py-2 text-white">Create trip</button>
      </div>
      <ul className="space-y-2">
        {trips.map((t: any) => (
          <li key={t.id} className="rounded border p-3">
            <div>{t.route?.originLocation?.name} → {t.route?.destinationLocation?.name} at {new Date(t.departureAt).toLocaleString()} <span className="text-xs text-muted">({t.status})</span></div>
            <button onClick={() => publish(t.id)} className="mt-2 rounded border px-2 py-1 text-sm">Publish</button>
          </li>
        ))}
      </ul>
    </div>
  );
}