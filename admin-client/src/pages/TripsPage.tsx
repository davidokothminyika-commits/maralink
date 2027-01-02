/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useCompanies } from '../useCompanies';

export default function TripsPage() {
  const {
    companies,
    selectedId: companyId,
    setSelectedId: setCompanyId,
    selectedCompany,
    isPlatform,
    loading: cLoading,
    error: cError,
  } = useCompanies();
  const [trips, setTrips] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [layouts, setLayouts] = useState<any[]>([]);
  const [routeId, setRouteId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [layoutId, setLayoutId] = useState('');
  const [departure, setDeparture] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [tripFilter, setTripFilter] = useState<'upcoming' | 'past' | 'all'>('upcoming');

  async function load() {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      setTrips(await api(`/companies/${companyId}/trips`));
      setRoutes(await api(`/companies/${companyId}/routes`));
      setVehicles(await api(`/companies/${companyId}/vehicles`));
      setLayouts(await api(`/companies/${companyId}/seat-layouts`));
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
      const departureAt = new Date(departure).toISOString();
      await api(`/companies/${companyId}/trips`, {
        method: 'POST',
        body: JSON.stringify({ routeId, vehicleId, seatLayoutId: layoutId, departureAt }),
      });
      setMsg('Trip created');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  async function publish(id: string) {
    setBusyId(id);
    setMsg('');
    setError('');
    try {
      await api(`/trips/${id}/publish`, { method: 'POST' });
      setMsg('Trip published');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Trips</h1>
      <div>
        {isPlatform ? (
          <>
            <label className="text-sm" htmlFor="trips-company">
              Company
            </label>
            <select
              id="trips-company"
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
          aria-label="Vehicle"
          value={vehicleId}
          onChange={(e) => setVehicleId(e.target.value)}
        >
          <option value="">Vehicle</option>
          {vehicles.map((v: any) => (
            <option key={v.id} value={v.id}>
              {v.registrationNumber}
            </option>
          ))}
        </select>
        <select
          className="rounded border p-2"
          aria-label="Seat layout"
          value={layoutId}
          onChange={(e) => setLayoutId(e.target.value)}
        >
          <option value="">Seat layout</option>
          {layouts.map((l: any) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          Departure
          <input
            type="datetime-local"
            className="rounded border p-2"
            aria-label="Departure date and time"
            value={departure}
            onChange={(e) => setDeparture(e.target.value)}
          />
        </label>
        <button
          onClick={create}
          disabled={saving || !companyId || !routeId || !vehicleId || !layoutId || !departure}
          className="rounded bg-brand px-4 py-2 text-white disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Create trip'}
        </button>
      </div>
      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex items-center gap-2">
        <label className="text-sm" htmlFor="trip-filter">Show</label>
        <select id="trip-filter" className="rounded border p-2 text-sm" value={tripFilter} onChange={(e) => setTripFilter(e.target.value as any)}>
          <option value="upcoming">Upcoming trips</option>
          <option value="past">Past trips</option>
          <option value="all">All trips</option>
        </select>
      </div>
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {trips
          .filter((t: any) => {
            const dep = new Date(t.departureAt).getTime();
            const nowMs = Date.now();
            if (tripFilter === 'upcoming') return dep >= nowMs;
            if (tripFilter === 'past') return dep < nowMs;
            return true;
          })
          .map((t: any) => {
            const isPast = new Date(t.departureAt).getTime() < Date.now();
            return (
          <li key={t.id} className="rounded border p-3">
            <div>
              {t.route?.originLocation?.name} �+' {t.route?.destinationLocation?.name} at{' '}
              {new Date(t.departureAt).toLocaleString()}{' '}
              <span className="text-xs text-muted">({t.status})</span>
              {isPast && <span className="ml-2 rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-700">Past</span>}
            </div>
            {!isPast && (
            <button
              onClick={() => publish(t.id)}
              disabled={busyId === t.id}
              className="mt-2 rounded border px-2 py-1 text-sm disabled:opacity-50"
            >
              Publish
            </button>
            )}
            {isPast && <p className="mt-2 text-xs text-muted">Past trips cannot be sold or published for new sales.</p>}
          </li>
            );
          })}
      </ul>
    </div>
  );
}
