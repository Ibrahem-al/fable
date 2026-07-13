/**
 * state.query hand-off (W5c contract) — a sibling seeds `state.query` onto the
 * `search` leaf via setLeafState then dispatches `global-search:open-with-query`
 * (fallback: revealSidebarView). Both consumers — the command's
 * consumePendingLeafQuery and the view effect — must consume-then-clear exactly
 * once and never let the selection fallback clobber a pending hand-off.
 */
import { describe, expect, it } from 'vitest';
import type { App, LeafNode } from '@/core/types';
import { consumePendingLeafQuery, openGlobalSearch, useSearchStore } from '../search-store';

function makeLeaf(id: string, state: Record<string, unknown>): LeafNode {
  return { id, type: 'leaf', state: { type: 'search', state } };
}

/** Minimal workspace mock: search leaves + a recording setLeafState. */
function mockApp(leaves: LeafNode[]): {
  app: App;
  patches: Array<{ leafId: string; patch: Record<string, unknown> }>;
  revealed: string[];
} {
  const patches: Array<{ leafId: string; patch: Record<string, unknown> }> = [];
  const revealed: string[] = [];
  const app = {
    workspace: {
      getLeavesOfType: (type: string) => (type === 'search' ? leaves : []),
      setLeafState: (leafId: string, patch: Record<string, unknown>) => {
        patches.push({ leafId, patch });
        const leaf = leaves.find((l) => l.id === leafId);
        if (leaf) leaf.state.state = { ...leaf.state.state, ...patch };
      },
      revealSidebarView: (type: string) => {
        revealed.push(type);
      },
    },
  } as unknown as App;
  return { app, patches, revealed };
}

describe('consumePendingLeafQuery', () => {
  it('returns the seeded query and clears it off the leaf (consume-then-clear)', () => {
    const { app, patches } = mockApp([makeLeaf('a', { query: 'tag:#fable/guide' })]);
    expect(consumePendingLeafQuery(app)).toBe('tag:#fable/guide');
    expect(patches).toEqual([{ leafId: 'a', patch: { query: undefined } }]);
    // second consumption finds nothing — fires exactly once
    expect(consumePendingLeafQuery(app)).toBeNull();
  });

  it('returns null when nothing is pending', () => {
    expect(consumePendingLeafQuery(mockApp([]).app)).toBeNull();
    expect(consumePendingLeafQuery(mockApp([makeLeaf('a', {})]).app)).toBeNull();
    expect(consumePendingLeafQuery(mockApp([makeLeaf('a', { query: '   ' })]).app)).toBeNull();
    expect(consumePendingLeafQuery(mockApp([makeLeaf('a', { query: 42 })]).app)).toBeNull();
  });

  it('scans past leaves without a query to find the pending one', () => {
    const { app } = mockApp([makeLeaf('a', {}), makeLeaf('b', { query: 'tag:#x' })]);
    expect(consumePendingLeafQuery(app)).toBe('tag:#x');
  });
});

describe('openGlobalSearch', () => {
  it('seeds the store query + history, reveals the pane, and requests focus', () => {
    const { app, revealed } = mockApp([]);
    const before = useSearchStore.getState().focusNonce;
    openGlobalSearch(app, 'tag:#meeting');
    const s = useSearchStore.getState();
    expect(s.query).toBe('tag:#meeting');
    expect(s.history[0]).toBe('tag:#meeting');
    expect(revealed).toEqual(['search']);
    expect(s.focusNonce).toBe(before + 1);
  });

  it('without a query only reveals + focuses (keeps the current query)', () => {
    const { app } = mockApp([]);
    useSearchStore.getState().setQuery('kept');
    openGlobalSearch(app);
    expect(useSearchStore.getState().query).toBe('kept');
  });
});
