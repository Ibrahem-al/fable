/**
 * Canvas board math + model helpers — OWNER: W5d canvas.
 *
 * PURE, DOM-free logic so it is unit-testable in the `node` vitest env:
 * geometry, hit-testing (z-order = array order), edge side-resolution + curved
 * routing, group membership, resize math, id generation, order-preserving clone,
 * and the in-memory undo/redo stack. The React view (canvas-view.tsx) wires
 * these to pointer events; nothing here touches the DOM or React.
 */
import type { OpenFileOptions } from '@/core/types';
import type { CanvasData, CanvasEdge, CanvasNode } from './canvas-format';

export type Side = 'top' | 'right' | 'bottom' | 'left';
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface Point {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Board→screen mapping: screen = board * scale + t. */
export interface Viewport {
  tx: number;
  ty: number;
  scale: number;
}

export const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left'];

/** The 6 JSON Canvas presets, mapped to the tokens.css `--canvas-color-N`. */
export const CANVAS_PRESETS: ReadonlyArray<{ value: string; name: string }> = [
  { value: '1', name: 'red' },
  { value: '2', name: 'orange' },
  { value: '3', name: 'yellow' },
  { value: '4', name: 'green' },
  { value: '5', name: 'cyan' },
  { value: '6', name: 'purple' },
];

/** Default card sizes (px, board units) for freshly created nodes. */
export const DEFAULTS = {
  text: { width: 250, height: 60 },
  file: { width: 400, height: 400 },
  link: { width: 400, height: 400 },
  group: { width: 400, height: 400 },
  minW: 60,
  minH: 40,
} as const;

/* -------------------------------------------------------------------------- */
/* ids + order-preserving clone                                               */
/* -------------------------------------------------------------------------- */

/** 16 lowercase hex chars, matching Obsidian's canvas node/edge id shape. */
export function genId(): string {
  const bytes = new Uint8Array(8);
  const g = globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => void } };
  if (g.crypto?.getRandomValues) g.crypto.getRandomValues(bytes);
  else for (let i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 256);
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

/**
 * Deep clone that preserves object key insertion order (undo snapshots must not
 * reshuffle unknown fields). structuredClone keeps own-enumerable key order for
 * plain JSON; a JSON round-trip is the fallback.
 */
export function cloneCanvas(data: CanvasData): CanvasData {
  const sc = (globalThis as { structuredClone?: <T>(v: T) => T }).structuredClone;
  if (sc) return sc(data);
  return JSON.parse(JSON.stringify(data)) as CanvasData;
}

/* -------------------------------------------------------------------------- */
/* geometry                                                                   */
/* -------------------------------------------------------------------------- */

export function nodeRect(n: CanvasNode): Rect {
  return { x: n.x, y: n.y, w: n.width, h: n.height };
}

