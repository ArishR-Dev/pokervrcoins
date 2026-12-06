import { CompletedGameSummary, OnlinePlayerCredentials } from '../types/poker';

const ONLINE_DB_NAME = 'chipora_online_client';
const ONLINE_DB_VERSION = 1;
const CREDENTIALS_STORE = 'credentials';
const HISTORY_STORE = 'onlineHistory';

function openOnlineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable.'));
      return;
    }
    const request = indexedDB.open(ONLINE_DB_NAME, ONLINE_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CREDENTIALS_STORE)) {
        db.createObjectStore(CREDENTIALS_STORE, { keyPath: 'roomId' });
      }
      if (!db.objectStoreNames.contains(HISTORY_STORE)) {
        db.createObjectStore(HISTORY_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed opening online store.'));
  });
}

export async function saveOnlineCredential(cred: OnlinePlayerCredentials): Promise<void> {
  const db = await openOnlineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CREDENTIALS_STORE, 'readwrite');
    tx.objectStore(CREDENTIALS_STORE).put(cred);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function getOnlineCredential(roomId: string): Promise<OnlinePlayerCredentials | null> {
  const db = await openOnlineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CREDENTIALS_STORE, 'readonly');
    const req = tx.objectStore(CREDENTIALS_STORE).get(roomId);
    req.onsuccess = () => resolve((req.result as OnlinePlayerCredentials) ?? null);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function listOnlineCredentials(): Promise<OnlinePlayerCredentials[]> {
  const db = await openOnlineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CREDENTIALS_STORE, 'readonly');
    const req = tx.objectStore(CREDENTIALS_STORE).getAll();
    req.onsuccess = () => {
      const list = ((req.result as OnlinePlayerCredentials[]) ?? []).sort(
        (a, b) => b.lastJoinedAt - a.lastJoinedAt
      );
      resolve(list);
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function removeOnlineCredential(roomId: string): Promise<void> {
  const db = await openOnlineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CREDENTIALS_STORE, 'readwrite');
    tx.objectStore(CREDENTIALS_STORE).delete(roomId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function saveOnlineCompletedGame(summary: CompletedGameSummary): Promise<void> {
  const db = await openOnlineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, 'readwrite');
    tx.objectStore(HISTORY_STORE).put({ ...summary, isOnline: true });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function listOnlineCompletedGames(): Promise<CompletedGameSummary[]> {
  const db = await openOnlineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, 'readonly');
    const req = tx.objectStore(HISTORY_STORE).getAll();
    req.onsuccess = () => {
      const list = ((req.result as CompletedGameSummary[]) ?? []).sort(
        (a, b) => b.endedAt - a.endedAt
      );
      resolve(list);
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}
