/**
 * Metadata cache — OWNER: W3a vault-core (scaffold: WORKING-MINIMAL).
 *
 * Derived, disposable projection of the vault (digest-core §6). Subscribes to
 * Vault events and keeps per-file CachedMetadata plus inverted indexes:
 * resolved/unresolved links, backlinks, tags, basenames/names/aliases.
 *
 * W3a TODO:
 *  - IndexedDB persistence keyed by (path, mtime, size) for warm starts (P1).
 *  - Chunked/parallel initial scan with progress events (10k-note budget).
 *  - Unlinked-mention scanning API for the backlinks pane (W5c consumes).
 *  - Smarter re-resolution than reResolveAllUnresolved() for huge vaults.
 */
import type {
  CachedMetadata,
  LinkCache,
  Loc,
  MetadataCache,
  MetadataEvents,
  Pos,
  TagInfo,
  TFile,
  Vault,
  VaultPath,
} from '../types';
import { Emitter } from '../events';
import { normalizePath, parentPath, pathExtension } from '../paths';
import { getFrontmatterAliases, getFrontmatterTags } from './frontmatter';
import { decodeLinkDest, makeRelativePath, resolveRelativePath, splitLinktext } from './link-resolution';
import { scanMarkdown } from './ofm-scan';

/** Files processed per initial-scan chunk (yields between chunks for first paint). */
const INIT_CHUNK = 64;

interface CacheEntry {
  file: TFile;
  meta: CachedMetadata;
  /** lower-cased resolved destination paths contributed by this file */
  resolvedDests: string[];
  /** unresolved link targets as written (trimmed) */
  unresolvedTargets: string[];
  aliases: string[];
  tags: string[]; // display strings with '#'
}

export interface MetadataCacheOptions {
  getNewLinkFormat?: () => 'shortest' | 'relative' | 'absolute';
  /** settings.app.userIgnoreFilters — excluded files omitted from unlinked mentions. */
  getExcludedFilters?: () => string[];
}

const ZERO_POS = {
  start: { line: 0, col: 0, offset: 0 },
  end: { line: 0, col: 0, offset: 0 },
};

export class MetadataCacheImpl extends Emitter<MetadataEvents> implements MetadataCache {
  readonly resolvedLinks: Record<string, Record<string, number>> = {};
  readonly unresolvedLinks: Record<string, Record<string, number>> = {};

  private entries = new Map<string, CacheEntry>(); // lower path
  private backlinkIndex = new Map<string, Map<VaultPath, LinkCache[]>>(); // lower dest -> src -> refs
  private basenameIndex = new Map<string, Set<VaultPath>>(); // lower basename (md only)
  private nameIndex = new Map<string, Set<VaultPath>>(); // lower full name (all files)
  private aliasIndex = new Map<string, Set<VaultPath>>(); // lower alias
  private unresolvedByTarget = new Map<string, Set<VaultPath>>(); // lower target -> sources
  private tagIndex = new Map<string, { display: string; files: Map<VaultPath, number> }>();
  private resolvedScheduled = false;
  private initialized = false;

  /**
   * Initial-scan progress callback (W3c status bar). NOT in the frozen
   * MetadataCache interface yet — integrator request to add it there.
   */
  onProgress?: (indexed: number, total: number) => void;

  constructor(
    private vault: Vault,
    private opts: MetadataCacheOptions = {},
  ) {
    super();
    vault.on('create', (f) => {
      if (f.kind !== 'file') return;
      this.indexNames(f);
      if (f.extension === 'md') {
        void this.refreshFile(f);
      } else {
        // a new attachment may satisfy [[img.png]] / ![[img.png]] links
        this.reResolveForFile(f);
        this.scheduleResolved();
      }
    });
    vault.on('modify', (f) => {
      if (f.extension === 'md') void this.refreshFile(f);
    });
    vault.on('delete', (f) => {
      if (f.kind === 'file') this.onFileDeleted(f);
    });
    vault.on('rename', (f, oldPath) => {
      if (f.kind === 'file') void this.onFileRenamed(f, oldPath);
    });
  }

