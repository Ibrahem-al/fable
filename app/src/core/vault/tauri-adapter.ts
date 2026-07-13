/**
 * Desktop (Tauri) adapter — OWNER: W3a vault-core (JS side + logic),
 * W7 packaging (Rust side + capability wiring).
 *
 * This file MUST NOT import `@tauri-apps/*` statically — the web build stays
 * tauri-free and must resolve with the package absent. All native access goes
 * through a `TauriBackend` seam; the default backend lazily loads the plugins
 * via VARIABLE-specifier dynamic import (`import(/* @vite-ignore *​/ spec)`),
 * which neither Vite nor tsc resolves at build time. W7 installs the packages
 * and lands the Rust `list_vault` / watcher / `trash_path` commands.
 *
 * The seam also makes the logic here unit-testable with a mocked backend (no
 * Tauri runtime), per .build/MODULES.md §W3a.
 */
import type {
  AdapterEvent,
  AdapterEventType,
  AdapterListing,
  FileStats,
  VaultAdapter,
  VaultPath,
} from '../types';
import { normalizePath } from '../paths';

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Minimal stat shape returned by @tauri-apps/plugin-fs `stat`. */
export interface TauriStat {
  size: number;
  mtime?: number | Date | null;
  birthtime?: number | Date | null;
  isDirectory?: boolean;
  isFile?: boolean;
}

/** Payload of a "fable://vault-event" notification from the Rust watcher. */
export interface TauriVaultEvent {
  type: AdapterEventType;
  path: VaultPath;
  oldPath?: VaultPath;
  kind?: 'file' | 'folder';
}

/** Result of the one-round-trip `list_vault` Rust command. */
export interface TauriListing {
  files: VaultPath[];
  folders: VaultPath[];
  stats?: Record<VaultPath, FileStats>;
}

/**
 * All native primitives the adapter needs — injected for tests, lazily loaded
 * from @tauri-apps/* in production. Paths passed here are ABSOLUTE (root-joined).
 */
export interface TauriBackend {
  readTextFile(path: string): Promise<string>;
  readFile(path: string): Promise<Uint8Array>;
  writeTextFile(path: string, data: string): Promise<void>;
  writeFile(path: string, data: Uint8Array): Promise<void>;
  mkdir(path: string, opts?: { recursive?: boolean }): Promise<void>;
  exists(path: string): Promise<boolean>;
  stat(path: string): Promise<TauriStat>;
  rename(from: string, to: string): Promise<void>;
  remove(path: string, opts?: { recursive?: boolean }): Promise<void>;
  invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T>;
  listen(event: string, cb: (payload: unknown) => void): Promise<() => void>;
  convertFileSrc(path: string): Promise<string>;
}

function toMs(t: number | Date | null | undefined): number {
  if (t == null) return 0;
  return t instanceof Date ? t.getTime() : t;
}

/**
 * Default backend: lazily imports the Tauri plugins. Uses variable specifiers so
 * neither the bundler nor the type-checker touches the (uninstalled) packages.
 */
function createDefaultBackend(): TauriBackend {
  let fsMod: Record<string, (...args: never[]) => unknown> | null = null;
  let coreMod: Record<string, (...args: never[]) => unknown> | null = null;
  let eventMod: Record<string, (...args: never[]) => unknown> | null = null;

  const load = async (spec: string): Promise<Record<string, (...args: never[]) => unknown>> =>
    (await import(/* @vite-ignore */ spec)) as Record<string, (...args: never[]) => unknown>;

  const fs = async (): Promise<Record<string, (...a: never[]) => unknown>> =>
    (fsMod ??= await load('@tauri-apps/plugin-fs'));
  const core = async (): Promise<Record<string, (...a: never[]) => unknown>> =>
    (coreMod ??= await load('@tauri-apps/api/core'));
  const events = async (): Promise<Record<string, (...a: never[]) => unknown>> =>
    (eventMod ??= await load('@tauri-apps/api/event'));

  const call = <T>(mod: Record<string, unknown>, name: string, args: unknown[]): Promise<T> =>
    (mod[name] as (...a: unknown[]) => Promise<T>)(...args);

  return {
    async readTextFile(path) {
      return call<string>(await fs(), 'readTextFile', [path]);
    },
    async readFile(path) {
      return call<Uint8Array>(await fs(), 'readFile', [path]);
    },
    async writeTextFile(path, data) {
      await call(await fs(), 'writeTextFile', [path, data]);
    },
    async writeFile(path, data) {
      await call(await fs(), 'writeFile', [path, data]);
    },
    async mkdir(path, opts) {
      await call(await fs(), 'mkdir', [path, opts]);
    },
    async exists(path) {
      return call<boolean>(await fs(), 'exists', [path]);
    },
    async stat(path) {
      return call<TauriStat>(await fs(), 'stat', [path]);
    },
    async rename(from, to) {
      await call(await fs(), 'rename', [from, to]);
    },
    async remove(path, opts) {
      await call(await fs(), 'remove', [path, opts]);
    },
    async invoke(cmd, args) {
      return call(await core(), 'invoke', [cmd, args]);
    },
    async listen(event, cb) {
      const mod = await events();
      return call<() => void>(mod, 'listen', [
        event,
        (e: { payload: unknown }) => cb(e.payload),
      ]);
    },
    async convertFileSrc(path) {
      const mod = await core();
      return (mod['convertFileSrc'] as (p: string) => string)(path);
    },
  };
}

export class TauriVaultAdapter implements VaultAdapter {
  readonly id = 'desktop';
  readonly vaultName: string;
  readonly capabilities = { watch: true, systemTrash: true, persistent: true };

