/**
 * Metadata-cache IndexedDB persistence — OWNER: W3a vault-core (P1).
 *
 * Obsidian persists its metadata cache between sessions for fast startup
 * (digest-core §6); the persisted copy is disposable and always reconstructable
 * from files. This stores per-file CachedMetadata keyed by (path, mtime, size)
 * so a warm start re-validates stats only, reparsing just the changed files.
 *
 * Browser-only: in the Node/vitest environment `indexedDB` is absent, so
 * `openCachePersistence` resolves to `null` and callers fall back to a cold
 * scan. Everything here is best-effort and never throws into the caller.
 */
import type { CachedMetadata, FileStats, VaultPath } from '../types';

const DB_PREFIX = 'fable-cache:';
const STORE = 'entries';
const DB_VERSION = 1;

export interface PersistedEntry {
  path: VaultPath;
  mtime: number;
  size: number;
  meta: CachedMetadata;
}

export interface CachePersistence {
  loadAll(): Promise<PersistedEntry[]>;
  put(entries: PersistedEntry[]): Promise<void>;
  remove(paths: VaultPath[]): Promise<void>;
  clear(): Promise<void>;
  close(): void;
}

/** True when IndexedDB is usable (browser). */
export function isPersistenceAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

/** A persisted entry is still valid iff its stats match the current file. */
export function isEntryFresh(entry: PersistedEntry, stat: FileStats | undefined): boolean {
  return !!stat && entry.mtime === stat.mtime && entry.size === stat.size;
}

function promisify<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Open (or create) the per-vault cache database. Returns null when IndexedDB is
 * unavailable or the open fails — callers then run a cold scan.
 */
export async function openCachePersistence(
  vaultName: string,
  version: number = DB_VERSION,
): Promise<CachePersistence | null> {
  if (!isPersistenceAvailable()) return null;
  let db: IDBDatabase;
  try {
    db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_PREFIX + vaultName, version);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(STORE)) {
          database.createObjectStore(STORE, { keyPath: 'path' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('idb blocked'));
    });
  } catch {
    return null;
  }

  const tx = (mode: IDBTransactionMode): IDBObjectStore =>
    db.transaction(STORE, mode).objectStore(STORE);

  return {
    async loadAll(): Promise<PersistedEntry[]> {
      try {
        return ((await promisify(tx('readonly').getAll())) as PersistedEntry[]) ?? [];
      } catch {
        return [];
      }
    },
    async put(entries: PersistedEntry[]): Promise<void> {
      if (entries.length === 0) return;
      try {
        const store = tx('readwrite');
        await Promise.all(entries.map((e) => promisify(store.put(e))));
      } catch {
        /* best-effort */
      }
    },
    async remove(paths: VaultPath[]): Promise<void> {
      if (paths.length === 0) return;
      try {
        const store = tx('readwrite');
        await Promise.all(paths.map((p) => promisify(store.delete(p))));
      } catch {
        /* best-effort */
      }
    },
    async clear(): Promise<void> {
      try {
        await promisify(tx('readwrite').clear());
      } catch {
        /* best-effort */
      }
    },
    close(): void {
      try {
        db.close();
      } catch {
        /* ignore */
      }
    },
  };
}
