/**
 * Fable shared types — THE cross-module contract.
 *
 * INTEGRATOR-OWNED. Builder agents import from here and implement against these
 * interfaces; they must NOT edit this file. Contract changes go through the
 * integrator (see .build/MODULES.md).
 *
 * Conventions:
 * - All vault paths are vault-relative, '/'-separated, NO leading slash,
 *   case-preserved. '' is the vault root. Use core/paths.ts helpers.
 * - Path/link *resolution* is case-insensitive; storage is case-preserving.
 * - The file system is the source of truth. Every derived structure
 *   (metadata cache, search index, graph) must be reconstructable from files.
 */

import type { ComponentType, ReactNode } from 'react';

/* ============================================================================
 * Events
 * ========================================================================== */

/** Handler map constraint for typed emitters. */
export type EventMap = Record<string, (...args: never[]) => void>;

export interface TypedEmitter<E extends EventMap> {
  /** Subscribe. Returns an unsubscribe function. */
  on<K extends keyof E>(event: K, handler: E[K]): () => void;
  off<K extends keyof E>(event: K, handler: E[K]): void;
}

/* ============================================================================
 * Files & folders (vault tree)
 * ========================================================================== */

export type VaultPath = string;

export interface FileStats {
  /** Creation time, ms since epoch (0 when the backend cannot provide it). */
  ctime: number;
  /** Modification time, ms since epoch. */
  mtime: number;
  /** Size in bytes. */
  size: number;
}

export interface TFile {
  kind: 'file';
  path: VaultPath;
  /** File name including extension, e.g. "My note.md". */
  name: string;
  /** Name without extension, e.g. "My note". */
  basename: string;
  /** Lower-cased extension without dot, e.g. "md", "canvas", "png". */
  extension: string;
  /** Parent folder path ('' = root), null only for a detached handle. */
  parent: VaultPath | null;
  stat: FileStats;
}

export interface TFolder {
  kind: 'folder';
  path: VaultPath; // '' = root
  name: string;
  parent: VaultPath | null;
  /** Child paths (files and folders), unsorted. Views sort per user setting. */
  children: VaultPath[];
}

export type TAbstractFile = TFile | TFolder;

/* ============================================================================
 * VaultAdapter — the only gate to storage (hard constraint #1)
 * ========================================================================== */

export type AdapterId = 'memory' | 'fsa' | 'desktop';

export interface AdapterListing {
  files: VaultPath[];
  folders: VaultPath[];
  /** Optional stats collected during listing (perf: avoids N stat calls). */
  stats?: Record<VaultPath, FileStats>;
}

export type AdapterEventType = 'create' | 'modify' | 'delete' | 'rename';

export interface AdapterEvent {
  type: AdapterEventType;
  path: VaultPath;
  /** Present for 'rename' (old path). */
  oldPath?: VaultPath;
  /** Set when the backend knows; consumers fall back to stat heuristics. */
  kind?: 'file' | 'folder';
}

/**
 * Storage backend abstraction. Three implementations:
 *  - memory  : in-memory demo vault (scaffold: DONE) — also powers website demo
 *  - fsa     : browser File System Access API (W3a) — Chromium showDirectoryPicker
 *  - desktop : Tauri FS + Rust notify watcher (W3a interface / W7 wiring)
 *
 * Rules for implementers:
 *  - Paths are vault-relative POSIX style (see types header).
 *  - write/writeBinary/mkdir create missing parent folders.
 *  - rename() is also move(); it must work for folders.
 *  - watch() delivers BATCHED events (debounce bursty external churn, e.g.
 *    OneDrive sync) and must also echo events for app-initiated operations.
 *  - The `.obsidian` (config) subtree is listed by list()/listAll() only when
 *    `includeConfig` is true; normal vault listings exclude it.
 */
export interface VaultAdapter {
  readonly id: AdapterId;
  readonly vaultName: string;
  readonly capabilities: {
    /** True when watch() delivers real external-edit events. */
    watch: boolean;
    /** True when trashSystem() can move to the OS trash. */
    systemTrash: boolean;
    /** True when data survives an app reload. */
    persistent: boolean;
  };

