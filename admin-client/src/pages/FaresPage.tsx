/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function FaresPage() {
  const [fares, setFares] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setFares(await api('/fares'));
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
      await api(`/fares/${id}/${a}`, {
        method: 'POST',
        body: reason !== undefined ? JSON.stringify({ reason }) : undefined,
      });
      setMsg(`Fare ${a} done`);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Fares</h1>
      <p className="text-sm text-muted">
        Review operator-submitted fares. Fares are created by operators.
      </p>
      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {fares.map((f: any) => (
          <li key={f.id} className="rounded border p-3">
            <div>
              {f.originLocation?.name} → {f.destinationLocation?.name}: KES {f.amount}{' '}
              <span className="text-xs text-muted">({f.status})</span>
            </div>
            {f.company?.name && <div className="text-xs text-muted">Company: {f.company.name}</div>}
            {f.submittedByUserId && (
              <div className="text-xs text-muted">
                Submitted by: {f.submittedByUserId}
                {f.submittedAt ? ` · ${new Date(f.submittedAt).toLocaleString()}` : ''}
              </div>
            )}
            {f.reviewedByUserId && (
              <div className="text-xs text-muted">
                Decision by: {f.reviewedByUserId}
                {f.reviewedAt ? ` · ${new Date(f.reviewedAt).toLocaleString()}` : ''}
                {f.decisionReason ? ` · ${f.decisionReason}` : ''}
              </div>
            )}
            <div className="mt-2 flex gap-2 text-sm">
              {f.status === 'SUBMITTED' && (
                <button
                  onClick={() => action(f.id, 'review')}
                  disabled={busyId === f.id + 'review'}
                  className="rounded border px-2 py-1 disabled:opacity-50"
                >
                  Review
                </button>
              )}
              {f.status === 'UNDER_REVIEW' && (
                <>
                  <button
                    onClick={() => action(f.id, 'approve')}
                    disabled={busyId === f.id + 'approve'}
                    className="rounded border px-2 py-1 disabled:opacity-50"
                  >
                    Approve
                  </button>
                  <button
                    onClick={() => action(f.id, 'reject')}
                    disabled={busyId === f.id + 'reject'}
                    className="rounded border px-2 py-1 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
        {!loading && fares.length === 0 && <li className="text-sm text-muted">No fares.</li>}
      </ul>
    </div>
  );
}
