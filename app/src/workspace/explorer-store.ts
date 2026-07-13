/**
 * File-explorer view state — OWNER: W3c workspace-shell.
 * Sort mode plus one-shot "signals" (nonce counters) the explorer component
 * reacts to: reveal-a-path, collapse-all, expand-all. Kept out of the layout
 * store because it is view-local UI state, not persisted workspace geometry.
 */
import { create } from 'zustand';

export type SortMode =
  | 'name-asc'
  | 'name-desc'
  | 'mtime-desc'
  | 'mtime-asc'
  | 'ctime-desc'
  | 'ctime-asc';

export const SORT_LABELS: Record<SortMode, string> = {
  'name-asc': 'File name (A to Z)',
  'name-desc': 'File name (Z to A)',
  'mtime-desc': 'Modified time (new to old)',
  'mtime-asc': 'Modified time (old to new)',
  'ctime-desc': 'Created time (new to old)',
  'ctime-asc': 'Created time (old to new)',
};

interface ExplorerState {
  sort: SortMode;
  revealNonce: number;
  revealPath: string | null;
  collapseNonce: number;
  expandNonce: number;
  setSort: (m: SortMode) => void;
  requestReveal: (path: string) => void;
  collapseAll: () => void;
  expandAll: () => void;
}

export const useExplorerStore = create<ExplorerState>()((set) => ({
  sort: 'name-asc',
  revealNonce: 0,
  revealPath: null,
  collapseNonce: 0,
  expandNonce: 0,
  setSort: (sort) => set({ sort }),
  requestReveal: (revealPath) => set((s) => ({ revealPath, revealNonce: s.revealNonce + 1 })),
  collapseAll: () => set((s) => ({ collapseNonce: s.collapseNonce + 1 })),
  expandAll: () => set((s) => ({ expandNonce: s.expandNonce + 1 })),
}));

export function requestRevealFile(path: string): void {
  useExplorerStore.getState().requestReveal(path);
}
