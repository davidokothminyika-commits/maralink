/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { normalizeKenyanPhone } from '@maralink/shared';
import { useAuth } from '../auth';
import { api } from '../api';
import { PhoneField } from '../components/PhoneInput';

const PHONE_ERROR = 'Enter a valid Kenyan phone number / Weka nambari sahihi ya simu ya Kenya';

export default function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [code, setCode] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [step, setStep] = useState<'request' | 'verify'>('request');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);

  const normalizedPhone = normalizeKenyanPhone(phone).e164;

  async function requestOtp() {
    const e164 = normalizeKenyanPhone(phone).e164;
    if (!e164) {
      setPhoneError(PHONE_ERROR);
      return;
    }
    setLoading(true);
    setMsg('');
    setPhoneError('');
    try {
      await api('/admin/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ phone: e164 }),
      });
      setStep('verify');
      try {
        const d = await api(`/dev/otp/latest?phone=${encodeURIComponent(e164)}`);
        setDevCode(d?.code ?? null);
      } catch {
        setDevCode(null);
      }
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function doLogin() {
    const e164 = normalizeKenyanPhone(phone).e164;
    if (!e164) {
      setPhoneError(PHONE_ERROR);
      setStep('request');
      return;
    }
    setLoading(true);
    setMsg('');
    try {
      const data = await login(
        e164,
        code,
        useRecovery ? undefined : totpCode,
        useRecovery ? recoveryCode : undefined,
      );
      if (data?.totpSetupRequired) nav('/totp/setup');
      else nav('/');
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-semibold">Admin Login</h1>
      {step === 'request' ? (
        <>
          <PhoneField
            label="Phone number / Nambari ya simu"
            id="admin-login-phone"
            value={phone}
            onChange={(v) => {
              setPhone(v);
              if (phoneError) setPhoneError('');
            }}
            error={phoneError}
            required
            autoComplete="tel"
          />
          <button
            onClick={requestOtp}
            disabled={loading || !normalizedPhone}
            className="w-full rounded bg-brand px-4 py-2 text-white disabled:opacity-50"
          >
            {loading ? 'Sending...' : 'Request OTP'}
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">
            Enter the code sent to {normalizeKenyanPhone(phone).e164 ?? phone}
          </p>
          {devCode && <p className="text-sm text-accent">Dev OTP: {devCode}</p>}
          <input
            className="w-full rounded border p-2"
            placeholder="OTP code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={useRecovery}
              onChange={(e) => setUseRecovery(e.target.checked)}
            />
            Use a recovery code instead of TOTP
          </label>
          {useRecovery ? (
            <input
              className="w-full rounded border p-2"
              placeholder="Recovery code"
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value)}
            />
          ) : (
            <input
              className="w-full rounded border p-2"
              placeholder="Authenticator code"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
            />
          )}
          <button
            onClick={doLogin}
            disabled={loading}
            className="w-full rounded bg-brand px-4 py-2 text-white disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Login'}
          </button>
        </>
      )}
      {msg && <p className="text-sm text-red-600">{msg}</p>}
    </div>
  );
}
