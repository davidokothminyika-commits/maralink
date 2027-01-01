/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { normalizeKenyanPhone } from '@maralink/shared';
import { api } from '../api';
import { PhoneField } from '../components/PhoneInput';

const PHONE_ERROR = 'Enter a valid Kenyan phone number / Weka nambari sahihi ya simu ya Kenya';

export default function DevPage() {
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [msg, setMsg] = useState('');
  const [sampleCompany, setSampleCompany] = useState('');

  async function bootstrap() {
    const e164 = normalizeKenyanPhone(phone).e164;
    if (!e164) {
      setPhoneError(PHONE_ERROR);
      return;
    }
    setPhoneError('');
    try {
      const d = await api('/dev/bootstrap-admin', {
        method: 'POST',
        body: JSON.stringify({ phone: e164 }),
      });
      setMsg(`Admin created: ${d.userId}`);
    } catch (e: any) {
      setMsg(e.message);
    }
  }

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
        <h2 className="font-medium">Bootstrap first admin</h2>
        <PhoneField
          label="Your phone / Nambari yako ya simu"
          id="dev-bootstrap-phone"
          value={phone}
          onChange={(v) => {
            setPhone(v);
            if (phoneError) setPhoneError('');
          }}
          error={phoneError}
          required
        />
        <button onClick={bootstrap} className="rounded bg-brand px-4 py-2 text-white">
          Create admin
        </button>
      </div>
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
