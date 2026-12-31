/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function ReconciliationPage() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const data = await api('/admin/payments/reconciliation');
      setItems(data?.data?.payments ?? data?.payments ?? []);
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
      <h1 className="text-2xl font-semibold">Payment reconciliation</h1>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-muted">Loading...</p>}
      <ul className="space-y-2">
        {items.map((p: any) => (
          <li key={p.id} className="rounded border p-2">
            {p.booking?.reference ?? p.bookingId} — {p.status} {p.latePayment ? '(late)' : ''}{' '}
            {p.reconciliationRequired ? '(reconciliation required)' : ''}
          </li>
        ))}
      </ul>
    </div>
  );
}
