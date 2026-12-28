/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { api } from '../api';

export default function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'request' | 'verify'>('request');
  const [msg, setMsg] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);

  async function requestOtp() {
    try {
      await api('/auth/otp/request', { method: 'POST', body: JSON.stringify({ phone }) });
      setStep('verify');
      // fetch dev code
      try {
        const d = await api(`/dev/otp/latest?phone=${encodeURIComponent(phone)}`);
        setDevCode(d?.code ?? null);
      } catch { /* ignore */ }
    } catch (e: any) { setMsg(e.message); }
  }

  async function doLogin() {
    try {
      await login(phone, code);
      nav('/');
    } catch (e: any) { setMsg(e.message); }
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-semibold">Login</h1>
      {step === 'request' ? (
        <>
          <input className="w-full rounded border p-2" placeholder="Phone (+254...)" value={phone} onChange={e => setPhone(e.target.value)} />
          <button onClick={requestOtp} className="w-full rounded bg-brand px-4 py-2 text-white">Request OTP</button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">Enter the code sent to {phone}</p>
          {devCode && <p className="text-sm text-accent">Dev OTP: {devCode}</p>}
          <input className="w-full rounded border p-2" placeholder="OTP code" value={code} onChange={e => setCode(e.target.value)} />
          <button onClick={doLogin} className="w-full rounded bg-brand px-4 py-2 text-white">Login</button>
        </>
      )}
      {msg && <p className="text-red-600">{msg}</p>}
    </div>
  );
}