export function rectContains(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** True when `outer` fully contains `inner`. */
export function rectWithin(inner: Rect, outer: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

export function rectCenter(r: Rect): Point {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/** Normalize a rect from two corner points (marquee). */
export function rectFromPoints(a: Point, b: Point): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

/** Axis-aligned bounding box of all nodes (null when empty). */
export function nodesBBox(nodes: readonly CanvasNode[]): Rect | null {
  if (nodes.length === 0) return null;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.width);
    maxY = Math.max(maxY, n.y + n.height);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/* -------------------------------------------------------------------------- */
/* viewport transforms                                                        */
/* -------------------------------------------------------------------------- */

export function screenToBoard(vp: Viewport, sx: number, sy: number): Point {
  return { x: (sx - vp.tx) / vp.scale, y: (sy - vp.ty) / vp.scale };
}

export function boardToScreen(vp: Viewport, p: Point): Point {
  return { x: p.x * vp.scale + vp.tx, y: p.y * vp.scale + vp.ty };
}

/** Fit a board bbox into a viewport of `vw`×`vh` px with margin, clamped scale. */
export function fitViewport(
  bbox: Rect | null,
  vw: number,
  vh: number,
  margin = 60,
): Viewport {
  if (!bbox || bbox.w === 0 || bbox.h === 0) {
    // Empty board: center the origin at 1:1.
    return { tx: vw / 2, ty: vh / 2, scale: 1 };
  }
  const scale = Math.max(
    0.1,
    Math.min(2, Math.min((vw - margin * 2) / bbox.w, (vh - margin * 2) / bbox.h)),
  );
  const c = rectCenter(bbox);
  return { tx: vw / 2 - c.x * scale, ty: vh / 2 - c.y * scale, scale };
}

/** Zoom about a screen-space focal point (keeps that point stationary). */
export function zoomAbout(vp: Viewport, focusX: number, focusY: number, factor: number): Viewport {
  const scale = Math.max(0.1, Math.min(4, vp.scale * factor));
  const k = scale / vp.scale;
  return {
    scale,
    tx: focusX - (focusX - vp.tx) * k,
    ty: focusY - (focusY - vp.ty) * k,
  };
}

/* -------------------------------------------------------------------------- */
/* hit-testing (z-order = array order: last node is on top)                   */
/* -------------------------------------------------------------------------- */

/**
 * Topmost node at a board point. Cards (text/file/link) always win over groups
 * even when a group is painted above them, so clicking inside a group's empty
 * area selects the group while clicking a card selects the card.
 */
export function hitTestNode(data: CanvasData, p: Point): CanvasNode | null {
  let group: CanvasNode | null = null;
  for (let i = data.nodes.length - 1; i >= 0; i--) {
    const n = data.nodes[i]!;
    if (!rectContains(nodeRect(n), p)) continue;
    if (n.type === 'group') {
      if (!group) group = n;
      continue;
    }
    return n;
  }
  return group;
}

/** Nodes selected by a marquee: cards that intersect, groups fully enclosed. */
export function marqueeSelect(data: CanvasData, box: Rect): string[] {
  const out: string[] = [];
  for (const n of data.nodes) {
    const r = nodeRect(n);
    if (n.type === 'group') {
      if (rectWithin(r, box)) out.push(n.id);
    } else if (rectsIntersect(r, box)) {
      out.push(n.id);
    }
  }
  return out;
}

/**
 * Ids of the cards visually inside a group (used so moving a group drags its
 * members). A node counts as a member when its center lies within the group.
 * Groups and the group itself are excluded.
 */
export function groupMembers(data: CanvasData, groupId: string): string[] {
  const group = data.nodes.find((n) => n.id === groupId);
  if (!group || group.type !== 'group') return [];
  const gr = nodeRect(group);
  const out: string[] = [];
  for (const n of data.nodes) {
    if (n.id === groupId || n.type === 'group') continue;
    if (rectContains(gr, rectCenter(nodeRect(n)))) out.push(n.id);
  }
  return out;
}

/** Expand a selection so any selected group also drags its members. */
export function movingSet(data: CanvasData, selection: readonly string[]): Set<string> {
  const set = new Set(selection);
  for (const id of selection) {
    const n = data.nodes.find((x) => x.id === id);
    if (n?.type === 'group') for (const m of groupMembers(data, id)) set.add(m);
  }
  return set;
}

/* -------------------------------------------------------------------------- */
/* edge sides + curved routing                                                */
/* -------------------------------------------------------------------------- */

export function sideAnchor(r: Rect, side: Side): Point {
  switch (side) {
    case 'top':
      return { x: r.x + r.w / 2, y: r.y };
    case 'bottom':
      return { x: r.x + r.w / 2, y: r.y + r.h };
    case 'left':
      return { x: r.x, y: r.y + r.h / 2 };
    case 'right':
      return { x: r.x + r.w, y: r.y + r.h / 2 };
  }
}

/** Outward unit normal for a side. */
export function sideDir(side: Side): Point {
  switch (side) {
    case 'top':
      return { x: 0, y: -1 };
    case 'bottom':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
      return { x: 1, y: 0 };
  }
}

/** Pick the two facing sides for an edge between two rects. */
export function autoSides(from: Rect, to: Rect): { fromSide: Side; toSide: Side } {
  const a = rectCenter(from);
  const b = rectCenter(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { fromSide: 'right', toSide: 'left' } : { fromSide: 'left', toSide: 'right' };
  }
  return dy >= 0 ? { fromSide: 'bottom', toSide: 'top' } : { fromSide: 'top', toSide: 'bottom' };
}

export interface EdgeGeometry {
  a: Point;
  aSide: Side;
  b: Point;
  bSide: Side;
  path: string;
  mid: Point;
}

/** Resolve concrete endpoints + a curved path for an edge, or null if dangling. */
export function resolveEdge(data: CanvasData, edge: CanvasEdge): EdgeGeometry | null {
  const from = data.nodes.find((n) => n.id === edge.fromNode);
  const to = data.nodes.find((n) => n.id === edge.toNode);
  if (!from || !to) return null;
  const fr = nodeRect(from);
  const tr = nodeRect(to);
  const auto = autoSides(fr, tr);
  const aSide = (edge.fromSide as Side | undefined) ?? auto.fromSide;
  const bSide = (edge.toSide as Side | undefined) ?? auto.toSide;
  const a = sideAnchor(fr, aSide);
  const b = sideAnchor(tr, bSide);
  return { a, aSide, b, bSide, path: bezierPath(a, aSide, b, bSide), mid: bezierMid(a, aSide, b, bSide) };
}

function controls(a: Point, aSide: Side, b: Point, bSide: Side): { c1: Point; c2: Point } {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const k = Math.max(40, dist * 0.4);
  const da = sideDir(aSide);
  const db = sideDir(bSide);
  return {
    c1: { x: a.x + da.x * k, y: a.y + da.y * k },
    c2: { x: b.x + db.x * k, y: b.y + db.y * k },
  };
}

/** Cubic-bezier SVG path leaving each endpoint perpendicular to its side. */
export function bezierPath(a: Point, aSide: Side, b: Point, bSide: Side): string {
  const { c1, c2 } = controls(a, aSide, b, bSide);
  return `M ${a.x} ${a.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`;
}

/** Point at t=0.5 on the edge curve (for label placement). */
export function bezierMid(a: Point, aSide: Side, b: Point, bSide: Side): Point {
  const { c1, c2 } = controls(a, aSide, b, bSide);
  // De Casteljau at t=0.5 == (a + 3 c1 + 3 c2 + b) / 8
  return {
    x: (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8,
    y: (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8,
  };
}

/**
 * Triangle points (SVG `points` attr) for an arrowhead sitting on the outside of
 * `tip`, pointing into the node along the inward normal of `side`.
 */
export function arrowPoints(tip: Point, side: Side, size = 9): string {
  const d = sideDir(side); // outward
  const perp = { x: -d.y, y: d.x };
  const base = { x: tip.x + d.x * size, y: tip.y + d.y * size };
  const w = size * 0.6;
  const p1 = { x: base.x + perp.x * w, y: base.y + perp.y * w };
  const p2 = { x: base.x - perp.x * w, y: base.y - perp.y * w };
  return `${tip.x},${tip.y} ${p1.x},${p1.y} ${p2.x},${p2.y}`;
}

/* -------------------------------------------------------------------------- */
/* resize                                                                     */
/* -------------------------------------------------------------------------- */

/** Apply a drag delta to one resize handle, honoring a minimum size. */
export function applyResize(
  rect: Rect,
  handle: Handle,
  dx: number,
  dy: number,
  minW = DEFAULTS.minW,
  minH = DEFAULTS.minH,
): Rect {
  let { x, y, w, h } = rect;
  const west = handle.includes('w');
  const east = handle.includes('e');
  const north = handle.startsWith('n');
  const south = handle.startsWith('s');

  if (east) w = Math.max(minW, rect.w + dx);
  if (west) {
    const nw = Math.max(minW, rect.w - dx);
    x = rect.x + (rect.w - nw);
    w = nw;
  }
  if (south) h = Math.max(minH, rect.h + dy);
  if (north) {
    const nh = Math.max(minH, rect.h - dy);
    y = rect.y + (rect.h - nh);
    h = nh;
  }
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

/* -------------------------------------------------------------------------- */
/* open-in-workspace modifier mapping                                         */
/* -------------------------------------------------------------------------- */

export interface ClickModifiers {
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
}

/** Map a modifier combo to workspace open options (digest-ui §1.6). */
export function openOptions(m: ClickModifiers): OpenFileOptions {
  const primary = m.ctrl || m.meta;
  if (primary && m.alt) return { split: 'right', active: true };
  if (primary) return { newTab: true, active: true };
  return { active: true };
}

/* -------------------------------------------------------------------------- */
/* undo / redo (in-memory command stack)                                      */
/* -------------------------------------------------------------------------- */

/**
 * Snapshot-based undo stack. Call `push(prev)` with the pre-mutation state right
 * before applying a change; `undo(current)`/`redo(current)` return the state to
 * switch to (or null). Each entry is a full CanvasData snapshot — canvases are
 * small, so this is simpler and more robust than diff commands, and it keeps
 * unknown fields intact via order-preserving clones.
 */
export class UndoStack {
  private past: CanvasData[] = [];
  private future: CanvasData[] = [];
  constructor(private limit = 200) {}

  push(prev: CanvasData): void {
    this.past.push(cloneCanvas(prev));
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  undo(current: CanvasData): CanvasData | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(cloneCanvas(current));
    return prev;
  }

  redo(current: CanvasData): CanvasData | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(cloneCanvas(current));
    return next;
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }
  canRedo(): boolean {
    return this.future.length > 0;
  }
  clear(): void {
    this.past = [];
    this.future = [];
  }
}

/* -------------------------------------------------------------------------- */
/* mutations (return NEW CanvasData; unchanged nodes keep identity, and every   */
/* object spread preserves key order so unknown fields survive round-trip)     */
/* -------------------------------------------------------------------------- */

/** Replace nodes/edges arrays while preserving unknown top-level keys + order. */
function withGraph(data: CanvasData, nodes: CanvasNode[], edges: CanvasEdge[]): CanvasData {
  return { ...data, nodes, edges };
}

/** Move a set of nodes by (dx,dy). Only x/y change on touched nodes. */
export function moveNodes(data: CanvasData, ids: Set<string>, dx: number, dy: number): CanvasData {
  const nodes = data.nodes.map((n) =>
    ids.has(n.id) ? { ...n, x: Math.round(n.x + dx), y: Math.round(n.y + dy) } : n,
  );
  return withGraph(data, nodes, data.edges);
}

/** Resize one node to a new rect. */
export function resizeNode(data: CanvasData, id: string, rect: Rect): CanvasData {
  const nodes = data.nodes.map((n) =>
    n.id === id ? { ...n, x: rect.x, y: rect.y, width: rect.w, height: rect.h } : n,
  );
  return withGraph(data, nodes, data.edges);
}

/** Set (or clear) color on the given nodes and edges. */
export function setColor(
  data: CanvasData,
  nodeIds: Set<string>,
  edgeIds: Set<string>,
  color: string | undefined,
): CanvasData {
  const apply = <T extends { id: string; color?: string }>(o: T, on: boolean): T => {
    if (!on) return o;
    const next = { ...o };
    if (color === undefined) delete next.color;
    else next.color = color;
    return next;
  };
  const nodes = data.nodes.map((n) => apply(n, nodeIds.has(n.id)));
  const edges = data.edges.map((e) => apply(e, edgeIds.has(e.id)));
  return withGraph(data, nodes as CanvasNode[], edges);
}

/** Append a node (drawn on top). */
export function addNode(data: CanvasData, node: CanvasNode): CanvasData {
  return withGraph(data, [...data.nodes, node], data.edges);
}

/** Append an edge. */
export function addEdge(data: CanvasData, edge: CanvasEdge): CanvasData {
  return withGraph(data, data.nodes, [...data.edges, edge]);
}

/** Remove nodes + edges by id; any edge touching a removed node is also dropped. */
export function removeElements(
  data: CanvasData,
  nodeIds: Set<string>,
  edgeIds: Set<string>,
): CanvasData {
  const nodes = data.nodes.filter((n) => !nodeIds.has(n.id));
  const edges = data.edges.filter(
    (e) => !edgeIds.has(e.id) && !nodeIds.has(e.fromNode) && !nodeIds.has(e.toNode),
  );
  return withGraph(data, nodes, edges);
}

/** Patch arbitrary fields on one node (e.g. text/label/file), preserving order. */
export function patchNode(data: CanvasData, id: string, patch: Partial<CanvasNode>): CanvasData {
  const nodes = data.nodes.map((n) => (n.id === id ? ({ ...n, ...patch } as CanvasNode) : n));
  return withGraph(data, nodes, data.edges);
}

/** Patch arbitrary fields on one edge. */
export function patchEdge(data: CanvasData, id: string, patch: Partial<CanvasEdge>): CanvasData {
  const edges = data.edges.map((e) => (e.id === id ? { ...e, ...patch } : e));
  return withGraph(data, data.nodes, edges);
}

/**
 * Duplicate the given nodes (and any edges wholly between them) with fresh ids,
 * offset by (dx,dy). Returns the new data plus the ids of the created nodes so
 * the caller can reselect them.
 */
export function duplicateNodes(
  data: CanvasData,
  ids: Set<string>,
  dx = 24,
  dy = 24,
): { data: CanvasData; newNodeIds: string[] } {
  const idMap = new Map<string, string>();
  const clones: CanvasNode[] = [];
  for (const n of data.nodes) {
    if (!ids.has(n.id)) continue;
    const nid = genId();
    idMap.set(n.id, nid);
    clones.push({ ...n, id: nid, x: Math.round(n.x + dx), y: Math.round(n.y + dy) } as CanvasNode);
  }
  const edgeClones: CanvasEdge[] = [];
  for (const e of data.edges) {
    if (idMap.has(e.fromNode) && idMap.has(e.toNode)) {
      edgeClones.push({ ...e, id: genId(), fromNode: idMap.get(e.fromNode)!, toNode: idMap.get(e.toNode)! });
    }
  }
  return {
    data: withGraph(data, [...data.nodes, ...clones], [...data.edges, ...edgeClones]),
    newNodeIds: clones.map((c) => c.id),
  };
}

/* -------------------------------------------------------------------------- */
/* node factories (canonical key order for new elements)                      */
/* -------------------------------------------------------------------------- */

export function makeTextNode(x: number, y: number, text = '', color?: string): CanvasNode {
  const base = {
    id: genId(),
    type: 'text' as const,
    x: Math.round(x),
    y: Math.round(y),
    width: DEFAULTS.text.width,
    height: DEFAULTS.text.height,
    ...(color ? { color } : {}),
    text,
  };
  return base as CanvasNode;
}

export function makeFileNode(x: number, y: number, file: string, subpath?: string): CanvasNode {
  return {
    id: genId(),
    type: 'file',
    x: Math.round(x),
    y: Math.round(y),
    width: DEFAULTS.file.width,
    height: DEFAULTS.file.height,
    file,
    ...(subpath ? { subpath } : {}),
  } as CanvasNode;
}

export function makeLinkNode(x: number, y: number, url: string): CanvasNode {
  return {
    id: genId(),
    type: 'link',
    x: Math.round(x),
    y: Math.round(y),
    width: DEFAULTS.link.width,
    height: DEFAULTS.link.height,
    url,
  } as CanvasNode;
}

export function makeGroupNode(x: number, y: number, label = 'Group'): CanvasNode {
  return {
    id: genId(),
    type: 'group',
    x: Math.round(x),
    y: Math.round(y),
    width: DEFAULTS.group.width,
    height: DEFAULTS.group.height,
    label,
  } as CanvasNode;
}

export function makeEdge(
  fromNode: string,
  fromSide: Side,
  toNode: string,
  toSide?: Side,
): CanvasEdge {
  return {
    id: genId(),
    fromNode,
    fromSide,
    toNode,
    ...(toSide ? { toSide } : {}),
  };
}
