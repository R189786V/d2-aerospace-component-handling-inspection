import { D2SystemState } from '../types/d2';

const DB_NAME = 'd2_aerospace_inspection_db';
const STORE_NAME = 'system_state';
const STATE_KEY = 'current_state_v1';
const FALLBACK_LS_KEY = 'd2_aerospace_state_fallback_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

export async function loadPersistedState(): Promise<D2SystemState | null> {
  try {
    const db = await openDb();
    const data = await new Promise<D2SystemState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(STATE_KEY);
      getReq.onsuccess = () => resolve((getReq.result as D2SystemState) ?? null);
      getReq.onerror = () => reject(getReq.error);
    });
    db.close();
    if (data) return data;
  } catch {
    // Fall back to localStorage when IndexedDB is unavailable (e.g., SSR/tests)
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(FALLBACK_LS_KEY);
      if (raw) return JSON.parse(raw) as D2SystemState;
    }
  } catch {
    // ignore parse error
  }
  return null;
}

export async function savePersistedState(state: D2SystemState): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const putReq = store.put(state, STATE_KEY);
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    });
    db.close();
  } catch {
    try {
      if (typeof localStorage !== 'undefined') {
        // Trim heavy raw samples if falling back to localStorage quota
        const compact: D2SystemState = {
          ...state,
          events: state.events.slice(0, 10),
        };
        localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(compact));
      }
    } catch {
      // ignore storage quota error in restricted browser mode
    }
  }
}

export async function clearPersistedState(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const delReq = store.delete(STATE_KEY);
      delReq.onsuccess = () => resolve();
      delReq.onerror = () => reject(delReq.error);
    });
    db.close();
  } catch {
    // ignore
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(FALLBACK_LS_KEY);
    }
  } catch {
    // ignore
  }
}
