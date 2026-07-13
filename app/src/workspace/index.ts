/**
 * Workspace service + module registration — OWNER: W3c workspace-shell.
 * Implements the core/types.ts WorkspaceAPI and exposes the richer surface
 * (splits, per-tab history, pinning, reopen, tab navigation) that W3c's own
 * chrome components use by casting `app.workspace` to WorkspaceService.
 *
 * Features must keep using ONLY the frozen WorkspaceAPI methods.
 */
import type {
  App,
  EphemeralState,
  FileMenuCallback,
  LeafNode,
  OpenFileOptions,
  TAbstractFile,
  TFile,
  VaultPath,
  ViewStateOf,
  WorkspaceAPI,
  WorkspaceEvents,
  WorkspaceLayout,
  WorkspaceMenuBuilder,
  WorkspaceMenuItemBuilder,
} from '@/core/types';
import type { ReactNode } from 'react';
import { Emitter } from '@/core/events';
import { normalizePath } from '@/core/paths';
import { splitLinktext } from '@/core/metadata/link-resolution';
import { parseWorkspaceLayout } from './persist';
import {
  cloneViewState,
  createDefaultLayout,
  createLeaf,
  findLeaf,
  findRegionOfLeaf,
  findTabsContaining,
  firstLeafId,
  firstTabsNode,
  insertLeafInTabs,
  iterateNodes,
  iterateRegions,
  leavesOfType,
  locateLeaf,
  locateTabs,
  moveLeaf,
  normalizeLayout,
  removeLeaf,
  setLeafPinned,
  splitTabGroup,
  tabsNode,
  useWorkspaceStore,
} from './workspace-store';
import type { SplitSide } from './tree-ops';
import {
  canGoBack as histCanBack,
  canGoForward as histCanForward,
  currentEntry,
  goBack as histBack,
  goForward as histForward,
  initialHistory,
  pushEntry,
} from './history';
import type { LeafHistory } from './history';
import type { MenuItem } from './workspace-store';
import { emptyViewDefinition, unsupportedViewDefinition } from './components/empty-view';
import { fileExplorerViewDefinition } from './components/file-explorer';
import { registerWorkspaceCommands } from './commands';
import { requestRevealFile } from './explorer-store';

/**
 * Run each registered context-menu contributor against a builder and collect
 * the resulting MenuItems (W6 onFileMenu contract). Keeps features off W3c's
 * menu internals: they only touch the WorkspaceMenuBuilder handed to them.
 */
function collectMenuItems(run: (menu: WorkspaceMenuBuilder) => void): MenuItem[] {
  const items: MenuItem[] = [];
  const menu: WorkspaceMenuBuilder = {
    addItem(build) {
      const mi: MenuItem = {};
      const item: WorkspaceMenuItemBuilder = {
        setTitle(title) {
          mi.label = title;
          return item;
        },
        setIcon(icon) {
          if (icon) mi.icon = icon;
          return item;
        },
        setSection() {
          return item; // grouping hint reserved; not visually sectioned in v1
        },
        onClick(handler) {
          mi.onClick = handler;
          return item;
        },
        setDisabled(disabled) {
          mi.disabled = disabled;
          return item;
        },
      };
      build(item);
      items.push(mi);
      return menu;
    },
    addSeparator() {
      items.push({ separator: true });
      return menu;
    },
  };
  run(menu);
  return items;
}

