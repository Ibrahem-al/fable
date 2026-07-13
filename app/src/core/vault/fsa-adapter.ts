/**
 * Browser File System Access adapter — OWNER: W3a vault-core.
 *
 * Backs a real on-disk vault opened via `window.showDirectoryPicker()` in
 * Chromium. The picked FileSystemDirectoryHandle is the vault root; all paths
 * stay vault-relative + POSIX (types.ts invariant). Lookups are case-insensitive
 * (Windows vaults) but storage is case-preserving.
 *
 * Degradations documented in the contract: ctime is unavailable (reported 0);
 * there are no native change events, so watch() polls (~2 s) and diffs a
 * (path, size, lastModified) snapshot into batched AdapterEvents. Rename is
 * FileSystemHandle.move() when present, else copy+delete.
 */
import type {
  AdapterEvent,
  AdapterListing,
  FileStats,
  VaultAdapter,
  VaultPath,
} from '../types';
import { normalizePath, parentPath, pathExtension, pathName } from '../paths';

/** window.showDirectoryPicker is not in every lib.dom version — narrow it here. */
interface DirectoryPickerWindow {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

/** FileSystemHandle.move() is a recent addition, not yet in lib.dom. */
type MovableHandle = FileSystemHandle & {
  move?: (parent: FileSystemDirectoryHandle, name: string) => Promise<void>;
};

/** The async-iterable directory handle (entries()/values() not in every lib.dom). */
type IterableDirHandle = FileSystemDirectoryHandle & {
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
};

/** Async-iterate a directory's [name, handle] pairs across lib.dom versions. */
function dirEntries(dir: FileSystemDirectoryHandle): AsyncIterableIterator<[string, FileSystemHandle]> {
  return (dir as IterableDirHandle).entries();
}

const MIME_BY_EXT: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  pdf: 'application/pdf',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
};

const POLL_MS = 2000;

function isHiddenPath(path: VaultPath): boolean {
  return path.split('/').some((seg) => seg.startsWith('.'));
}

interface Snapshot {
  mtime: number;
  size: number;
}

export class FsaVaultAdapter implements VaultAdapter {
  readonly id = 'fsa';
  readonly vaultName: string;
  readonly capabilities = { watch: true, systemTrash: false, persistent: true };

  private watchers = new Set<(events: AdapterEvent[]) => void>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private snapshot = new Map<VaultPath, Snapshot>(); // lower-cased path -> stat
  private urlCache = new Map<VaultPath, string>();

  static isSupported(): boolean {
    return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
  }

  /** Prompt for a folder and construct the adapter (Chromium only). */
  static async pick(): Promise<FsaVaultAdapter> {
    const w = window as unknown as DirectoryPickerWindow;
    if (!w.showDirectoryPicker) throw new Error('[fable] File System Access unsupported');
    const handle = await w.showDirectoryPicker({ mode: 'readwrite' });
    return new FsaVaultAdapter(handle);
  }

  constructor(private root: FileSystemDirectoryHandle) {
    this.vaultName = root.name;
  }

  /* -- path walking (case-insensitive resolution) -------------------------- */

  private async childDir(
    dir: FileSystemDirectoryHandle,
    name: string,
    create: boolean,
  ): Promise<FileSystemDirectoryHandle | null> {
    try {
      return await dir.getDirectoryHandle(name, { create });
    } catch {
      if (create) return null;
      // case-insensitive fallback
      const lower = name.toLowerCase();
      for await (const [childName, handle] of dirEntries(dir)) {
        if (handle.kind === 'directory' && childName.toLowerCase() === lower) {
          return handle as FileSystemDirectoryHandle;
        }
      }
      return null;
    }
  }

  private async childFile(
    dir: FileSystemDirectoryHandle,
    name: string,
    create: boolean,
  ): Promise<FileSystemFileHandle | null> {
    try {
      return await dir.getFileHandle(name, { create });
    } catch {
      if (create) return null;
      const lower = name.toLowerCase();
      for await (const [childName, handle] of dirEntries(dir)) {
        if (handle.kind === 'file' && childName.toLowerCase() === lower) {
          return handle as FileSystemFileHandle;
        }
      }
      return null;
    }
  }

