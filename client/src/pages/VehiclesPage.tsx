/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function VehiclesPage() {
  const [companyId, setCompanyId] = useState('');
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [layouts, setLayouts] = useState<any[]>([]);
  const [reg, setReg] = useState('');
  const [cap, setCap] = useState(4);

  async function load() {
    if (!companyId) return;
    setVehicles(await api(`/companies/${companyId}/vehicles`));
    setLayouts(await api(`/companies/${companyId}/seat-layouts`));
  }
  useEffect(() => { load(); }, [companyId]);

  async function createVehicle() {
    await api(`/companies/${companyId}/vehicles`, { method: 'POST', body: JSON.stringify({ registrationNumber: reg, capacity: cap }) });
    setReg(''); load();
  }
  async function createLayout() {
    const seats = Array.from({ length: cap }, (_, i) => ({ id: `s${i + 1}`, label: `${i + 1}` }));
    await api(`/companies/${companyId}/seat-layouts`, { method: 'POST', body: JSON.stringify({ name: 'Layout', capacity: cap, layout: { seats } }) });
    load();
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Vehicles & Seat Layouts</h1>
      <input className="rounded border p-2" placeholder="Company ID" value={companyId} onChange={e => setCompanyId(e.target.value)} />
      <div className="flex gap-2">
        <input className="rounded border p-2" placeholder="Reg number" value={reg} onChange={e => setReg(e.target.value)} />
        <input type="number" className="rounded border p-2" value={cap} onChange={e => setCap(Number(e.target.value))} />
        <button onClick={createVehicle} className="rounded bg-brand px-4 py-2 text-white">Add vehicle</button>
      </div>
      <button onClick={createLayout} className="rounded border px-4 py-2">Add seat layout</button>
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