export function viewTypeForExtension(extension: string): string {
  if (extension === 'md') return 'markdown';
  if (extension === 'canvas') return 'canvas';
  if (extension === 'base') return 'bases';
  return 'file-unsupported';
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function leafFromView(view: ViewStateOf): LeafNode {
  return createLeaf(view.type, { ...view.state });
}

function sameFile(a: ViewStateOf | null, b: ViewStateOf): boolean {
  return !!a && a.type === b.type && a.state['file'] === b.state['file'];
}

export class WorkspaceService extends Emitter<WorkspaceEvents> implements WorkspaceAPI {
  private saveTimer: number | undefined;
  /** Store subscription; released in dispose() so a switched-away service stops. */
  private unsubStore: (() => void) | null = null;
  /** Vault rename subscription; retargets open leaves so a pane follows its file. */
  private unsubRename: (() => void) | null = null;
  private fileMenuCbs = new Set<FileMenuCallback>();

  constructor(private app: App) {
    super();
    this.unsubStore = useWorkspaceStore.subscribe((state, prev) => {
      if (state.layout !== prev.layout) {
        this.emit('layout-change');
        if (typeof window !== 'undefined') {
          window.clearTimeout(this.saveTimer);
          this.saveTimer = window.setTimeout(() => void this.persist(), 500);
        }
      }
    });
    // A pane tracks a FILE, not a path string: when an open note is renamed
    // (or moved), repoint every leaf showing it to the new path so the tab
    // title, edits, and history follow the file instead of orphaning on a dead
    // path (QF-4). Folder renames arrive as one event per moved descendant.
    this.unsubRename = app.vault.on('rename', (file, oldPath) => {
      this.retargetLeavesOnRename(oldPath, file.path);
    });
  }

  /** Repoint every open leaf (and its history) from `oldPath` to `newPath`. */
  private retargetLeavesOnRename(oldPath: VaultPath, newPath: VaultPath): void {
    if (oldPath === newPath) return;
    let changed = false;
    this.store.mutateLayout((draft) => {
      for (const { root } of iterateRegions(draft)) {
        for (const node of iterateNodes(root)) {
          if (node.type === 'leaf' && node.state.state['file'] === oldPath) {
            node.state.state = { ...node.state.state, file: newPath };
            changed = true;
          }
        }
      }
    });
    if (!changed) return;
    this.store.patchHistories((histories) => {
      for (const hist of Object.values(histories)) {
        for (const entry of hist.entries) {
          if (entry.state.state['file'] === oldPath) {
            entry.state = { ...entry.state, state: { ...entry.state.state, file: newPath } };
          }
        }
      }
    });
    this.emit('file-open', this.getActiveFile());
  }

  /**
   * Release this service's global subscriptions (the module-level workspace
   * store persists across vault switches, so its per-service subscription must
   * be dropped or a switched-away service keeps writing workspace.json to the
   * dead adapter). Idempotent. (W6: fixes the switch-time leak.)
   */
  dispose(): void {
    this.unsubStore?.();
    this.unsubStore = null;
    this.unsubRename?.();
    this.unsubRename = null;
    if (typeof window !== 'undefined') window.clearTimeout(this.saveTimer);
    this.fileMenuCbs.clear();
  }

  private get store() {
    return useWorkspaceStore.getState();
  }

  private persist(): Promise<void> {
    const { layout } = this.store;
    // mergeSave preserves unknown top-level keys from a foreign workspace.json.
    return this.app.config.mergeSave('workspace', layout as unknown as Record<string, unknown>);
  }

  getLayout(): WorkspaceLayout {
    return this.store.layout;
  }

  async restoreLayout(): Promise<void> {
    const raw = await this.app.config.load<unknown>('workspace');
    const layout = parseWorkspaceLayout(raw) ?? createDefaultLayout();
    // Ensure a valid active leaf.
    if (!layout.active || !findLeaf(layout, layout.active)) {
      layout.active = firstLeafId(layout.main);
    }
    // Seed a baseline history for every restored leaf.
    const histories: Record<string, LeafHistory> = {};
    for (const { root } of iterateRegions(layout)) {
      for (const node of iterateNodes(root)) {
        if (node.type === 'leaf') histories[node.id] = initialHistory(node.state);
      }
    }
    this.store.setLayout(layout);
    this.store.patchHistories((h) => {
      for (const [id, hist] of Object.entries(histories)) h[id] = hist;
    });
    this.emitActive(layout.active);
  }

  /* -- opening ---------------------------------------------------------------- */

  openFile(path: VaultPath, opts?: OpenFileOptions): void {
    const file = this.app.vault.getFileByPath(path);
    if (!file) {
      console.warn('[fable] openFile: not found', path);
      return;
    }
    this.openViewState(this.fileViewState(file, opts), opts, file.path);
  }

  private fileViewState(file: TFile, opts?: OpenFileOptions): ViewStateOf {
    const type = viewTypeForExtension(file.extension);
    if (type === 'markdown') {
      return {
        type,
        state: {
          file: file.path,
          mode: opts?.mode ?? this.app.settings.app.defaultViewMode,
          source: !this.app.settings.app.livePreview,
        },
      };
    }
    return { type, state: { file: file.path } };
  }

  /**
   * The one open path. Replaces the active tab (default), opens a new tab, or
   * splits — honouring pinned tabs, "Always focus new tabs", eState and history.
   */
  private openViewState(view: ViewStateOf, opts?: OpenFileOptions, filePath?: VaultPath): void {
    const isNew = !!opts?.newTab || !!opts?.split;
    const focus = opts?.active ?? (isNew ? this.app.settings.app.alwaysFocusNewTabs : true);
    const eState = opts?.eState;

    let activeId: string | null = null;
    let createdId: string | null = null;
    let navigatedId: string | null = null;
    let prevView: ViewStateOf | null = null;

    this.store.mutateLayout((draft) => {
      const tabs = this.resolveOpenTarget(draft);
      if (opts?.split) {
        const leaf = leafFromView(view);
        if (eState) leaf.state.state['eState'] = eState;
        splitTabGroup(draft.main, tabs.id, opts.split === 'down' ? 'down' : 'right', leaf);
        createdId = leaf.id;
        activeId = leaf.id;
      } else {
        const current = tabs.children[tabs.currentTab] ?? null;
        const replaceable = current !== null && !opts?.newTab && current.pinned !== true;
        if (replaceable && current) {
          prevView = cloneViewState(current.state);
          current.state = { type: view.type, state: { ...view.state } };
          if (eState) current.state.state['eState'] = eState;
          navigatedId = current.id;
          activeId = current.id;
        } else {
          const leaf = leafFromView(view);
          if (eState) leaf.state.state['eState'] = eState;
          insertLeafInTabs(tabs, leaf);
          createdId = leaf.id;
          activeId = leaf.id;
        }
      }
      if (focus || draft.active == null) draft.active = activeId;
      if (filePath) {
        draft.lastOpenFiles = [filePath, ...draft.lastOpenFiles.filter((p) => p !== filePath)].slice(
          0,
          20,
        );
      }
    });

    this.recordOpenHistory(createdId, navigatedId, prevView, view, eState);
    this.emitActive(this.store.layout.active);
  }

  private resolveOpenTarget(draft: WorkspaceLayout) {
    const activeRegion = draft.active ? findRegionOfLeaf(draft, draft.active) : null;
    let tabs =
      activeRegion === 'main' && draft.active ? findTabsContaining(draft.main, draft.active) : null;
    tabs ??= firstTabsNode(draft.main);
    if (!tabs) {
      tabs = tabsNode([]);
      draft.main.children.push(tabs);
    }
    return tabs;
  }

  private recordOpenHistory(
    createdId: string | null,
    navigatedId: string | null,
    prevView: ViewStateOf | null,
    view: ViewStateOf,
    eState?: EphemeralState,
  ): void {
    this.store.patchHistories((h) => {
      if (createdId) {
        h[createdId] = initialHistory(view, eState);
      } else if (navigatedId) {
        // A fresh/empty leaf starts its history at the opened view (no "back to
        // New tab" entry); otherwise push, unless we merely re-opened the same file.
        if (!prevView || prevView.type === 'empty') {
          h[navigatedId] = initialHistory(view, eState);
        } else if (!sameFile(prevView, view)) {
          const base = h[navigatedId] ?? initialHistory(prevView);
          h[navigatedId] = pushEntry(base, view, eState);
        }
      }
    });
  }

  async openLinkText(
    linktext: string,
    sourcePath: VaultPath,
    opts?: OpenFileOptions,
  ): Promise<void> {
    const { path, subpath } = splitLinktext(linktext);
    let dest = path
      ? this.app.metadataCache.getFirstLinkpathDest(path, sourcePath)
      : this.app.vault.getFileByPath(sourcePath);
    if (!dest) {
      if (!path) return;
      // ghost link -> create the note (spec §3.6), default location: vault root
      const newPath = normalizePath(path.toLowerCase().endsWith('.md') ? path : `${path}.md`);
      dest = await this.app.vault.create(newPath, '');
    }
    let eState = opts?.eState;
    if (subpath) {
      const line = this.resolveSubpathLine(dest, subpath);
      if (line != null) eState = { ...eState, line };
    }
    this.openFile(dest.path, { ...opts, eState });
  }

  private resolveSubpathLine(file: TFile, subpath: string): number | null {
    const cache = this.app.metadataCache.getFileCache(file);
    if (!cache) return null;
    if (subpath.startsWith('#^')) {
      const block = cache.blocks?.[subpath.slice(2)];
      return block ? block.position.start.line : null;
    }
    const segs = subpath.split('#').filter((s) => s.trim() !== '');
    const target = segs[segs.length - 1]?.toLowerCase();
    if (!target) return null;
    const heading = cache.headings?.find((h) => h.heading.toLowerCase() === target);
    return heading ? heading.position.start.line : null;
  }

  openView(type: string, state: Record<string, unknown> = {}): void {
    const existing = leavesOfType(this.getLayout(), type).find(
      (l) => findRegionOfLeaf(this.getLayout(), l.id) === 'main',
    );
    if (existing) {
      this.setActiveLeaf(existing.id);
      return;
    }
    this.openViewState({ type, state }, { newTab: true, active: true });
  }

  /* -- leaf queries ----------------------------------------------------------- */

  getActiveFile(): VaultPath | null {
    const leaf = this.getActiveLeaf();
    const file = leaf?.state.state['file'];
    return typeof file === 'string' ? file : null;
  }

  getActiveLeaf(): LeafNode | null {
    const layout = this.getLayout();
    return layout.active ? findLeaf(layout, layout.active) : null;
  }

  getLeavesOfType(type: string): LeafNode[] {
    return leavesOfType(this.getLayout(), type);
  }

  setLeafState(leafId: string, statePatch: Record<string, unknown>): void {
    this.store.mutateLayout((draft) => {
      const leaf = findLeaf(draft, leafId);
      if (leaf) leaf.state.state = { ...leaf.state.state, ...statePatch };
    });
  }

  setActiveLeaf(leafId: string): void {
    this.store.mutateLayout((draft) => {
      const leaf = findLeaf(draft, leafId);
      if (!leaf) return;
      draft.active = leafId;
      const loc = locateLeaf(draft, leafId);
      if (loc) loc.tabs.currentTab = loc.index;
    });
    this.emitActive(leafId);
  }

  closeLeaf(leafId: string): void {
    const loc = locateLeaf(this.getLayout(), leafId);
    if (loc && loc.leaf.state.type !== 'empty') {
      this.store.pushClosedTab({
        region: loc.region,
        state: cloneViewState(loc.leaf.state),
        pinned: loc.leaf.pinned,
      });
    }
    let nextActive: string | null = null;
    this.store.mutateLayout((draft) => {
      nextActive = removeLeaf(draft, leafId);
      if (draft.active === leafId || !draft.active || !findLeaf(draft, draft.active)) {
        draft.active = nextActive;
      }
    });
    this.store.patchHistories((h) => {
      delete h[leafId];
    });
    this.emitActive(this.getLayout().active);
  }

  /* -- splits, tabs, pinning (W3c chrome surface) ----------------------------- */

  splitActiveLeaf(side: 'right' | 'down' = 'right'): void {
    const active = this.getActiveLeaf();
    const view: ViewStateOf = active ? cloneViewState(active.state) : { type: 'empty', state: {} };
    this.openViewState(view, { split: side, active: true });
  }

  /** Drag-drop: move a leaf into a NEW split beside a target group (main only). */
  splitMoveLeaf(leafId: string, targetTabsId: string, side: SplitSide): void {
    this.store.mutateLayout((draft) => {
      const loc = locateLeaf(draft, leafId);
      const target = locateTabs(draft, targetTabsId);
      if (!loc || !target || target.region !== 'main') return;
      if (loc.tabs.id === targetTabsId && loc.tabs.children.length <= 1) return; // no-op
      const [leaf] = loc.tabs.children.splice(loc.index, 1);
      if (!leaf) return;
      loc.tabs.currentTab = clamp(loc.tabs.currentTab, 0, Math.max(0, loc.tabs.children.length - 1));
      splitTabGroup(draft.main, targetTabsId, side, leaf);
      normalizeLayout(draft);
      draft.active = leaf.id;
    });
    this.emitActive(this.getLayout().active);
  }

  /** Drag-drop: move a leaf into an existing group at a given index. */
  moveLeafTo(leafId: string, targetTabsId: string, index: number): void {
    this.store.mutateLayout((draft) => {
      moveLeaf(draft, leafId, targetTabsId, index);
      draft.active = leafId;
    });
    this.emitActive(leafId);
  }

  newTab(): void {
    this.openViewState({ type: 'empty', state: {} }, { newTab: true, active: true });
  }

  reopenClosedTab(): void {
    const tab = this.store.popClosedTab();
    if (!tab) return;
    if (tab.region === 'main') {
      this.openViewState(tab.state, { newTab: true, active: true });
      if (tab.pinned && this.getLayout().active) this.setPinned(this.getLayout().active!, true);
    } else {
      this.revealSidebarView(tab.state.type);
    }
  }

  setPinned(leafId: string, pinned: boolean): void {
    this.store.mutateLayout((draft) => setLeafPinned(draft, leafId, pinned));
  }

  togglePinned(leafId: string): void {
    const leaf = findLeaf(this.getLayout(), leafId);
    this.setPinned(leafId, !leaf?.pinned);
  }

  closeOthers(leafId: string): void {
    const loc = locateLeaf(this.getLayout(), leafId);
    if (!loc) return;
    const others = loc.tabs.children.filter((l) => l.id !== leafId && l.pinned !== true);
    for (const l of others) this.closeLeaf(l.id);
    this.setActiveLeaf(leafId);
  }

  closeTabsToRight(leafId: string): void {
    const loc = locateLeaf(this.getLayout(), leafId);
    if (!loc) return;
    const toClose = loc.tabs.children.slice(loc.index + 1).filter((l) => l.pinned !== true);
    for (const l of toClose) this.closeLeaf(l.id);
  }

  private cycleTab(delta: number): void {
    const layout = this.getLayout();
    const loc = layout.active ? locateLeaf(layout, layout.active) : null;
    const tabs = loc?.tabs ?? firstTabsNode(layout.main);
    if (!tabs || tabs.children.length === 0) return;
    const cur = loc ? loc.index : tabs.currentTab;
    const next = (cur + delta + tabs.children.length) % tabs.children.length;
    this.setActiveLeaf(tabs.children[next]!.id);
  }

  nextTab(): void {
    this.cycleTab(1);
  }
  previousTab(): void {
    this.cycleTab(-1);
  }

  goToTab(index: number): void {
    const layout = this.getLayout();
    const loc = layout.active ? locateLeaf(layout, layout.active) : null;
    const tabs = loc && loc.region === 'main' ? loc.tabs : firstTabsNode(layout.main);
    if (!tabs || tabs.children.length === 0) return;
    this.setActiveLeaf(tabs.children[clamp(index, 0, tabs.children.length - 1)]!.id);
  }

  goToLastTab(): void {
    const layout = this.getLayout();
    const loc = layout.active ? locateLeaf(layout, layout.active) : null;
    const tabs = loc && loc.region === 'main' ? loc.tabs : firstTabsNode(layout.main);
    if (tabs && tabs.children.length > 0) this.setActiveLeaf(tabs.children[tabs.children.length - 1]!.id);
  }

  /* -- navigation history ----------------------------------------------------- */

  getHistory(leafId: string): LeafHistory | undefined {
    return this.store.histories[leafId];
  }
  canGoBack(leafId?: string): boolean {
    const id = leafId ?? this.getLayout().active ?? undefined;
    return !!id && histCanBack(this.store.histories[id]);
  }
  canGoForward(leafId?: string): boolean {
    const id = leafId ?? this.getLayout().active ?? undefined;
    return !!id && histCanForward(this.store.histories[id]);
  }

  goBack(leafId?: string): void {
    const id = leafId ?? this.getLayout().active;
    if (!id) return;
    const h = this.store.histories[id];
    if (!histCanBack(h)) return;
    this.applyHistory(id, histBack(h!));
  }

  goForward(leafId?: string): void {
    const id = leafId ?? this.getLayout().active;
    if (!id) return;
    const h = this.store.histories[id];
    if (!histCanForward(h)) return;
    this.applyHistory(id, histForward(h!));
  }

  private applyHistory(leafId: string, next: LeafHistory): void {
    const entry = currentEntry(next);
    this.store.patchHistories((h) => {
      h[leafId] = next;
    });
    this.store.mutateLayout((draft) => {
      const leaf = findLeaf(draft, leafId);
      if (!leaf) return;
      leaf.state = cloneViewState(entry.state);
      if (entry.eState) leaf.state.state['eState'] = entry.eState;
      draft.active = leafId;
    });
    this.emitActive(leafId);
  }

  /* -- sidebars, reveal, modals ----------------------------------------------- */

  revealSidebarView(type: string): void {
    this.store.mutateLayout((draft) => {
      for (const side of [draft.left, draft.right]) {
        const tabs = firstTabsNode(side);
        const idx = tabs?.children.findIndex((l) => l.state.type === type) ?? -1;
        if (tabs && idx !== -1) {
          side.collapsed = false;
          tabs.currentTab = idx;
          return;
        }
      }
    });
  }

  toggleSidebar(side: 'left' | 'right'): void {
    this.store.mutateLayout((draft) => {
      const node = side === 'left' ? draft.left : draft.right;
      node.collapsed = !node.collapsed;
    });
  }

  setSidebarWidth(side: 'left' | 'right', width: number): void {
    this.store.mutateLayout((draft) => {
      const node = side === 'left' ? draft.left : draft.right;
      node.width = clamp(Math.round(width), 150, 600);
      if (node.collapsed) node.collapsed = false;
    });
  }

  /** Reveal the active file in the File explorer (expand + scroll to it). */
  revealActiveFile(): void {
    const path = this.getActiveFile();
    if (!path) return;
    this.revealSidebarView('file-explorer');
    requestRevealFile(path);
  }

  openModal(render: (close: () => void) => ReactNode): () => void {
    const id = Math.random().toString(36).slice(2, 10);
    const close = (): void => this.store.removeModal(id);
    this.store.pushModal({ id, render: () => render(close) });
    return close;
  }

  /* -- context-menu contributions (W6 onFileMenu contract) -------------------- */

  onFileMenu(cb: FileMenuCallback): () => void {
    this.fileMenuCbs.add(cb);
    return () => {
      this.fileMenuCbs.delete(cb);
    };
  }

  /**
   * Collect feature-contributed items for a file/folder context menu. The W3c
   * chrome (file explorer) calls this and appends the result to its own items.
   * Not part of the public WorkspaceAPI — features contribute via onFileMenu.
   */
  buildFileMenuItems(file: TAbstractFile, source: string): MenuItem[] {
    if (this.fileMenuCbs.size === 0) return [];
    return collectMenuItems((menu) => {
      for (const cb of this.fileMenuCbs) {
        try {
          cb(menu, file, source);
        } catch (err) {
          console.error('[fable] onFileMenu contributor failed', err);
        }
      }
    });
  }

  /* -- internals -------------------------------------------------------------- */

  private emitActive(active: string | null): void {
    this.emit('active-leaf-change', active);
    this.emit('file-open', this.getActiveFile());
  }
}

/* ---------------------------------------------------------------------------
 * Module registration (views + workspace commands)
 * ------------------------------------------------------------------------- */

export function createWorkspaceService(app: App): WorkspaceService {
  return new WorkspaceService(app);
}

export function registerWorkspaceModule(app: App): void {
  app.views.register(emptyViewDefinition);
  app.views.register(unsupportedViewDefinition);
  app.views.register(fileExplorerViewDefinition);
  registerWorkspaceCommands(app);
}