  /** Resolve the directory handle for a folder path, creating parents if asked. */
  private async dirHandle(path: VaultPath, create: boolean): Promise<FileSystemDirectoryHandle | null> {
    const p = normalizePath(path);
    if (p === '') return this.root;
    let dir: FileSystemDirectoryHandle | null = this.root;
    for (const seg of p.split('/')) {
      if (!dir) return null;
      dir = await this.childDir(dir, seg, create);
    }
    return dir;
  }

  private async fileHandle(path: VaultPath, create: boolean): Promise<FileSystemFileHandle | null> {
    const p = normalizePath(path);
    const parent = parentPath(p) ?? '';
    const dir = await this.dirHandle(parent, create);
    if (!dir) return null;
    return this.childFile(dir, pathName(p), create);
  }

  /* -- listing ------------------------------------------------------------- */

  async list(dir: VaultPath, includeConfig = false): Promise<AdapterListing> {
    const d = normalizePath(dir);
    const handle = await this.dirHandle(d, false);
    const files: VaultPath[] = [];
    const folders: VaultPath[] = [];
    const stats: Record<VaultPath, FileStats> = {};
    if (!handle) return { files, folders, stats };
    for await (const [name, child] of dirEntries(handle)) {
      const path = d === '' ? name : d + '/' + name;
      if (!includeConfig && isHiddenPath(path)) continue;
      if (child.kind === 'directory') {
        folders.push(path);
      } else {
        const file = await (child as FileSystemFileHandle).getFile();
        files.push(path);
        stats[path] = { ctime: 0, mtime: file.lastModified, size: file.size };
      }
    }
    return { files, folders, stats };
  }

  async listAll(includeConfig = false): Promise<AdapterListing> {
    const files: VaultPath[] = [];
    const folders: VaultPath[] = [];
    const stats: Record<VaultPath, FileStats> = {};
    const walk = async (dir: FileSystemDirectoryHandle, prefix: string): Promise<void> => {
      for await (const [name, child] of dirEntries(dir)) {
        const path = prefix === '' ? name : prefix + '/' + name;
        if (!includeConfig && isHiddenPath(path)) continue;
        if (child.kind === 'directory') {
          folders.push(path);
          await walk(child as FileSystemDirectoryHandle, path);
        } else {
          const file = await (child as FileSystemFileHandle).getFile();
          files.push(path);
          stats[path] = { ctime: 0, mtime: file.lastModified, size: file.size };
        }
      }
    };
    await walk(this.root, '');
    return { files, folders, stats };
  }

  /* -- reads --------------------------------------------------------------- */

  async read(path: VaultPath): Promise<string> {
    const handle = await this.fileHandle(path, false);
    if (!handle) throw new Error(`[fable] file not found: ${path}`);
    return (await handle.getFile()).text();
  }

  async readBinary(path: VaultPath): Promise<ArrayBuffer> {
    const handle = await this.fileHandle(path, false);
    if (!handle) throw new Error(`[fable] file not found: ${path}`);
    return (await handle.getFile()).arrayBuffer();
  }

  /* -- writes -------------------------------------------------------------- */

  async write(path: VaultPath, data: string): Promise<void> {
    await this.writeAny(path, data);
  }

  async writeBinary(path: VaultPath, data: ArrayBuffer): Promise<void> {
    await this.writeAny(path, data);
  }

  private async writeAny(path: VaultPath, data: string | ArrayBuffer): Promise<void> {
    const existed = (await this.fileHandle(path, false)) !== null;
    const handle = await this.fileHandle(path, true);
    if (!handle) throw new Error(`[fable] cannot write: ${path}`);
    const writable = await handle.createWritable();
    await writable.write(data);
    await writable.close();
    this.urlCache.delete(normalizePath(path).toLowerCase());
    const key = normalizePath(path).toLowerCase();
    const file = await handle.getFile();
    this.snapshot.set(key, { mtime: file.lastModified, size: file.size });
    this.emit({ type: existed ? 'modify' : 'create', path: normalizePath(path), kind: 'file' });
  }

  async mkdir(path: VaultPath): Promise<void> {
    const p = normalizePath(path);
    if (p === '') return;
    const created = (await this.dirHandle(p, false)) === null;
    await this.dirHandle(p, true);
    if (created) this.emit({ type: 'create', path: p, kind: 'folder' });
  }

  /* -- metadata ------------------------------------------------------------ */

