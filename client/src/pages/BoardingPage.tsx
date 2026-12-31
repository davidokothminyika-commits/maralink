/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api } from '../api';
import { useAuth } from '../auth';
import {
  verifyManifestSignature,
  isManifestExpired,
  type ManifestPayload,
} from '../manifest-crypto';
import {
  clearManifestIfSafe,
  clearQueueIfSafe,
  loadManifest,
  loadQueue,
  saveManifest,
  saveQueue,
  type ScanQueueEvent,
  type StoredManifest,
} from '../boarding-store';

const OFFLINE_BOARDING_ENABLED = import.meta.env.VITE_OFFLINE_BOARDING_ENABLED === 'true';

type ScanEvent = ScanQueueEvent & { id?: string };
type TripOption = {
  id: string;
  companyId: string;
  departureAt: string;
  routeName: string;
  vehicleRegistration: string;
  status: string;
};
type Preview = {
  result: string;
  reasonCode: string;
  canConfirm: boolean;
  mode: 'qr' | 'reference';
  token?: string;
  ticketReference?: string;
  ticket: {
    ticketReference: string;
    passengerName: string | null;
    seatLabel: string | null;
    routeName: string;
    departureAt: string;
    paymentStatus?: string;
  } | null;
  actualTrip: {
    tripId: string;
    routeName: string;
    departureAt: string;
    vehicleRegistration: string;
  } | null;
};
type PassengerRow = {
  ticketId: string;
  ticketReference: string;
  passengerName: string | null;
  seatLabel: string | null;
  paymentStatus: string;
  boarded: boolean;
};

