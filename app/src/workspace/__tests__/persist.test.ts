/**
 * workspace.json round-trip tests — OWNER: W3c workspace-shell.
 * Tolerant reads, unknown-key preservation, pinned + sizes fidelity.
 */
import { describe, expect, it } from 'vitest';
import type { LeafNode, SplitNode } from '@/core/types';
import { parseWorkspaceLayout } from '../persist';
import { createDefaultLayout, findLeaf, firstTabsNode } from '../tree-ops';

describe('parseWorkspaceLayout — tolerance', () => {
  it('returns null for non-objects', () => {
    expect(parseWorkspaceLayout(null)).toBeNull();
    expect(parseWorkspaceLayout('nope')).toBeNull();
    expect(parseWorkspaceLayout(42)).toBeNull();
  });

  it('falls back to a default main when main is garbage', () => {
    const l = parseWorkspaceLayout({ main: 123, active: 'x' });
    expect(l).not.toBeNull();
    expect(l!.main.type).toBe('split');
    expect(firstTabsNode(l!.main)).not.toBeNull();
  });

  it('round-trips the default layout through JSON', () => {
    const original = createDefaultLayout();
    const parsed = parseWorkspaceLayout(JSON.parse(JSON.stringify(original)));
    expect(parsed).not.toBeNull();
    expect(parsed!.main.type).toBe('split');
    expect(parsed!.left.width).toBe(original.left.width);
    expect(parsed!.right.collapsed).toBe(original.right.collapsed);
  });
});

describe('parseWorkspaceLayout — fidelity', () => {
  const raw = {
    main: {
      id: 'm',
      type: 'split',
      direction: 'vertical',
      sizes: [30, 70],
      futureSplitKey: 'keepsplit',
      children: [
        {
          id: 't1',
          type: 'tabs',
          currentTab: 0,
          children: [
            {
              id: 'l1',
              type: 'leaf',
              pinned: true,
              state: { type: 'markdown', state: { file: 'A.md', mode: 'source' } },
              futureLeafKey: 'keepleaf',
            },
          ],
        },
        {
          id: 't2',
          type: 'tabs',
          currentTab: 0,
          children: [{ id: 'l2', type: 'leaf', state: { type: 'graph', state: {} } }],
        },
      ],
    },
    active: 'l1',
    lastOpenFiles: ['A.md', 'B.md'],
    obsidianOnlyTopKey: { foo: 1 },
  };

  it('preserves pinned tabs', () => {
    const l = parseWorkspaceLayout(raw)!;
    expect(findLeaf(l, 'l1')?.pinned).toBe(true);
    expect(findLeaf(l, 'l2')?.pinned).toBeUndefined();
  });

  it('preserves split sizes when they match child count', () => {
    const l = parseWorkspaceLayout(raw)!;
    expect((l.main as SplitNode).sizes).toEqual([30, 70]);
  });

  it('drops sizes whose length no longer matches the children', () => {
    const l = parseWorkspaceLayout({ ...raw, main: { ...raw.main, sizes: [50] } })!;
    expect((l.main as SplitNode).sizes).toBeUndefined();
  });

  it('keeps unknown keys on nodes (in-place object reuse)', () => {
    const l = parseWorkspaceLayout(raw)!;
    expect((l.main as unknown as Record<string, unknown>)['futureSplitKey']).toBe('keepsplit');
    const leaf = findLeaf(l, 'l1') as LeafNode & { futureLeafKey?: string };
    expect(leaf.futureLeafKey).toBe('keepleaf');
  });

  it('carries active + lastOpenFiles through', () => {
    const l = parseWorkspaceLayout(raw)!;
    expect(l.active).toBe('l1');
    expect(l.lastOpenFiles).toEqual(['A.md', 'B.md']);
  });

  it('replaces an empty tabs group with an empty leaf rather than throwing', () => {
    const l = parseWorkspaceLayout({
      main: { id: 'm', type: 'split', direction: 'vertical', children: [{ id: 't', type: 'tabs', children: [] }] },
    })!;
    const tabs = firstTabsNode(l.main)!;
    expect(tabs.children.length).toBe(1);
    expect(tabs.children[0]?.state.type).toBe('empty');
  });
});