  async exists(path: VaultPath): Promise<boolean> {
    return (await this.fileHandle(path, false)) !== null || (await this.dirHandle(path, false)) !== null;
  }

  async stat(path: VaultPath): Promise<FileStats | null> {
    const fh = await this.fileHandle(path, false);
    if (fh) {
      const file = await fh.getFile();
      return { ctime: 0, mtime: file.lastModified, size: file.size };
    }
    if ((await this.dirHandle(path, false)) !== null) return { ctime: 0, mtime: 0, size: 0 };
    return null;
  }

  /* -- rename / remove ----------------------------------------------------- */

  async rename(from: VaultPath, to: VaultPath): Promise<void> {
    const src = normalizePath(from);
    const dst = normalizePath(to);
    if (src === dst) return;

    const fileHandle = await this.fileHandle(src, false);
    if (fileHandle) {
      const destParent = await this.dirHandle(parentPath(dst) ?? '', true);
      const movable = fileHandle as MovableHandle;
      if (destParent && typeof movable.move === 'function') {
        await movable.move(destParent, pathName(dst));
      } else {
        const data = await (await fileHandle.getFile()).arrayBuffer();
        await this.writeAny(dst, data);
        await this.removeRaw(src);
      }
      this.moveSnapshot(src, dst);
      this.emit({ type: 'rename', path: dst, oldPath: src, kind: 'file' });
      return;
    }

    const dirHandle = await this.dirHandle(src, false);
    if (dirHandle) {
      await this.copyDir(src, dst);
      await this.removeRaw(src);
      // re-key any snapshot entries under the moved folder
      const prefix = src.toLowerCase() + '/';
      for (const key of [...this.snapshot.keys()]) {
        if (key === src.toLowerCase() || key.startsWith(prefix)) {
          const rest = key.slice(src.length);
          this.snapshot.set(dst.toLowerCase() + rest, this.snapshot.get(key)!);
          this.snapshot.delete(key);
        }
      }
      this.emit({ type: 'rename', path: dst, oldPath: src, kind: 'folder' });
      return;
    }
    throw new Error(`[fable] cannot rename, not found: ${from}`);
  }

  private async copyDir(src: VaultPath, dst: VaultPath): Promise<void> {
    await this.dirHandle(dst, true);
    const listing = await this.list(src, true);
    for (const f of listing.files) {
      const rel = f.slice(src.length + 1);
      const data = await this.readBinary(f);
      await this.writeAny(dst + '/' + rel, data);
    }
    for (const folder of listing.folders) {
      const rel = folder.slice(src.length + 1);
      await this.copyDir(folder, dst + '/' + rel);
    }
  }

  async remove(path: VaultPath): Promise<void> {
    await this.removeRaw(path);
    const p = normalizePath(path);
    this.snapshot.delete(p.toLowerCase());
    this.urlCache.delete(p.toLowerCase());
    this.emit({ type: 'delete', path: p });
  }

  private async removeRaw(path: VaultPath): Promise<void> {
    const p = normalizePath(path);
    const parent = await this.dirHandle(parentPath(p) ?? '', false);
    if (!parent) return;
    try {
      await parent.removeEntry(pathName(p), { recursive: true });
    } catch {
      /* already gone */
    }
  }

  async trashSystem(_path: VaultPath): Promise<boolean> {
    return false; // no OS trash via FSA; Vault falls back to .trash/
  }

  /* -- watch (polling fallback) -------------------------------------------- */

  watch(handler: (events: AdapterEvent[]) => void): () => void {
    this.watchers.add(handler);
    if (this.pollTimer === null) {
      void this.primeSnapshot();
      this.pollTimer = setInterval(() => void this.poll(), POLL_MS);
    }
    return () => {
      this.watchers.delete(handler);
      if (this.watchers.size === 0 && this.pollTimer !== null) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
    };
  }

  private async primeSnapshot(): Promise<void> {
    const listing = await this.listAll(true);
    this.snapshot.clear();
    for (const [path, stat] of Object.entries(listing.stats ?? {})) {
      this.snapshot.set(path.toLowerCase(), { mtime: stat.mtime, size: stat.size });
    }
  }

