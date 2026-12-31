/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setDocuments(await api('/documents'));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function action(companyId: string, id: string, a: string) {
    setBusyId(id + a);
    setMsg('');
    setError('');
    try {
      const reason =
        a === 'reject' || a === 'verify'
          ? (window.prompt('Reason / notes (optional)') ?? undefined)
          : undefined;
      await api(`/companies/${companyId}/documents/${id}/${a}`, {
        method: 'POST',
        body: reason !== undefined ? JSON.stringify({ notes: reason }) : undefined,
      });
      setMsg(`Document ${a} done`);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Documents</h1>
      <p className="text-sm text-muted">Review operator-submitted documents.</p>
      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {documents.map((d: any) => (
          <li key={d.id} className="rounded border p-3">
            <div>
              {d.type} �?" {d.reference || 'no ref'}{' '}
              <span className="text-xs text-muted">({d.status})</span>
            </div>
            {d.company?.name && <div className="text-xs text-muted">Company: {d.company.name}</div>}
            {d.uploadedByUserId && (
              <div className="text-xs text-muted">Submitted by: {d.uploadedByUserId}</div>
            )}
            {d.reviewedBy && (
              <div className="text-xs text-muted">
                Decision by: {d.reviewedBy}
                {d.reviewedAt ? ` · ${new Date(d.reviewedAt).toLocaleString()}` : ''}
                {d.notes ? ` · ${d.notes}` : ''}
              </div>
            )}
            <div className="mt-2 flex gap-2 text-sm">
              {d.status === 'PENDING' && (
                <button
                  onClick={() => action(d.companyId, d.id, 'review')}
                  disabled={busyId === d.id + 'review'}
                  className="rounded border px-2 py-1 disabled:opacity-50"
                >
                  Review
                </button>
              )}
              {d.status === 'UNDER_REVIEW' && (
                <>
                  <button
                    onClick={() => action(d.companyId, d.id, 'verify')}
                    disabled={busyId === d.id + 'verify'}
                    className="rounded border px-2 py-1 disabled:opacity-50"
                  >
                    Verify
                  </button>
                  <button
                    onClick={() => action(d.companyId, d.id, 'reject')}
                    disabled={busyId === d.id + 'reject'}
                    className="rounded border px-2 py-1 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
        {!loading && documents.length === 0 && (
          <li className="text-sm text-muted">No documents.</li>
        )}
      </ul>
    </div>
  );
}