  list(dir: VaultPath, includeConfig?: boolean): Promise<AdapterListing>;
  /** Recursive listing of the whole vault (config dir excluded unless asked). */
  listAll(includeConfig?: boolean): Promise<AdapterListing>;
  read(path: VaultPath): Promise<string>;
  readBinary(path: VaultPath): Promise<ArrayBuffer>;
  write(path: VaultPath, data: string): Promise<void>;
  writeBinary(path: VaultPath, data: ArrayBuffer): Promise<void>;
  mkdir(path: VaultPath): Promise<void>;
  exists(path: VaultPath): Promise<boolean>;
  stat(path: VaultPath): Promise<FileStats | null>;
  rename(from: VaultPath, to: VaultPath): Promise<void>;
  /** Permanent delete (file or folder, recursive). */
  remove(path: VaultPath): Promise<void>;
  /** Move to OS trash. Returns false when unsupported (caller falls back). */
  trashSystem(path: VaultPath): Promise<boolean>;
  /** Subscribe to change events. Returns unwatch. */
  watch(handler: (events: AdapterEvent[]) => void): () => void;
  /** URL usable in <img>/<video>/<a> for a binary vault file. */
  getResourceUrl(path: VaultPath): Promise<string>;
}

/* ============================================================================
 * Vault — the in-memory projection of the folder + CRUD orchestration
 * ========================================================================== */

export type VaultEvents = {
  create: (file: TAbstractFile) => void;
  modify: (file: TFile) => void;
  delete: (file: TAbstractFile) => void;
  rename: (file: TAbstractFile, oldPath: VaultPath) => void;
  /** Coarse signal for tree views; fired after any structural change. */
  'tree-changed': () => void;
};

export interface Vault extends TypedEmitter<VaultEvents> {
  readonly adapter: VaultAdapter;
  readonly name: string;
  /** Config folder name, default '.obsidian' (overridable per spec). */
  readonly configDir: string;

  /** Initial scan; must be called once before use. */
  load(): Promise<void>;
  /** Monotonic counter bumped on every tree change (for useSyncExternalStore). */
  treeVersion(): number;

  getRoot(): TFolder;
  getAbstractFileByPath(path: VaultPath): TAbstractFile | null;
  getFileByPath(path: VaultPath): TFile | null;
  getFolderByPath(path: VaultPath): TFolder | null;
  getFiles(): TFile[];
  getMarkdownFiles(): TFile[];

  read(file: TFile): Promise<string>;
  /** Content cache keyed by mtime; safe for display, cheap for search. */
  cachedRead(file: TFile): Promise<string>;
  readBinary(file: TFile): Promise<ArrayBuffer>;
  getResourceUrl(file: TFile): Promise<string>;

  create(path: VaultPath, content: string): Promise<TFile>;
  createFolder(path: VaultPath): Promise<TFolder>;
  modify(file: TFile, content: string): Promise<void>;
  /** Atomic read-modify-write; preferred over read()+modify() pairs. */
  process(file: TFile, fn: (data: string) => string): Promise<string>;
  /**
   * Rename/move. When app-initiated and settings.app.alwaysUpdateLinks is on,
   * W3a must rewrite links vault-wide (wikilinks AND markdown links + embeds).
   * External renames (watcher) must NOT rewrite links (spec §1.2).
   */
  rename(file: TAbstractFile, newPath: VaultPath): Promise<void>;
  /** Honors settings.app.trashOption: system | local (.trash/) | none. */
  delete(file: TAbstractFile): Promise<void>;
}

/* ============================================================================
 * Metadata cache (digest-core §6) — derived, disposable, FS-consistent
 * ========================================================================== */

export interface Loc {
  line: number; // 0-based
  col: number; // 0-based, UTF-16 code units
  offset: number; // absolute char offset
}

export interface Pos {
  start: Loc;
  end: Loc;
}

/** A [[wikilink]] or internal markdown link occurrence. */
export interface LinkCache {
  /** Link target as written, INCLUDING subpath: "Note", "Note#Head", "Note#^id". */
  link: string;
  /** The full original source text, e.g. "[[Note|Alias]]". */
  original: string;
  displayText?: string;
  position: Pos;
}

