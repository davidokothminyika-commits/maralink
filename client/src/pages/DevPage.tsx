/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { api } from '../api';

export default function DevPage() {
  const [msg, setMsg] = useState('');
  const [sampleCompany, setSampleCompany] = useState('');

  async function seed() {
    try {
      const d = await api('/dev/seed-sample', { method: 'POST' });
      setSampleCompany(d.companyId);
      setMsg('Sample data seeded');
    } catch (e: any) {
      setMsg(e.message);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Dev Tools (local only)</h1>
      <div className="space-y-2 rounded border p-4">
        <h2 className="font-medium">Seed sample data</h2>
        <button onClick={seed} className="rounded bg-brand px-4 py-2 text-white">
          Seed sample
        </button>
        {sampleCompany && <p className="text-sm">Company: {sampleCompany}</p>}
      </div>
      {msg && <p className="text-sm">{msg}</p>}
    </div>
  );
}
