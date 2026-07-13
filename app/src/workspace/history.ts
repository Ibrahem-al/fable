/**
 * Per-leaf navigation history — OWNER: W3c workspace-shell.
 *
 * Every tab (leaf) owns an independent back/forward stack, exactly like
 * Obsidian's per-tab history (digest-ui §1.5). Entries snapshot the view state
 * (type + state) plus an optional ephemeral scroll/highlight target. Pure and
 * immutable so it is trivially unit-testable and safe to keep in the store.
 */
import type { EphemeralState, ViewStateOf } from '@/core/types';
import { cloneViewState } from './tree-ops';

export interface LeafHistoryEntry {
  state: ViewStateOf;
  eState?: EphemeralState;
}

export interface LeafHistory {
  entries: LeafHistoryEntry[];
  /** Index of the current entry within `entries`. */
  index: number;
}

const HISTORY_LIMIT = 50;

export function initialHistory(state: ViewStateOf, eState?: EphemeralState): LeafHistory {
  return { entries: [{ state: cloneViewState(state), eState }], index: 0 };
}

/** Push a new entry, discarding any forward history, capped at HISTORY_LIMIT. */
export function pushEntry(
  history: LeafHistory,
  state: ViewStateOf,
  eState?: EphemeralState,
): LeafHistory {
  const kept = history.entries.slice(0, history.index + 1);
  kept.push({ state: cloneViewState(state), eState });
  const overflow = Math.max(0, kept.length - HISTORY_LIMIT);
  const entries = kept.slice(overflow);
  return { entries, index: entries.length - 1 };
}

export function canGoBack(history: LeafHistory | undefined): boolean {
  return !!history && history.index > 0;
}

export function canGoForward(history: LeafHistory | undefined): boolean {
  return !!history && history.index < history.entries.length - 1;
}

export function goBack(history: LeafHistory): LeafHistory {
  return canGoBack(history) ? { ...history, index: history.index - 1 } : history;
}

export function goForward(history: LeafHistory): LeafHistory {
  return canGoForward(history) ? { ...history, index: history.index + 1 } : history;
}

export function currentEntry(history: LeafHistory): LeafHistoryEntry {
  return history.entries[history.index]!;
}
