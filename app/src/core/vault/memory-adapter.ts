/**
 * In-memory VaultAdapter — OWNER: W3a vault-core (scaffold: DONE / working).
 *
 * Fully functional storage backend seeded with the demo vault. Also the
 * reference implementation of adapter semantics and, later, the engine behind
 * the marketing site's live demo. W3a may extend but must keep behavior.
 */
import type {
  AdapterEvent,
  AdapterListing,
  FileStats,
  VaultAdapter,
  VaultPath,
} from '../types';
import { ancestorFolders, normalizePath, parentPath, pathExtension } from '../paths';

interface MemEntry {
  data: string | ArrayBuffer;
  ctime: number;
  mtime: number;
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

function byteSize(data: string | ArrayBuffer): number {
  return typeof data === 'string' ? new TextEncoder().encode(data).length : data.byteLength;
}

/** True when any path segment is hidden (dot-prefixed), e.g. `.obsidian/...`. */
function isHiddenPath(path: VaultPath): boolean {
  return path.split('/').some((seg) => seg.startsWith('.'));
}

export class MemoryVaultAdapter implements VaultAdapter {
  readonly id = 'memory';
  readonly vaultName: string;
  readonly capabilities = { watch: true, systemTrash: false, persistent: false };

  private files = new Map<VaultPath, MemEntry>(); // exact-case keys
  private folders = new Set<VaultPath>();
  private watchers = new Set<(events: AdapterEvent[]) => void>();

  constructor(vaultName: string, seed?: Record<string, string | ArrayBuffer>) {
    this.vaultName = vaultName;
    if (seed) {
      const now = Date.now();
      for (const [rawPath, data] of Object.entries(seed)) {
        const path = normalizePath(rawPath);
        if (!path) continue;
        this.files.set(path, { data, ctime: now, mtime: now });
        for (const folder of ancestorFolders(path)) this.folders.add(folder);
      }
    }
  }

  /* -- helpers ------------------------------------------------------------ */

  private fileKeyCI(path: VaultPath): VaultPath | null {
    const p = normalizePath(path);
    if (this.files.has(p)) return p;
    const lower = p.toLowerCase();
    for (const key of this.files.keys()) {
      if (key.toLowerCase() === lower) return key;
    }
    return null;
  }

  private folderKeyCI(path: VaultPath): VaultPath | null {
    const p = normalizePath(path);
    if (p === '') return '';
    if (this.folders.has(p)) return p;
    const lower = p.toLowerCase();
    for (const key of this.folders) {
      if (key.toLowerCase() === lower) return key;
    }
    return null;
  }

  private dispatch(event: AdapterEvent): void {
    const batch = [event];
    for (const w of [...this.watchers]) {
      try {
        w(batch);
      } catch (err) {
        console.error('[fable] adapter watcher error', err);
      }
    }
  }

  private ensureFolders(path: VaultPath): void {
    for (const folder of ancestorFolders(path)) this.folders.add(folder);
  }

  /* -- VaultAdapter ------------------------------------------------------- */

  async list(dir: VaultPath, includeConfig = false): Promise<AdapterListing> {
    const d = normalizePath(dir);
    const prefix = d === '' ? '' : d + '/';
    const files: VaultPath[] = [];
    const folders = new Set<VaultPath>();
    const stats: Record<VaultPath, FileStats> = {};

    for (const [path, entry] of this.files) {
      if (!includeConfig && isHiddenPath(path)) continue;
      if (!path.startsWith(prefix)) continue;
      const rest = path.slice(prefix.length);
      const slash = rest.indexOf('/');
      if (slash === -1) {
        files.push(path);
        stats[path] = { ctime: entry.ctime, mtime: entry.mtime, size: byteSize(entry.data) };
      } else {
        folders.add(prefix + rest.slice(0, slash));
      }
    }
    for (const folder of this.folders) {
      if (!includeConfig && isHiddenPath(folder)) continue;
      if (folder === d) continue;
      const parent = parentPath(folder);
      if (parent === d) folders.add(folder);
    }
    return { files, folders: [...folders], stats };
  }

  async listAll(includeConfig = false): Promise<AdapterListing> {
    const files: VaultPath[] = [];
    const stats: Record<VaultPath, FileStats> = {};
    for (const [path, entry] of this.files) {
      if (!includeConfig && isHiddenPath(path)) continue;
      files.push(path);
      stats[path] = { ctime: entry.ctime, mtime: entry.mtime, size: byteSize(entry.data) };
    }
    const folders = [...this.folders].filter((f) => includeConfig || !isHiddenPath(f));
    return { files, folders, stats };
  }

  async read(path: VaultPath): Promise<string> {
    const key = this.fileKeyCI(path);
    if (key === null) throw new Error(`[fable] file not found: ${path}`);
    const entry = this.files.get(key)!;
    return typeof entry.data === 'string' ? entry.data : new TextDecoder().decode(entry.data);
  }

  async readBinary(path: VaultPath): Promise<ArrayBuffer> {
    const key = this.fileKeyCI(path);
    if (key === null) throw new Error(`[fable] file not found: ${path}`);
    const entry = this.files.get(key)!;
    if (typeof entry.data !== 'string') return entry.data;
    const bytes = new TextEncoder().encode(entry.data);
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  }