export type EmbedCache = LinkCache;

/** Quoted "[[wikilink]]" inside a frontmatter value — indexed as a real link. */
export interface FrontmatterLinkCache {
  key: string; // property name (dot-path for list items, e.g. "related.0")
  link: string;
  original: string;
  displayText?: string;
}

export interface TagCache {
  /** Tag WITH leading '#', display casing as written, e.g. "#Inbox/To-Read". */
  tag: string;
  position: Pos;
}

export interface HeadingCache {
  heading: string; // text without leading #s, trimmed
  level: number; // 1..6
  position: Pos;
}

export interface BlockCache {
  id: string; // without '^'
  position: Pos; // position of the block the id attaches to
}

export type SectionType =
  | 'yaml'
  | 'paragraph'
  | 'heading'
  | 'list'
  | 'code'
  | 'blockquote'
  | 'callout'
  | 'table'
  | 'math'
  | 'thematicBreak'
  | 'footnoteDefinition'
  | 'comment'
  | 'html';

export interface SectionCache {
  type: SectionType;
  position: Pos;
  /** Block id when the section carries one (^id). */
  id?: string;
}

export interface ListItemCache {
  position: Pos;
  /**
   * Index into listItems of the parent item, or -1 for top-level.
   * (Simplification of Obsidian's negative-line encoding; documented.)
   */
  parent: number;
  /** Task status char inside [ ] — ' ' incomplete, 'x' done, any other custom. */
  task?: string;
}

export interface CachedMetadata {
  links?: LinkCache[];
  embeds?: EmbedCache[];
  tags?: TagCache[];
  headings?: HeadingCache[];
  blocks?: Record<string, BlockCache>;
  sections?: SectionCache[];
  listItems?: ListItemCache[];
  /** Parsed YAML frontmatter (flat name -> scalar/list). Absent if none/malformed. */
  frontmatter?: Record<string, unknown>;
  frontmatterPosition?: Pos;
  frontmatterLinks?: FrontmatterLinkCache[];
}

export type MetadataEvents = {
  /** A file's cache entry was created/updated. */
  changed: (file: TFile, cache: CachedMetadata) => void;
  /** A file left the cache (deleted). */
  removed: (path: VaultPath) => void;
  /** Link resolution completed after a change wave (graph/backlinks refresh). */
  resolved: () => void;
};

export interface TagInfo {
  /** Display casing = first-seen (spec §5.3), WITH '#'. */
  tag: string;
  count: number;
}

export interface MetadataCache extends TypedEmitter<MetadataEvents> {
  /** Full initial index. Call after vault.load(). */
  initialize(): Promise<void>;

  getFileCache(file: TFile): CachedMetadata | null;
  getCache(path: VaultPath): CachedMetadata | null;

  /** source path -> { resolved dest path -> count } (links + embeds + frontmatter links) */
  readonly resolvedLinks: Record<string, Record<string, number>>;
  /** source path -> { unresolved linktext (normalized) -> count } */
  readonly unresolvedLinks: Record<string, Record<string, number>>;

  /**
   * Resolve a linkpath (subpath stripped) from a source file, Obsidian
   * semantics: exact path match (ci, .md optional) -> unique basename (ci)
   * -> alias -> null. Ambiguity resolves deterministically (lexicographically
   * smallest path).
   */
  getFirstLinkpathDest(linkpath: string, sourcePath: VaultPath): TFile | null;

  /** Incoming links: source path -> occurrences within that source. */
  getBacklinksForFile(file: TFile): Map<VaultPath, LinkCache[]>;

  /** All tags in the vault (inline + frontmatter union), case-folded counts. */
  getAllTags(): TagInfo[];
  /** Files carrying a tag; hierarchy-inclusive ('#inbox' matches '#inbox/x'). */
  getFilesWithTag(tag: string): VaultPath[];

  /** Frontmatter aliases for a file ([] when none). */
  getAliases(file: TFile): string[];

  /**
   * Generate link text for `file` from `sourcePath` per
   * settings.app.newLinkFormat ('shortest' | 'relative' | 'absolute').
   */
  fileToLinktext(file: TFile, sourcePath: VaultPath, omitMdExtension?: boolean): string;

