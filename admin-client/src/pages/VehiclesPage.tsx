/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useCompanies } from '../useCompanies';
import SeatMap from '../SeatMap';

function generateLayout(total: number, doorSide: number, driverSide: number, backRow: number) {
  const perRow = doorSide + driverSide;
  const seats: any[] = [
    { id: 'driver', label: 'Driver', kind: 'DRIVER' },
    { id: 'crew1', label: 'Crew', kind: 'CREW' },
    { id: 'crew2', label: 'Crew', kind: 'CREW' },
  ];
  const rows = (total - backRow) / perRow;
  let n = 1;
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < doorSide; i++) {
      seats.push({ id: `s${n}`, label: `${n}` });
      n++;
    }
    for (let i = 0; i < driverSide; i++) {
      seats.push({ id: `s${n}`, label: `${n}` });
      n++;
    }
  }
  for (let i = 0; i < backRow; i++) {
    seats.push({ id: `s${n}`, label: `${n}` });
    n++;
  }
  return {
    capacity: total,
    layout: {
      config: {
        leftCount: doorSide,
        rightCount: driverSide,
        rowCount: rows,
        backRowCount: backRow,
      },
      seats,
    },
  };
}

export default function VehiclesPage() {
  const {
    companies,
    selectedId: companyId,
    setSelectedId: setCompanyId,
    selectedCompany,
    isAdmin: isPlatform,
    loading: cLoading,
    error: cError,
  } = useCompanies();
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [layouts, setLayouts] = useState<any[]>([]);
  const [reg, setReg] = useState('');
  const [cap, setCap] = useState(4);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  // Layout generator inputs.
  const [totalSeats, setTotalSeats] = useState(26);
  const [doorSide, setDoorSide] = useState(3);
  const [driverSide, setDriverSide] = useState(2);
  const [backRow, setBackRow] = useState(6);
  const [layoutName, setLayoutName] = useState('Bus layout');

  async function createVehicle() {
    setSaving(true);
    setMsg('');
    setError('');
    try {
      await api(`/companies/${companyId}/vehicles`, {
        method: 'POST',
        body: JSON.stringify({ registrationNumber: reg, capacity: cap }),
      });
      setReg('');
      setMsg('Vehicle added');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  async function createLayout() {
    setSaving(true);
    setMsg('');
    setError('');
    try {
      const seats = Array.from({ length: cap }, (_, i) => ({ id: `s${i + 1}`, label: `${i + 1}` }));
      await api(`/companies/${companyId}/seat-layouts`, {
        method: 'POST',
        body: JSON.stringify({ name: 'Layout', capacity: cap, layout: { seats } }),
      });
      setMsg('Seat layout added');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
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
  useEffect(() => {
    load();
  }, [companyId]);

  const perRow = doorSide + driverSide;
  const validation = useMemo(() => {
    const errs: string[] = [];
    if (!Number.isFinite(totalSeats) || totalSeats < 1)
      errs.push('Total passenger seats must be at least 1.');
    if (!Number.isFinite(doorSide) || doorSide < 1)
      errs.push('Door side seats per row must be at least 1.');
    if (!Number.isFinite(driverSide) || driverSide < 1)
      errs.push('Driver side seats per row must be at least 1.');
    if (!Number.isFinite(backRow) || backRow < 0) errs.push('Back row seats cannot be negative.');
    if (errs.length === 0) {
      if (backRow !== 0 && (backRow < perRow || backRow > perRow + 2)) {
        errs.push(
          `Back row must be ${perRow}, ${perRow + 1}, or ${perRow + 2} seats (to fill the aisle).`,
        );
      }
      if (totalSeats < backRow) {
        errs.push('Total seats must be at least the back row count.');
      } else {
        const remaining = totalSeats - backRow;
        if (remaining % perRow !== 0) {
          const k = Math.floor(remaining / perRow);
          const lower = backRow + k * perRow;
          const upper = backRow + (k + 1) * perRow;
          errs.push(
            `Total minus back row (${remaining}) is not divisible by seats per row (${perRow}). Try ${lower} or ${upper} total seats.`,
          );
        }
      }
    }
    return errs;
  }, [totalSeats, doorSide, driverSide, backRow]);

  const isValid = validation.length === 0;
  const rows = isValid ? (totalSeats - backRow) / perRow : 0;
  const built = isValid ? generateLayout(totalSeats, doorSide, driverSide, backRow) : null;

  async function saveLayout() {
    if (!companyId || !built || !isValid) return;
    setSaving(true);
    setMsg('');
    setError('');
    try {
      await api(`/companies/${companyId}/seat-layouts`, {
        method: 'POST',
        body: JSON.stringify({
          name: layoutName || 'Bus layout',
          capacity: built.capacity,
          layout: built.layout,
        }),
      });
      setMsg('Seat layout saved (new version).');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Vehicles & Seat Layouts</h1>
      <div>
        {isPlatform ? (
          <>
            <label className="text-sm" htmlFor="vehicles-company">
              Company
            </label>
            <select
              id="vehicles-company"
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
      <div className="flex gap-2">
        <input
          className="rounded border p-2"
          aria-label="Reg number"
          placeholder="Reg number"
          value={reg}
          onChange={(e) => setReg(e.target.value)}
        />
        <input
          type="number"
          className="rounded border p-2"
          aria-label="Capacity"
          value={cap}
          onChange={(e) => setCap(Number(e.target.value))}
        />
        <button
          onClick={createVehicle}
          disabled={saving || !companyId || !reg.trim()}
          className="rounded bg-brand px-4 py-2 text-white disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Add vehicle'}
        </button>
      </div>
      <button
        onClick={createLayout}
        disabled={saving || !companyId}
        className="rounded border px-4 py-2 disabled:opacity-50"
      >
        Add seat layout
      </button>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          Total passenger seats
          <input
            type="number"
            className="mt-1 w-full rounded border p-2"
            value={totalSeats}
            onChange={(e) => setTotalSeats(Number(e.target.value))}
          />
        </label>
        <label className="text-sm">
          Door side seats per row (left)
          <input
            type="number"
            className="mt-1 w-full rounded border p-2"
            value={doorSide}
            onChange={(e) => setDoorSide(Number(e.target.value))}
          />
        </label>
        <label className="text-sm">
          Driver side seats per row (right)
          <input
            type="number"
            className="mt-1 w-full rounded border p-2"
            value={driverSide}
            onChange={(e) => setDriverSide(Number(e.target.value))}
          />
        </label>
        <label className="text-sm">
          Back row seats
          <input
            type="number"
            className="mt-1 w-full rounded border p-2"
            value={backRow}
            onChange={(e) => setBackRow(Number(e.target.value))}
          />
        </label>
        <label className="text-sm">
          Layout name
          <input
            className="mt-1 w-full rounded border p-2"
            value={layoutName}
            onChange={(e) => setLayoutName(e.target.value)}
          />
        </label>
      </div>

      {validation.length > 0 && (
        <div className="rounded border border-red-300 bg-red-50 p-2 text-sm text-red-700">
          {validation.map((v, i) => (
            <p key={i}>{v}</p>
          ))}
        </div>
      )}
      {isValid && (
        <p className="text-sm text-muted">
          {rows} row{rows === 1 ? '' : 's'} of {perRow} seats + {backRow} at the back = {totalSeats}{' '}
          passenger seats ({totalSeats + 2} including driver and assistant).
        </p>
      )}

      {built && (
        <div className="space-y-2">
          <h2 className="font-medium">Live preview</h2>
          <SeatMap layout={built.layout} occupiedSeatIds={[]} selectedSeatIds={[]} />
        </div>
      )}

      <button
        onClick={saveLayout}
        disabled={saving || !companyId || !isValid}
        className="rounded bg-brand px-4 py-2 text-white disabled:opacity-50"
      >
        {saving ? 'Saving...' : 'Save seat layout (new version)'}
      </button>

      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}

      <div>
        <h2 className="font-medium">Vehicles</h2>
        <ul>
          {vehicles.map((v: any) => (
            <li key={v.id}>
              {v.registrationNumber} (cap {v.capacity})
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h2 className="font-medium">Seat layouts</h2>
        <ul>
          {layouts.map((l: any) => (
            <li key={l.id}>
              {l.name} v{l.version} (cap {l.capacity}) {l.locked ? '[locked]' : ''}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
