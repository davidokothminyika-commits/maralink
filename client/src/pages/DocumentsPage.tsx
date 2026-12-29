/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useCompanies } from '../useCompanies';

export default function DocumentsPage() {
  const { companies, selectedId: companyId, setSelectedId: setCompanyId, selectedCompany, isPlatform, loading: cLoading, error: cError } = useCompanies();
  const [docs, setDocs] = useState<any[]>([]);
  const [type, setType] = useState('registration_certificate');
  const [reference, setReference] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try { setDocs(await api(`/companies/${companyId}/documents`)); } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [companyId]);

  async function upload() {
    setSaving(true); setMsg(''); setError('');
    try {
      await api(`/companies/${companyId}/documents`, { method: 'POST', body: JSON.stringify({ type, reference }) });
      setReference(''); setMsg('Document uploaded'); await load();
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }
  async function action(id: string, a: string) {
    setBusyId(id + a); setMsg(''); setError('');
    try {
      await api(`/companies/${companyId}/documents/${id}/${a}`, { method: 'POST', body: JSON.stringify({ notes: 'Reviewed' }) });
      setMsg(`Document ${a} done`);
      await load();
    } catch (e: any) { setError(e.message); } finally { setBusyId(''); }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Company Documents</h1>
      <div>
        {isPlatform ? (
          <>
            <label className="text-sm" htmlFor="documents-company">Company</label>
            <select id="documents-company" className="ml-2 rounded border p-2" value={companyId} onChange={e => setCompanyId(e.target.value)}>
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
      <div className="flex flex-wrap gap-2">
        <select className="rounded border p-2" aria-label="Document type" value={type} onChange={e => setType(e.target.value)}>
          <option value="registration_certificate">Registration certificate</option>
          <option value="insurance_certificate">Insurance certificate</option>
          <option value="tax_certificate">Tax certificate</option>
        </select>
        <input className="rounded border p-2" placeholder="Reference" value={reference} onChange={e => setReference(e.target.value)} />
        <button onClick={upload} disabled={saving || !companyId || !reference.trim()} className="rounded bg-brand px-4 py-2 text-white disabled:opacity-50">{saving ? 'Saving...' : 'Upload'}</button>
      </div>
      {msg && <p className="text-sm text-green-600">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {docs.map((d: any) => (
          <li key={d.id} className="rounded border p-3">
            <div>{d.type} — {d.reference ?? 'no ref'} <span className="text-xs text-muted">({d.status})</span></div>
            <div className="mt-2 flex gap-2 text-sm">
              <button onClick={() => action(d.id, 'review')} disabled={busyId === d.id + 'review'} className="rounded border px-2 py-1 disabled:opacity-50">Review</button>
              <button onClick={() => action(d.id, 'verify')} disabled={busyId === d.id + 'verify'} className="rounded border px-2 py-1 disabled:opacity-50">Verify</button>
              <button onClick={() => action(d.id, 'reject')} disabled={busyId === d.id + 'reject'} className="rounded border px-2 py-1 disabled:opacity-50">Reject</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
