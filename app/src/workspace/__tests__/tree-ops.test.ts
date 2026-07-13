/**
 * Layout-tree operation tests — OWNER: W3c workspace-shell.
 * Covers the split/merge/move/normalize logic that underpins the whole shell.
 */
import { describe, expect, it } from 'vitest';
import type { LeafNode, SplitNode, TabsNode, WorkspaceLayout } from '@/core/types';
import {
  createDefaultLayout,
  createLeaf,
  evenSizes,
  findLeaf,
  findParentOf,
  findTabsContaining,
  firstTabsNode,
  isSplit,
  isTabs,
  leavesOfType,
  locateLeaf,
  moveLeaf,
  normalizeLayout,
  removeLeaf,
  resizeSplitChild,
  setLeafPinned,
  splitTabGroup,
  tabsNode,
} from '../tree-ops';

function mainWith(...leaves: LeafNode[]): WorkspaceLayout {
  const layout = createDefaultLayout();
  layout.main = { id: 'main', type: 'split', direction: 'vertical', children: [tabsNode(leaves)] };
  layout.active = leaves[0]?.id ?? null;
  return layout;
}

describe('default layout', () => {
  it('builds a valid main split + two sidebars', () => {
    const l = createDefaultLayout();
    expect(l.main.type).toBe('split');
    expect(l.main.direction).toBe('vertical');
    expect(firstTabsNode(l.main)?.children[0]?.state.type).toBe('empty');
    expect(l.left.width).toBeGreaterThan(0);
    expect(l.left.collapsed).toBe(false);
    expect(leavesOfType(l, 'file-explorer').length).toBe(1);
    expect(leavesOfType(l, 'backlink').length).toBe(1);
  });

  it('includes outgoing-link in the right sidebar (W5c/W6 request)', () => {
    const l = createDefaultLayout();
    // outgoing-link must be in the default layout so its command reveals it in
    // the sidebar rather than opening in the main area (W5c integrator request).
    expect(leavesOfType(l, 'outgoing-link').length).toBe(1);
    const rightTypes = firstTabsNode(l.right as SplitNode)?.children.map((c) => c.state.type);
    expect(rightTypes).toEqual(['backlink', 'outgoing-link', 'outline', 'tag']);
  });
});

describe('splitTabGroup', () => {
  it('splits right as a sibling when the parent axis already matches', () => {
    const a = createLeaf('markdown', { file: 'A.md' });
    const layout = mainWith(a);
    const tabsA = firstTabsNode(layout.main)!;
    const b = createLeaf('markdown', { file: 'B.md' });

    const newTabs = splitTabGroup(layout.main, tabsA.id, 'right', b);

    expect(layout.main.direction).toBe('vertical');
    expect(layout.main.children.length).toBe(2);
    expect(layout.main.children[1]).toBe(newTabs);
    expect((newTabs as TabsNode).children[0]?.id).toBe(b.id);
    // sibling order: original then new (right)
    expect((layout.main.children[0] as TabsNode).children[0]?.id).toBe(a.id);
  });

  it('splits down by wrapping the target in a perpendicular split', () => {
    const a = createLeaf('markdown', { file: 'A.md' });
    const layout = mainWith(a);
    const tabsA = firstTabsNode(layout.main)!;
    const b = createLeaf('markdown', { file: 'B.md' });

    splitTabGroup(layout.main, tabsA.id, 'down', b);

    const wrap = layout.main.children[0]!;
    expect(isSplit(wrap)).toBe(true);
    expect((wrap as SplitNode).direction).toBe('horizontal');
    expect((wrap as SplitNode).children.length).toBe(2);
    // original on top, new below
    expect(isTabs((wrap as SplitNode).children[0]!)).toBe(true);
    expect(((wrap as SplitNode).children[1] as TabsNode).children[0]?.id).toBe(b.id);
  });

  it('nests arbitrarily (split right then split down)', () => {
    const a = createLeaf('markdown', { file: 'A.md' });
    const layout = mainWith(a);
    const tabsA = firstTabsNode(layout.main)!;
    const b = createLeaf('markdown', { file: 'B.md' });
    const rightTabs = splitTabGroup(layout.main, tabsA.id, 'right', b);
    const c = createLeaf('markdown', { file: 'C.md' });
    splitTabGroup(layout.main, rightTabs.id, 'down', c);

    // main[0] = tabsA, main[1] = horizontal split [rightTabs, cTabs]
    expect(layout.main.children.length).toBe(2);
    const nested = layout.main.children[1] as SplitNode;
    expect(nested.direction).toBe('horizontal');
    expect(findLeaf(layout, c.id)).not.toBeNull();
    // c lives in its own tab group, which is a direct child of the horizontal split
    const cTabs = findTabsContaining(layout.main, c.id)!;
    expect(findParentOf(layout.main, cTabs.id)?.parent.direction).toBe('horizontal');
  });
});

