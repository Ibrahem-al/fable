/**
 * Vault store — OWNER: W3a vault-core (scaffold: WORKING-MINIMAL).
 *
 * In-memory projection of the vault folder + CRUD orchestration. The file
 * system is the source of truth: state changes flow from adapter events, and
 * app-initiated ops also apply idempotently (so late watcher echoes are no-ops).
 *
 * W3a TODO (hard requirements, see .build/MODULES.md §W3a):
 *  - Link auto-update on app-initiated rename/move (alwaysUpdateLinks),
 *    covering wikilinks, markdown links and embeds, vault-wide.
 *  - Attachment-folder resolution for paste/drop (attachmentFolderPath modes).
 *  - Unique "Untitled" name generation; new-note location setting.
 *  - Folder rename: emit granular per-descendant events if views need them.
 */
import type {
  AdapterEvent,
  FileStats,
  LinkCache,
  TAbstractFile,
  TFile,
  TFolder,
  Vault,
  VaultAdapter,
  VaultEvents,
  VaultPath,
} from '../types';
import { Emitter } from '../events';
import {
  ancestorFolders,
  isInsideFolder,
  joinPath,
  normalizePath,
  parentPath,
  pathBasename,
  pathExtension,
  pathName,
} from '../paths';
import { rebuildLink, splitLinktext } from '../metadata/link-resolution';

/**
 * Link auto-update dependencies (injected after boot by the integrator, since
 * the metadata cache is constructed after the vault — see app.ts). When present
 * and enabled, app-initiated rename/move rewrites inbound links vault-wide.
 */
export interface VaultLinkUpdate {
  /** settings.app.alwaysUpdateLinks. */
  isEnabled(): boolean;
  /** metadataCache.getBacklinksForFile — incoming refs to a file. */
  getBacklinks(file: TFile): Map<VaultPath, LinkCache[]>;
  /** metadataCache.fileToLinktext — new link text per newLinkFormat. */
  fileToLinktext(file: TFile, sourcePath: VaultPath, omitMdExtension?: boolean): string;
}

export interface VaultOptions {
  getTrashOption?: () => 'system' | 'local' | 'none';
  /** Optional at construction; also settable via setLinkUpdate(). */
  linkUpdate?: VaultLinkUpdate;
}

interface MovedFile {
  oldPath: VaultPath;
  newPath: VaultPath;
}

/** A source file's pending link edits after a rename. */
interface CapturedRef {
  ref: LinkCache;
  target: MovedFile;
}

export class VaultImpl extends Emitter<VaultEvents> implements Vault {
  readonly adapter: VaultAdapter;
  readonly name: string;
  readonly configDir = '.obsidian';

  private files = new Map<string, TFile>(); // key: lower-cased path
  private folders = new Map<string, TFolder>(); // key: lower-cased path, '' = root
  private contentCache = new Map<string, { mtime: number; text: string }>();
  private version = 0;
  private unwatch: (() => void) | null = null;
  private opts: VaultOptions;
  private linkUpdate: VaultLinkUpdate | null;

  constructor(adapter: VaultAdapter, opts: VaultOptions = {}) {
    super();
    this.adapter = adapter;
    this.name = adapter.vaultName;
    this.opts = opts;
    this.linkUpdate = opts.linkUpdate ?? null;
    this.folders.set('', { kind: 'folder', path: '', name: this.name, parent: null, children: [] });
  }

  /**
   * Wire link auto-update after the metadata cache exists (integrator calls this
   * in app.ts once both vault + cache are constructed). Idempotent.
   */
  setLinkUpdate(deps: VaultLinkUpdate): void {
    this.linkUpdate = deps;
  }

  /* -- lifecycle ---------------------------------------------------------- */

  async load(): Promise<void> {
    const listing = await this.adapter.listAll();
    for (const folder of listing.folders) this.ensureFolder(folder, false);
    for (const path of listing.files) {
      const stat = listing.stats?.[path] ?? (await this.adapter.stat(path));
      if (stat) this.applyCreateOrModify(path, stat, false);
    }
    this.unwatch ??= this.adapter.watch((events) => void this.onAdapterEvents(events));
    this.bump();
  }