  async write(path: VaultPath, data: string): Promise<void> {
    await this.writeAny(normalizePath(path), data);
  }

  async writeBinary(path: VaultPath, data: ArrayBuffer): Promise<void> {
    await this.writeAny(normalizePath(path), data);
  }

  private async writeAny(path: VaultPath, data: string | ArrayBuffer): Promise<void> {
    const existingKey = this.fileKeyCI(path);
    const now = Date.now();
    if (existingKey !== null) {
      const prev = this.files.get(existingKey)!;
      this.files.set(existingKey, { data, ctime: prev.ctime, mtime: now });
      this.dispatch({ type: 'modify', path: existingKey, kind: 'file' });
    } else {
      this.ensureFolders(path);
      this.files.set(path, { data, ctime: now, mtime: now });
      this.dispatch({ type: 'create', path, kind: 'file' });
    }
  }

  async mkdir(path: VaultPath): Promise<void> {
    const p = normalizePath(path);
    if (p === '') return;
    if (this.folderKeyCI(p) !== null) return;
    this.folders.add(p);
    this.ensureFolders(p);
    this.dispatch({ type: 'create', path: p, kind: 'folder' });
  }

  async exists(path: VaultPath): Promise<boolean> {
    return this.fileKeyCI(path) !== null || this.folderKeyCI(path) !== null;
  }

  async stat(path: VaultPath): Promise<FileStats | null> {
    const key = this.fileKeyCI(path);
    if (key !== null) {
      const e = this.files.get(key)!;
      return { ctime: e.ctime, mtime: e.mtime, size: byteSize(e.data) };
    }
    if (this.folderKeyCI(path) !== null) return { ctime: 0, mtime: 0, size: 0 };
    return null;
  }

  async rename(from: VaultPath, to: VaultPath): Promise<void> {
    const src = normalizePath(from);
    const dst = normalizePath(to);
    const fileKey = this.fileKeyCI(src);
    if (fileKey !== null) {
      const entry = this.files.get(fileKey)!;
      this.files.delete(fileKey);
      this.ensureFolders(dst);
      this.files.set(dst, { ...entry, mtime: entry.mtime });
      this.dispatch({ type: 'rename', path: dst, oldPath: fileKey, kind: 'file' });
      return;
    }
    const folderKey = this.folderKeyCI(src);
    if (folderKey !== null) {
      const prefix = folderKey + '/';
      const moves: Array<[VaultPath, VaultPath]> = [];
      for (const key of this.files.keys()) {
        if (key.startsWith(prefix)) moves.push([key, dst + '/' + key.slice(prefix.length)]);
      }
      for (const [oldKey, newKey] of moves) {
        const entry = this.files.get(oldKey)!;
        this.files.delete(oldKey);
        this.files.set(newKey, entry);
      }
      const folderMoves: Array<[VaultPath, VaultPath]> = [];
      for (const f of this.folders) {
        if (f === folderKey || f.startsWith(prefix)) {
          folderMoves.push([f, f === folderKey ? dst : dst + '/' + f.slice(prefix.length)]);
        }
      }
      for (const [oldF, newF] of folderMoves) {
        this.folders.delete(oldF);
        this.folders.add(newF);
      }
      this.ensureFolders(dst + '/x');
      this.dispatch({ type: 'rename', path: dst, oldPath: folderKey, kind: 'folder' });
      return;
    }
    throw new Error(`[fable] cannot rename, not found: ${from}`);
  }

  async remove(path: VaultPath): Promise<void> {
    const fileKey = this.fileKeyCI(path);
    if (fileKey !== null) {
      this.files.delete(fileKey);
      this.dispatch({ type: 'delete', path: fileKey, kind: 'file' });
      return;
    }
    const folderKey = this.folderKeyCI(path);
    if (folderKey !== null) {
      const prefix = folderKey + '/';
      for (const key of [...this.files.keys()]) {
        if (key.startsWith(prefix)) this.files.delete(key);
      }
      for (const f of [...this.folders]) {
        if (f === folderKey || f.startsWith(prefix)) this.folders.delete(f);
      }
      this.dispatch({ type: 'delete', path: folderKey, kind: 'folder' });
      return;
    }
    throw new Error(`[fable] cannot remove, not found: ${path}`);
  }

  async trashSystem(_path: VaultPath): Promise<boolean> {
    return false; // no OS trash in memory; Vault falls back to .trash/
  }

  watch(handler: (events: AdapterEvent[]) => void): () => void {
    this.watchers.add(handler);
    return () => this.watchers.delete(handler);
  }

  async getResourceUrl(path: VaultPath): Promise<string> {
    const key = this.fileKeyCI(path);
    if (key === null) throw new Error(`[fable] file not found: ${path}`);
    const entry = this.files.get(key)!;
    const mime = MIME_BY_EXT[pathExtension(key)] ?? 'application/octet-stream';
    if (typeof entry.data === 'string') {
      return `data:${mime};charset=utf-8,${encodeURIComponent(entry.data)}`;
    }
    const blob = new Blob([entry.data], { type: mime });
    return URL.createObjectURL(blob);
  }
}
