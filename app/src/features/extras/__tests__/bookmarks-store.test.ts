/**
 * Bookmarks store tests — OWNER: W5g extras.
 * Round-trip fidelity (unknown keys preserved), toggling, groups, reordering.
 */
import { describe, expect, it } from 'vitest';
import type { ConfigStore } from '@/core/types';
import { BookmarksStore, normalizeDoc } from '../bookmarks-store';

/** In-memory ConfigStore. save() writes synchronously so callers need not await. */
class FakeConfigStore implements ConfigStore {
  private map = new Map<string, unknown>();
  constructor(seed?: Record<string, unknown>) {
    if (seed) for (const [k, v] of Object.entries(seed)) this.map.set(k, clone(v));
  }
  load<T>(name: string): Promise<T | null> {
    return Promise.resolve(this.map.has(name) ? (clone(this.map.get(name)) as T) : null);
  }
  save(name: string, data: unknown): Promise<void> {
    this.map.set(name, clone(data));
    return Promise.resolve();
  }
  mergeSave(name: string, patch: Record<string, unknown>): Promise<void> {
    const cur = (this.map.get(name) as Record<string, unknown> | undefined) ?? {};
    this.map.set(name, { ...cur, ...clone(patch) });
    return Promise.resolve();
  }
  raw(name: string): unknown {
    return this.map.get(name);
  }
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

describe('normalizeDoc — tolerance', () => {
  it('defaults to an empty items list for junk input', () => {
    expect(normalizeDoc(null).items).toEqual([]);
    expect(normalizeDoc('nope').items).toEqual([]);
    expect(normalizeDoc({ items: 42 }).items).toEqual([]);
  });

  it('drops malformed items but keeps valid ones + unknown keys', () => {
    const doc = normalizeDoc({
      items: [{ type: 'file', path: 'A.md', foo: 1 }, 'garbage', { noType: true }],
      weirdTop: true,
    });
    expect(doc.items).toHaveLength(1);
    expect(doc.items[0]!['foo']).toBe(1);
    expect(doc['weirdTop']).toBe(true);
  });
});

describe('BookmarksStore — add / toggle / query', () => {
  it('bookmarks a file once and reflects star state', async () => {
    const config = new FakeConfigStore();
    const store = new BookmarksStore(config);
    await store.load();

    expect(store.isFileBookmarked('Welcome.md')).toBe(false);
    store.bookmarkFile('Welcome.md');
    expect(store.isFileBookmarked('welcome.md')).toBe(true); // case-insensitive
    expect(store.bookmarkFile('Welcome.md')).toBeNull(); // no duplicate
    expect(store.getItems()).toHaveLength(1);
  });

  it('toggles a file bookmark on and off', async () => {
    const store = new BookmarksStore(new FakeConfigStore());
    await store.load();
    expect(store.toggleFile('Note.md')).toBe(true);
    expect(store.getItems()).toHaveLength(1);
    expect(store.toggleFile('Note.md')).toBe(false);
    expect(store.getItems()).toHaveLength(0);
  });

  it('supports searches, headings, and groups', async () => {
    const store = new BookmarksStore(new FakeConfigStore());
    await store.load();
    store.bookmarkSearch('tag:#fable/guide', 'Guide notes');
    store.bookmarkHeading('Welcome.md', '#Getting started');
    const group = store.createGroup('Reading');
    const file = store.bookmarkFile('Deep.md')!;
    store.moveToGroup(file, group);

    expect(store.getGroups()).toHaveLength(1);
    expect(group.items).toHaveLength(1);
    expect((group.items![0] as { path?: string }).path).toBe('Deep.md');
    // The moved file is no longer at the top level.
    expect(store.getItems().some((i) => i.type === 'file')).toBe(false);
  });
});

describe('BookmarksStore — persistence round-trip', () => {
  it('persists and reloads through the config store', async () => {
    const config = new FakeConfigStore();
    const store = new BookmarksStore(config);
    await store.load();
    store.bookmarkFile('A.md', 'Alpha');
    store.bookmarkSearch('line:(TODO)');

    const store2 = new BookmarksStore(config);
    await store2.load();
    expect(store2.getItems()).toHaveLength(2);
    expect(store2.getItems()[0]!.title).toBe('Alpha');
    expect(store2.getItems()[1]!.type).toBe('search');
  });

  it('preserves unknown top-level and per-item keys across a save', async () => {
    const config = new FakeConfigStore({
      bookmarks: { items: [{ type: 'file', path: 'A.md', foo: 42 }], schemaVersion: 'x1' },
    });
    const store = new BookmarksStore(config);
    await store.load();
    store.bookmarkFile('B.md'); // mutate -> triggers a synchronous save

    const raw = config.raw('bookmarks') as { items: Array<Record<string, unknown>>; schemaVersion?: string };
    expect(raw.schemaVersion).toBe('x1');
    expect(raw.items[0]!['foo']).toBe(42);
    expect(raw.items).toHaveLength(2);
  });
});

describe('BookmarksStore — reorder / remove', () => {
  it('reorders items within their parent list', async () => {
    const store = new BookmarksStore(new FakeConfigStore());
    await store.load();
    const a = store.bookmarkFile('A.md')!;
    store.bookmarkFile('B.md');
    store.reorder(a, 1); // move A down
    expect((store.getItems()[0] as { path?: string }).path).toBe('B.md');
    expect((store.getItems()[1] as { path?: string }).path).toBe('A.md');
  });

  it('removes a nested item from inside a group', async () => {
    const store = new BookmarksStore(new FakeConfigStore());
    await store.load();
    const group = store.createGroup('G');
    const file = store.bookmarkFile('X.md')!;
    store.moveToGroup(file, group);
    expect(group.items).toHaveLength(1);
    expect(store.remove(file)).toBe(true);
    expect(group.items).toHaveLength(0);
  });
});