  /**
   * Stop the adapter watcher (for FSA, its ~2 s poll timer). Called on a vault
   * switch so a replaced adapter doesn't keep polling in the background.
   * Idempotent. (W6: fixes the switch-time listener leak.)
   */
  dispose(): void {
    this.unwatch?.();
    this.unwatch = null;
  }

  treeVersion(): number {
    return this.version;
  }

  private bump(): void {
    this.version++;
    this.emit('tree-changed');
  }

  /* -- adapter event intake ------------------------------------------------ */

  /** Dot-prefixed segments (config dir, .trash) are hidden from the tree. */
  private isHidden(path: VaultPath): boolean {
    return normalizePath(path)
      .split('/')
      .some((seg) => seg.startsWith('.'));
  }

  private async applyIncoming(path: VaultPath, kind: 'file' | 'folder' | undefined): Promise<boolean> {
    const stat = await this.adapter.stat(path);
    if (!stat) return false;
    const isFolder =
      kind === 'folder' ||
      (kind === undefined && stat.size === 0 && stat.mtime === 0 && !pathExtension(path));
    return isFolder ? this.ensureFolder(path, true) : this.applyCreateOrModify(path, stat, true);
  }

  private async onAdapterEvents(events: AdapterEvent[]): Promise<void> {
    let structural = false;
    for (const e of events) {
      const hidden = this.isHidden(e.path);
      switch (e.type) {
        case 'create':
        case 'modify': {
          if (hidden) break;
          structural = (await this.applyIncoming(e.path, e.kind)) || structural;
          break;
        }
        case 'delete':
          if (hidden) break;
          structural = this.applyDelete(e.path, true) || structural;
          break;
        case 'rename': {
          if (!e.oldPath) break;
          const oldHidden = this.isHidden(e.oldPath);
          if (hidden && oldHidden) break; // config-dir internal move
          if (hidden && !oldHidden) {
            // moved INTO a hidden folder (e.g. .trash) => leaves the tree
            structural = this.applyDelete(e.oldPath, true) || structural;
          } else if (!hidden && oldHidden) {
            // restored FROM a hidden folder => enters the tree
            structural = (await this.applyIncoming(e.path, e.kind)) || structural;
          } else {
            structural = this.applyRename(e.oldPath, e.path, true) || structural;
          }
          break;
        }
      }
    }
    if (structural) this.bump();
  }

  /* -- idempotent state application ---------------------------------------- */

  /** @returns true when the tree structure changed (file added). */
  private applyCreateOrModify(path: VaultPath, stat: FileStats, emitEvents: boolean): boolean {
    const p = normalizePath(path);
    const key = p.toLowerCase();
    const existing = this.files.get(key);
    if (existing) {
      if (existing.stat.mtime === stat.mtime && existing.stat.size === stat.size) return false;
      const updated: TFile = { ...existing, stat };
      this.files.set(key, updated);
      this.contentCache.delete(key);
      if (emitEvents) this.emit('modify', updated);
      return false;
    }
    this.ensureFolder(parentPath(p) ?? '', emitEvents);
    const file: TFile = {
      kind: 'file',
      path: p,
      name: pathName(p),
      basename: pathBasename(p),
      extension: pathExtension(p),
      parent: parentPath(p),
      stat,
    };
    this.files.set(key, file);
    this.addChild(file.parent ?? '', p);
    if (emitEvents) this.emit('create', file);
    return true;
  }

  /** @returns true when a new folder node was created. */
  private ensureFolder(path: VaultPath, emitEvents: boolean): boolean {
    const p = normalizePath(path);
    if (p === '') return false;
    let created = false;
    for (const chain of [...ancestorFolders(p), p]) {
      const key = chain.toLowerCase();
      if (this.folders.has(key)) continue;
      const folder: TFolder = {
        kind: 'folder',
        path: chain,
        name: pathName(chain),
        parent: parentPath(chain),
        children: [],
      };
      this.folders.set(key, folder);
      this.addChild(folder.parent ?? '', chain);
      if (emitEvents) this.emit('create', folder);
      created = true;
    }
    return created;
  }

