/**
 * Storage adapters — W3a. The FSA adapter is exercised against an in-memory
 * mock of the File System Access handle API; the Tauri adapter against a mock
 * backend (no Tauri runtime). Both verify the vault-relative/POSIX + CI-lookup
 * invariants and event emission.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FsaVaultAdapter } from '../vault/fsa-adapter';
import { TauriVaultAdapter, type TauriBackend, type TauriStat } from '../vault/tauri-adapter';
import type { AdapterEvent } from '../types';

/* ============================ FSA mock handle ============================= */

function byteLen(d: string | ArrayBuffer): number {
  return typeof d === 'string' ? new TextEncoder().encode(d).length : d.byteLength;
}
const dirname = (p: string): string => {
  const i = p.lastIndexOf('/');
  return i === -1 ? '' : p.slice(0, i);
};
const basename = (p: string): string => {
  const i = p.lastIndexOf('/');
  return i === -1 ? p : p.slice(i + 1);
};

class MockFs {
  files = new Map<string, { data: string | ArrayBuffer; mtime: number }>();
  dirs = new Set<string>();
  constructor(seed: Record<string, string> = {}) {
    for (const [p, d] of Object.entries(seed)) {
      this.files.set(p, { data: d, mtime: 1000 });
      let idx = p.indexOf('/');
      while (idx !== -1) {
        this.dirs.add(p.slice(0, idx));
        idx = p.indexOf('/', idx + 1);
      }
    }
  }
  children(dir: string): Array<{ name: string; kind: 'file' | 'dir' }> {
    const out: Array<{ name: string; kind: 'file' | 'dir' }> = [];
    for (const f of this.files.keys()) if (dirname(f) === dir) out.push({ name: basename(f), kind: 'file' });
    for (const d of this.dirs) if (dirname(d) === dir) out.push({ name: basename(d), kind: 'dir' });
    return out;
  }
}

class MockFileHandle {
  readonly kind = 'file';
  constructor(private fs: MockFs, private path: string, readonly name: string) {}
  getFile(): Promise<Blob & { lastModified: number; text(): Promise<string>; arrayBuffer(): Promise<ArrayBuffer> }> {
    const e = this.fs.files.get(this.path)!;
    const data = e.data;
    return Promise.resolve({
      lastModified: e.mtime,
      size: byteLen(data),
      type: '',
      async text() {
        return typeof data === 'string' ? data : new TextDecoder().decode(data);
      },
      async arrayBuffer() {
        if (typeof data !== 'string') return data;
        const b = new TextEncoder().encode(data);
        return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
      },
    } as never);
  }
  createWritable(): Promise<{ write(d: string | ArrayBuffer): Promise<void>; close(): Promise<void> }> {
    const fs = this.fs;
    const path = this.path;
    return Promise.resolve({
      async write(d: string | ArrayBuffer) {
        fs.files.set(path, { data: d, mtime: Date.now() });
      },
      async close() {},
    });
  }
}

class MockDirHandle {
  readonly kind = 'directory';
  constructor(private fs: MockFs, private path: string, readonly name: string) {}
  private child(name: string): string {
    return this.path === '' ? name : this.path + '/' + name;
  }
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<MockDirHandle> {
    const p = this.child(name);
    if (this.fs.dirs.has(p)) return Promise.resolve(new MockDirHandle(this.fs, p, name));
    if (opts?.create) {
      this.fs.dirs.add(p);
      return Promise.resolve(new MockDirHandle(this.fs, p, name));
    }
    return Promise.reject(new Error('NotFound'));
  }
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<MockFileHandle> {
    const p = this.child(name);
    if (this.fs.files.has(p)) return Promise.resolve(new MockFileHandle(this.fs, p, name));
    if (opts?.create) {
      this.fs.files.set(p, { data: '', mtime: Date.now() });
      return Promise.resolve(new MockFileHandle(this.fs, p, name));
    }
    return Promise.reject(new Error('NotFound'));
  }
  removeEntry(name: string, _opts?: { recursive?: boolean }): Promise<void> {
    const p = this.child(name);
    if (this.fs.files.delete(p)) return Promise.resolve();
    if (this.fs.dirs.has(p)) {
      const prefix = p + '/';
      for (const k of [...this.fs.files.keys()]) if (k.startsWith(prefix)) this.fs.files.delete(k);
      for (const d of [...this.fs.dirs]) if (d === p || d.startsWith(prefix)) this.fs.dirs.delete(d);
      return Promise.resolve();
    }
    return Promise.reject(new Error('NotFound'));
  }
  async *entries(): AsyncIterableIterator<[string, MockFileHandle | MockDirHandle]> {
    for (const c of this.fs.children(this.path)) {
      const p = this.child(c.name);
      yield [c.name, c.kind === 'file' ? new MockFileHandle(this.fs, p, c.name) : new MockDirHandle(this.fs, p, c.name)];
    }
  }
}