describe('moveLeaf', () => {
  it('reorders within a group', () => {
    const a = createLeaf('markdown', { file: 'A.md' });
    const b = createLeaf('markdown', { file: 'B.md' });
    const c = createLeaf('markdown', { file: 'C.md' });
    const layout = mainWith(a, b, c);
    const tabs = firstTabsNode(layout.main)!;

    moveLeaf(layout, c.id, tabs.id, 0);

    const order = firstTabsNode(layout.main)!.children.map((l) => l.id);
    expect(order).toEqual([c.id, a.id, b.id]);
  });

  it('moves a leaf between groups and prunes the emptied group', () => {
    const a = createLeaf('markdown', { file: 'A.md' });
    const layout = mainWith(a);
    const tabsA = firstTabsNode(layout.main)!;
    const b = createLeaf('markdown', { file: 'B.md' });
    const rightTabs = splitTabGroup(layout.main, tabsA.id, 'right', b);
    expect(layout.main.children.length).toBe(2);

    // move B back into group A -> right group empties and collapses
    moveLeaf(layout, b.id, tabsA.id, 1);
    expect(layout.main.children.length).toBe(1);
    expect(findTabsContaining(layout.main, b.id)?.id).toBe(tabsA.id);
    expect(locateLeaf(layout, rightTabs.id)).toBeNull();
  });
});

describe('removeLeaf + normalize', () => {
  it('keeps the group and selects a neighbour when other tabs remain', () => {
    const a = createLeaf('markdown', { file: 'A.md' });
    const b = createLeaf('markdown', { file: 'B.md' });
    const layout = mainWith(a, b);
    const next = removeLeaf(layout, a.id);
    expect(next).toBe(b.id);
    expect(firstTabsNode(layout.main)!.children.length).toBe(1);
  });

  it('collapses an emptied split group and unwraps to a single child', () => {
    const a = createLeaf('markdown', { file: 'A.md' });
    const layout = mainWith(a);
    const tabsA = firstTabsNode(layout.main)!;
    const b = createLeaf('markdown', { file: 'B.md' });
    splitTabGroup(layout.main, tabsA.id, 'right', b);
    expect(layout.main.children.length).toBe(2);

    removeLeaf(layout, b.id);
    // right group gone; main stays a split holding the single remaining group
    expect(layout.main.type).toBe('split');
    expect(layout.main.children.length).toBe(1);
    expect(findLeaf(layout, a.id)).not.toBeNull();
  });

  it('always keeps an empty leaf in main when the last tab closes', () => {
    const a = createLeaf('markdown', { file: 'A.md' });
    const layout = mainWith(a);
    removeLeaf(layout, a.id);
    const tabs = firstTabsNode(layout.main)!;
    expect(tabs.children.length).toBe(1);
    expect(tabs.children[0]?.state.type).toBe('empty');
  });

  it('flattens same-direction nested splits during normalize', () => {
    const a = createLeaf('markdown', { file: 'A.md' });
    const b = createLeaf('markdown', { file: 'B.md' });
    const layout = mainWith(a);
    // hand-craft a redundant same-direction nested split
    const inner: SplitNode = {
      id: 'inner',
      type: 'split',
      direction: 'vertical',
      children: [tabsNode([b])],
    };
    layout.main.children.push(inner);
    normalizeLayout(layout);
    // inner (single-child, same axis) is flattened away
    expect(layout.main.children.every((c) => c.type === 'tabs')).toBe(true);
    expect(findLeaf(layout, b.id)).not.toBeNull();
  });
});

describe('pinning', () => {
  it('sets and clears the pinned flag', () => {
    const a = createLeaf('markdown', { file: 'A.md' });
    const layout = mainWith(a);
    setLeafPinned(layout, a.id, true);
    expect(findLeaf(layout, a.id)?.pinned).toBe(true);
    setLeafPinned(layout, a.id, false);
    expect(findLeaf(layout, a.id)?.pinned).toBe(false);
  });
});

describe('sizes', () => {
  it('evenSizes sums to 100', () => {
    const s = evenSizes(4);
    expect(s.length).toBe(4);
    expect(Math.round(s.reduce((x, y) => x + y, 0))).toBe(100);
  });

  it('resizeSplitChild moves the boundary and preserves the pair total', () => {
    const split: SplitNode = {
      id: 's',
      type: 'split',
      direction: 'vertical',
      children: [tabsNode([createLeaf('empty')]), tabsNode([createLeaf('empty')])],
    };
    resizeSplitChild(split, 0, 10);
    expect(split.sizes).toBeDefined();
    expect(Math.round(split.sizes![0]! + split.sizes![1]!)).toBe(100);
    expect(split.sizes![0]).toBeGreaterThan(split.sizes![1]!);
  });

  it('clamps to a minimum size', () => {
    const split: SplitNode = {
      id: 's',
      type: 'split',
      direction: 'vertical',
      children: [tabsNode([createLeaf('empty')]), tabsNode([createLeaf('empty')])],
    };
    resizeSplitChild(split, 0, 1000);
    expect(split.sizes![1]).toBeGreaterThanOrEqual(8);
  });
});