  private addChild(parent: VaultPath, childPath: VaultPath): void {
    const folder = this.folders.get(parent.toLowerCase());
    if (folder && !folder.children.includes(childPath)) folder.children.push(childPath);
  }

  private removeChild(parent: VaultPath | null, childPath: VaultPath): void {
    const folder = this.folders.get((parent ?? '').toLowerCase());
    if (!folder) return;
    const idx = folder.children.indexOf(childPath);
    if (idx !== -1) folder.children.splice(idx, 1);
  }

  private applyDelete(path: VaultPath, emitEvents: boolean): boolean {
    const p = normalizePath(path);
    const key = p.toLowerCase();
    const file = this.files.get(key);
    if (file) {
      this.files.delete(key);
      this.contentCache.delete(key);
      this.removeChild(file.parent, file.path);
      if (emitEvents) this.emit('delete', file);
      return true;
    }
    const folder = this.folders.get(key);
    if (folder) {
      for (const child of [...folder.children]) this.applyDelete(child, emitEvents);
      this.folders.delete(key);
      this.removeChild(folder.parent, folder.path);
      if (emitEvents) this.emit('delete', folder);
      return true;
    }
    return false;
  }

  private applyRename(oldPath: VaultPath, newPath: VaultPath, emitEvents: boolean): boolean {
    const oldP = normalizePath(oldPath);
    const newP = normalizePath(newPath);
    if (oldP === newP) return false;
    const oldKey = oldP.toLowerCase();

    const file = this.files.get(oldKey);
    if (file) {
      this.files.delete(oldKey);
      this.removeChild(file.parent, file.path);
      const moved: TFile = {
        ...file,
        path: newP,
        name: pathName(newP),
        basename: pathBasename(newP),
        extension: pathExtension(newP),
        parent: parentPath(newP),
      };
      this.ensureFolder(moved.parent ?? '', emitEvents);
      this.files.set(newP.toLowerCase(), moved);
      this.addChild(moved.parent ?? '', newP);
      const cached = this.contentCache.get(oldKey);
      this.contentCache.delete(oldKey);
      if (cached) this.contentCache.set(newP.toLowerCase(), cached);
      if (emitEvents) this.emit('rename', moved, oldP);
      return true;
    }

    const folder = this.folders.get(oldKey);
    if (folder) {
      for (const child of [...folder.children]) {
        this.applyRename(child, joinPath(newP, pathName(child)), emitEvents);
      }
      this.folders.delete(oldKey);
      this.removeChild(folder.parent, folder.path);
      const moved: TFolder = {
        ...folder,
        path: newP,
        name: pathName(newP),
        parent: parentPath(newP),
        children: this.collectChildren(newP), // descendants re-parented above
      };
      this.ensureFolder(moved.parent ?? '', emitEvents);
      this.folders.set(newP.toLowerCase(), moved);
      this.addChild(moved.parent ?? '', newP);
      if (emitEvents) this.emit('rename', moved, oldP);
      return true;
    }
    return false;
  }

  private collectChildren(folderPath: VaultPath): VaultPath[] {
    const out: VaultPath[] = [];
    const target = folderPath.toLowerCase();
    for (const f of this.files.values()) {
      if ((f.parent ?? '').toLowerCase() === target) out.push(f.path);
    }
    for (const f of this.folders.values()) {
      if (f.path !== '' && (f.parent ?? '').toLowerCase() === target) out.push(f.path);
    }
    return out;
  }

  /* -- queries -------------------------------------------------------------- */

  getRoot(): TFolder {
    return this.folders.get('')!;
  }

  getAbstractFileByPath(path: VaultPath): TAbstractFile | null {
    const key = normalizePath(path).toLowerCase();
    return this.files.get(key) ?? this.folders.get(key) ?? null;
  }

  getFileByPath(path: VaultPath): TFile | null {
    return this.files.get(normalizePath(path).toLowerCase()) ?? null;
  }