function fsaAdapter(seed: Record<string, string>): { adapter: FsaVaultAdapter; fs: MockFs } {
  const fs = new MockFs(seed);
  const root = new MockDirHandle(fs, '', 'MockVault') as unknown as FileSystemDirectoryHandle;
  return { adapter: new FsaVaultAdapter(root), fs };
}

describe('FSA adapter', () => {
  it('lists the whole vault with stats, excluding the config dir by default', async () => {
    const { adapter } = fsaAdapter({
      'A.md': 'a',
      'Sub/B.md': 'bb',
      '.obsidian/app.json': '{}',
    });
    const listing = await adapter.listAll();
    expect(listing.files.sort()).toEqual(['A.md', 'Sub/B.md']);
    expect(listing.folders).toContain('Sub');
    expect(listing.stats?.['Sub/B.md']?.size).toBe(2);
    // config visible only when asked
    expect((await adapter.listAll(true)).files).toContain('.obsidian/app.json');
  });

  it('round-trips text writes and reads, emitting create then modify', async () => {
    const { adapter } = fsaAdapter({});
    const events: AdapterEvent[] = [];
    adapter.watch((e) => events.push(...e));
    await adapter.write('Notes/New.md', 'hello');
    expect(await adapter.read('Notes/New.md')).toBe('hello');
    await adapter.write('Notes/New.md', 'again');
    expect(events.map((e) => e.type)).toEqual(['create', 'modify']);
  });

  it('resolves lookups case-insensitively', async () => {
    const { adapter } = fsaAdapter({ 'Sub/Note.md': 'x' });
    expect(await adapter.read('sub/note.md')).toBe('x'); // different case
    expect(await adapter.exists('SUB/NOTE.MD')).toBe(true);
  });

  it('renames a file via copy+delete fallback (no native move)', async () => {
    const { adapter } = fsaAdapter({ 'Old.md': 'keep' });
    await adapter.rename('Old.md', 'Renamed.md');
    expect(await adapter.exists('Old.md')).toBe(false);
    expect(await adapter.read('Renamed.md')).toBe('keep');
  });

  it('renames a folder recursively', async () => {
    const { adapter } = fsaAdapter({ 'Old/a.md': '1', 'Old/deep/b.md': '2' });
    await adapter.rename('Old', 'New');
    expect(await adapter.read('New/a.md')).toBe('1');
    expect(await adapter.read('New/deep/b.md')).toBe('2');
    expect(await adapter.exists('Old/a.md')).toBe(false);
  });

  it('polls for external changes and emits batched events', async () => {
    vi.useFakeTimers();
    try {
      const { adapter, fs } = fsaAdapter({ 'A.md': 'a' });
      const events: AdapterEvent[] = [];
      adapter.watch((e) => events.push(...e));
      await vi.advanceTimersByTimeAsync(0); // let primeSnapshot settle

      fs.files.set('External.md', { data: 'new', mtime: 5000 }); // outside change
      await vi.advanceTimersByTimeAsync(2000);
      expect(events.some((e) => e.type === 'create' && e.path === 'External.md')).toBe(true);

      fs.files.delete('A.md');
      await vi.advanceTimersByTimeAsync(2000);
      expect(events.some((e) => e.type === 'delete' && e.path === 'a.md')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

/* ============================ Tauri backend mock ========================== */

function mockBackend(seed: Record<string, string> = {}): {
  backend: TauriBackend;
  store: Map<string, string>;
  calls: string[];
  fireEvent: (payload: unknown) => void;
} {
  const store = new Map<string, string>(Object.entries(seed));
  const calls: string[] = [];
  let listener: ((payload: unknown) => void) | null = null;
  const backend: TauriBackend = {
    async readTextFile(path) {
      calls.push(`read ${path}`);
      const v = store.get(path);
      if (v === undefined) throw new Error('ENOENT');
      return v;
    },
    async readFile(path) {
      return new TextEncoder().encode(store.get(path) ?? '');
    },
    async writeTextFile(path, data) {
      calls.push(`write ${path}`);
      store.set(path, data);
    },
    async writeFile(path, data) {
      store.set(path, new TextDecoder().decode(data));
    },
    async mkdir(path) {
      calls.push(`mkdir ${path}`);
    },
    async exists(path) {
      return store.has(path);
    },
    async stat(path): Promise<TauriStat> {
      if (!store.has(path)) throw new Error('ENOENT');
      return { size: (store.get(path) ?? '').length, mtime: new Date(2000), birthtime: new Date(1000) };
    },
    async rename(from, to) {
      calls.push(`rename ${from} ${to}`);
      const v = store.get(from);
      if (v !== undefined) {
        store.delete(from);
        store.set(to, v);
      }
    },
    async remove(path) {
      calls.push(`remove ${path}`);
      store.delete(path);
    },
    async invoke(cmd, args) {
      calls.push(`invoke ${cmd}`);
      if (cmd === 'list_vault') {
        return { files: [...store.keys()].map((p) => p.replace(/^\/root\//, '')), folders: [], stats: {} } as never;
      }
      if (cmd === 'trash_path') {
        store.delete(String((args as { path: string }).path));
        return true as never;
      }
      return undefined as never;
    },
    async listen(_event, cb) {
      listener = cb;
      return () => {
        listener = null;
      };
    },
    async convertFileSrc(path) {
      return `asset://${path}`;
    },
  };
  return { backend, store, calls, fireEvent: (p) => listener?.(p) };
}

describe('Tauri adapter', () => {
  it('joins vault-relative paths onto the absolute root', async () => {
    const { backend, store, calls } = mockBackend();
    const adapter = new TauriVaultAdapter('/root', 'Vault', backend);
    await adapter.write('Notes/A.md', 'hi');
    expect(store.get('/root/Notes/A.md')).toBe('hi');
    expect(calls).toContain('mkdir /root/Notes'); // ensures parent
    expect(await adapter.read('Notes/A.md')).toBe('hi');
  });

  it('maps stat times to ms and lists via the list_vault IPC command', async () => {
    const { backend } = mockBackend({ '/root/A.md': 'a', '/root/B.md': 'bb' });
    const adapter = new TauriVaultAdapter('/root', 'Vault', backend);
    const stat = await adapter.stat('A.md');
    expect(stat).toEqual({ ctime: new Date(1000).getTime(), mtime: new Date(2000).getTime(), size: 1 });
    const listing = await adapter.listAll();
    expect(listing.files.sort()).toEqual(['A.md', 'B.md']);
  });

  it('renames, removes, trashes and builds a resource URL', async () => {
    const { backend, store } = mockBackend({ '/root/A.md': 'x' });
    const adapter = new TauriVaultAdapter('/root', 'Vault', backend);
    await adapter.rename('A.md', 'B.md');
    expect(store.has('/root/B.md')).toBe(true);
    expect(await adapter.trashSystem('B.md')).toBe(true);
    expect(store.has('/root/B.md')).toBe(false);
    expect(await adapter.getResourceUrl('img.png')).toBe('asset:///root/img.png');
  });

  it('delivers batched watcher events from the native channel', async () => {
    const { backend, fireEvent } = mockBackend();
    const adapter = new TauriVaultAdapter('/root', 'Vault', backend);
    const events: AdapterEvent[] = [];
    adapter.watch((e) => events.push(...e));
    await Promise.resolve(); // let listen() resolve
    fireEvent([{ type: 'modify', path: 'A.md', kind: 'file' }]);
    fireEvent({ type: 'rename', path: 'C.md', oldPath: 'B.md', kind: 'file' });
    expect(events).toEqual([
      { type: 'modify', path: 'A.md', kind: 'file' },
      { type: 'rename', path: 'C.md', oldPath: 'B.md', kind: 'file' },
    ]);
  });
});

afterEach(() => {
  vi.useRealTimers();
});