  private backend: TauriBackend;
  private watchers = new Set<(events: AdapterEvent[]) => void>();
  private unlisten: (() => void) | null = null;

  /**
   * @param absoluteRoot OS path of the vault root chosen by the user.
   * @param backend      injected for tests; defaults to the lazy Tauri backend.
   */
  constructor(
    private absoluteRoot: string,
    vaultName: string,
    backend: TauriBackend = createDefaultBackend(),
  ) {
    this.vaultName = vaultName;
    this.backend = backend;
  }

  /** Join a vault-relative path onto the absolute root (POSIX-joined; Rust normalizes). */
  private abs(path: VaultPath): string {
    const p = normalizePath(path);
    const root = this.absoluteRoot.replace(/[/\\]$/, '');
    return p === '' ? root : `${root}/${p}`;
  }

  async list(dir: VaultPath, includeConfig = false): Promise<AdapterListing> {
    // Sub-listing is rare on desktop (listAll is one IPC round-trip); derive it.
    const all = await this.listAll(includeConfig);
    const d = normalizePath(dir);
    const prefix = d === '' ? '' : d + '/';
    const inDir = (p: VaultPath): boolean =>
      p.startsWith(prefix) && !p.slice(prefix.length).includes('/');
    const files = all.files.filter(inDir);
    const folders = all.folders.filter(inDir);
    const stats: Record<VaultPath, FileStats> = {};
    for (const f of files) if (all.stats?.[f]) stats[f] = all.stats[f];
    return { files, folders, stats };
  }

  async listAll(includeConfig = false): Promise<AdapterListing> {
    const result = await this.backend.invoke<TauriListing>('list_vault', {
      root: this.absoluteRoot,
      includeConfig,
    });
    const hidden = (p: VaultPath): boolean => p.split('/').some((s) => s.startsWith('.'));
    const files = (result.files ?? []).filter((p) => includeConfig || !hidden(p));
    const folders = (result.folders ?? []).filter((p) => includeConfig || !hidden(p));
    return { files, folders, stats: result.stats ?? {} };
  }

  async read(path: VaultPath): Promise<string> {
    return this.backend.readTextFile(this.abs(path));
  }

  async readBinary(path: VaultPath): Promise<ArrayBuffer> {
    const bytes = await this.backend.readFile(this.abs(path));
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  }

  async write(path: VaultPath, data: string): Promise<void> {
    await this.ensureParent(path);
    await this.backend.writeTextFile(this.abs(path), data);
  }

  async writeBinary(path: VaultPath, data: ArrayBuffer): Promise<void> {
    await this.ensureParent(path);
    await this.backend.writeFile(this.abs(path), new Uint8Array(data));
  }

  private async ensureParent(path: VaultPath): Promise<void> {
    const p = normalizePath(path);
    const slash = p.lastIndexOf('/');
    if (slash > 0) await this.backend.mkdir(this.abs(p.slice(0, slash)), { recursive: true });
  }

  async mkdir(path: VaultPath): Promise<void> {
    const p = normalizePath(path);
    if (p === '') return;
    await this.backend.mkdir(this.abs(p), { recursive: true });
  }

  async exists(path: VaultPath): Promise<boolean> {
    return this.backend.exists(this.abs(path));
  }

  async stat(path: VaultPath): Promise<FileStats | null> {
    try {
      const s = await this.backend.stat(this.abs(path));
      return { ctime: toMs(s.birthtime), mtime: toMs(s.mtime), size: s.size };
    } catch {
      return null;
    }
  }

  async rename(from: VaultPath, to: VaultPath): Promise<void> {
    await this.ensureParent(to);
    await this.backend.rename(this.abs(from), this.abs(to));
  }

  async remove(path: VaultPath): Promise<void> {
    await this.backend.remove(this.abs(path), { recursive: true });
  }

  async trashSystem(path: VaultPath): Promise<boolean> {
    try {
      return await this.backend.invoke<boolean>('trash_path', { path: this.abs(path) });
    } catch {
      return false;
    }
  }

  watch(handler: (events: AdapterEvent[]) => void): () => void {
    this.watchers.add(handler);
    if (this.unlisten === null) {
      void this.backend
        .listen('fable://vault-event', (payload) => this.onNativeEvent(payload))
        .then((un) => {
          this.unlisten = un;
        })
        .catch((err) => console.error('[fable] tauri watch failed', err));
    }
    return () => {
      this.watchers.delete(handler);
      if (this.watchers.size === 0 && this.unlisten) {
        this.unlisten();
        this.unlisten = null;
      }
    };
  }

  private onNativeEvent(payload: unknown): void {
    const batch = Array.isArray(payload) ? payload : [payload];
    const events: AdapterEvent[] = [];
    for (const raw of batch) {
      const e = raw as TauriVaultEvent;
      if (!e || typeof e.type !== 'string' || typeof e.path !== 'string') continue;
      const event: AdapterEvent = { type: e.type, path: normalizePath(e.path) };
      if (e.oldPath) event.oldPath = normalizePath(e.oldPath);
      if (e.kind) event.kind = e.kind;
      events.push(event);
    }
    if (events.length > 0) {
      for (const w of [...this.watchers]) {
        try {
          w(events);
        } catch (err) {
          console.error('[fable] tauri watcher error', err);
        }
      }
    }
  }

  async getResourceUrl(path: VaultPath): Promise<string> {
    return this.backend.convertFileSrc(this.abs(path));
  }
}
