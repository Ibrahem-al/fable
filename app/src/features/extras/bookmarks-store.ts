/**
 * Bookmarks store + persistence — OWNER: W5g extras.
 *
 * Models `.obsidian/bookmarks.json` (digest-ecosystem §1.2 row 15). Observed
 * shape: `{ items: [ { type, ctime, title?, path?, subpath?, query?, url?,
 * items? } ] }` where a `group` item nests its own `items`. UNVERIFIED exact key
 * set (digest §6.4) — so we READ TOLERANTLY and, crucially, PRESERVE UNKNOWN
 * KEYS on both the document and every item so a foreign bookmarks.json survives
 * a round-trip unchanged. Writes go through app.config (2-space JSON).
 *
 * Framework-free (no React) so the round-trip is unit-testable with a fake
 * ConfigStore.
 */
import type { App, ConfigStore } from '@/core/types';
import { Emitter } from '@/core/events';
import { pathEqualsCI } from '@/core/paths';

export type BookmarkType =
  | 'file'
  | 'folder'
  | 'search'
  | 'graph'
  | 'heading'
  | 'block'
  | 'url'
  | 'group';

/** A single bookmark. Unknown keys are retained (index signature). */
export interface BookmarkItem {
  type: BookmarkType | string;
  ctime?: number;
  title?: string;
  /** file/folder/heading/block target (vault path). */
  path?: string;
  /** '#Heading' or '#^blockid' for heading/block bookmarks. */
  subpath?: string;
  /** search query text. */
  query?: string;
  /** external URL. */
  url?: string;
  /** child items (groups only). */
  items?: BookmarkItem[];
  [key: string]: unknown;
}

interface BookmarksDoc {
  items: BookmarkItem[];
  [key: string]: unknown;
}

export type BookmarksEvents = {
  change: () => void;
};

const CONFIG_NAME = 'bookmarks';

export class BookmarksStore extends Emitter<BookmarksEvents> {
  /** Retained whole document (keeps unknown top-level keys for round-trip). */
  private doc: BookmarksDoc = { items: [] };
  private loaded = false;

  constructor(private config: ConfigStore) {
    super();
  }

  /** Load + normalise (tolerant). Idempotent. */
  async load(): Promise<void> {
    const raw = await this.config.load<Record<string, unknown>>(CONFIG_NAME);
    this.doc = normalizeDoc(raw);
    this.loaded = true;
    this.emit('change');
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  getItems(): BookmarkItem[] {
    return this.doc.items;
  }

  /** All groups anywhere in the tree (for "move to group" menus). */
  getGroups(): BookmarkItem[] {
    const out: BookmarkItem[] = [];
    const walk = (items: BookmarkItem[]): void => {
      for (const it of items) {
        if (it.type === 'group') {
          out.push(it);
          if (Array.isArray(it.items)) walk(it.items);
        }
      }
    };
    walk(this.doc.items);
    return out;
  }

  /* -- adding ---------------------------------------------------------------- */

  /** Add an item to a group (or the top level when group is null). No-op-safe. */
  add(item: BookmarkItem, group: BookmarkItem | null = null): void {
    const list = group && Array.isArray(group.items) ? group.items : this.doc.items;
    list.push(item);
    void this.persist();
  }

  bookmarkFile(path: string, title?: string): BookmarkItem | null {
    if (this.findFile(path)) return null; // already bookmarked
    const item = withCtime({ type: 'file', path, ...(title ? { title } : {}) });
    this.add(item);
    return item;
  }

  bookmarkFolder(path: string, title?: string): BookmarkItem {
    const item = withCtime({ type: 'folder', path, ...(title ? { title } : {}) });
    this.add(item);
    return item;
  }

  bookmarkHeading(path: string, subpath: string, title?: string): BookmarkItem {
    const item = withCtime({ type: 'heading', path, subpath, ...(title ? { title } : {}) });
    this.add(item);
    return item;
  }

  bookmarkBlock(path: string, subpath: string, title?: string): BookmarkItem {
    const item = withCtime({ type: 'block', path, subpath, ...(title ? { title } : {}) });
    this.add(item);
    return item;
  }

  bookmarkSearch(query: string, title?: string): BookmarkItem {
    const item = withCtime({ type: 'search', query, ...(title ? { title } : {}) });
    this.add(item);
    return item;
  }

  bookmarkUrl(url: string, title?: string): BookmarkItem {
    const item = withCtime({ type: 'url', url, ...(title ? { title } : {}) });
    this.add(item);
    return item;
  }

  createGroup(title: string): BookmarkItem {
    const item = withCtime({ type: 'group', title, items: [] });
    this.add(item);
    return item;
  }

  /* -- queries --------------------------------------------------------------- */

  /** First top-level-or-nested file bookmark matching `path` (case-insensitive). */
  findFile(path: string): BookmarkItem | null {
    let found: BookmarkItem | null = null;
    this.forEach((it) => {
      if (!found && it.type === 'file' && typeof it.path === 'string' && pathEqualsCI(it.path, path)) {
        found = it;
      }
    });
    return found;
  }

  isFileBookmarked(path: string): boolean {
    return this.findFile(path) !== null;
  }

  /** Toggle a file bookmark. Returns true when it is now bookmarked. */
  toggleFile(path: string, title?: string): boolean {
    const existing = this.findFile(path);
    if (existing) {
      this.remove(existing);
      return false;
    }
    this.bookmarkFile(path, title);
    return true;
  }

  /* -- mutation -------------------------------------------------------------- */

  /** Remove an item by object identity (searches nested groups). */
  remove(item: BookmarkItem): boolean {
    const removed = removeByRef(this.doc.items, item);
    if (removed) void this.persist();
    return removed;
  }

  rename(item: BookmarkItem, title: string): void {
    item.title = title;
    void this.persist();
  }

  /** Move an item up/down within its parent list. dir: -1 up, +1 down. */
  reorder(item: BookmarkItem, dir: -1 | 1): void {
    const parent = findParentList(this.doc.items, item);
    if (!parent) return;
    const i = parent.indexOf(item);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= parent.length) return;
    parent[i] = parent[j]!;
    parent[j] = item;
    void this.persist();
  }

