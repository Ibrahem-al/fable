/**
 * W5d canvas — pure board logic tests (node env). Covers the unit-testable bar
 * from MODULES §W5d: serialization round-trip incl. unknown keys, geometry /
 * hit-testing, edge-side resolution, and the undo stack.
 */
import { describe, expect, it } from 'vitest';
import { parseCanvas, serializeCanvas, edgeEnds } from '../canvas-format';
import type { CanvasData } from '../canvas-format';
import {
  UndoStack,
  addNode,
  applyResize,
  autoSides,
  bezierMid,
  cloneCanvas,
  duplicateNodes,
  fitViewport,
  groupMembers,
  hitTestNode,
  makeEdge,
  makeTextNode,
  marqueeSelect,
  moveNodes,
  movingSet,
  nodesBBox,
  removeElements,
  resolveEdge,
  screenToBoard,
  setColor,
  sideAnchor,
  zoomAbout,
} from '../board';

function board(): CanvasData {
  return parseCanvas(
    JSON.stringify({
      nodes: [
        { id: 'grp', type: 'group', x: -50, y: -50, width: 400, height: 400, label: 'G' },
        { id: 'a', type: 'text', x: 0, y: 0, width: 100, height: 60, text: 'A' },
        { id: 'b', type: 'text', x: 260, y: 0, width: 100, height: 60, text: 'B' },
      ],
      edges: [{ id: 'e1', fromNode: 'a', toNode: 'b' }],
    }),
  );
}

describe('canvas-format round-trip', () => {
  it('preserves unknown fields at every level and stable key order', () => {
    const raw = JSON.stringify(
      {
        nodes: [
          { id: 'n1', type: 'text', x: 0, y: 0, width: 100, height: 50, text: 'hi', styleAttributes: { a: 1 } },
        ],
        edges: [{ id: 'x', fromNode: 'n1', toNode: 'n1', freshEdgeKey: true }],
        metadata: { version: '1.0-future' },
      },
      null,
      2,
    ) + '\n';
    const parsed = parseCanvas(raw);
    // unknown fields survive on nodes, edges, and top-level
    expect((parsed.nodes[0] as Record<string, unknown>)['styleAttributes']).toEqual({ a: 1 });
    expect((parsed.edges[0] as Record<string, unknown>)['freshEdgeKey']).toBe(true);
    expect((parsed as Record<string, unknown>)['metadata']).toEqual({ version: '1.0-future' });
    // byte-identical serialization (2-space + trailing newline, key order kept)
    expect(serializeCanvas(parsed)).toBe(raw);
  });

  it('moving a node changes only x/y in the serialized diff', () => {
    const data = board();
    const before = serializeCanvas(data);
    const moved = moveNodes(data, new Set(['a']), 5, 7);
    const after = serializeCanvas(moved);
    // the only textual differences are the x and y numbers of node "a"
    const diff = after.split('\n').filter((l, i) => l !== before.split('\n')[i]);
    expect(diff.join('\n')).toContain('"x": 5');
    expect(diff.join('\n')).toContain('"y": 7');
    expect(diff.every((l) => /"[xy]":/.test(l))).toBe(true);
  });

  it('tolerates garbage and empty input', () => {
    expect(parseCanvas('not json').nodes).toEqual([]);
    expect(parseCanvas('').edges).toEqual([]);
    expect(serializeCanvas(parseCanvas('{}'))).toBe('{\n  "nodes": [],\n  "edges": []\n}\n');
  });

  it('applies default arrow ends per spec', () => {
    expect(edgeEnds({ id: 'e', fromNode: 'a', toNode: 'b' })).toEqual({ fromEnd: 'none', toEnd: 'arrow' });
    expect(edgeEnds({ id: 'e', fromNode: 'a', toNode: 'b', fromEnd: 'arrow', toEnd: 'none' })).toEqual({
      fromEnd: 'arrow',
      toEnd: 'none',
    });
  });
});

