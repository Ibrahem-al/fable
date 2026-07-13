/**
 * workspace.json round-trip — OWNER: W3c workspace-shell.
 *
 * Compat rules (digest-ui §1.4): the FILENAME is required; the schema is
 * observed. Therefore: read tolerantly (coerce, default, never throw), write
 * our tree (which mirrors the observed shape), and PRESERVE unknown keys both
 * on nodes (kept because we reuse the parsed objects) and at the top level
 * (via ConfigStore.mergeSave in the service).
 *
 * Deferred: floating windows, workspaces.json named layouts (W5g-adjacent),
 * workspace-mobile.json (P2).
 */
import type {
  LeafNode,
  SidebarNode,
  SplitNode,
  TabsNode,
  WorkspaceLayout,
  WorkspaceNode,
} from '@/core/types';
import { createDefaultLayout, createLeaf, genId } from './tree-ops';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function coerceLeaf(raw: Record<string, unknown>): LeafNode {
  const stateRaw = isRecord(raw['state']) ? raw['state'] : {};
  const type = typeof stateRaw['type'] === 'string' ? (stateRaw['type'] as string) : 'empty';
  const inner = isRecord(stateRaw['state']) ? (stateRaw['state'] as Record<string, unknown>) : {};
  const leaf = raw as unknown as LeafNode; // keep unknown keys alive
  leaf.id = typeof raw['id'] === 'string' ? (raw['id'] as string) : genId();
  leaf.type = 'leaf';
  leaf.state = { ...stateRaw, type, state: inner } as LeafNode['state'];
  if (raw['pinned'] === true) leaf.pinned = true;
  else delete (leaf as { pinned?: boolean }).pinned;
  return leaf;
}

function coerceSizes(raw: unknown, count: number): number[] | undefined {
  if (!Array.isArray(raw) || raw.length !== count) return undefined;
  const nums = raw.filter((n): n is number => typeof n === 'number' && isFinite(n));
  return nums.length === count ? nums : undefined;
}

function coerceNode(raw: unknown): WorkspaceNode | null {
  if (!isRecord(raw)) return null;
  const t = raw['type'];
  if (t === 'leaf') return coerceLeaf(raw);
  if (t === 'tabs') {
    const node = raw as unknown as TabsNode;
    node.id = typeof raw['id'] === 'string' ? (raw['id'] as string) : genId();
    const children = Array.isArray(raw['children']) ? raw['children'] : [];
    node.children = children
      .map((c) => coerceNode(c))
      .filter((c): c is LeafNode => c !== null && c.type === 'leaf');
    if (node.children.length === 0) node.children = [createLeaf('empty')];
    const cur = raw['currentTab'];
    node.currentTab = typeof cur === 'number' && cur >= 0 && cur < node.children.length ? cur : 0;
    return node;
  }
  if (t === 'split') {
    const node = raw as unknown as SplitNode;
    node.id = typeof raw['id'] === 'string' ? (raw['id'] as string) : genId();
    node.direction = raw['direction'] === 'horizontal' ? 'horizontal' : 'vertical';
    const children = Array.isArray(raw['children']) ? raw['children'] : [];
    node.children = children.map((c) => coerceNode(c)).filter((c): c is WorkspaceNode => c !== null);
    const sizes = coerceSizes(raw['sizes'], node.children.length);
    if (sizes) node.sizes = sizes;
    else delete (node as { sizes?: number[] }).sizes;
    return node;
  }
  return null;
}

function coerceSidebar(raw: unknown, fallback: SidebarNode): SidebarNode {
  const node = coerceNode(raw);
  if (!node || node.type !== 'split') return fallback;
  const sidebar = node as SidebarNode;
  const rec = raw as Record<string, unknown>;
  sidebar.width = typeof rec['width'] === 'number' ? (rec['width'] as number) : fallback.width;
  sidebar.collapsed = rec['collapsed'] === true;
  if (sidebar.children.length === 0) sidebar.children = fallback.children;
  return sidebar;
}

/** Tolerant parse; returns null when `raw` is unusable (caller uses default). */
export function parseWorkspaceLayout(raw: unknown): WorkspaceLayout | null {
  if (!isRecord(raw)) return null;
  const def = createDefaultLayout();
  const mainNode = coerceNode(raw['main']);
  const main =
    mainNode && mainNode.type === 'split'
      ? mainNode
      : mainNode // wrap a bare tabs/leaf into a split (defensive)
        ? { id: genId(), type: 'split' as const, direction: 'vertical' as const, children: [mainNode] }
        : def.main;
  const layout: WorkspaceLayout = {
    main,
    left: coerceSidebar(raw['left'], def.left),
    right: coerceSidebar(raw['right'], def.right),
    active: typeof raw['active'] === 'string' ? (raw['active'] as string) : null,
    lastOpenFiles: Array.isArray(raw['lastOpenFiles'])
      ? (raw['lastOpenFiles'] as unknown[]).filter((f): f is string => typeof f === 'string')
      : [],
  };
  return layout;
}
