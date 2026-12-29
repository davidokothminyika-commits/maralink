/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useCompanies } from '../useCompanies';

export default function VehiclesPage() {
  const { companies, selectedId: companyId, setSelectedId: setCompanyId, selectedCompany, isPlatform, loading: cLoading, error: cError } = useCompanies();
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [layouts, setLayouts] = useState<any[]>([]);
  const [reg, setReg] = useState('');
  const [cap, setCap] = useState(4);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      setVehicles(await api(`/companies/${companyId}/vehicles`));
      setLayouts(await api(`/companies/${companyId}/seat-layouts`));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, [companyId]);

  async function createVehicle() {
    setSaving(true); setMsg(''); setError('');
    try {
      await api(`/companies/${companyId}/vehicles`, { method: 'POST', body: JSON.stringify({ registrationNumber: reg, capacity: cap }) });
      setReg(''); setMsg('Vehicle added'); await load();
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }
  async function createLayout() {
    setSaving(true); setMsg(''); setError('');
    try {
      const seats = Array.from({ length: cap }, (_, i) => ({ id: `s${i + 1}`, label: `${i + 1}` }));
      await api(`/companies/${companyId}/seat-layouts`, { method: 'POST', body: JSON.stringify({ name: 'Layout', capacity: cap, layout: { seats } }) });
      setMsg('Seat layout added'); await load();
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Vehicles & Seat Layouts</h1>
      <div>
        {isPlatform ? (
          <>
            <label className="text-sm" htmlFor="vehicles-company">Company</label>
            <select id="vehicles-company" className="ml-2 rounded border p-2" value={companyId} onChange={e => setCompanyId(e.target.value)}>
              <option value="">Select company</option>
              {companies.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </>
        ) : (
          <p className="text-sm">Company: {selectedCompany?.name ?? (cLoading ? 'Loading...' : 'No company')}</p>
        )}
        {cLoading && <span className="ml-2 text-sm text-muted">Loading companies...</span>}
        {cError && <p className="text-sm text-red-600">{cError}</p>}
      </div>
      <div className="flex gap-2">
        <input className="rounded border p-2" aria-label="Reg number" placeholder="Reg number" value={reg} onChange={e => setReg(e.target.value)} />
        <input type="number" className="rounded border p-2" aria-label="Capacity" value={cap} onChange={e => setCap(Number(e.target.value))} />
        <button onClick={createVehicle} disabled={saving || !companyId || !reg.trim()} className="rounded bg-brand px-4 py-2 text-white disabled:opacity-50">{saving ? 'Saving...' : 'Add vehicle'}</button>
      </div>
      <button onClick={createLayout} disabled={saving || !companyId} className="rounded border px-4 py-2 disabled:opacity-50">Add seat layout</button>
      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <div>
        <h2 className="font-medium">Vehicles</h2>
        <ul>{vehicles.map((v: any) => <li key={v.id}>{v.registrationNumber} (cap {v.capacity})</li>)}</ul>
      </div>
      <div>
        <h2 className="font-medium">Seat layouts</h2>
        <ul>{layouts.map((l: any) => <li key={l.id}>{l.name} v{l.version} (cap {l.capacity}) {l.locked ? '[locked]' : ''}</li>)}</ul>
      </div>
    </div>
  );
}