  getFolderByPath(path: VaultPath): TFolder | null {
    return this.folders.get(normalizePath(path).toLowerCase()) ?? null;
  }

  getFiles(): TFile[] {
    return [...this.files.values()];
  }

  getMarkdownFiles(): TFile[] {
    return this.getFiles().filter((f) => f.extension === 'md');
  }

  /* -- content I/O ---------------------------------------------------------- */

  async read(file: TFile): Promise<string> {
    const text = await this.adapter.read(file.path);
    this.contentCache.set(file.path.toLowerCase(), { mtime: file.stat.mtime, text });
    return text;
  }

  async cachedRead(file: TFile): Promise<string> {
    const cached = this.contentCache.get(file.path.toLowerCase());
    if (cached && cached.mtime === file.stat.mtime) return cached.text;
    return this.read(file);
  }

  readBinary(file: TFile): Promise<ArrayBuffer> {
    return this.adapter.readBinary(file.path);
  }

  getResourceUrl(file: TFile): Promise<string> {
    return this.adapter.getResourceUrl(file.path);
  }

  /* -- mutations ------------------------------------------------------------ */

  async create(path: VaultPath, content: string): Promise<TFile> {
    const p = normalizePath(path);
    if (this.getAbstractFileByPath(p)) throw new Error(`[fable] already exists: ${p}`);
    await this.adapter.write(p, content);
    const stat = (await this.adapter.stat(p)) ?? { ctime: Date.now(), mtime: Date.now(), size: 0 };
    const structural = this.applyCreateOrModify(p, stat, true);
    this.contentCache.set(p.toLowerCase(), { mtime: stat.mtime, text: content });
    if (structural) this.bump();
    return this.getFileByPath(p)!;
  }

  async createFolder(path: VaultPath): Promise<TFolder> {
    const p = normalizePath(path);
    await this.adapter.mkdir(p);
    if (this.ensureFolder(p, true)) this.bump();
    return this.getFolderByPath(p)!;
  }

  async modify(file: TFile, content: string): Promise<void> {
    await this.adapter.write(file.path, content);
    const stat = (await this.adapter.stat(file.path)) ?? {
      ...file.stat,
      mtime: Date.now(),
    };
    this.contentCache.set(file.path.toLowerCase(), { mtime: stat.mtime, text: content });
    const existing = this.files.get(file.path.toLowerCase());
    if (existing && (existing.stat.mtime !== stat.mtime || existing.stat.size !== stat.size)) {
      const updated: TFile = { ...existing, stat };
      this.files.set(file.path.toLowerCase(), updated);
      this.emit('modify', updated);
    }
  }

  async process(file: TFile, fn: (data: string) => string): Promise<string> {
    const current = await this.read(file);
    const next = fn(current);
    if (next !== current) await this.modify(this.getFileByPath(file.path) ?? file, next);
    return next;
  }

  async rename(file: TAbstractFile, newPath: VaultPath): Promise<void> {
    const p = normalizePath(newPath);
    const oldPath = file.path;
    // App-initiated rename/move: capture inbound links BEFORE moving, so we can
    // rewrite them after. External renames arrive via the watcher and never
    // reach this method, so they never rewrite links (spec §1.2).
    const doUpdate = this.linkUpdate?.isEnabled() ?? false;
    const moved = doUpdate ? this.collectMovedFiles(file, p) : [];
    const captured = doUpdate ? this.captureBacklinks(moved) : new Map<VaultPath, CapturedRef[]>();

    await this.adapter.rename(oldPath, p);
    if (this.applyRename(oldPath, p, true)) this.bump();

    if (captured.size > 0) await this.rewriteCapturedLinks(moved, captured);
  }

  /* -- link auto-update on rename ------------------------------------------- */

  /** Every file affected by a rename: the file itself, or a folder's descendants. */
  private collectMovedFiles(file: TAbstractFile, newPath: VaultPath): MovedFile[] {
    if (file.kind === 'file') return [{ oldPath: file.path, newPath }];
    const prefix = file.path;
    const out: MovedFile[] = [];
    for (const f of this.files.values()) {
      if (isInsideFolder(f.path, prefix) && f.path !== prefix) {
        const rest = f.path.slice(prefix.length); // leading '/'
        out.push({ oldPath: f.path, newPath: normalizePath(newPath + rest) });
      }
    }
    return out;
  }

