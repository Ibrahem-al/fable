/**
 * Layout-tree operations — OWNER: W3c workspace-shell.
 *
 * Pure, framework-free functions over the WorkspaceLayout tree (the
 * workspace.json shape). No React, no zustand, no DOM — so the split/merge/
 * move/normalize logic is exhaustively unit-testable (see __tests__/tree-ops).
 *
 * Mutation convention: the store deep-clones the layout before calling these,
 * so functions here mutate their argument in place. Node identity is by `id`.
 *
 * Split direction follows the observed workspace.json convention:
 *   'vertical'   = vertical dividers  = children laid out in a ROW (side-by-side)
 *   'horizontal' = horizontal dividers = children STACKED in a column
 * so "split right" wants a vertical container and "split down" a horizontal one.
 */
import type {
  LeafNode,
  SidebarNode,
  SplitNode,
  TabsNode,
  ViewStateOf,
  WorkspaceLayout,
  WorkspaceNode,
} from '@/core/types';

export type Region = 'main' | 'left' | 'right';
export type SplitSide = 'right' | 'down' | 'left' | 'up';

/* -- construction ----------------------------------------------------------- */

export function genId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function createLeaf(type: string, state: Record<string, unknown> = {}): LeafNode {
  return { id: genId(), type: 'leaf', state: { type, state } };
}

export function tabsNode(children: LeafNode[]): TabsNode {
  return { id: genId(), type: 'tabs', currentTab: 0, children };
}

/**
 * Default workspace: an empty main tab group, a left sidebar (File explorer /
 * Search / Bookmarks) and a right sidebar (Backlinks / Outgoing links / Outline
 * / Tags — W6 added outgoing-link per the W5c request so it opens in the
 * sidebar rather than the main area).
 */
export function createDefaultLayout(): WorkspaceLayout {
  const mainLeaf = createLeaf('empty');
  const main: SplitNode = {
    id: genId(),
    type: 'split',
    direction: 'vertical',
    children: [tabsNode([mainLeaf])],
  };
  const left: SidebarNode = {
    id: genId(),
    type: 'split',
    direction: 'horizontal',
    width: 280,
    collapsed: false,
    children: [
      tabsNode([createLeaf('file-explorer'), createLeaf('search'), createLeaf('bookmarks')]),
    ],
  };
  const right: SidebarNode = {
    id: genId(),
    type: 'split',
    direction: 'horizontal',
    width: 300,
    collapsed: false,
    children: [
      tabsNode([
        createLeaf('backlink'),
        createLeaf('outgoing-link'),
        createLeaf('outline'),
        createLeaf('tag'),
      ]),
    ],
  };
  return { main, left, right, active: mainLeaf.id, lastOpenFiles: [] };
}

/* -- type guards ------------------------------------------------------------ */

export function isSplit(n: WorkspaceNode): n is SplitNode {
  return n.type === 'split';
}
export function isTabs(n: WorkspaceNode): n is TabsNode {
  return n.type === 'tabs';
}
export function isLeaf(n: WorkspaceNode): n is LeafNode {
  return n.type === 'leaf';
}

/* -- iteration / lookup ----------------------------------------------------- */

export function* iterateNodes(node: WorkspaceNode): Generator<WorkspaceNode> {
  yield node;
  if (node.type === 'split' || node.type === 'tabs') {
    for (const child of node.children) yield* iterateNodes(child);
  }
}

export function* iterateRegions(
  layout: WorkspaceLayout,
): Generator<{ region: Region; root: SplitNode }> {
  yield { region: 'main', root: layout.main };
  yield { region: 'left', root: layout.left };
  yield { region: 'right', root: layout.right };
}

export function findLeaf(layout: WorkspaceLayout, leafId: string): LeafNode | null {
  for (const { root } of iterateRegions(layout)) {
    for (const node of iterateNodes(root)) {
      if (node.type === 'leaf' && node.id === leafId) return node;
    }
  }
  return null;
}

export function findRegionOfLeaf(layout: WorkspaceLayout, leafId: string): Region | null {
  for (const { region, root } of iterateRegions(layout)) {
    for (const node of iterateNodes(root)) {
      if (node.type === 'leaf' && node.id === leafId) return region;
    }
  }
  return null;
}

export function findTabsContaining(root: WorkspaceNode, leafId: string): TabsNode | null {
  for (const node of iterateNodes(root)) {
    if (node.type === 'tabs' && node.children.some((l) => l.id === leafId)) return node;
  }
  return null;
}

export function findTabsById(root: WorkspaceNode, tabsId: string): TabsNode | null {
  for (const node of iterateNodes(root)) {
    if (node.type === 'tabs' && node.id === tabsId) return node;
  }
  return null;
}

export function firstTabsNode(root: WorkspaceNode): TabsNode | null {
  for (const node of iterateNodes(root)) {
    if (node.type === 'tabs') return node;
  }
  return null;
}