  /**
   * Unlinked mentions (spec §3.8): files where this file's name or one of its
   * aliases appears as raw text but is NOT already an internal link. The file
   * itself and Excluded files (settings.app.userIgnoreFilters) are omitted.
   * Returns source path -> occurrence positions. Consumed by the Backlinks /
   * Outgoing panes (W5c).
   */
  getUnlinkedMentions(file: TFile): Promise<Map<VaultPath, Pos[]>>;

  /**
   * Optional initial-scan progress callback (indexed, total) surfaced during
   * initialize() for the workspace status bar (W3c). Set by the integrator at
   * boot; harmless to leave unset.
   */
  onProgress?: (indexed: number, total: number) => void;
}

/* ============================================================================
 * Workspace model — mirrors .obsidian/workspace.json (digest-ui §1.3/1.4)
 * ========================================================================== */

export interface ViewStateOf {
  /** View type id: 'markdown' | 'graph' | 'localgraph' | 'canvas' | 'search'
   *  | 'backlink' | 'outgoing-link' | 'outline' | 'file-explorer' | 'tag'
   *  | 'bookmarks' | 'empty' | plugin types. */
  type: string;
  /** View-specific state, e.g. markdown: { file, mode: 'source'|'preview', source: boolean } */
  state: Record<string, unknown>;
}

export interface LeafNode {
  id: string;
  type: 'leaf';
  state: ViewStateOf;
  pinned?: boolean;
}

export interface TabsNode {
  id: string;
  type: 'tabs';
  children: LeafNode[];
  currentTab: number;
}

export interface SplitNode {
  id: string;
  type: 'split';
  direction: 'horizontal' | 'vertical';
  children: WorkspaceNode[];
  /** Relative sizes (percent), parallel to children. Optional. */
  sizes?: number[];
}

export type WorkspaceNode = SplitNode | TabsNode | LeafNode;

export interface SidebarNode extends SplitNode {
  width: number;
  collapsed: boolean;
}

export interface WorkspaceLayout {
  main: SplitNode;
  left: SidebarNode;
  right: SidebarNode;
  /** Active leaf id. */
  active: string | null;
  lastOpenFiles: VaultPath[];
}

export interface EphemeralState {
  /** Scroll target line. */
  line?: number;
  /** Highlight range (e.g. search match). */
  match?: Pos;
}

export interface OpenFileOptions {
  newTab?: boolean;
  split?: 'right' | 'down';
  active?: boolean;
  mode?: 'source' | 'preview';
  eState?: EphemeralState;
}

export type WorkspaceEvents = {
  'file-open': (path: VaultPath | null) => void;
  'active-leaf-change': (leafId: string | null) => void;
  'layout-change': () => void;
};

/* ----------------------------------------------------------------------------
 * Context-menu contribution contract (W6, ADDITIVE) — lets a feature append
 * items to workspace-owned context menus without importing W3c's menu
 * internals. The workspace hands the contributor a builder when a menu opens.
 * -------------------------------------------------------------------------- */
export interface WorkspaceMenuItemBuilder {
  setTitle(title: string): WorkspaceMenuItemBuilder;
  /** Lucide icon id, or null for no icon. */
  setIcon(icon: string | null): WorkspaceMenuItemBuilder;
  /** Grouping hint (reserved; not visually sectioned in v1). */
  setSection(section: string): WorkspaceMenuItemBuilder;
  onClick(handler: () => void): WorkspaceMenuItemBuilder;
  setDisabled(disabled: boolean): WorkspaceMenuItemBuilder;
}
export interface WorkspaceMenuBuilder {
  addItem(build: (item: WorkspaceMenuItemBuilder) => void): WorkspaceMenuBuilder;
  addSeparator(): WorkspaceMenuBuilder;
}
/** `source` names the surface that opened the menu (e.g. 'file-explorer'). */
export type FileMenuCallback = (
  menu: WorkspaceMenuBuilder,
  file: TAbstractFile,
  source: string,
) => void;