  /** Snapshot inbound refs (grouped by source) before the move; refs stay valid. */
  private captureBacklinks(moved: MovedFile[]): Map<VaultPath, CapturedRef[]> {
    const bySource = new Map<VaultPath, CapturedRef[]>();
    if (!this.linkUpdate) return bySource;
    for (const target of moved) {
      const tfile = this.getFileByPath(target.oldPath);
      if (!tfile) continue;
      const backlinks = this.linkUpdate.getBacklinks(tfile);
      for (const [src, refs] of backlinks) {
        const list = bySource.get(src) ?? [];
        for (const ref of refs) list.push({ ref, target });
        bySource.set(src, list);
      }
    }
    return bySource;
  }

  private async rewriteCapturedLinks(
    moved: MovedFile[],
    captured: Map<VaultPath, CapturedRef[]>,
  ): Promise<void> {
    if (!this.linkUpdate) return;
    const translate = new Map(moved.map((m) => [m.oldPath.toLowerCase(), m.newPath]));
    for (const [srcOld, refs] of captured) {
      // If the source itself moved (folder rename), it now lives at a new path.
      const srcPath = translate.get(srcOld.toLowerCase()) ?? srcOld;
      const srcFile = this.getFileByPath(srcPath);
      if (!srcFile) continue;

      // Build distinct original -> rebuilt replacements for this source.
      const replacements = new Map<string, string>();
      for (const { ref, target } of refs) {
        if (replacements.has(ref.original)) continue;
        const newFile = this.getFileByPath(target.newPath);
        if (!newFile) continue;
        const { subpath } = splitLinktext(ref.link);
        const isMdLink = !ref.original.replace(/^!/, '').startsWith('[[');
        // wikilinks omit the .md extension; markdown links keep it (observed).
        const newTarget = this.linkUpdate.fileToLinktext(newFile, srcPath, !isMdLink);
        const rebuilt = rebuildLink(ref.original, newTarget, subpath, ref.displayText);
        if (rebuilt !== ref.original) replacements.set(ref.original, rebuilt);
      }
      if (replacements.size === 0) continue;

      let text: string;
      try {
        text = await this.adapter.read(srcPath);
      } catch {
        continue;
      }
      let next = text;
      for (const [from, to] of replacements) next = next.split(from).join(to);
      if (next !== text) await this.modify(srcFile, next);
    }
  }

  /* -- unique-name generation ----------------------------------------------- */

  /**
   * First available path in `folder` for `baseName`(.ext), appending " 1",
   * " 2" … on collision (case-insensitive). Used for new notes/attachments.
   */
  getAvailablePath(folder: VaultPath, baseName: string, extension: string): VaultPath {
    const ext = extension ? (extension.startsWith('.') ? extension : '.' + extension) : '';
    const make = (n: number): VaultPath =>
      joinPath(folder, `${baseName}${n === 0 ? '' : ' ' + n}${ext}`);
    let n = 0;
    while (this.getAbstractFileByPath(make(n))) n++;
    return make(n);
  }

  async delete(file: TAbstractFile): Promise<void> {
    const mode = this.opts.getTrashOption?.() ?? 'local';
    if (mode === 'system') {
      const ok = await this.adapter.trashSystem(file.path);
      if (ok) {
        if (this.applyDelete(file.path, true)) this.bump();
        return;
      }
      // documented platform-sensitive fallback -> Obsidian-style local trash
    }
    if (mode === 'none') {
      await this.adapter.remove(file.path);
      if (this.applyDelete(file.path, true)) this.bump();
      return;
    }
    const trashPath = joinPath('.trash', file.path);
    await this.adapter.rename(file.path, trashPath);
    if (this.applyDelete(file.path, true)) this.bump(); // .trash/ is hidden from the tree
  }
}
