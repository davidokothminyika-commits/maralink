import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Request failed';
}

export default function TotpSetupPage() {
  const nav = useNavigate();
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [setupDone, setSetupDone] = useState(false);
  const setupStarted = useRef(false);

  useEffect(() => {
    // Guard against React StrictMode running the effect twice, which would
    // replace the secret shown on screen with a second generated secret.
    if (setupStarted.current) return;
    setupStarted.current = true;
    (async () => {
      try {
        const data = await api('/admin/auth/totp/setup', { method: 'POST' });
        setQr(data.qrDataUrl);
        setSecret(data.secret);
        setRecoveryCodes(data.recoveryCodes ?? []);
      } catch (e) {
        setMsg(errorMessage(e));
      }
    })();
  }, []);

  async function confirm() {
    setLoading(true);
    setMsg('');
    try {
      await api('/admin/auth/totp/confirm', { method: 'POST', body: JSON.stringify({ code }) });
      setSetupDone(true);
    } catch (e) {
      setMsg(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  if (setupDone) {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-2xl font-semibold">TOTP enabled</h1>
        <p className="text-sm text-muted">
          Your authenticator app is now linked. You can continue to the admin dashboard.
        </p>
        <button
          onClick={() => nav('/admin/users')}
          className="w-full rounded bg-brand px-4 py-2 text-white"
        >
          Continue
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-semibold">Set up authenticator</h1>
      <p className="text-sm text-muted">
        Scan the QR code with your authenticator app, then enter a code to confirm.
      </p>
      {qr && <img src={qr} alt="TOTP QR code" className="mx-auto" />}
      {secret && <p className="break-all text-xs text-muted">Secret: {secret}</p>}
      {recoveryCodes.length > 0 && (
        <div className="rounded border p-3">
          <p className="mb-2 text-sm font-semibold">Recovery codes (save these, shown once):</p>
          <ul className="grid grid-cols-2 gap-1 text-xs">
            {recoveryCodes.map((c) => (
              <li key={c} className="font-mono">
                {c}
              </li>
            ))}
          </ul>
        </div>
      )}
      <input
        className="w-full rounded border p-2"
        placeholder="Authenticator code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <button
        onClick={confirm}
        disabled={loading}
        className="w-full rounded bg-brand px-4 py-2 text-white disabled:opacity-50"
      >
        {loading ? 'Confirming...' : 'Confirm'}
      </button>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
    </div>
  );
}