export function allTabsNodes(root: WorkspaceNode): TabsNode[] {
  const out: TabsNode[] = [];
  for (const node of iterateNodes(root)) {
    if (node.type === 'tabs') out.push(node);
  }
  return out;
}

export function firstLeafId(root: WorkspaceNode): string | null {
  for (const node of iterateNodes(root)) {
    if (node.type === 'leaf') return node.id;
  }
  return null;
}

export function findSplit(layout: WorkspaceLayout, id: string): SplitNode | null {
  for (const { root } of iterateRegions(layout)) {
    for (const node of iterateNodes(root)) {
      if (node.type === 'split' && node.id === id) return node;
    }
  }
  return null;
}

export function leavesOfType(layout: WorkspaceLayout, type: string): LeafNode[] {
  const out: LeafNode[] = [];
  for (const { root } of iterateRegions(layout)) {
    for (const node of iterateNodes(root)) {
      if (node.type === 'leaf' && node.state.type === type) out.push(node);
    }
  }
  return out;
}

export interface LeafLocation {
  region: Region;
  root: SplitNode;
  tabs: TabsNode;
  leaf: LeafNode;
  index: number;
}

/** Locate a leaf together with its owning tab group and region. */
export function locateLeaf(layout: WorkspaceLayout, leafId: string): LeafLocation | null {
  for (const { region, root } of iterateRegions(layout)) {
    const tabs = findTabsContaining(root, leafId);
    if (tabs) {
      const index = tabs.children.findIndex((l) => l.id === leafId);
      return { region, root, tabs, leaf: tabs.children[index]!, index };
    }
  }
  return null;
}

export function locateTabs(
  layout: WorkspaceLayout,
  tabsId: string,
): { region: Region; root: SplitNode; tabs: TabsNode } | null {
  for (const { region, root } of iterateRegions(layout)) {
    const tabs = findTabsById(root, tabsId);
    if (tabs) return { region, root, tabs };
  }
  return null;
}

/** Find the split that directly contains `nodeId`, and the child index. */
export function findParentOf(
  root: SplitNode,
  nodeId: string,
): { parent: SplitNode; index: number } | null {
  const stack: SplitNode[] = [root];
  while (stack.length) {
    const s = stack.pop()!;
    for (let i = 0; i < s.children.length; i++) {
      const c = s.children[i]!;
      if (c.id === nodeId) return { parent: s, index: i };
      if (isSplit(c)) stack.push(c);
    }
  }
  return null;
}

/* -- structural mutation ---------------------------------------------------- */

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function directionForSide(side: SplitSide): 'horizontal' | 'vertical' {
  return side === 'right' || side === 'left' ? 'vertical' : 'horizontal';
}

/**
 * Split the tab group `tabsId` inside `root`, creating a new adjacent group
 * that holds `newLeaf`. Returns the new tab group (currentTab already at 0).
 * If the parent split already runs along the desired axis the new group is a
 * sibling; otherwise the target group is wrapped in a fresh perpendicular split.
 */
export function splitTabGroup(
  root: SplitNode,
  tabsId: string,
  side: SplitSide,
  newLeaf: LeafNode,
): TabsNode {
  const desiredDir = directionForSide(side);
  const after = side === 'right' || side === 'down';
  const newTabs = tabsNode([newLeaf]);

  const found = findParentOf(root, tabsId);
  if (!found) {
    // Target group not located (shouldn't happen) — append at the root level.
    if (root.direction === desiredDir) root.children.push(newTabs);
    else root.children.push(newTabs);
    root.sizes = undefined;
    return newTabs;
  }
  const { parent, index } = found;
  if (parent.direction === desiredDir) {
    parent.children.splice(after ? index + 1 : index, 0, newTabs);
    parent.sizes = undefined;
  } else {
    const target = parent.children[index]!;
    const wrap: SplitNode = {
      id: genId(),
      type: 'split',
      direction: desiredDir,
      children: after ? [target, newTabs] : [newTabs, target],
    };
    parent.children[index] = wrap;
    parent.sizes = undefined;
  }
  return newTabs;
}

/** Insert a leaf into a tab group at `index` (default: append) and focus it. */
export function insertLeafInTabs(tabs: TabsNode, leaf: LeafNode, index?: number): void {
  const at = index === undefined ? tabs.children.length : clamp(index, 0, tabs.children.length);
  tabs.children.splice(at, 0, leaf);
  tabs.currentTab = at;
}

/**
 * Move an existing leaf into a target tab group at `index` (drag reorder /
 * drag between groups). Normalizes the tree afterwards (source group may empty).
 */