describe('geometry + hit testing', () => {
  it('returns the topmost card, groups yield to cards', () => {
    const data = board();
    // point inside card "a" (also inside the group) -> card wins
    expect(hitTestNode(data, { x: 10, y: 10 })?.id).toBe('a');
    // point inside the group but not any card -> group
    expect(hitTestNode(data, { x: 200, y: 300 })?.id).toBe('grp');
    // empty space
    expect(hitTestNode(data, { x: 9999, y: 9999 })).toBeNull();
  });

  it('marquee selects intersecting cards and fully-enclosed groups', () => {
    const data = board();
    // a box over both cards but not enclosing the group
    expect(new Set(marqueeSelect(data, { x: -10, y: -10, w: 380, h: 80 }))).toEqual(
      new Set(['a', 'b']),
    );
    // a box enclosing everything includes the group
    expect(marqueeSelect(data, { x: -100, y: -100, w: 600, h: 600 })).toContain('grp');
  });

  it('computes the bbox and a fitting viewport', () => {
    const bbox = nodesBBox(board().nodes)!;
    expect(bbox).toEqual({ x: -50, y: -50, w: 410, h: 400 });
    const vp = fitViewport(bbox, 800, 600);
    // center of bbox maps to center of viewport
    const c = { x: bbox.x + bbox.w / 2, y: bbox.y + bbox.h / 2 };
    expect(c.x * vp.scale + vp.tx).toBeCloseTo(400, 5);
    expect(c.y * vp.scale + vp.ty).toBeCloseTo(300, 5);
  });

  it('screenToBoard inverts the viewport transform', () => {
    const vp = { tx: 100, ty: 50, scale: 2 };
    const p = screenToBoard(vp, 300, 250);
    expect(p).toEqual({ x: 100, y: 100 });
  });

  it('zoomAbout keeps the focal point stationary', () => {
    const vp = { tx: 0, ty: 0, scale: 1 };
    const next = zoomAbout(vp, 200, 200, 2);
    // board point under (200,200) before and after must render at (200,200)
    const boardPt = screenToBoard(vp, 200, 200);
    expect(boardPt.x * next.scale + next.tx).toBeCloseTo(200, 5);
    expect(boardPt.y * next.scale + next.ty).toBeCloseTo(200, 5);
  });
});

describe('group membership + moving set', () => {
  it('finds member cards by center containment', () => {
    // both cards' centers are inside the group rect (-50..350)
    expect(new Set(groupMembers(board(), 'grp'))).toEqual(new Set(['a', 'b']));
  });

  it('dragging a group expands to include its members', () => {
    const set = movingSet(board(), ['grp']);
    expect(set.has('grp') && set.has('a') && set.has('b')).toBe(true);
  });
});

describe('edge side resolution + routing', () => {
  it('auto-picks facing sides by relative position', () => {
    // b is to the right of a
    expect(autoSides({ x: 0, y: 0, w: 100, h: 60 }, { x: 260, y: 0, w: 100, h: 60 })).toEqual({
      fromSide: 'right',
      toSide: 'left',
    });
    // below
    expect(autoSides({ x: 0, y: 0, w: 100, h: 60 }, { x: 0, y: 300, w: 100, h: 60 })).toEqual({
      fromSide: 'bottom',
      toSide: 'top',
    });
  });

  it('honors explicit sides and resolves anchors on the border', () => {
    const data = board();
    const geo = resolveEdge(data, { id: 'e', fromNode: 'a', fromSide: 'right', toNode: 'b', toSide: 'left' })!;
    expect(geo.a).toEqual(sideAnchor({ x: 0, y: 0, w: 100, h: 60 }, 'right')); // (100,30)
    expect(geo.b).toEqual(sideAnchor({ x: 260, y: 0, w: 100, h: 60 }, 'left')); // (260,30)
    expect(geo.path.startsWith('M 100 30 C')).toBe(true);
    // midpoint lies between the two anchors
    const mid = bezierMid(geo.a, geo.aSide, geo.b, geo.bSide);
    expect(mid.x).toBeGreaterThan(100);
    expect(mid.x).toBeLessThan(260);
  });

  it('returns null for a dangling edge', () => {
    expect(resolveEdge(board(), { id: 'e', fromNode: 'ghost', toNode: 'b' })).toBeNull();
  });
});