/** Public workspace surface implemented by W3c; features call ONLY this. */
export interface WorkspaceAPI extends TypedEmitter<WorkspaceEvents> {
  getLayout(): WorkspaceLayout;
  /** Restore from .obsidian/workspace.json or build the default layout. */
  restoreLayout(): Promise<void>;

  openFile(path: VaultPath, opts?: OpenFileOptions): void;
  /**
   * Resolve linktext (may include #subpath) from sourcePath and open it.
   * Unresolved target => CREATE the note (ghost-link click-to-create, spec §3.6)
   * then open it.
   */
  openLinkText(linktext: string, sourcePath: VaultPath, opts?: OpenFileOptions): Promise<void>;
  /** Open (or reveal) a non-file view in the main area. */
  openView(type: string, state?: Record<string, unknown>): void;

  getActiveFile(): VaultPath | null;
  getActiveLeaf(): LeafNode | null;
  getLeavesOfType(type: string): LeafNode[];
  setLeafState(leafId: string, statePatch: Record<string, unknown>): void;
  setActiveLeaf(leafId: string): void;
  closeLeaf(leafId: string): void;

  revealSidebarView(type: string): void;
  toggleSidebar(side: 'left' | 'right'): void;

  /** Mount a modal over the workspace; returns close(). */
  openModal(render: (close: () => void) => ReactNode): () => void;

  /**
   * Register a context-menu contributor for file/folder menus (the file
   * explorer). The callback receives a builder to append items each time such a
   * menu opens; returns an unregister fn. (W6, ADDITIVE — see MODULES §W6.)
   */
  onFileMenu(cb: FileMenuCallback): () => void;
}

/* ============================================================================
 * View & command registries (core-owned singletons; modules self-register)
 * ========================================================================== */

export interface ViewProps {
  leafId: string;
  state: Record<string, unknown>;
  setState(patch: Record<string, unknown>): void;
  /** True when this leaf is the workspace's active leaf. */
  active: boolean;
}

export interface ViewDefinition {
  type: string;
  /** Lucide icon name (compat: Obsidian uses Lucide ids). */
  icon: string;
  displayName: string;
  /** Tab title for a given state (defaults to displayName). */
  getTitle?: (state: Record<string, unknown>) => string;
  component: ComponentType<ViewProps>;
}

export interface ViewRegistry {
  register(def: ViewDefinition): void;
  get(type: string): ViewDefinition | null;
  all(): ViewDefinition[];
}

export type Modifier = 'Mod' | 'Ctrl' | 'Meta' | 'Alt' | 'Shift';

/** Persisted shape matches .obsidian/hotkeys.json entries. */
export interface Hotkey {
  modifiers: Modifier[];
  key: string;
}

export interface Command {
  /** Namespaced id, e.g. "editor:toggle-bold", "workspace:split-right". */
  id: string;
  name: string;
  icon?: string;
  /** DEFAULT hotkeys; user overrides live in hotkeys.json (W5f). */
  hotkeys?: Hotkey[];
  callback?: () => void | Promise<void>;
  /** checking=true => return availability; checking=false => run, return true. */
  checkCallback?: (checking: boolean) => boolean | void;
}

export interface CommandRegistry {
  register(command: Command): void;
  unregister(id: string): void;
  get(id: string): Command | null;
  all(): Command[];
  /** Returns false when the command is missing or unavailable. */
  execute(id: string): Promise<boolean>;
}

/* ============================================================================
 * Settings & config persistence (.obsidian/*.json)
 * ========================================================================== */

/**
 * Read/write JSON documents in <vault>/<configDir>/. Write style: 2-space
 * pretty JSON. mergeSave preserves unknown keys already in the file
 * (compat rule: read-tolerant, write-conservative).
 */
export interface ConfigStore {
  load<T>(name: string): Promise<T | null>;
  save(name: string, data: unknown): Promise<void>;
  mergeSave(name: string, patch: Record<string, unknown>): Promise<void>;
}

