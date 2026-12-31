import type { ManifestPayload } from './manifest-crypto';

export type StoredManifest = {
  payload: ManifestPayload;
  signature: string;
  publicKey: string;
  storedAt: string;
};
export type ScanQueueEvent = {
  localEventId: string;
  ticketReference?: string | null;
  tokenHash?: string;
  result: string;
  reasonCode?: string | null;
  scannedAt: string;
  passengerName?: string | null;
  seatLabel?: string | null;
  synced?: boolean;
};

const DB_NAME = 'maralink-boarding';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('manifests')) db.createObjectStore('manifests');
      if (!db.objectStoreNames.contains('queues')) db.createObjectStore('queues');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function get<T>(store: string, key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function put(store: string, key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function del(store: string, key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveManifest(tripId: string, manifest: StoredManifest): Promise<void> {
  await put('manifests', tripId, manifest);
}
export async function loadManifest(tripId: string): Promise<StoredManifest | undefined> {
  return get<StoredManifest>('manifests', tripId);
}
export async function clearManifest(tripId: string): Promise<void> {
  await del('manifests', tripId);
}
export async function saveQueue(tripId: string, queue: ScanQueueEvent[]): Promise<void> {
  await put('queues', tripId, queue);
}
export async function loadQueue(tripId: string): Promise<ScanQueueEvent[]> {
  return (await get<ScanQueueEvent[]>('queues', tripId)) ?? [];
}
export async function clearQueueIfSafe(tripId: string): Promise<boolean> {
  const q = await loadQueue(tripId);
  if (q.some((e) => !e.synced)) return false; // never delete unsynced scans
  await del('queues', tripId);
  return true;
}
export async function clearManifestIfSafe(tripId: string): Promise<boolean> {
  const q = await loadQueue(tripId);
  if (q.some((e) => !e.synced)) return false;
  await del('manifests', tripId);
  return true;
}
