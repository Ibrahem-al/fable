/**
 * Workspace layout store — OWNER: W3c workspace-shell.
 *
 * Zustand store holding the leaf/tabs/split tree (the workspace.json shape)
 * plus per-leaf navigation histories, the modal stack, the context-menu layer,
 * the closed-tab stack (reopen), and the ribbon-action registry. All layout
 * mutation goes through `mutateLayout` (deep-clone → mutate → set) so React
 * re-renders and the persist debounce fire consistently.
 *
 * Pure tree helpers live in ./tree-ops and are re-exported here for callers.
 */
import { create } from 'zustand';
import type { ReactNode } from 'react';
import type { ViewStateOf, WorkspaceLayout } from '@/core/types';
import { createDefaultLayout } from './tree-ops';
import type { Region } from './tree-ops';
import type { LeafHistory } from './history';

export * from './tree-ops';

/* -- modal + menu + ribbon models ------------------------------------------- */

export interface ModalEntry {
  id: string;
  render: (close: () => void) => ReactNode;
}

export interface MenuItem {
  /** Omitted for separators. */
  label?: string;
  icon?: string;
  /** Pre-rendered glyph (takes precedence over `icon`; for Lucide ids not in the shared map). */
  iconNode?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  separator?: boolean;
  onClick?: () => void;
}

export interface MenuState {
  x: number;
  y: number;
  items: MenuItem[];
}

export interface ClosedTab {
  region: Region;
  state: ViewStateOf;
  pinned?: boolean;
}

export interface RibbonAction {
  id: string;
  icon: string;
  title: string;
  command: string;
  /** bottom = pinned to the ribbon's lower group (settings, theme). */
  slot?: 'top' | 'bottom';
}

const DEFAULT_RIBBON: RibbonAction[] = [
  { id: 'new-note', icon: 'file-plus', title: 'Create new note', command: 'file-explorer:new-file' },
  { id: 'search', icon: 'search', title: 'Search', command: 'global-search:open' },
  { id: 'switcher', icon: 'file-text', title: 'Open quick switcher', command: 'switcher:open' },
  { id: 'palette', icon: 'command', title: 'Open command palette', command: 'command-palette:open' },
  { id: 'graph', icon: 'network', title: 'Open graph view', command: 'graph:open' },
  { id: 'canvas', icon: 'layout-grid', title: 'Create new canvas', command: 'canvas:new-file' },
  { id: 'daily', icon: 'calendar', title: "Open today's daily note", command: 'daily-notes:goto-today' },
  { id: 'bookmarks', icon: 'star', title: 'Bookmarks', command: 'bookmarks:open' },
];

/* -- store ------------------------------------------------------------------ */

interface WorkspaceStoreState {
  layout: WorkspaceLayout;
  histories: Record<string, LeafHistory>;
  modals: ModalEntry[];
  menu: MenuState | null;
  closedTabs: ClosedTab[];
  ribbonActions: RibbonAction[];

  setLayout: (layout: WorkspaceLayout) => void;
  mutateLayout: (fn: (draft: WorkspaceLayout) => void) => void;

  patchHistories: (fn: (draft: Record<string, LeafHistory>) => void) => void;

  pushModal: (modal: ModalEntry) => void;
  removeModal: (id: string) => void;

  openMenu: (menu: MenuState) => void;
  closeMenu: () => void;

  pushClosedTab: (tab: ClosedTab) => void;
  popClosedTab: () => ClosedTab | undefined;

  addRibbonAction: (action: RibbonAction) => void;
  removeRibbonAction: (id: string) => void;
}

export const useWorkspaceStore = create<WorkspaceStoreState>()((set, get) => ({
  layout: createDefaultLayout(),
  histories: {},
  modals: [],
  menu: null,
  closedTabs: [],
  ribbonActions: DEFAULT_RIBBON,

  setLayout: (layout) => set({ layout }),
  mutateLayout: (fn) =>
    set((s) => {
      const draft = structuredClone(s.layout);
      fn(draft);
      return { layout: draft };
    }),

  patchHistories: (fn) =>
    set((s) => {
      const draft = { ...s.histories };
      fn(draft);
      return { histories: draft };
    }),

  pushModal: (modal) => set((s) => ({ modals: [...s.modals, modal] })),
  removeModal: (id) => set((s) => ({ modals: s.modals.filter((m) => m.id !== id) })),

  openMenu: (menu) => set({ menu }),
  closeMenu: () => set({ menu: null }),

  pushClosedTab: (tab) => set((s) => ({ closedTabs: [...s.closedTabs, tab].slice(-20) })),
  popClosedTab: () => {
    const stack = get().closedTabs;
    if (stack.length === 0) return undefined;
    const tab = stack[stack.length - 1];
    set({ closedTabs: stack.slice(0, -1) });
    return tab;
  },

  addRibbonAction: (action) =>
    set((s) => ({
      ribbonActions: [...s.ribbonActions.filter((a) => a.id !== action.id), action],
    })),
  removeRibbonAction: (id) =>
    set((s) => ({ ribbonActions: s.ribbonActions.filter((a) => a.id !== id) })),
}));

/** Imperative ribbon registration (mirrors Obsidian's addRibbonIcon). */
export function addRibbonAction(action: RibbonAction): () => void {
  useWorkspaceStore.getState().addRibbonAction(action);
  return () => useWorkspaceStore.getState().removeRibbonAction(action.id);
}
