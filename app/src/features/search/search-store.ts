/**
 * Search view state — OWNER: W5a search.
 *
 * Kept in a module-level zustand store (NOT React component state) so the query,
 * options, session history and last results survive the sidebar unmounting the
 * view when another tab is shown — exactly Obsidian's "the search pane remembers
 * what you searched" behaviour. The view component drives execution and writes
 * results back here; commands push a query + a focus signal in from outside.
 */
import { create } from 'zustand';
import type { App } from '@/core/types';
import type { SearchFileResult, SearchSortOrder } from './query';

export const SEARCH_SORT_LABELS: Record<SearchSortOrder, string> = {
  'name-asc': 'File name (A to Z)',
  'name-desc': 'File name (Z to A)',
  'mtime-desc': 'Modified time (new to old)',
  'mtime-asc': 'Modified time (old to new)',
  'ctime-desc': 'Created time (new to old)',
  'ctime-asc': 'Created time (old to new)',
};

const HISTORY_MAX = 20;

interface SearchState {
  query: string;
  matchCase: boolean;
  sort: SearchSortOrder;
  /** Collapse results to file rows only (hide snippet context). */
  collapsed: boolean;
  /** Show surrounding lines around each match. */
  moreContext: boolean;
  /** "Explain search term" panel visible. */
  explain: boolean;
  history: string[];
  results: SearchFileResult[];
  running: boolean;
  /** Bumped to ask the mounted view to focus + select the input. */
  focusNonce: number;

  setQuery: (query: string) => void;
  toggleMatchCase: () => void;
  setSort: (sort: SearchSortOrder) => void;
  toggleCollapsed: () => void;
  toggleMoreContext: () => void;
  toggleExplain: () => void;
  pushHistory: (query: string) => void;
  setResults: (results: SearchFileResult[]) => void;
  setRunning: (running: boolean) => void;
  requestFocus: () => void;
}

export const useSearchStore = create<SearchState>()((set) => ({
  query: '',
  matchCase: false,
  sort: 'name-asc',
  collapsed: false,
  moreContext: false,
  explain: false,
  history: [],
  results: [],
  running: false,
  focusNonce: 0,

  setQuery: (query) => set({ query }),
  toggleMatchCase: () => set((s) => ({ matchCase: !s.matchCase })),
  setSort: (sort) => set({ sort }),
  toggleCollapsed: () => set((s) => ({ collapsed: !s.collapsed })),
  toggleMoreContext: () => set((s) => ({ moreContext: !s.moreContext })),
  toggleExplain: () => set((s) => ({ explain: !s.explain })),
  pushHistory: (query) =>
    set((s) => {
      const q = query.trim();
      if (q === '') return s;
      const history = [q, ...s.history.filter((h) => h !== q)].slice(0, HISTORY_MAX);
      return { history };
    }),
  setResults: (results) => set({ results }),
  setRunning: (running) => set({ running }),
  requestFocus: () => set((s) => ({ focusNonce: s.focusNonce + 1 })),
}));

/**
 * Open the global-search pane, optionally seeding a query, and focus the input.
 * Public entry used by the `global-search:open*` commands and by any module that
 * wants to launch a search (e.g. "search this tag").
 */
export function openGlobalSearch(app: App, query?: string): void {
  const store = useSearchStore.getState();
  if (query !== undefined) {
    store.setQuery(query);
    store.pushHistory(query);
  }
  app.workspace.revealSidebarView('search');
  store.requestFocus();
}

/**
 * W5c hand-off contract (.build/reports/w5c-panes.md "Integrator / sibling
 * requests" #2): callers seed `state.query` onto a `search` leaf via
 * setLeafState, THEN dispatch `global-search:open-with-query` (falling back to
 * revealSidebarView when the command is missing). Consume-then-clear (mirrors
 * the editor's eState contract): return the first pending query and wipe it off
 * the leaf so it fires exactly once. Idempotent — safe to call from both the
 * command callback and the view's effect.
 */
export function consumePendingLeafQuery(app: App): string | null {
  for (const leaf of app.workspace.getLeavesOfType('search')) {
    const q = leaf.state.state['query'];
    if (typeof q === 'string' && q.trim() !== '') {
      app.workspace.setLeafState(leaf.id, { query: undefined });
      return q;
    }
  }
  return null;
}
