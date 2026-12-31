/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function RoutesPage() {
  const [routes, setRoutes] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setRoutes(await api('/routes'));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function action(id: string, a: string) {
    setBusyId(id + a);
    setMsg('');
    setError('');
    try {
      const reason =
        a === 'reject' || a === 'approve'
          ? (window.prompt('Reason (optional)') ?? undefined)
          : undefined;
      await api(`/routes/${id}/${a}`, {
        method: 'POST',
        body: reason !== undefined ? JSON.stringify({ reason }) : undefined,
      });
      setMsg(`Route ${a} done`);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Routes</h1>
      <p className="text-sm text-muted">
        Review operator-submitted routes. Routes are created by operators.
      </p>
      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {routes.map((r: any) => (
          <li key={r.id} className="rounded border p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="font-medium">
                  {r.name ||
                    `${r.originLocation?.name || r.originLocationId} → ${r.destinationLocation?.name || r.destinationLocationId}`}
                </span>
                <span className="ml-2 text-xs text-muted">({r.status})</span>
                {r.company?.name && (
                  <div className="text-xs text-muted">Company: {r.company.name}</div>
                )}
                {r.submittedByUserId && (
                  <div className="text-xs text-muted">
                    Submitted by: {r.submittedByUserId}
                    {r.submittedAt ? ` · ${new Date(r.submittedAt).toLocaleString()}` : ''}
                  </div>
                )}
                {r.reviewedByUserId && (
                  <div className="text-xs text-muted">
                    Decision by: {r.reviewedByUserId}
                    {r.reviewedAt ? ` · ${new Date(r.reviewedAt).toLocaleString()}` : ''}
                    {r.decisionReason ? ` · ${r.decisionReason}` : ''}
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                {r.status === 'SUBMITTED' && (
                  <button
                    onClick={() => action(r.id, 'review')}
                    disabled={busyId === r.id + 'review'}
                    className="rounded border px-2 py-1 disabled:opacity-50"
                  >
                    Review
                  </button>
                )}
                {r.status === 'UNDER_REVIEW' && (
                  <>
                    <button
                      onClick={() => action(r.id, 'approve')}
                      disabled={busyId === r.id + 'approve'}
                      className="rounded border px-2 py-1 disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => action(r.id, 'reject')}
                      disabled={busyId === r.id + 'reject'}
                      className="rounded border px-2 py-1 disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </>
                )}
              </div>
            </div>
          </li>
        ))}
        {!loading && routes.length === 0 && <li className="text-sm text-muted">No routes.</li>}
      </ul>
    </div>
  );
}