export function moveLeaf(
  layout: WorkspaceLayout,
  leafId: string,
  targetTabsId: string,
  index: number,
): void {
  const src = locateLeaf(layout, leafId);
  const dst = locateTabs(layout, targetTabsId);
  if (!src || !dst) return;
  const [leaf] = src.tabs.children.splice(src.index, 1);
  if (!leaf) return;
  let insertAt = clamp(index, 0, dst.tabs.children.length);
  if (src.tabs === dst.tabs && src.index < insertAt) insertAt -= 1;
  dst.tabs.children.splice(insertAt, 0, leaf);
  dst.tabs.currentTab = insertAt;
  src.tabs.currentTab = clamp(src.tabs.currentTab, 0, Math.max(0, src.tabs.children.length - 1));
  normalizeLayout(layout);
}

/**
 * Remove a leaf from the tree. Returns the id of a sensible next-active leaf
 * (the same group's neighbour when possible), or null. Normalizes the tree and
 * guarantees the main area always keeps at least one (empty) leaf.
 */
export function removeLeaf(layout: WorkspaceLayout, leafId: string): string | null {
  const loc = locateLeaf(layout, leafId);
  if (!loc) return null;
  const { tabs, index } = loc;
  tabs.children.splice(index, 1);
  let nextActive: string | null = null;
  if (tabs.children.length > 0) {
    tabs.currentTab = clamp(index >= tabs.children.length ? index - 1 : index, 0, tabs.children.length - 1);
    nextActive = tabs.children[tabs.currentTab]?.id ?? null;
  }
  normalizeLayout(layout);
  if (nextActive === null) nextActive = firstLeafId(layout.main);
  return nextActive;
}

/** Set the pinned flag on a leaf. */
export function setLeafPinned(layout: WorkspaceLayout, leafId: string, pinned: boolean): void {
  const leaf = findLeaf(layout, leafId);
  if (leaf) leaf.pinned = pinned;
}

/* -- normalization ---------------------------------------------------------- */

/**
 * Bottom-up cleanup of one node: drops empty tab groups, unwraps single-child
 * splits, and flattens splits nested along the same axis (mirrors Obsidian's
 * tidy tree). Returns the replacement node, or null when it collapses to empty.
 * Resets `sizes` on any split it touches (they'd no longer match children).
 */
function normalizeNode(node: WorkspaceNode): WorkspaceNode | null {
  if (isLeaf(node)) return node;
  if (isTabs(node)) return node.children.length === 0 ? null : node;
  // split
  const next: WorkspaceNode[] = [];
  for (const child of node.children) {
    const n = normalizeNode(child);
    if (!n) continue;
    if (isSplit(n) && n.direction === node.direction) next.push(...n.children);
    else next.push(n);
  }
  node.children = next;
  node.sizes = undefined;
  if (next.length === 0) return null;
  if (next.length === 1) return next[0]!;
  return node;
}

function normalizeRegionRoot(root: SplitNode, isMain: boolean): void {
  const next: WorkspaceNode[] = [];
  for (const child of root.children) {
    const n = normalizeNode(child);
    if (!n) continue;
    if (isSplit(n) && n.direction === root.direction) next.push(...n.children);
    else next.push(n);
  }
  root.children = next;
  root.sizes = undefined;
  // A region root must stay a split; adopt a lone child split's shape so we
  // never keep a split-wrapping-a-single-split.
  while (root.children.length === 1 && isSplit(root.children[0]!)) {
    const only = root.children[0] as SplitNode;
    root.direction = only.direction;
    root.children = only.children;
    root.sizes = only.sizes;
  }
  if (root.children.length === 0 && isMain) {
    root.children = [tabsNode([createLeaf('empty')])];
  }
}

/** Normalize every region of the layout (main keeps a non-empty tab group). */
export function normalizeLayout(layout: WorkspaceLayout): void {
  normalizeRegionRoot(layout.main, true);
  normalizeRegionRoot(layout.left as SplitNode, false);
  normalizeRegionRoot(layout.right as SplitNode, false);
}

/* -- sizes ------------------------------------------------------------------ */

/** Even split percentages for a split's children (used when sizes are absent). */
export function evenSizes(count: number): number[] {
  return Array<number>(count).fill(100 / Math.max(1, count));
}

/**
 * Adjust the boundary between children `index` and `index+1` of a split by
 * `deltaPct` percentage points, keeping every size within a sane minimum.
 */
export function resizeSplitChild(split: SplitNode, index: number, deltaPct: number): void {
  const count = split.children.length;
  if (count < 2 || index < 0 || index >= count - 1) return;
  const sizes =
    split.sizes && split.sizes.length === count ? [...split.sizes] : evenSizes(count);
  const min = 8;
  const a = sizes[index]!;
  const b = sizes[index + 1]!;
  const total = a + b;
  const nextA = clamp(a + deltaPct, min, total - min);
  sizes[index] = nextA;
  sizes[index + 1] = total - nextA;
  split.sizes = sizes;
}

/* -- history snapshot helper ------------------------------------------------ */

export function cloneViewState(state: ViewStateOf): ViewStateOf {
  return { type: state.type, state: { ...state.state } };
}