  async initialize(): Promise<void> {
    for (const f of this.vault.getFiles()) this.indexNames(f);
    const mdFiles = this.vault.getMarkdownFiles();
    const total = mdFiles.length;
    // Chunked parallel scan: keeps first paint responsive on large vaults
    // (10k-note budget, ARCHITECTURE §3). Names are indexed first so link
    // resolution below sees the whole vault.
    for (let i = 0; i < total; i += INIT_CHUNK) {
      const chunk = mdFiles.slice(i, i + INIT_CHUNK);
      await Promise.all(chunk.map((f) => this.parseAndStore(f, false)));
      this.onProgress?.(Math.min(i + chunk.length, total), total);
      if (i + INIT_CHUNK < total) await Promise.resolve(); // yield to the event loop
    }
    for (const entry of [...this.entries.values()]) this.resolveEntryLinks(entry);
    this.initialized = true;
    this.scheduleResolved();
  }

  /* -- queries -------------------------------------------------------------- */

  getFileCache(file: TFile): CachedMetadata | null {
    return this.getCache(file.path);
  }

  getCache(path: VaultPath): CachedMetadata | null {
    return this.entries.get(normalizePath(path).toLowerCase())?.meta ?? null;
  }

  getFirstLinkpathDest(linkpath: string, sourcePath: VaultPath): TFile | null {
    const lp = normalizePath(decodeLinkDest(linkpath.trim()));
    if (lp === '') return this.vault.getFileByPath(sourcePath); // "#Heading" self link

    const tryPaths = (p: string): TFile | null => {
      const direct = this.vault.getFileByPath(p);
      if (direct) return direct;
      if (!pathExtension(p)) return this.vault.getFileByPath(p + '.md');
      return null;
    };

    // 1. vault-absolute path
    const abs = tryPaths(lp);
    if (abs) return abs;

    // 2. relative to the source's folder
    if (sourcePath) {
      const base = parentPath(normalizePath(sourcePath)) ?? '';
      const rel = tryPaths(resolveRelativePath(base, lp));
      if (rel) return rel;
    }

    if (!lp.includes('/')) {
      const lower = lp.toLowerCase();
      // 3. exact file name anywhere (required form for non-md, e.g. "img.png")
      const byName = this.pickDeterministic(this.nameIndex.get(lower));
      if (byName) return this.vault.getFileByPath(byName);
      // 4. md basename anywhere
      const byBase = this.pickDeterministic(this.basenameIndex.get(lower));
      if (byBase) return this.vault.getFileByPath(byBase);
      // 5. alias
      const byAlias = this.pickDeterministic(this.aliasIndex.get(lower));
      if (byAlias) return this.vault.getFileByPath(byAlias);
    }
    return null;
  }

  private pickDeterministic(set: Set<VaultPath> | undefined): VaultPath | null {
    if (!set || set.size === 0) return null;
    // Ambiguity rule (documented approximation): lexicographically smallest path.
    return [...set].sort()[0] ?? null;
  }

  getBacklinksForFile(file: TFile): Map<VaultPath, LinkCache[]> {
    const found = this.backlinkIndex.get(normalizePath(file.path).toLowerCase());
    const out = new Map<VaultPath, LinkCache[]>();
    if (found) for (const [src, refs] of found) out.set(src, [...refs]);
    return out;
  }

  getAllTags(): TagInfo[] {
    const out: TagInfo[] = [];
    for (const { display, files } of this.tagIndex.values()) {
      let count = 0;
      for (const n of files.values()) count += n;
      out.push({ tag: display, count });
    }
    out.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
    return out;
  }

