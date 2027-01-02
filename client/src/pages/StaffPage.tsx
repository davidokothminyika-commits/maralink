/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { normalizeKenyanPhone } from '@maralink/shared';
import { api } from '../api';
import { useAuth } from '../auth';
import { PhoneField, PhoneConfirmPrompt, getPhoneErrorMessage, usePhoneConfirmation } from '../components/PhoneInput';

type TripOption = {
  id: string;
  routeName: string;
  departureAt: string;
  vehicleRegistration: string;
};
function fmtTime(iso: string) {
  return new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

export default function StaffPage() {
  const { user } = useAuth();
  const companyId = (user as any)?.companyId ?? '';
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const phoneConfirm = usePhoneConfirmation(phone);
  const [role, setRole] = useState('BOARDING');
  const [selectedTripId, setSelectedTripId] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [trips, setTrips] = useState<TripOption[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [tripAssignments, setTripAssignments] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function loadStaff() {
    if (!companyId) return;
    const res = (await api(`/companies/${companyId}/staff-assignments`)) as any;
    setAssignments(res.assignments ?? []);
  }
  async function loadTrips() {
    const res = (await api('/boarding/trips')) as any;
    const list: TripOption[] = res.trips ?? [];
    setTrips(list);
    const only = list[0];
    if (!selectedTripId && list.length === 1 && only) setSelectedTripId(only.id);
  }
  async function loadTripAssignments(tripId = selectedTripId) {
    if (!tripId) {
      setTripAssignments([]);
      return;
    }
    const res = (await api(`/trips/${tripId}/assignments`)) as any;
    setTripAssignments(res.assignments ?? []);
  }
  useEffect(() => {
    if (companyId) {
      void loadStaff().catch((e) => setError(e.message));
      void loadTrips().catch((e) => setError(e.message));
    }
  }, [companyId]);
  useEffect(() => {
    if (selectedTripId) void loadTripAssignments(selectedTripId).catch((e) => setError(e.message));
  }, [selectedTripId]);

  async function addStaff() {
    setError('');
    setMsg('');
    const validationError = getPhoneErrorMessage(phone);
    const e164 = normalizeKenyanPhone(phone).e164;
    if (validationError || !e164) {
      setPhoneError(validationError ?? 'Enter a valid Kenyan phone number.');
      return;
    }
    if (phoneConfirm.required && !phoneConfirm.confirmed) {
      setPhoneError('Please confirm the phone number before continuing.');
      return;
    }
    setPhoneError('');
    try {
      await api(`/companies/${companyId}/staff-assignments`, {
        method: 'POST',
        body: JSON.stringify({ phone: e164, role }),
      });
      setMsg('Staff added.');
      setPhone('');
      await loadStaff();
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function toggle(assignmentId: string, active: boolean) {
    setError('');
    setMsg('');
    try {
      await api(`/companies/${companyId}/staff-assignments/${assignmentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ active }),
      });
      setMsg(active ? 'Staff enabled.' : 'Staff disabled.');
      await loadStaff();
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function assignTrip() {
    setError('');
    setMsg('');
    if (!selectedTripId) return setError('Select a trip first.');
    if (!selectedUserId) return setError('Select a staff member first.');
    try {
      await api(`/trips/${selectedTripId}/assignments`, {
        method: 'POST',
        body: JSON.stringify({ userId: selectedUserId, role: 'BOARDING' }),
      });
      setMsg('Assigned to trip.');
      await loadTripAssignments();
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function disableTripAssignment(assignmentId: string) {
    setError('');
    setMsg('');
    try {
      await api(`/trips/${selectedTripId}/assignments/${assignmentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: false }),
      });
      setMsg('Trip assignment disabled.');
      await loadTripAssignments();
    } catch (e: any) {
      setError(e.message);
    }
  }

  const boardingStaff = assignments.filter((a) => a.active && a.role?.name === 'BOARDING');

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Staff & boarding assignments</h1>
      <p className="text-sm text-gray-600">
        Add, assign and disable staff. Boarding staff can scan only assigned trips. Operator admins
        can scan for their own company.
      </p>
      <section className="space-y-3 rounded border bg-white p-4">
        <h2 className="font-semibold">Company staff</h2>
        <p className="text-sm text-gray-600">
          Company:{' '}
          <span className="font-medium">{(user as any)?.companyName ?? 'Your company'}</span>
        </p>
        <PhoneField
          label="Staff phone / Simu ya mfanyakazi"
          id="staff-phone"
          value={phone}
          onChange={(v) => {
            setPhone(v);
            if (phoneError) setPhoneError('');
          }}
          error={phoneError}
          required
        />
        <PhoneConfirmPrompt
          localDigits={phone}
          confirmed={phoneConfirm.confirmed}
          onEdit={() => { phoneConfirm.reset(); document.getElementById('staff-phone')?.focus(); }}
          onConfirm={phoneConfirm.confirm}
        />
        <label className="block text-sm">
          Role
          <select
            className="mt-1 w-full rounded border p-2"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            <option value="BOARDING">Boarding staff</option>
            <option value="BOARDING">Operator staff</option>
            <option value="OPERATIONS">Operator admin</option>
          </select>
        </label>
        <div className="flex gap-2">
          <button
            className="rounded bg-green-700 px-3 py-2 text-white"
            onClick={addStaff}
            type="button"
          >
            Add staff
          </button>
          <button
            className="rounded border px-3 py-2"
            onClick={() => void loadStaff()}
            type="button"
          >
            Refresh
          </button>
        </div>
        <ul className="space-y-2">
          {assignments.map((a) => (
            <li key={a.id} className="flex items-center justify-between rounded border p-2 text-sm">
              <span>
                {a.user?.phone ?? 'Staff member'} · {a.role?.name ?? 'Role'} ·{' '}
                {a.active ? 'active' : 'disabled'}
              </span>
              <button
                className="rounded border px-2 py-1"
                onClick={() => toggle(a.id, !a.active)}
                type="button"
              >
                {a.active ? 'Disable' : 'Enable'}
              </button>
            </li>
          ))}
          {assignments.length === 0 && <li className="text-sm text-gray-500">No staff found.</li>}
        </ul>
      </section>
      <section className="space-y-3 rounded border bg-white p-4">
        <h2 className="font-semibold">Trip assignments</h2>
        <label className="block text-sm">
          Trip
          <select
            className="mt-1 w-full rounded border p-2"
            value={selectedTripId}
            onChange={(e) => setSelectedTripId(e.target.value)}
          >
            <option value="">Select a trip</option>
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.routeName} · {fmtTime(t.departureAt)} · {t.vehicleRegistration || 'Vehicle'}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Boarding staff member
          <select
            className="mt-1 w-full rounded border p-2"
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
          >
            <option value="">Select staff member</option>
            {boardingStaff.map((a) => (
              <option key={a.userId} value={a.userId}>
                {a.user?.phone ?? 'Staff member'}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <button
            className="rounded bg-green-700 px-3 py-2 text-white"
            onClick={assignTrip}
            type="button"
          >
            Assign to trip
          </button>
          <button
            className="rounded border px-3 py-2"
            onClick={() => void loadTripAssignments()}
            type="button"
          >
            Refresh
          </button>
        </div>
        <ul className="space-y-2">
          {tripAssignments.map((a) => (
            <li key={a.id} className="flex items-center justify-between rounded border p-2 text-sm">
              <span>
                {a.user?.phone ?? 'Staff member'} · {a.role} · {a.active ? 'active' : 'disabled'}
              </span>
              {a.active && (
                <button
                  className="rounded border px-2 py-1"
                  onClick={() => disableTripAssignment(a.id)}
                  type="button"
                >
                  Disable
                </button>
              )}
            </li>
          ))}
          {selectedTripId && tripAssignments.length === 0 && (
            <li className="text-sm text-gray-500">No assignments for this trip.</li>
          )}
        </ul>
      </section>
      {msg && <p className="rounded bg-green-50 p-2 text-green-800">{msg}</p>}
      {error && (
        <p className="rounded bg-red-50 p-2 text-red-800" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