/** Maps to app.json (observed keys; only non-defaults are written). */
export interface AppSettings {
  readableLineLength: boolean;
  strictLineBreaks: boolean;
  showLineNumber: boolean;
  showIndentGuide: boolean;
  spellcheck: boolean;
  useTab: boolean;
  tabSize: number;
  foldHeading: boolean;
  foldIndent: boolean;
  defaultViewMode: 'source' | 'preview';
  /** true = Live Preview is the default editing mode. */
  livePreview: boolean;
  autoPairBrackets: boolean;
  autoPairMarkdown: boolean;
  smartIndentList: boolean;
  vimMode: boolean;
  alwaysFocusNewTabs: boolean;
  propertiesInDocument: 'visible' | 'hidden' | 'source';
  /** false = generate [[wikilinks]] (default); true = markdown links. */
  useMarkdownLinks: boolean;
  newLinkFormat: 'shortest' | 'relative' | 'absolute';
  alwaysUpdateLinks: boolean;
  /** '/' = vault root; 'folder' = fixed folder; './' = same folder; './name' = subfolder. */
  attachmentFolderPath: string;
  trashOption: 'system' | 'local' | 'none';
  userIgnoreFilters: string[];
}

/** Maps to appearance.json (observed keys, UNVERIFIED names tolerated on read). */
export interface AppearanceSettings {
  /** Internal value; serialized to observed key `theme`: 'obsidian'(dark) | 'moonstone'(light) | 'system'. */
  baseColorScheme: 'system' | 'light' | 'dark';
  /** '' = Fable default accent. Hex like "#897af4". */
  accentColor: string;
  /** Installed theme name or '' for default. */
  cssTheme: string;
  enabledCssSnippets: string[];
  baseFontSize: number;
  interfaceFontFamily: string;
  textFontFamily: string;
  monospaceFontFamily: string;
  showInlineTitle: boolean;
  showViewHeader: boolean;
}

export type SettingsEvents = {
  /** Fired with the slice name that changed ('app' | 'appearance' | 'core-plugins'). */
  change: (slice: string) => void;
};

export interface SettingsStore extends TypedEmitter<SettingsEvents> {
  readonly app: AppSettings;
  readonly appearance: AppearanceSettings;
  /** Core plugin enable-map (id -> bool). Reads BOTH core-plugins.json shapes. */
  readonly corePlugins: Record<string, boolean>;

  load(): Promise<void>;
  updateApp(patch: Partial<AppSettings>): Promise<void>;
  updateAppearance(patch: Partial<AppearanceSettings>): Promise<void>;
  setCorePlugin(id: string, enabled: boolean): Promise<void>;
  isCorePluginEnabled(id: string): boolean;
}

/* ============================================================================
 * Editor services (implemented by W3b, consumed by panes/canvas/search)
 * ========================================================================== */

/** Render OFM markdown into an element (Reading-view pipeline). */
export interface MarkdownRenderer {
  render(markdown: string, el: HTMLElement, sourcePath: VaultPath): Promise<void>;
}

/** Minimal handle on the active editor for commands/panes. */
export interface EditorContext {
  filePath: VaultPath | null;
  getValue(): string;
  getSelectionText(): string;
  replaceSelection(text: string): void;
  /** Insert at cursor (convenience over replaceSelection). */
  insertAtCursor(text: string): void;
}

/* ============================================================================
 * App composition root
 * ========================================================================== */

export interface App {
  vault: Vault;
  metadataCache: MetadataCache;
  config: ConfigStore;
  settings: SettingsStore;
  commands: CommandRegistry;
  views: ViewRegistry;
  /** Assigned during boot by W3c (before first render). */
  workspace: WorkspaceAPI;
  /** Assigned during boot by W3b (before first render). */
  renderer: MarkdownRenderer;
  /** Provided by W3b; null when no editor focused. */
  getActiveEditor(): EditorContext | null;

  /**
   * Register a teardown callback run once on dispose(). Used to stop this App's
   * global side effects (adapter watchers, store subscriptions, listeners)
   * before a vault switch rebuilds the App. (W6, ADDITIVE.)
   */
  onUnload(cb: () => void): void;
  /**
   * Tear down this App instance's global side effects. The integrator calls it
   * on the outgoing App before switching vaults. (W6, ADDITIVE.)
   */
  dispose(): void;
}
