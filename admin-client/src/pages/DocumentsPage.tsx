/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useCompanies } from '../useCompanies';

export default function DocumentsPage() {
  const { companies, selectedId: companyId, setSelectedId: setCompanyId, selectedCompany, isAdmin, loading: cLoading, error: cError } = useCompanies();
  const [documents, setDocuments] = useState<any[]>([]);
  const [type, setType] = useState('LICENSE');
  const [reference, setReference] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    if (!companyId) return;
    setLoading(true); setError('');
    try { setDocuments(await api(`/companies/${companyId}/documents`)); } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [companyId]);

  async function upload() {
    if (!companyId) { setError('Select a company first'); return; }
    setSaving(true); setMsg(''); setError('');
    try { await api(`/companies/${companyId}/documents`, { method: 'POST', body: JSON.stringify({ type, reference }) }); setReference(''); setMsg('Document uploaded'); await load(); } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }
  async function action(id: string, a: string) {
    setBusyId(id + a); setMsg(''); setError('');
    try { const reason = (a === 'reject' || a === 'verify') ? (window.prompt('Reason / notes (optional)') ?? undefined) : undefined; await api(`/companies/${companyId}/documents/${id}/${a}`, { method: 'POST', body: reason !== undefined ? JSON.stringify({ notes: reason }) : undefined }); setMsg(`Document ${a} done`); await load(); } catch (e: any) { setError(e.message); } finally { setBusyId(''); }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Documents</h1>
      <div>
        {isAdmin ? (
          <>
            <label className="text-sm" htmlFor="doc-company">Company</label>
            <select id="doc-company" className="ml-2 rounded border p-2" value={companyId} onChange={e => setCompanyId(e.target.value)}>
              <option value="">Select company</option>
              {companies.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </>
        ) : (
          <p className="text-sm">Company: {selectedCompany?.name ?? (cLoading ? 'Loading...' : 'No company')}</p>
        )}
        {cError && <p className="text-sm text-red-600">{cError}</p>}
      </div>
      <div className="flex gap-2">
        <input className="rounded border p-2" aria-label="Type" value={type} onChange={e => setType(e.target.value)} />
        <input className="rounded border p-2" aria-label="Reference" placeholder="Reference" value={reference} onChange={e => setReference(e.target.value)} />
        <button onClick={upload} disabled={saving || !companyId || !type} className="rounded bg-brand px-4 py-2 text-white disabled:opacity-50">{saving ? 'Saving...' : 'Upload'}</button>
      </div>
      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {documents.map((d: any) => (
          <li key={d.id} className="rounded border p-3">
            <div>{d.type} �?" {d.reference || 'no ref'} <span className="text-xs text-muted">({d.status})</span></div>
            {d.uploadedByUserId && <div className="text-xs text-muted">Submitted by: {d.uploadedByUserId}</div>}
            {d.reviewedBy && <div className="text-xs text-muted">Decision by: {d.reviewedBy}{d.reviewedAt ? ` · ${new Date(d.reviewedAt).toLocaleString()}` : ''}{d.notes ? ` · ${d.notes}` : ''}</div>}
            <div className="mt-2 flex gap-2 text-sm">
              {d.status === 'PENDING' && <button onClick={() => action(d.id, 'review')} disabled={busyId === d.id + 'review'} className="rounded border px-2 py-1 disabled:opacity-50">Review</button>}
              {d.status === 'UNDER_REVIEW' && <>
                <button onClick={() => action(d.id, 'verify')} disabled={busyId === d.id + 'verify'} className="rounded border px-2 py-1 disabled:opacity-50">Verify</button>
                <button onClick={() => action(d.id, 'reject')} disabled={busyId === d.id + 'reject'} className="rounded border px-2 py-1 disabled:opacity-50">Reject</button>
              </>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