describe('resize math', () => {
  it('grows from the SE handle and honors the minimum size', () => {
    expect(applyResize({ x: 0, y: 0, w: 100, h: 60 }, 'se', 40, 20)).toEqual({ x: 0, y: 0, w: 140, h: 80 });
    expect(applyResize({ x: 0, y: 0, w: 100, h: 60 }, 'se', -400, -400).w).toBe(60); // min width
  });

  it('anchors the opposite corner when dragging NW', () => {
    // dragging NW by (+20,+10) moves x/y and shrinks w/h
    expect(applyResize({ x: 0, y: 0, w: 100, h: 60 }, 'nw', 20, 10)).toEqual({ x: 20, y: 10, w: 80, h: 50 });
  });
});

describe('mutations', () => {
  it('adds, colors, and removes with cascade', () => {
    let data = board();
    const n = makeTextNode(500, 500, 'C');
    data = addNode(data, n);
    expect(data.nodes).toHaveLength(4);

    data = setColor(data, new Set(['a']), new Set(['e1']), '3');
    expect(data.nodes.find((x) => x.id === 'a')?.color).toBe('3');
    expect(data.edges.find((x) => x.id === 'e1')?.color).toBe('3');
    data = setColor(data, new Set(['a']), new Set(), undefined);
    expect('color' in (data.nodes.find((x) => x.id === 'a') as object)).toBe(false);

    // removing node "a" cascades to edge e1
    data = removeElements(data, new Set(['a']), new Set());
    expect(data.nodes.find((x) => x.id === 'a')).toBeUndefined();
    expect(data.edges.find((x) => x.id === 'e1')).toBeUndefined();
  });

  it('duplicates nodes and interior edges with fresh ids', () => {
    const { data, newNodeIds } = duplicateNodes(board(), new Set(['a', 'b']), 10, 10);
    expect(newNodeIds).toHaveLength(2);
    expect(data.nodes).toHaveLength(5);
    // the edge between a and b was duplicated too
    expect(data.edges).toHaveLength(2);
    expect(data.edges[1]!.id).not.toBe('e1');
  });

  it('makeEdge omits toSide when not provided (default arrow applies later)', () => {
    const e = makeEdge('a', 'right', 'b');
    expect(e.fromSide).toBe('right');
    expect('toSide' in e).toBe(false);
    expect(edgeEnds(e).toEnd).toBe('arrow');
  });
});

describe('UndoStack', () => {
  it('undoes and redoes snapshots without losing unknown fields', () => {
    const stack = new UndoStack();
    const s0 = board();
    expect(stack.canUndo()).toBe(false);

    stack.push(s0);
    const s1 = moveNodes(s0, new Set(['a']), 100, 0);
    expect(stack.canUndo()).toBe(true);

    const back = stack.undo(s1)!;
    expect(back.nodes.find((n) => n.id === 'a')?.x).toBe(0); // restored
    expect(stack.canRedo()).toBe(true);

    const fwd = stack.redo(back)!;
    expect(fwd.nodes.find((n) => n.id === 'a')?.x).toBe(100);
  });

  it('push clears the redo branch', () => {
    const stack = new UndoStack();
    const s0 = board();
    stack.push(s0);
    const s1 = moveNodes(s0, new Set(['a']), 10, 0);
    stack.undo(s1);
    expect(stack.canRedo()).toBe(true);
    stack.push(s0); // a new edit
    expect(stack.canRedo()).toBe(false);
  });

  it('cloneCanvas is a deep, order-preserving copy', () => {
    const a = board();
    const b = cloneCanvas(a);
    expect(b).not.toBe(a);
    expect(b.nodes[0]).not.toBe(a.nodes[0]);
    expect(serializeCanvas(b)).toBe(serializeCanvas(a));
  });
});