  getFilesWithTag(tag: string): VaultPath[] {
    const t = tag.replace(/^#/, '').toLowerCase();
    const files = new Set<VaultPath>();
    for (const [key, info] of this.tagIndex) {
      if (key === t || key.startsWith(t + '/')) {
        for (const path of info.files.keys()) files.add(path);
      }
    }
    return [...files];
  }

  getAliases(file: TFile): string[] {
    return this.entries.get(normalizePath(file.path).toLowerCase())?.aliases ?? [];
  }

  fileToLinktext(file: TFile, sourcePath: VaultPath, omitMdExtension = true): string {
    const isMd = file.extension === 'md';
    const stripMd = (p: string): string =>
      isMd && omitMdExtension && p.toLowerCase().endsWith('.md') ? p.slice(0, -3) : p;
    const format = this.opts.getNewLinkFormat?.() ?? 'shortest';
    if (format === 'relative') {
      const base = parentPath(normalizePath(sourcePath)) ?? '';
      return stripMd(makeRelativePath(base, file.path));
    }
    if (format === 'absolute') return stripMd(file.path);
    // shortest: bare name when unique vault-wide (drop .md only when asked)
    const key = (isMd ? file.basename : file.name).toLowerCase();
    const set = isMd ? this.basenameIndex.get(key) : this.nameIndex.get(key);
    if (set && set.size === 1) return isMd && omitMdExtension ? file.basename : file.name;
    return stripMd(file.path);
  }

  /**
   * Unlinked mentions (spec §3.8): other files where this file's name or one of
   * its aliases appears as raw text but is NOT already an internal link. The
   * file itself and Excluded files (userIgnoreFilters) are omitted. Matches
   * inside code blocks ARE included (Obsidian lets you link them). Consumed by
   * the Backlinks/Outgoing panes (W5c).
   *
   * NOT in the frozen MetadataCache interface yet — integrator request pending.
   */
  async getUnlinkedMentions(file: TFile): Promise<Map<VaultPath, Pos[]>> {
    const out = new Map<VaultPath, Pos[]>();
    const terms = new Set<string>();
    terms.add(file.extension === 'md' ? file.basename : file.name);
    for (const a of this.getAliases(file)) terms.add(a);
    const patterns = [...terms]
      .map((t) => t.trim())
      .filter((t) => t.length >= 2)
      .map(mentionRegex);
    if (patterns.length === 0) return out;

    const filters = this.opts.getExcludedFilters?.() ?? [];
    const selfKey = normalizePath(file.path).toLowerCase();
    for (const target of this.vault.getMarkdownFiles()) {
      if (target.path.toLowerCase() === selfKey) continue;
      if (isExcludedPath(target.path, filters)) continue;
      let text: string;
      try {
        text = await this.vault.cachedRead(target);
      } catch {
        continue;
      }
      const skip = collectLinkRanges(this.getCache(target.path));
      const lineStarts = computeLineStarts(text);
      const positions: Pos[] = [];
      for (const re of patterns) {
        re.lastIndex = 0;
        for (let m = re.exec(text); m; m = re.exec(text)) {
          const start = m.index;
          const end = start + m[0].length;
          if (rangeOverlaps(skip, start, end)) continue;
          positions.push({
            start: offsetToLoc(lineStarts, start),
            end: offsetToLoc(lineStarts, end),
          });
        }
      }
      if (positions.length) {
        positions.sort((a, b) => a.start.offset - b.start.offset);
        out.set(target.path, positions);
      }
    }
    return out;
  }

  /* -- name / alias / tag indexes -------------------------------------------- */

  private indexNames(file: TFile): void {
    addToSetMap(this.nameIndex, file.name.toLowerCase(), file.path);
    if (file.extension === 'md') {
      addToSetMap(this.basenameIndex, file.basename.toLowerCase(), file.path);
    }
  }

  private unindexNamesByPath(path: VaultPath): void {
    for (const map of [this.nameIndex, this.basenameIndex]) {
      for (const [key, set] of map) {
        if (set.delete(path) && set.size === 0) map.delete(key);
      }
    }
  }

  /* -- entry lifecycle -------------------------------------------------------- */

  private async refreshFile(file: TFile): Promise<void> {
    const key = file.path.toLowerCase();
    // Capture inbound sources BEFORE reparse: if this file dropped a heading or
    // alias that others linked to, those sources may now be unresolved.
    const inbound = this.backlinkIndex.get(key);
    const affected = inbound ? [...inbound.keys()] : [];
    await this.parseAndStore(file, true);
    for (const src of affected) {
      const e = this.entries.get(src.toLowerCase());
      if (e) this.resolveEntryLinks(e);
    }
    // Sources whose unresolved targets this file's (possibly new) name/alias
    // now satisfies.
    this.reResolveForFile(file);
    this.scheduleResolved();
  }

  /**
   * Re-resolve only the sources whose unresolved link targets match this file's
   * name / basename / aliases / path — O(waiting sources), not the whole vault.
   */
  private reResolveForFile(file: TFile): void {
    const keys = new Set<string>();
    keys.add(file.name.toLowerCase());
    keys.add(file.path.toLowerCase());
    if (file.extension === 'md') {
      keys.add(file.basename.toLowerCase());
      keys.add(file.path.slice(0, -3).toLowerCase()); // path without .md
    }
    for (const alias of this.entries.get(file.path.toLowerCase())?.aliases ?? []) {
      keys.add(alias.toLowerCase());
    }
    const sources = new Set<VaultPath>();
    for (const key of keys) {
      const set = this.unresolvedByTarget.get(key);
      if (set) for (const src of set) sources.add(src);
    }
    for (const src of sources) {
      const entry = this.entries.get(src.toLowerCase());
      if (entry) this.resolveEntryLinks(entry);
    }
  }

  private async parseAndStore(file: TFile, resolve: boolean): Promise<void> {
    let text: string;
    try {
      text = await this.vault.cachedRead(file);
    } catch (err) {
      console.error('[fable] cache read failed', file.path, err);
      return;
    }
    const meta = scanMarkdown(text);
    const key = file.path.toLowerCase();
    const old = this.entries.get(key);
    if (old) this.removeEntryContributions(old);

    const entry: CacheEntry = {
      file,
      meta,
      resolvedDests: [],
      unresolvedTargets: [],
      aliases: meta.frontmatter ? getFrontmatterAliases(meta.frontmatter) : [],
      tags: [],
    };
    this.entries.set(key, entry);

    // tags: inline occurrences + frontmatter union (same namespace)
    const addTag = (display: string, weight: number): void => {
      const tagKey = display.replace(/^#/, '').toLowerCase();
      let info = this.tagIndex.get(tagKey);
      if (!info) {
        info = { display, files: new Map() };
        this.tagIndex.set(tagKey, info);
      }
      info.files.set(entry.file.path, (info.files.get(entry.file.path) ?? 0) + weight);
      entry.tags.push(info.display);
    };
    for (const t of meta.tags ?? []) addTag(t.tag, 1);
    if (meta.frontmatter) {
      for (const t of getFrontmatterTags(meta.frontmatter)) addTag('#' + t, 1);
    }

    for (const alias of entry.aliases) {
      addToSetMap(this.aliasIndex, alias.toLowerCase(), entry.file.path);
    }

    if (resolve) {
      this.resolveEntryLinks(entry);
      this.emit('changed', file, meta);
    }
  }

  private removeEntryContributions(entry: CacheEntry): void {
    this.removeLinkContributions(entry);
    const path = entry.file.path;
    for (const display of entry.tags) {
      const tagKey = display.replace(/^#/, '').toLowerCase();
      const info = this.tagIndex.get(tagKey);
      if (!info) continue;
      info.files.delete(path);
      if (info.files.size === 0) this.tagIndex.delete(tagKey);
    }
    entry.tags = [];
    for (const alias of entry.aliases) {
      const set = this.aliasIndex.get(alias.toLowerCase());
      if (set && set.delete(path) && set.size === 0) this.aliasIndex.delete(alias.toLowerCase());
    }
  }

  private removeLinkContributions(entry: CacheEntry): void {
    const src = entry.file.path;
    delete this.resolvedLinks[src];
    delete this.unresolvedLinks[src];
    for (const destLower of entry.resolvedDests) {
      const map = this.backlinkIndex.get(destLower);
      if (map) {
        map.delete(src);
        if (map.size === 0) this.backlinkIndex.delete(destLower);
      }
    }
    for (const target of entry.unresolvedTargets) {
      const set = this.unresolvedByTarget.get(target.toLowerCase());
      if (set && set.delete(src) && set.size === 0) {
        this.unresolvedByTarget.delete(target.toLowerCase());
      }
    }
    entry.resolvedDests = [];
    entry.unresolvedTargets = [];
  }

  private resolveEntryLinks(entry: CacheEntry): void {
    this.removeLinkContributions(entry);
    const src = entry.file.path;
    const refs: LinkCache[] = [
      ...(entry.meta.links ?? []),
      ...(entry.meta.embeds ?? []),
      ...(entry.meta.frontmatterLinks ?? []).map((f) => {
        const lc: LinkCache = { link: f.link, original: f.original, position: ZERO_POS };
        if (f.displayText) lc.displayText = f.displayText;
        return lc;
      }),
    ];
    if (refs.length === 0) return;

    const resolvedRec: Record<string, number> = {};
    const unresolvedRec: Record<string, number> = {};
    for (const ref of refs) {
      const { path } = splitLinktext(ref.link);
      const dest = this.getFirstLinkpathDest(path, src);
      if (dest) {
        resolvedRec[dest.path] = (resolvedRec[dest.path] ?? 0) + 1;
        entry.resolvedDests.push(dest.path.toLowerCase());
        let map = this.backlinkIndex.get(dest.path.toLowerCase());
        if (!map) {
          map = new Map();
          this.backlinkIndex.set(dest.path.toLowerCase(), map);
        }
        let list = map.get(src);
        if (!list) {
          list = [];
          map.set(src, list);
        }
        list.push(ref);
      } else {
        const target = (path || ref.link).trim();
        if (!target) continue;
        unresolvedRec[target] = (unresolvedRec[target] ?? 0) + 1;
        entry.unresolvedTargets.push(target);
        addToSetMap(this.unresolvedByTarget, target.toLowerCase(), src);
      }
    }
    if (Object.keys(resolvedRec).length) this.resolvedLinks[src] = resolvedRec;
    if (Object.keys(unresolvedRec).length) this.unresolvedLinks[src] = unresolvedRec;
  }

  private onFileDeleted(file: TFile): void {
    this.unindexNamesByPath(file.path);
    const key = file.path.toLowerCase();
    const entry = this.entries.get(key);
    if (entry) {
      this.removeEntryContributions(entry);
      this.entries.delete(key);
    }
    // sources that linked here become unresolved
    const inbound = this.backlinkIndex.get(key);
    if (inbound) {
      for (const src of [...inbound.keys()]) {
        const srcEntry = this.entries.get(src.toLowerCase());
        if (srcEntry) this.resolveEntryLinks(srcEntry);
      }
    }
    this.emit('removed', file.path);
    this.scheduleResolved();
  }

  private async onFileRenamed(file: TFile, oldPath: VaultPath): Promise<void> {
    const oldKey = normalizePath(oldPath).toLowerCase();
    this.unindexNamesByPath(normalizePath(oldPath));
    // drop old entry entirely, then re-index under the new path
    const oldEntry = this.entries.get(oldKey);
    if (oldEntry) {
      this.removeEntryContributions(oldEntry);
      this.entries.delete(oldKey);
    }
    const inbound = this.backlinkIndex.get(oldKey);
    const affectedSources = inbound ? [...inbound.keys()] : [];

    this.indexNames(file);
    if (file.extension === 'md') await this.parseAndStore(file, true);
    for (const src of affectedSources) {
      const srcEntry = this.entries.get(src.toLowerCase());
      if (srcEntry) this.resolveEntryLinks(srcEntry);
    }
    this.reResolveForFile(file);
    this.scheduleResolved();
  }

  private scheduleResolved(): void {
    if (this.resolvedScheduled) return;
    this.resolvedScheduled = true;
    queueMicrotask(() => {
      this.resolvedScheduled = false;
      this.emit('resolved');
    });
  }
}

function addToSetMap(map: Map<string, Set<VaultPath>>, key: string, value: VaultPath): void {
  let set = map.get(key);
  if (!set) {
    set = new Set();
    map.set(key, set);
  }
  set.add(value);
}

/* -- unlinked-mention helpers ------------------------------------------------ */

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Whole-word, case-insensitive matcher for a mention term (Unicode-aware). */
function mentionRegex(term: string): RegExp {
  return new RegExp(
    `(?<![\\p{L}\\p{N}_])${escapeRegExp(term)}(?![\\p{L}\\p{N}_])`,
    'giu',
  );
}

function computeLineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

function offsetToLoc(lineStarts: number[], offset: number): Loc {
  let lo = 0;
  let hi = lineStarts.length - 1;
  let line = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((lineStarts[mid] ?? 0) <= offset) {
      line = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return { line, col: offset - (lineStarts[line] ?? 0), offset };
}

/** Offset ranges already occupied by links/embeds/frontmatter (skip for mentions). */
function collectLinkRanges(meta: CachedMetadata | null): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  if (!meta) return ranges;
  for (const l of meta.links ?? []) ranges.push([l.position.start.offset, l.position.end.offset]);
  for (const e of meta.embeds ?? []) ranges.push([e.position.start.offset, e.position.end.offset]);
  if (meta.frontmatterPosition) {
    ranges.push([meta.frontmatterPosition.start.offset, meta.frontmatterPosition.end.offset]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  return ranges;
}

function rangeOverlaps(ranges: Array<[number, number]>, start: number, end: number): boolean {
  for (const [rs, re] of ranges) {
    if (rs >= end) break; // sorted: no later range can overlap
    if (rs < end && re > start) return true;
  }
  return false;
}

/**
 * Excluded-files matcher (Settings → Files and links → Excluded files). Obsidian
 * stores plain path substrings and `/regex/` forms; both are matched here.
 */
export function isExcludedPath(path: VaultPath, filters: string[]): boolean {
  const p = normalizePath(path);
  for (const raw of filters) {
    const filter = raw.trim();
    if (!filter) continue;
    if (filter.length > 1 && filter.startsWith('/') && filter.endsWith('/')) {
      try {
        if (new RegExp(filter.slice(1, -1)).test(p)) return true;
      } catch {
        /* invalid user regex: ignore */
      }
    } else if (p.toLowerCase().includes(filter.toLowerCase())) {
      return true;
    }
  }
  return false;
}