  /** Diff a fresh listing against the snapshot; emit batched create/modify/delete. */
  private async poll(): Promise<void> {
    let listing: AdapterListing;
    try {
      listing = await this.listAll(true);
    } catch {
      return;
    }
    const events: AdapterEvent[] = [];
    const seen = new Set<string>();
    for (const [path, stat] of Object.entries(listing.stats ?? {})) {
      const key = path.toLowerCase();
      seen.add(key);
      const prev = this.snapshot.get(key);
      if (!prev) {
        events.push({ type: 'create', path, kind: 'file' });
      } else if (prev.mtime !== stat.mtime || prev.size !== stat.size) {
        events.push({ type: 'modify', path, kind: 'file' });
      }
      this.snapshot.set(key, { mtime: stat.mtime, size: stat.size });
    }
    for (const key of [...this.snapshot.keys()]) {
      if (!seen.has(key)) {
        events.push({ type: 'delete', path: key });
        this.snapshot.delete(key);
      }
    }
    if (events.length > 0) this.dispatch(events);
  }

  /* -- resources ----------------------------------------------------------- */

  async getResourceUrl(path: VaultPath): Promise<string> {
    const key = normalizePath(path).toLowerCase();
    const cached = this.urlCache.get(key);
    if (cached) return cached;
    const handle = await this.fileHandle(path, false);
    if (!handle) throw new Error(`[fable] file not found: ${path}`);
    const file = await handle.getFile();
    const mime = MIME_BY_EXT[pathExtension(path)] ?? file.type ?? 'application/octet-stream';
    const url = URL.createObjectURL(new Blob([await file.arrayBuffer()], { type: mime }));
    this.urlCache.set(key, url);
    return url;
  }

  /* -- helpers ------------------------------------------------------------- */

  private moveSnapshot(src: VaultPath, dst: VaultPath): void {
    const s = src.toLowerCase();
    const d = dst.toLowerCase();
    const prev = this.snapshot.get(s);
    if (prev) {
      this.snapshot.delete(s);
      this.snapshot.set(d, prev);
    }
    const url = this.urlCache.get(s);
    if (url) {
      this.urlCache.delete(s);
      this.urlCache.set(d, url);
    }
  }

  private emit(event: AdapterEvent): void {
    this.dispatch([event]);
  }

  private dispatch(events: AdapterEvent[]): void {
    for (const w of [...this.watchers]) {
      try {
        w(events);
      } catch (err) {
        console.error('[fable] fsa watcher error', err);
      }
    }
  }
}

/* ---------------------------------------------------------------------------
 * Handle persistence (reopen-last-vault) — IndexedDB stores the picked handle.
 * Browser-only; callers feature-detect. Kept here so the boot flow (W3c) can
 * offer "reopen last vault" without re-prompting on every launch.
 * ------------------------------------------------------------------------- */

const HANDLE_DB = 'fable-fsa-handles';
const HANDLE_STORE = 'handles';
const HANDLE_KEY = 'last-vault';

interface PermissionCapableHandle {
  queryPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

async function openHandleDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    const req = indexedDB.open(HANDLE_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(HANDLE_STORE)) {
        req.result.createObjectStore(HANDLE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

/** Persist the picked directory handle for a later "reopen last vault". */
export async function persistVaultHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openHandleDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(HANDLE_STORE, 'readwrite');
    tx.objectStore(HANDLE_STORE).put(handle, HANDLE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
  db.close();
}

/** Load a previously-persisted handle, or null when none. */
export async function loadPersistedVaultHandle(): Promise<FileSystemDirectoryHandle | null> {
  const db = await openHandleDb();
  if (!db) return null;
  const handle = await new Promise<FileSystemDirectoryHandle | null>((resolve) => {
    const req = db.transaction(HANDLE_STORE, 'readonly').objectStore(HANDLE_STORE).get(HANDLE_KEY);
    req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) ?? null);
    req.onerror = () => resolve(null);
  });
  db.close();
  return handle;
}

/**
 * Ensure readwrite permission on a (possibly persisted) handle, re-prompting
 * when necessary. Returns true when granted.
 */
export async function ensureReadWritePermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const h = handle as unknown as PermissionCapableHandle;
  const opts = { mode: 'readwrite' as const };
  if (h.queryPermission && (await h.queryPermission(opts)) === 'granted') return true;
  if (h.requestPermission && (await h.requestPermission(opts)) === 'granted') return true;
  return false;
}