  /** Move an item into `group` (or the top level when null). */
  moveToGroup(item: BookmarkItem, group: BookmarkItem | null): void {
    if (item === group) return;
    if (!removeByRef(this.doc.items, item)) return;
    const list = group && Array.isArray(group.items) ? group.items : this.doc.items;
    list.push(item);
    void this.persist();
  }

  /* -- internals ------------------------------------------------------------- */

  private forEach(fn: (item: BookmarkItem) => void): void {
    const walk = (items: BookmarkItem[]): void => {
      for (const it of items) {
        fn(it);
        if (it.type === 'group' && Array.isArray(it.items)) walk(it.items);
      }
    };
    walk(this.doc.items);
  }

  /** Persist the retained doc (unknown keys survive), then notify listeners. */
  private async persist(): Promise<void> {
    this.emit('change');
    await this.config.save(CONFIG_NAME, this.doc);
  }
}

/* -- pure helpers (exported for tests) --------------------------------------- */

function withCtime(item: BookmarkItem): BookmarkItem {
  return { ctime: Date.now(), ...item };
}

/** Tolerant normalisation: guarantee an items array; keep every unknown key. */
export function normalizeDoc(raw: unknown): BookmarksDoc {
  if (!raw || typeof raw !== 'object') return { items: [] };
  const obj = raw as Record<string, unknown>;
  const items = Array.isArray(obj['items']) ? (obj['items'] as unknown[]) : [];
  return { ...obj, items: normalizeItems(items) };
}

function normalizeItems(items: unknown[]): BookmarkItem[] {
  const out: BookmarkItem[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as BookmarkItem;
    if (typeof item.type !== 'string') continue;
    if (item.type === 'group' || Array.isArray(item.items)) {
      item.items = normalizeItems(Array.isArray(item.items) ? item.items : []);
    }
    out.push(item);
  }
  return out;
}

function removeByRef(items: BookmarkItem[], target: BookmarkItem): boolean {
  const idx = items.indexOf(target);
  if (idx !== -1) {
    items.splice(idx, 1);
    return true;
  }
  for (const it of items) {
    if (it.type === 'group' && Array.isArray(it.items) && removeByRef(it.items, target)) return true;
  }
  return false;
}

function findParentList(items: BookmarkItem[], target: BookmarkItem): BookmarkItem[] | null {
  if (items.includes(target)) return items;
  for (const it of items) {
    if (it.type === 'group' && Array.isArray(it.items)) {
      const found = findParentList(it.items, target);
      if (found) return found;
    }
  }
  return null;
}

/* -- per-app store registry (switch-safe; keyed by App identity) ------------- */

const stores = new WeakMap<App, BookmarksStore>();

export function setBookmarksStore(app: App, store: BookmarksStore): void {
  stores.set(app, store);
}

export function getBookmarksStore(app: App): BookmarksStore | null {
  return stores.get(app) ?? null;
}