const DEVICE_KEY = 'maralink_boarding_device_id';
function getDeviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}
async function sha256Hex(value: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
function fmtTime(iso: string) {
  return new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

export default function BoardingPage() {
  const { token } = useAuth();
  const [trips, setTrips] = useState<TripOption[]>([]);
  const [tripsError, setTripsError] = useState('');
  const [tripId, setTripId] = useState('');
  const [manifest, setManifest] = useState<ManifestPayload | null>(null);
  const [manifestMeta, setManifestMeta] = useState<StoredManifest | null>(null);
  const [summary, setSummary] = useState<{
    boarded: number;
    total: number;
    conflicts: number;
  } | null>(null);
  const [passengers, setPassengers] = useState<PassengerRow[]>([]);
  const [lastScan, setLastScan] = useState<any>(null);
  const [ticketReference, setTicketReference] = useState('');
  const [queue, setQueue] = useState<ScanEvent[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [isAuthoritative, setIsAuthoritative] = useState(true);
  const [handover, setHandover] = useState(false);
  const [handoverReason, setHandoverReason] = useState('');
  const [conflicts, setConflicts] = useState<any[]>([]);
  const [cameraOn, setCameraOn] = useState(false);
  const cameraWantedRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<any>(null);
  const scanLoopRef = useRef<number | null>(null);
  const handlingRef = useRef(false);
  const devicePublicId = useMemo(() => getDeviceId(), []);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  async function persistQueue(trip: string, next: ScanEvent[]) {
    setQueue(next);
    await saveQueue(trip, next);
  }

  async function loadTrips() {
    setTripsError('');
    try {
      const data = (await api('/boarding/trips')) as any;
      const list: TripOption[] = data?.trips ?? [];
      setTrips(list);
      if (!tripId && list.length > 0) {
        const now = Date.now();
        const upcoming = list.filter(
          (t) => new Date(t.departureAt).getTime() >= now - 6 * 60 * 60 * 1000,
        );
        const pick = upcoming[0] ?? list[0];
        if (pick) setTripId((prev) => prev || pick.id);
      }
    } catch (e: any) {
      const msg = e?.message || 'Failed to load trips';
      setError(msg);
      setTripsError(msg);
    }
  }
  useEffect(() => {
    if (token) void loadTrips();
  }, [token]);

  async function loadLocal(trip: string) {
    if (!OFFLINE_BOARDING_ENABLED) {
      setQueue([]);
      setManifest(null);
      setManifestMeta(null);
      return;
    }
    const q = await loadQueue(trip);
    setQueue(q);
    const stored = await loadManifest(trip);
    if (stored) {
      const ok = await verifyManifestSignature(stored.payload, stored.signature, stored.publicKey);
      if (!ok) {
        setError('Stored manifest signature is invalid. Refresh the manifest.');
        setManifest(null);
        setManifestMeta(null);
        return;
      }
      if (isManifestExpired(stored.payload)) {
        setError('Stored manifest has expired. Refresh the manifest.');
        setManifest(null);
        setManifestMeta(null);
        return;
      }
      setManifest(stored.payload);
      setManifestMeta(stored);
    } else {
      setManifest(null);
      setManifestMeta(null);
    }
  }
  useEffect(() => {
    if (!tripId) return;
    void loadLocal(tripId);
    void loadSummary(tripId);
    void loadPassengers(tripId);
  }, [tripId]);

  async function loadSummary(tid = tripId) {
    if (!tid || !token) return;
    try {
      const data = (await api(`/boarding/trips/${tid}/summary`)) as any;
      setSummary(data);
      if (data?.lastScan) setLastScan(data.lastScan);
      const c = (await api(`/boarding/trips/${tid}/conflicts`)) as any;
      setConflicts(c?.conflicts ?? []);
    } catch {
      if (!online) return; /* keep prior data */
    }
  }
  async function loadPassengers(tid = tripId) {
    if (!tid || !token) return;
    try {
      const data = (await api(`/boarding/trips/${tid}/passengers`)) as any;
      setPassengers(data?.passengers ?? []);
    } catch {
      /* best effort */
    }
  }

  // Live updates via Socket.IO (online-only Phase 6).
  useEffect(() => {
    if (!token || !tripId) return;
    const base = (
      import.meta.env.VITE_API_BASE_URL ??
      (import.meta.env.DEV ? '/api/v1' : 'http://127.0.0.1:4000/api/v1')
    ).replace(/\/api\/v1\/?$/, '');
    const socket: Socket = io(base || window.location.origin, {
      path: '/socket.io',
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    socket.on('connect', () => {
      socket.emit('boarding:join', { tripId });
      void loadSummary(tripId);
      void loadPassengers(tripId);
    });
    socket.on('boarding:update', (msg: any) => {
      if (msg?.tripId === tripId) {
        void loadSummary(tripId);
        void loadPassengers(tripId);
      }
    });
    return () => {
      socket.disconnect();
    };
  }, [token, tripId]);

  async function downloadManifest() {
    if (!OFFLINE_BOARDING_ENABLED) return;
    setError('');
    setStatusMsg('');
    if (!tripId) return setError('Select a trip first');
    try {
      const data = (await api(`/boarding/trips/${tripId}/manifests`, {
        method: 'POST',
        body: JSON.stringify({
          devicePublicId,
          isAuthoritative,
          handover,
          handoverReason: handoverReason || undefined,
        }),
      })) as any;
      const stored: StoredManifest = {
        payload: data.payload as ManifestPayload,
        signature: data.signature,
        publicKey: data.publicKey,
        storedAt: new Date().toISOString(),
      };
      const ok = await verifyManifestSignature(stored.payload, stored.signature, stored.publicKey);
      if (!ok) throw new Error('Downloaded manifest signature is invalid. It was not stored.');
      if (isManifestExpired(stored.payload))
        throw new Error('Downloaded manifest is expired. It was not stored.');
      await saveManifest(tripId, stored);
      setManifest(stored.payload);
      setManifestMeta(stored);
      setStatusMsg(
        `Manifest v${stored.payload.version} downloaded (${stored.payload.isAuthoritative ? 'authoritative offline' : 'online only'}).`,
      );
      await loadSummary();
    } catch (e: any) {
      setError(e.message);
    }
  }

  function stopCamera(pauseOnly = false) {
    if (scanLoopRef.current) window.clearTimeout(scanLoopRef.current);
    scanLoopRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
    if (!pauseOnly) cameraWantedRef.current = false;
  }
  useEffect(() => () => stopCamera(false), []);

  async function previewOfflineQr(tokenValue: string) {
    setPreview(null);
    if (!OFFLINE_BOARDING_ENABLED) {
      setError('No connection. Scanning requires a server response.');
      return;
    }
    if (!manifest || !manifestMeta) {
      setError('Download a manifest first.');
      return;
    }
    const ok = await verifyManifestSignature(
      manifest,
      manifestMeta.signature,
      manifestMeta.publicKey,
    );
    if (!ok) {
      setError('Manifest signature is invalid. Scan blocked.');
      return;
    }
    if (isManifestExpired(manifest)) {
      setError('Manifest expired. Refresh manifest.');
      return;
    }
    const hash = await sha256Hex(tokenValue);
    const entry = manifest.tickets.find((t) => t.tokenHash === hash);
    if (!entry) {
      setPreview({
        result: 'INVALID_TOKEN',
        reasonCode: 'NOT_IN_MANIFEST',
        canConfirm: false,
        mode: 'qr',
        token: tokenValue,
        ticket: null,
        actualTrip: null,
      });
      return;
    }
    const base = {
      ticketReference: entry.ticketReference,
      passengerName: entry.passengerName,
      seatLabel: entry.seatLabel,
      routeName: manifest.trip.route,
      departureAt: manifest.trip.departureAt,
      paymentStatus: undefined,
    };
    const already = queue.find((q) => q.tokenHash === hash && q.result === 'BOARDED');
    if (entry.status === 'REVOKED') {
      setPreview({
        result: 'REVOKED',
        reasonCode: 'REVOKED',
        canConfirm: false,
        mode: 'qr',
        token: tokenValue,
        ticket: base,
        actualTrip: null,
      });
      return;
    }
    if (already) {
      setPreview({
        result: 'ALREADY_BOARDED',
        reasonCode: 'ALREADY_BOARDED_LOCAL',
        canConfirm: false,
        mode: 'qr',
        token: tokenValue,
        ticket: base,
        actualTrip: null,
      });
      return;
    }
    setPreview({
      result: 'VALID',
      reasonCode: 'READY_TO_BOARD',
      canConfirm: true,
      mode: 'qr',
      token: tokenValue,
      ticket: base,
      actualTrip: null,
    });
  }

  async function previewOfflineReference(reference: string) {
    setPreview(null);
    if (!OFFLINE_BOARDING_ENABLED) {
      setError('No connection. Scanning requires a server response.');
      return;
    }
    if (!manifest || !manifestMeta) {
      setError('Download a manifest first.');
      return;
    }
    const ok = await verifyManifestSignature(
      manifest,
      manifestMeta.signature,
      manifestMeta.publicKey,
    );
    if (!ok) {
      setError('Manifest signature is invalid. Scan blocked.');
      return;
    }
    if (isManifestExpired(manifest)) {
      setError('Manifest expired. Refresh manifest.');
      return;
    }
    const entry = manifest.tickets.find(
      (t) => t.ticketReference.toUpperCase() === reference.toUpperCase(),
    );
    if (!entry) {
      setPreview({
        result: 'NOT_IN_MANIFEST',
        reasonCode: 'NOT_IN_MANIFEST',
        canConfirm: false,
        mode: 'reference',
        ticketReference: reference,
        ticket: null,
        actualTrip: null,
      });
      return;
    }
    const base = {
      ticketReference: entry.ticketReference,
      passengerName: entry.passengerName,
      seatLabel: entry.seatLabel,
      routeName: manifest.trip.route,
      departureAt: manifest.trip.departureAt,
      paymentStatus: undefined,
    };
    const already = queue.find(
      (q) => q.ticketReference?.toUpperCase() === reference.toUpperCase() && q.result === 'BOARDED',
    );
    if (entry.status === 'REVOKED') {
      setPreview({
        result: 'REVOKED',
        reasonCode: 'REVOKED',
        canConfirm: false,
        mode: 'reference',
        ticketReference: reference,
        ticket: base,
        actualTrip: null,
      });
      return;
    }
    if (already) {
      setPreview({
        result: 'ALREADY_BOARDED',
        reasonCode: 'ALREADY_BOARDED_LOCAL',
        canConfirm: false,
        mode: 'reference',
        ticketReference: reference,
        ticket: base,
        actualTrip: null,
      });
      return;
    }
    setPreview({
      result: 'VALID',
      reasonCode: 'READY_TO_BOARD',
      canConfirm: true,
      mode: 'reference',
      ticketReference: reference,
      ticket: base,
      actualTrip: null,
    });
  }

  async function handleQrDetected(tokenValue: string) {
    if (handlingRef.current) return;
    handlingRef.current = true;
    stopCamera(true);
    setError('');
    setStatusMsg('');
    setPreview(null);
    try {
      if (!tripId) {
        setError('Select a trip first');
        return;
      }
      if (!online) {
        await previewOfflineQr(tokenValue);
        return;
      }
      const data = (await api(`/boarding/trips/${tripId}/scan/preview`, {
        method: 'POST',
        body: JSON.stringify({ mode: 'qr', token: tokenValue }),
      })) as any;
      setPreview({ ...data, mode: 'qr', token: tokenValue });
    } catch (e: any) {
      setPreview(null);
      setError(e.message || 'Could not verify ticket. No server response.');
    } finally {
      handlingRef.current = false;
    }
  }

  async function handleManualLookup() {
    stopCamera(true);
    setError('');
    setStatusMsg('');
    setPreview(null);
    if (!tripId) return setError('Select a trip first');
    if (!ticketReference.trim()) return setError('Enter a ticket reference');
    if (!online) {
      await previewOfflineReference(ticketReference.trim());
      return;
    }
    try {
      const data = (await api(`/boarding/trips/${tripId}/scan/preview`, {
        method: 'POST',
        body: JSON.stringify({ mode: 'reference', ticketReference: ticketReference.trim() }),
      })) as any;
      setPreview({ ...data, mode: 'reference', ticketReference: ticketReference.trim() });
    } catch (e: any) {
      setPreview(null);
      setError(e.message || 'Could not verify ticket. No server response.');
    }
  }

  async function confirmBoarding() {
    if (!preview || !preview.canConfirm) return;
    setError('');
    setStatusMsg('');
    if (!online) {
      if (!OFFLINE_BOARDING_ENABLED) {
        setError('No connection. Boarding cannot be confirmed without a server response.');
        return;
      }
      try {
        if (preview.mode === 'qr' && preview.token) await scanOfflineByToken(preview.token, true);
        else if (preview.mode === 'reference' && preview.ticketReference)
          await scanOfflineByReference(preview.ticketReference, true);
        setPreview(null);
        setTicketReference('');
        setStatusMsg('Boarded locally (queued for sync).');
        if (cameraWantedRef.current) void startCamera();
      } catch (e: any) {
        setError(e.message);
      }
      return;
    }
    try {
      const body: any = {
        mode: preview.mode,
        localEventId: crypto.randomUUID(),
        scannedAt: new Date().toISOString(),
      };
      if (preview.mode === 'qr') body.token = preview.token;
      else body.ticketReference = preview.ticketReference;
      const data = (await api(`/boarding/trips/${tripId}/scan`, {
        method: 'POST',
        body: JSON.stringify(body),
      })) as any;
      setLastScan(data.event);
      setPreview(null);
      setTicketReference('');
      setStatusMsg(`Scan result: ${data.event.result}`);
      await loadSummary();
      await loadPassengers();
      if (cameraWantedRef.current) void startCamera();
    } catch (e: any) {
      setError(e.message || 'Could not confirm boarding. No server response.');
    }
  }

  async function scanOfflineByReference(reference: string, confirmed = false) {
    if (!manifest || !manifestMeta) {
      setError('Download a manifest first.');
      return;
    }
    if (!confirmed) return;
    const entry = manifest.tickets.find(
      (t) => t.ticketReference.toUpperCase() === reference.toUpperCase(),
    );
    const ev: ScanEvent = {
      localEventId: crypto.randomUUID(),
      ticketReference: entry?.ticketReference ?? reference,
      tokenHash: entry?.tokenHash,
      result: 'BOARDED',
      reasonCode: 'BOARDED',
      scannedAt: new Date().toISOString(),
      passengerName: entry?.passengerName ?? null,
      seatLabel: entry?.seatLabel ?? null,
      synced: false,
    };
    await persistQueue(tripId, [ev, ...queue]);
    setLastScan(ev);
  }
  async function scanOfflineByToken(tokenValue: string, confirmed = false) {
    if (!manifest || !manifestMeta) {
      setError('Download a manifest first.');
      return;
    }
    if (!confirmed) return;
    const hash = await sha256Hex(tokenValue);
    const entry = manifest.tickets.find((t) => t.tokenHash === hash);
    const ev: ScanEvent = {
      localEventId: crypto.randomUUID(),
      ticketReference: entry?.ticketReference ?? null,
      tokenHash: hash,
      result: 'BOARDED',
      reasonCode: 'BOARDED',
      scannedAt: new Date().toISOString(),
      passengerName: entry?.passengerName ?? null,
      seatLabel: entry?.seatLabel ?? null,
      synced: false,
    };
    await persistQueue(tripId, [ev, ...queue]);
    setLastScan(ev);
  }

  async function sync() {
    if (!OFFLINE_BOARDING_ENABLED) return;
    setError('');
    setStatusMsg('');
    if (!tripId) return;
    const currentQueue = await loadQueue(tripId);
    const unsynced = currentQueue.filter((e) => !e.synced);
    if (unsynced.length === 0) {
      setQueue(currentQueue);
      setStatusMsg('Nothing to sync.');
      return;
    }
    try {
      const data = (await api(`/boarding/trips/${tripId}/sync`, {
        method: 'POST',
        body: JSON.stringify({
          deviceId: devicePublicId,
          events: unsynced.map((e) => ({
            localEventId: e.localEventId,
            tokenHash: e.tokenHash,
            ticketReference: e.ticketReference ?? undefined,
            scannedAt: e.scannedAt,
            result: e.result,
          })),
        }),
      })) as any;
      const byLocal = new Map((data.events ?? []).map((e: any) => [e.localEventId, e]));
      const next = currentQueue.map((e) =>
        byLocal.has(e.localEventId)
          ? { ...e, synced: true, result: (byLocal.get(e.localEventId) as any).result }
          : e,
      );
      await persistQueue(tripId, next);
      setStatusMsg(`Synced ${(data.events ?? []).length} event(s).`);
      await loadSummary();
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function safeClear() {
    if (!OFFLINE_BOARDING_ENABLED) return;
    setError('');
    setStatusMsg('');
    if (!tripId) return;
    const qCleared = await clearQueueIfSafe(tripId);
    const mCleared = await clearManifestIfSafe(tripId);
    if (!qCleared || !mCleared) {
      setError('Cannot clear local data while unsynced scans exist. Sync first.');
      return;
    }
    setQueue([]);
    setManifest(null);
    setManifestMeta(null);
    setLastScan(null);
    setConflicts([]);
    setSummary(null);
    setStatusMsg('Local boarding data cleared.');
  }

  async function startCamera() {
    setError('');
    cameraWantedRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
      const hasBarcodeDetector = 'BarcodeDetector' in window;
      if (hasBarcodeDetector) {
        detectorRef.current = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
      } else {
        detectorRef.current = null;
      }
      const loop = async () => {
        if (!videoRef.current || !streamRef.current) return;
        try {
          let value: string | null = null;
          if (detectorRef.current) {
            const codes = await detectorRef.current.detect(videoRef.current);
            value = codes?.[0]?.rawValue ?? null;
          } else {
            const video = videoRef.current;
            const w = video.videoWidth;
            const h = video.videoHeight;
            if (w && h) {
              const canvas = canvasRef.current;
              if (canvas) {
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  ctx.drawImage(video, 0, 0, w, h);
                  const img = ctx.getImageData(0, 0, w, h);
                  if (!(window as any).__jsqr) {
                    // @ts-expect-error vendored UMD module (jsQR v1.4.0)
                    const mod: any = await import('../vendor/jsqr.js');
                    (window as any).__jsqr = mod.default ?? mod;
                  }
                  const decode = (window as any).__jsqr;
                  const result = typeof decode === 'function' ? decode(img.data, w, h) : null;
                  value = result?.data ?? null;
                }
              }
            }
          }
          if (value) {
            await handleQrDetected(value);
            return;
          }
        } catch {
          /* frame */
        }
        scanLoopRef.current = window.setTimeout(loop, 350);
      };
      void loop();
    } catch (e: any) {
      setError(e.message || 'Camera unavailable');
      cameraWantedRef.current = false;
    }
  }

  function dismissPreview() {
    setPreview(null);
    if (cameraWantedRef.current) void startCamera();
  }
  const selectedTrip = trips.find((t) => t.id === tripId);
  const unsyncedCount = queue.filter((e) => !e.synced).length;
  const boardedCount = summary?.boarded ?? manifest?.totals.boarded ?? 0;
  const totalCount = summary?.total ?? manifest?.totals.booked ?? 0;

  return (
    <div
      className="mx-auto flex min-h-[700px] w-full max-w-[430px] flex-col bg-[#F2F5FC] pb-28"
      data-testid="boarding-page"
    >
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[#DCE3EF] bg-white px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DEEAFF] text-[#3674D5]">
            🚌
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-[18px] font-semibold leading-[26px] text-[#0F1F3A]">
              {selectedTrip?.routeName ?? manifest?.trip.route ?? 'Boarding scanner'}
            </h1>
            <p className="text-[12px] leading-4 text-[#55627A]">
              {selectedTrip
                ? `${fmtTime(selectedTrip.departureAt)} · ${selectedTrip.vehicleRegistration}`
                : 'Select an assigned trip'}
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#DEEAFF] px-3 py-1 text-[12px] text-[#2A5CAD]">
          <span>
            {OFFLINE_BOARDING_ENABLED && manifest
              ? `Manifest v${manifest.version}`
              : online
                ? 'Live'
                : 'No connection'}
          </span>
        </span>
      </header>

      <div
        className={`flex items-center gap-2 border-b px-4 py-2 text-[12px] ${online ? 'border-[#DCE3EF] bg-[#E3F4EA] text-[#1E6B45]' : 'border-[#DB8F30]/30 bg-[#FDF1E0] text-[#8A5310]'}`}
        role="status"
      >
        <span>{online ? 'Online' : 'No connection'}</span>
        <span>·</span>
        <span>
          {online
            ? 'Live server checks required before boarding'
            : 'No connection. A ticket cannot be marked valid without a server response.'}
        </span>
      </div>

      <main className="flex flex-col gap-4 px-4 pt-4">
        <section className="rounded-[24px] bg-white p-4 shadow-[0_4px_16px_rgba(15,31,58,0.06)]">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold text-[#0F1F3A]">Select trip</h2>
            <button
              className="text-[12px] text-[#3674D5]"
              type="button"
              onClick={() => {
                void loadTrips();
              }}
            >
              Refresh
            </button>
          </div>
          {tripsError && (
            <p className="mt-2 text-[12px] text-[#8A1F1F]" role="alert">
              {tripsError}
            </p>
          )}
          {trips.length === 0 ? (
            <p className="mt-2 text-[12px] text-[#55627A]">No assigned trips found.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {trips.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    className={`w-full rounded-[12px] border p-3 text-left ${tripId === t.id ? 'border-[#3674D5] bg-[#DEEAFF]' : 'border-[#DCE3EF] bg-white'}`}
                    onClick={() => setTripId(t.id)}
                    data-testid={`trip-option-${t.id}`}
                  >
                    <div className="text-[14px] font-medium text-[#0F1F3A]">{t.routeName}</div>
                    <div className="text-[12px] text-[#55627A]">
                      {fmtTime(t.departureAt)} · {t.vehicleRegistration || 'Vehicle'}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {OFFLINE_BOARDING_ENABLED && (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-[12px] text-[#55627A]">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isAuthoritative}
                    onChange={(e) => setIsAuthoritative(e.target.checked)}
                  />{' '}
                  Authoritative offline device
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={handover}
                    onChange={(e) => setHandover(e.target.checked)}
                  />{' '}
                  Handover
                </label>
              </div>
              {handover && (
                <input
                  className="mt-2 min-h-[44px] w-full rounded-[12px] border border-[#DCE3EF] px-3"
                  value={handoverReason}
                  onChange={(e) => setHandoverReason(e.target.value)}
                  placeholder="Handover reason (unsynced scans warning acknowledged)"
                />
              )}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  className="min-h-[48px] rounded-full bg-[#DEEAFF] px-4 text-[14px] font-medium text-[#2A5CAD]"
                  onClick={() => {
                    void downloadManifest();
                  }}
                  type="button"
                >
                  Download / refresh manifest
                </button>
                <button
                  className="min-h-[48px] rounded-full border border-[#DCE3EF] px-4 text-[14px] font-medium text-[#0F1F3A]"
                  onClick={() => {
                    void safeClear();
                  }}
                  type="button"
                >
                  Clear local data
                </button>
              </div>
            </>
          )}
        </section>

        <section
          aria-label="QR ticket scanner"
          className="flex flex-col gap-3 rounded-[24px] bg-white p-4 shadow-[0_4px_16px_rgba(15,31,58,0.06)]"
        >
          <div className="relative flex h-[180px] w-full flex-col items-center justify-center overflow-hidden rounded-[16px] bg-[#0F1F3A] p-5 text-white">
            <video
              ref={videoRef}
              className={`absolute inset-0 h-full w-full object-cover ${cameraOn ? '' : 'hidden'}`}
              muted
              playsInline
            />
            <canvas ref={canvasRef} className="hidden" />
            <div className="relative flex h-[140px] w-[140px] items-center justify-center pointer-events-none">
              <span className="absolute left-0 top-0 h-7 w-7 rounded-tl-[12px] border-l-4 border-t-4 border-white"></span>
              <span className="absolute right-0 top-0 h-7 w-7 rounded-tr-[12px] border-r-4 border-t-4 border-white"></span>
              <span className="absolute bottom-0 left-0 h-7 w-7 rounded-bl-[12px] border-b-4 border-l-4 border-white"></span>
              <span className="absolute bottom-0 right-0 h-7 w-7 rounded-br-[12px] border-b-4 border-r-4 border-white"></span>
              {!cameraOn && (
                <div className="text-center">
                  <div className="text-3xl">▢</div>
                  <div className="mt-2 text-[12px] text-[#DEEAFF]">
                    Scan QR or enter ticket reference
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              className="min-h-[44px] rounded-full bg-[#3674D5] px-4 text-[14px] font-medium text-white"
              onClick={() => void startCamera()}
              type="button"
              data-testid="start-camera-btn"
            >
              Start camera
            </button>
            <button
              className="min-h-[44px] rounded-full border border-[#DCE3EF] px-4 text-[14px]"
              onClick={() => stopCamera(false)}
              type="button"
            >
              Stop camera
            </button>
          </div>
          <label className="block text-[12px] text-[#55627A]" htmlFor="ticket-ref-input">
            Ticket reference (manual fallback)
          </label>
          <input
            id="ticket-ref-input"
            className="min-h-[44px] w-full rounded-[12px] border border-[#DCE3EF] px-3"
            value={ticketReference}
            onChange={(e) => setTicketReference(e.target.value)}
            placeholder="e.g. TKT-ABC123"
          />
          <div className="grid grid-cols-2 gap-3">
            <button
              id="scan-ticket-btn"
              data-testid="scan-ticket-btn"
              className="min-h-[48px] rounded-full bg-[#3674D5] px-4 text-[14px] font-medium text-white"
              onClick={() => {
                void handleManualLookup();
              }}
              type="button"
            >
              Enter ID
            </button>
            <button
              className="min-h-[48px] rounded-full border border-[#DCE3EF] bg-white px-4 text-[14px] font-medium text-[#0F1F3A]"
              onClick={() => {
                setTicketReference('');
                setError('');
                setStatusMsg('');
              }}
              type="button"
            >
              Clear
            </button>
          </div>
          <p className="text-[11px] text-[#55627A]">
            Camera scan needs no typing. QR is verified by the server; confirm before boarding is
            recorded.
          </p>
        </section>

        {preview && (
          <section
            aria-label="Scan preview"
            className="flex flex-col gap-3 rounded-[24px] bg-white p-5 shadow-[0_4px_16px_rgba(15,31,58,0.06)]"
            data-testid="scan-preview"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12px] text-[#55627A]">Scan result</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] ${preview.canConfirm ? 'bg-[#E3F4EA] text-[#1E6B45]' : 'bg-[#FDF1E0] text-[#8A5310]'}`}
                data-testid="preview-result"
              >
                {preview.result}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[13px]">
              <div>
                <div className="text-[#55627A]">Passenger</div>
                <div className="font-semibold text-[#0F1F3A]" data-testid="preview-passenger">
                  {preview.ticket?.passengerName ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-[#55627A]">Seat</div>
                <div className="font-semibold text-[#0F1F3A]" data-testid="preview-seat">
                  {preview.ticket?.seatLabel ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-[#55627A]">Ticket</div>
                <div className="font-semibold text-[#0F1F3A]" data-testid="preview-ticket">
                  {preview.ticket?.ticketReference ?? preview.ticketReference ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-[#55627A]">Trip</div>
                <div className="font-semibold text-[#0F1F3A]" data-testid="preview-trip">
                  {preview.ticket?.routeName ?? selectedTrip?.routeName ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-[#55627A]">Date / time</div>
                <div className="font-semibold text-[#0F1F3A]" data-testid="preview-time">
                  {preview.ticket?.departureAt
                    ? fmtTime(preview.ticket.departureAt)
                    : selectedTrip
                      ? fmtTime(selectedTrip.departureAt)
                      : '—'}
                </div>
              </div>
              <div>
                <div className="text-[#55627A]">Payment</div>
                <div className="font-semibold text-[#0F1F3A]" data-testid="preview-payment">
                  {preview.ticket?.paymentStatus ?? '—'}
                </div>
              </div>
            </div>
            {!preview.canConfirm && (
              <p className="text-[13px] text-[#8A5310]" data-testid="preview-reason">
                {preview.reasonCode === 'WRONG_TRIP' && preview.actualTrip
                  ? `Wrong trip. This ticket is for ${preview.actualTrip.routeName} (${fmtTime(preview.actualTrip.departureAt)}${preview.actualTrip.vehicleRegistration ? ` · ${preview.actualTrip.vehicleRegistration}` : ''}).`
                  : `Cannot board: ${preview.reasonCode}`}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              {preview.canConfirm ? (
                <button
                  className="min-h-[48px] rounded-full bg-[#1E6B45] px-4 text-[14px] font-medium text-white"
                  onClick={() => {
                    void confirmBoarding();
                  }}
                  type="button"
                  data-testid="confirm-boarding-btn"
                >
                  Confirm boarding
                </button>
              ) : (
                <div data-testid="no-confirm" />
              )}
              <button
                className="min-h-[48px] rounded-full border border-[#DCE3EF] px-4 text-[14px] font-medium text-[#0F1F3A]"
                onClick={dismissPreview}
                type="button"
              >
                Dismiss
              </button>
            </div>
          </section>
        )}

        <section
          aria-label="Last scan result"
          className="flex flex-col gap-3 rounded-[24px] bg-white p-5 shadow-[0_4px_16px_rgba(15,31,58,0.06)]"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] text-[#55627A]">Last recorded scan</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] ${lastScan?.result === 'BOARDED' ? 'bg-[#E3F4EA] text-[#1E6B45]' : 'bg-[#FDF1E0] text-[#8A5310]'}`}
              data-testid="scan-result"
            >
              {lastScan
                ? `${lastScan.result}${lastScan.synced === false ? ' · queued locally' : ''}`
                : 'No scans yet'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex flex-col gap-1">
              <span
                className="text-[18px] font-semibold text-[#0F1F3A]"
                data-testid="scan-passenger"
              >
                {lastScan?.passengerName ?? '—'}
              </span>
              <span className="text-[12px] text-[#55627A]" data-testid="scan-ticket-ref">
                {lastScan?.ticketReference ?? '—'}
              </span>
            </div>
            <div className="flex flex-col items-end gap-1">
              <span className="text-[12px] text-[#55627A]">Seat</span>
              <span
                className="rounded-full bg-[#DEEAFF] px-3 py-1 text-[20px] font-medium text-[#2A5CAD]"
                data-testid="scan-seat"
              >
                {lastScan?.seatLabel || '—'}
              </span>
            </div>
          </div>
        </section>

        <section className="rounded-[24px] bg-white p-4 shadow-[0_4px_16px_rgba(15,31,58,0.06)]">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold text-[#0F1F3A]">Passenger list</h2>
            <span className="text-[12px] text-[#55627A]">Live</span>
          </div>
          {passengers.length === 0 ? (
            <p className="mt-2 text-[12px] text-[#55627A]">No passengers loaded.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {passengers.map((p) => (
                <li
                  key={p.ticketId}
                  className="flex items-center justify-between rounded-[12px] border border-[#DCE3EF] p-2 text-[12px]"
                >
                  <div>
                    <div className="font-medium text-[#0F1F3A]">
                      {p.passengerName ?? 'Passenger'}
                    </div>
                    <div className="text-[#55627A]">
                      {p.ticketReference} · Seat {p.seatLabel ?? '—'} · {p.paymentStatus}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-1 ${p.boarded ? 'bg-[#E3F4EA] text-[#1E6B45]' : 'bg-[#F2F5FC] text-[#55627A]'}`}
                  >
                    {p.boarded ? 'Boarded' : 'Not boarded'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {OFFLINE_BOARDING_ENABLED && (
          <section className="rounded-[24px] bg-white p-4 shadow-[0_4px_16px_rgba(15,31,58,0.06)]">
            <h2 className="text-[16px] font-semibold text-[#0F1F3A]">Conflicts</h2>
            {conflicts.length === 0 ? (
              <p className="mt-2 text-[12px] text-[#55627A]">No conflicts.</p>
            ) : (
              <ul className="mt-2 space-y-2 text-[12px] text-[#55627A]">
                {conflicts.map((c) => (
                  <li key={c.id} className="rounded border p-2">
                    <div>
                      {c.ticketReference} · {c.result} · {c.reasonCode}{' '}
                      {c.conflictResolvedAt ? `(resolved)` : '(needs review)'}
                    </div>
                    {!c.conflictResolvedAt && (
                      <button
                        className="mt-2 rounded border px-2 py-1"
                        type="button"
                        onClick={async () => {
                          const note = window.prompt('Resolution note (required):');
                          if (!note) return;
                          try {
                            await api(`/boarding/events/${c.id}/resolve`, {
                              method: 'POST',
                              body: JSON.stringify({ resolutionNote: note }),
                            });
                            await loadSummary();
                          } catch (e: any) {
                            setError(e.message);
                          }
                        }}
                      >
                        Resolve
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {error && (
          <p className="rounded-[12px] bg-[#FDECEC] p-3 text-[14px] text-[#8A1F1F]" role="alert">
            {error}
          </p>
        )}
        {statusMsg && (
          <p className="rounded-[12px] bg-[#E3F4EA] p-3 text-[14px] text-[#1E6B45]">{statusMsg}</p>
        )}
      </main>

      <footer className="fixed bottom-0 left-1/2 z-20 flex w-full max-w-[430px] -translate-x-1/2 items-center justify-between gap-3 border-t border-[#DCE3EF] bg-white px-4 py-3 shadow-[0_8px_24px_rgba(15,31,58,0.12)]">
        <div className="flex flex-col gap-1">
          <span className="text-[12px] text-[#55627A]">Boarded</span>
          <span className="text-[20px] font-medium text-[#0F1F3A]" data-testid="boarded-count">
            {boardedCount} / {totalCount}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex flex-col items-end gap-1">
            <span className="text-[12px] text-[#55627A]">
              {OFFLINE_BOARDING_ENABLED ? 'Sync status' : 'Connection'}
            </span>
            <span
              className={`text-[14px] font-medium ${online ? 'text-[#1E6B45]' : 'text-[#8A5310]'}`}
              data-testid="sync-queued"
            >
              {OFFLINE_BOARDING_ENABLED
                ? `${unsyncedCount} queued offline`
                : online
                  ? 'Live'
                  : 'No connection'}
            </span>
          </div>
          {OFFLINE_BOARDING_ENABLED && (
            <button
              aria-label="Retry manifest sync"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#DEEAFF] text-[#2A5CAD]"
              onClick={() => {
                void sync();
              }}
              type="button"
            >
              ↻
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
