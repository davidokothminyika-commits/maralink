/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function AdminUsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setUsers(await api('/admin/users'));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Admin Users</h1>
      <p className="text-sm text-muted">
        Users are created through registration and company onboarding.
      </p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {users.map((u: any) => (
          <li key={u.id} className="rounded border p-2">
            {u.phone} — {u.status} {u.roles?.map((r: any) => r.role).join(', ')}
          </li>
        ))}
      </ul>
    </div>
  );
}
