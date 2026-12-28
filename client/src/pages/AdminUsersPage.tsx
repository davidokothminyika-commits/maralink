/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function AdminUsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [role, setRole] = useState('USER');
  async function load() { setUsers(await api('/admin/users')); }
  useEffect(() => { load(); }, []);
  async function create() {
    const phone = prompt('Phone number?');
    if (!phone) return;
    await api('/admin/users', { method: 'POST', body: JSON.stringify({ phone, role }) });
    load();
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Admin Users</h1>
      <div className="flex gap-2">
        <select className="rounded border p-2" value={role} onChange={e => setRole(e.target.value)}>
          <option>USER</option>
          <option>OPERATOR_ADMIN</option>
          <option>MARALINK_ADMIN</option>
        </select>
        <button onClick={create} className="rounded bg-brand px-4 py-2 text-white">Create user</button>
      </div>
      <ul className="space-y-2">
        {users.map((u: any) => <li key={u.id} className="rounded border p-2">{u.phone} — {u.status}</li>)}
      </ul>
    </div>
  );
}