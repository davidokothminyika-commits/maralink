/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getKenyanPhoneValidationReason, normalizeKenyanPhone } from '@maralink/shared';
import { useAuth } from '../auth';
import { api } from '../api';
import { defaultWorkspace, homePathForUser } from '../access';
import { PhoneField, PhoneConfirmPrompt, getPhoneErrorMessage, usePhoneConfirmation } from '../components/PhoneInput';

export default function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'request' | 'verify'>('request');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [ok, setOk] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const phoneConfirm = usePhoneConfirmation(phone);

  const normalizedPhone = normalizeKenyanPhone(phone).e164;
  const canSubmitPhone = !!normalizedPhone && (!phoneConfirm.required || phoneConfirm.confirmed);

  function validatePhone(): string | null {
    const err = getPhoneErrorMessage(phone);
    if (err) return err;
    if (getKenyanPhoneValidationReason(phone) !== null) return err;
    return null;
  }

  async function requestOtp() {
    const validationError = validatePhone();
    const e164 = normalizeKenyanPhone(phone).e164;
    if (validationError || !e164) {
      setPhoneError(validationError ?? 'Enter a valid Kenyan phone number.');
      return;
    }
    if (phoneConfirm.required && !phoneConfirm.confirmed) {
      setPhoneError('Please confirm the phone number before continuing.');
      return;
    }
    setLoading(true);
    setMsg('');
    setOk('');
    setPhoneError('');
    try {
      await api('/auth/otp/request', { method: 'POST', body: JSON.stringify({ phone: e164 }) });
      setStep('verify');
      setOk('OTP sent');
      // Fetch dev code when the local dev tool is available.
      if (import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEV_TOOLS === 'true') {
        try {
          const d = await api(`/dev/otp/latest?phone=${encodeURIComponent(e164)}`);
          setDevCode(d?.code ?? null);
        } catch {
          /* dev tools not available */
        }
      }
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function doLogin() {
    const validationError = validatePhone();
    const e164 = normalizeKenyanPhone(phone).e164;
    if (validationError || !e164) {
      setPhoneError(validationError ?? 'Enter a valid Kenyan phone number.');
      setStep('request');
      return;
    }
    if (phoneConfirm.required && !phoneConfirm.confirmed) {
      setPhoneError('Please confirm the phone number before continuing.');
      setStep('request');
      return;
    }
    setLoading(true);
    setMsg('');
    try {
      const result = await login(e164, code);
      const user = result.user;
      localStorage.setItem('maralink.workspace', defaultWorkspace(user));
      nav(homePathForUser(user), { replace: true });
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-semibold">Login</h1>
      {step === 'request' ? (
        <>
          <PhoneField
            label="Phone number / Nambari ya simu"
            id="login-phone"
            value={phone}
            onChange={(v) => {
              setPhone(v);
              if (phoneError) setPhoneError('');
            }}
            error={phoneError}
            required
            autoComplete="tel"
          />
          <PhoneConfirmPrompt
            localDigits={phone}
            confirmed={phoneConfirm.confirmed}
            onEdit={() => {
              phoneConfirm.reset();
              const el = document.getElementById('login-phone') as HTMLInputElement | null;
              el?.focus();
            }}
            onConfirm={phoneConfirm.confirm}
          />
          <button
            onClick={requestOtp}
            disabled={loading || !canSubmitPhone}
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
          <button
            onClick={doLogin}
            disabled={loading}
            className="w-full rounded bg-brand px-4 py-2 text-white disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Login'}
          </button>
        </>
      )}
      {ok && <p className="text-sm text-green-600">{ok}</p>}
      {msg && <p className="text-sm text-red-600">{msg}</p>}
    </div>
  );
}
