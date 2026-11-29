/**
 * IndexedDB-backed persistence for the game save (task: "use auto indexdb saving").
 *
 * Replaces the localStorage-only storage with a larger, async IndexedDB store
 * (the save can grow with inventory/chest history). Falls back to localStorage
 * when IndexedDB is unavailable (private mode, old browsers).
 *
 * Implements Zustand's StateStorage interface (getItem/setItem/removeItem) so
 * it drops straight into `createJSONStorage(() => idbStorage)`.
 *
 * The old localStorage save is migrated lazily inside getItem (awaited) so the
 * store can never read empty state before the copy lands — no startup race.
 */

import type { StateStorage } from "zustand/middleware";

const DB_NAME = "spacestar";
const STORE = "saves";
const KEY = "v1";
const LS_KEY = "spacestar-save-v1";

function hasIDB(): boolean {
  return typeof indexedDB !== "undefined" && indexedDB !== null;
}

/** open the object store and run `fn` with a readwrite transaction */
function idbRun<T>(fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(STORE, "readwrite");
      try {
        const r = fn(tx.objectStore(STORE));
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      } catch (err) {
        reject(err);
      }
    };
    req.onerror = () => reject(req.error);
  });
}

/** one-time lazy migration of the old localStorage save into IndexedDB */
let migratePromise: Promise<void> | null = null;
function ensureMigrated(): Promise<void> {
  if (!hasIDB()) return Promise.resolve();
  if (migratePromise) return migratePromise;
  migratePromise = (async () => {
    try {
      let existing: string | null = null;
      try {
        existing = localStorage.getItem(LS_KEY);
      } catch { /* localStorage blocked */ }
      if (!existing) return;
      const cur = await idbRun<IDBValidKey | undefined>((s) => s.get(KEY));
      if (cur === undefined) {
        await idbRun((s) => s.put(existing, KEY));
      }
      try {
        localStorage.removeItem(LS_KEY);
      } catch { /* ignore */ }
    } catch {
      migratePromise = null; // retry next load on failure
    }
  })();
  return migratePromise;
}

/**
 * StateStorage backed by IndexedDB. All methods are async (return promises),
 * which Zustand's persist middleware supports.
 */
export const idbStorage: StateStorage = {
  getItem: async (_name: string): Promise<string | null> => {
    if (!hasIDB()) {
      try {
        return localStorage.getItem(LS_KEY);
      } catch {
        return null;
      }
    }
    try {
      await ensureMigrated();
      const v = await idbRun<IDBValidKey | undefined>((s) => s.get(KEY));
      return v === undefined ? null : String(v);
    } catch {
      return null;
    }
  },
  setItem: async (_name: string, value: string): Promise<void> => {
    if (!hasIDB()) {
      try {
        localStorage.setItem(LS_KEY, value);
      } catch { /* quota — ignore */ }
      return;
    }
    try {
      await idbRun((s) => s.put(value, KEY));
    } catch { /* ignore write failure */ }
  },
  removeItem: async (_name: string): Promise<void> => {
    if (!hasIDB()) {
      try {
        localStorage.removeItem(LS_KEY);
      } catch { /* ignore */ }
      return;
    }
    try {
      await idbRun((s) => s.delete(KEY));
    } catch { /* ignore */ }
  },
};

/** expose for callers that want to force a migration check at startup */
export function migrateLocalToIDB(): Promise<void> {
  return ensureMigrated();
}
