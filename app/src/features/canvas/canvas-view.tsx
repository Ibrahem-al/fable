/**
 * Canvas view — OWNER: W5d canvas. The registered view for `.canvas` files:
 * an infinite pan/zoom board over JSON Canvas 1.0 data.
 *
 * Rendering: one CSS-transformed "world" layer holds groups, an SVG edge
 * overlay, and the node cards (DOM order == JSON array order == z-order).
 * Interaction chrome (selection outline, resize handles, edge ports, marquee,
 * pending edge) is counter-scaled so it stays constant on screen.
 *
 * Persistence: parseCanvas on load, debounced serializeCanvas write-back. All
 * mutations go through board.ts helpers that spread existing objects, so unknown
 * fields survive and a move touches only x/y — the round-trip law. External
 * edits to the .canvas file are reflected live (guarded against our own writes).
 * Undo/redo is an in-memory snapshot stack (board.ts UndoStack).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Globe, HelpCircle, Maximize, Trash2, Type, ZoomIn, ZoomOut } from 'lucide-react';
import type { App, TFile, ViewDefinition, ViewProps, VaultPath } from '@/core/types';
import { pathBasename } from '@/core/paths';
import { useApp } from '@/ui/app-context';
import { parseCanvas, serializeCanvas, canvasColorToCss } from './canvas-format';
import type { CanvasData } from './canvas-format';
import {
  CANVAS_PRESETS,
  DEFAULTS,
  UndoStack,
  addEdge,
  addNode,
  applyResize,
  autoSides,
  bezierPath,
  duplicateNodes,
  fitViewport,
  hitTestNode,
  makeEdge,
  makeFileNode,
  makeGroupNode,
  makeLinkNode,
  makeTextNode,
  marqueeSelect,
  moveNodes,
  movingSet,
  nodeRect,
  nodesBBox,
  openOptions,
  patchEdge,
  patchNode,
  rectFromPoints,
  removeElements,
  resizeNode,
  screenToBoard,
  setColor,
  sideAnchor,
  zoomAbout,
} from './board';
import type { Handle, Point, Side, Viewport } from './board';
import { NodeView } from './cards';
import type { NodeCallbacks } from './cards';
import { EdgeLabels, EdgeLayer } from './edges';
import type { PendingEdge } from './edges';

const SAVE_DEBOUNCE = 600;

function attachDrag(onMove: (e: PointerEvent) => void, onUp: (e: PointerEvent) => void): void {
  const move = (e: PointerEvent): void => onMove(e);
  const up = (e: PointerEvent): void => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    onUp(e);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function oppositeSide(s: Side): Side {
  return s === 'top' ? 'bottom' : s === 'bottom' ? 'top' : s === 'left' ? 'right' : 'left';
}

export function CanvasViewComponent({ state }: ViewProps) {
  const app = useApp();
  const filePath = typeof state['file'] === 'string' ? (state['file'] as string) : null;

  const [data, setData] = useState<CanvasData>(() => ({ nodes: [], edges: [] }));
  const [viewport, setViewport] = useState<Viewport>({ tx: 0, ty: 0, scale: 1 });
  const [selNodes, setSelNodes] = useState<ReadonlySet<string>>(new Set());
  const [selEdges, setSelEdges] = useState<ReadonlySet<string>>(new Set());
  const [editingNode, setEditingNode] = useState<string | null>(null);
  const [editingEdge, setEditingEdge] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [pending, setPending] = useState<PendingEdge | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const vpRef = useRef(viewport);
  vpRef.current = viewport;
  const selNodesRef = useRef(selNodes);
  selNodesRef.current = selNodes;
  const selEdgesRef = useRef(selEdges);
  selEdgesRef.current = selEdges;
  const spaceRef = useRef(spaceHeld);
  spaceRef.current = spaceHeld;
  const undo = useRef(new UndoStack()).current;
  const lastSaved = useRef<string>('');
  const fittedRef = useRef(false);

  /* -- load + external reflection ------------------------------------------ */

  useEffect(() => {
    if (!filePath) return;
    let disposed = false;
    const load = async (external: boolean): Promise<void> => {
      const file = app.vault.getFileByPath(filePath);
      if (!file) return;
      let raw = '';
      try {
        raw = await app.vault.cachedRead(file);
      } catch (err) {
        console.error('[fable] canvas read failed', filePath, err);
      }
      if (disposed) return;
      if (external && raw === lastSaved.current) return; // our own write echoed back
      const parsed = parseCanvas(raw);
      lastSaved.current = serializeCanvas(parsed);
      undo.clear();
      setData(parsed);
      if (!fittedRef.current) fitToContent(parsed);
    };
    void load(false);
    const off = app.vault.on('modify', (f) => {
      if (f.path === filePath) void load(true);
    });
    return () => {
      disposed = true;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app, filePath]);

  /* -- debounced save ------------------------------------------------------- */

  useEffect(() => {
    if (!filePath) return;
    const text = serializeCanvas(data);
    if (text === lastSaved.current) return;
    const t = window.setTimeout(() => {
      const file = app.vault.getFileByPath(filePath);
      if (!file) return;
      lastSaved.current = text;
      void app.vault.modify(file, text);
    }, SAVE_DEBOUNCE);
    return () => window.clearTimeout(t);
  }, [app, filePath, data]);

  /* -- coordinate helpers --------------------------------------------------- */

  const toBoard = useCallback((cx: number, cy: number): Point => {
    const el = containerRef.current;
    const r = el ? el.getBoundingClientRect() : ({ left: 0, top: 0 } as DOMRect);
    return screenToBoard(vpRef.current, cx - r.left, cy - r.top);
  }, []);

  const fitToContent = useCallback((d: CanvasData) => {
    const el = containerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width === 0) return;
    fittedRef.current = true;
    setViewport(fitViewport(nodesBBox(d.nodes), r.width, r.height));
  }, []);

  /* -- commit helpers ------------------------------------------------------- */

  const commit = useCallback(
    (next: CanvasData) => {
      undo.push(dataRef.current);
      setData(next);
    },
    [undo],
  );

  const doUndo = useCallback(() => {
    const prev = undo.undo(dataRef.current);
    if (prev) {
      setData(prev);
      setSelNodes(new Set());
      setSelEdges(new Set());
    }
  }, [undo]);

  const doRedo = useCallback(() => {
    const next = undo.redo(dataRef.current);
    if (next) setData(next);
  }, [undo]);

  const deleteSelection = useCallback(() => {
    if (selNodesRef.current.size === 0 && selEdgesRef.current.size === 0) return;
    commit(removeElements(dataRef.current, new Set(selNodesRef.current), new Set(selEdgesRef.current)));
    setSelNodes(new Set());
    setSelEdges(new Set());
  }, [commit]);

  const duplicateSelection = useCallback(() => {
    if (selNodesRef.current.size === 0) return;
    const res = duplicateNodes(dataRef.current, movingSet(dataRef.current, [...selNodesRef.current]));
    commit(res.data);
    setSelNodes(new Set(res.newNodeIds));
    setSelEdges(new Set());
  }, [commit]);

  const applyColor = useCallback(
    (color: string | undefined) => {
      commit(setColor(dataRef.current, new Set(selNodesRef.current), new Set(selEdgesRef.current), color));
    },
    [commit],
  );

  /* -- viewport controls ---------------------------------------------------- */

  const zoomBy = useCallback((factor: number) => {
    const el = containerRef.current;
    const r = el?.getBoundingClientRect();
    const fx = r ? r.width / 2 : 0;
    const fy = r ? r.height / 2 : 0;
    setViewport((vp) => zoomAbout(vp, fx, fy, factor));
  }, []);

  const zoomToSelection = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const sel = dataRef.current.nodes.filter((n) => selNodesRef.current.has(n.id));
    const box = nodesBBox(sel.length ? sel : dataRef.current.nodes);
    setViewport(fitViewport(box, r.width, r.height));
  }, []);

  /* -- wheel: pan + ctrl/space zoom ---------------------------------------- */

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey || spaceRef.current) {
        const r = el.getBoundingClientRect();
        const factor = Math.exp(-e.deltaY * 0.0015);
        setViewport((vp) => zoomAbout(vp, e.clientX - r.left, e.clientY - r.top, factor));
      } else {
        const dx = e.shiftKey ? e.deltaY : e.deltaX;
        const dy = e.shiftKey ? 0 : e.deltaY;
        setViewport((vp) => ({ ...vp, tx: vp.tx - dx, ty: vp.ty - dy }));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  /* -- keyboard ------------------------------------------------------------- */

  const onKeyDown = (e: React.KeyboardEvent): void => {
    const t = e.target as HTMLElement;
    if (t.matches('input, textarea')) return; // editing text — leave keys alone
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === ' ' && !spaceRef.current) {
      setSpaceHeld(true);
      e.preventDefault();
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteSelection();
    } else if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      setSelNodes(new Set(dataRef.current.nodes.map((n) => n.id)));
      setSelEdges(new Set());
    } else if (mod && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      duplicateSelection();
    } else if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      doUndo();
    } else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
      e.preventDefault();
      doRedo();
    } else if (e.key === '1' && e.shiftKey) {
      e.preventDefault();
      fitToContent(dataRef.current);
    } else if (e.key === '2' && e.shiftKey) {
      e.preventDefault();
      zoomToSelection();
    } else if (e.key === 'Escape') {
      setSelNodes(new Set());
      setSelEdges(new Set());
      setEditingNode(null);
      setEditingEdge(null);
    }
  };

  const onKeyUp = (e: React.KeyboardEvent): void => {
    if (e.key === ' ') setSpaceHeld(false);
  };

  /* -- board (empty-space) pointer + double-click + drop ------------------- */

  const startPan = (e: React.PointerEvent | PointerEvent): void => {
    const startVp = vpRef.current;
    const sx = e.clientX;
    const sy = e.clientY;
    attachDrag(
      (ev) => setViewport({ ...startVp, tx: startVp.tx + (ev.clientX - sx), ty: startVp.ty + (ev.clientY - sy) }),
      () => {},
    );
  };

  const onBoardPointerDown = (e: React.PointerEvent): void => {
    containerRef.current?.focus();
    if (e.button === 1 || spaceRef.current) {
      e.preventDefault();
      startPan(e);
      return;
    }
    if (e.button !== 0) return;
    // empty space: marquee-select (deselect first unless shift-extending)
    const additive = e.shiftKey;
    const base = additive ? new Set(selNodesRef.current) : new Set<string>();
    if (!additive) {
      setSelNodes(new Set());
      setSelEdges(new Set());
    }
    setEditingEdge(null);
    const start = toBoard(e.clientX, e.clientY);
    attachDrag(
      (ev) => {
        const cur = toBoard(ev.clientX, ev.clientY);
        const box = rectFromPoints(start, cur);
        setMarquee(box);
        setSelNodes(new Set([...base, ...marqueeSelect(dataRef.current, box)]));
      },
      () => setMarquee(null),
    );
  };

  const onBoardDoubleClick = (e: React.MouseEvent): void => {
    if ((e.target as HTMLElement).closest('.canvas-node')) return;
    const p = toBoard(e.clientX, e.clientY);
    const node = makeTextNode(p.x - DEFAULTS.text.width / 2, p.y - DEFAULTS.text.height / 2, '');
    commit(addNode(dataRef.current, node));
    setSelNodes(new Set([node.id]));
    setSelEdges(new Set());
    setEditingNode(node.id);
  };

  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault();
    const raw = e.dataTransfer.getData('text/plain');
    if (!raw) return;
    const af = app.vault.getAbstractFileByPath(raw);
    if (!af) return; // not a vault path (e.g. a tab drag) — ignore
    const p = toBoard(e.clientX, e.clientY);
    const files: TFile[] =
      af.kind === 'folder' ? app.vault.getFiles().filter((f) => (f.parent ?? '') === af.path) : [app.vault.getFileByPath(raw)!];
    if (files.length === 0 || !files[0]) return;
    let next = dataRef.current;
    const ids: string[] = [];
    files.forEach((f, i) => {
      const node = makeFileNode(p.x + i * 30, p.y + i * 30, f.path);
      ids.push(node.id);
      next = addNode(next, node);
    });
    commit(next);
    setSelNodes(new Set(ids));
    setSelEdges(new Set());
  };

  /* -- node callbacks ------------------------------------------------------- */

  const beginNodeDrag = (id: string, e: React.PointerEvent): void => {
    if (e.button === 1) return; // middle: let it bubble to board for panning
    e.stopPropagation();
    if (e.button !== 0) return;
    containerRef.current?.focus();
    setEditingEdge(null);

    let sel = new Set(selNodesRef.current);
    if (e.shiftKey) {
      sel.has(id) ? sel.delete(id) : sel.add(id);
      setSelNodes(new Set(sel));
      setSelEdges(new Set());
    } else if (!sel.has(id)) {
      sel = new Set([id]);
      setSelNodes(sel);
      setSelEdges(new Set());
    }

    const origin = dataRef.current;
    const start = toBoard(e.clientX, e.clientY);
    const alt = e.altKey;
    let baseline = origin;
    let moving = movingSet(origin, [...sel]);
    let moved = false;

    attachDrag(
      (ev) => {
        const cur = toBoard(ev.clientX, ev.clientY);
        let dx = cur.x - start.x;
        let dy = cur.y - start.y;
        if (ev.shiftKey) {
          if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        if (!moved && Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
        if (!moved) {
          moved = true;
          undo.push(origin);
          if (alt) {
            const res = duplicateNodes(origin, moving, 0, 0);
            baseline = res.data;
            moving = new Set(res.newNodeIds);
            setSelNodes(new Set(res.newNodeIds));
          }
        }
        setData(moveNodes(baseline, moving, dx, dy));
      },
      () => {},
    );
  };

  const onNodeDoubleClick = (id: string, e: React.MouseEvent): void => {
    e.stopPropagation();
    const node = dataRef.current.nodes.find((n) => n.id === id);
    if (!node) return;
    if (node.type === 'text' || node.type === 'group') setEditingNode(id);
    else if (node.type === 'file') openFile(node.file, node.subpath, e);
    else if (node.type === 'link') window.open(node.url, '_blank', 'noopener');
  };

  const beginResize = (id: string, handle: Handle, e: React.PointerEvent): void => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const node = dataRef.current.nodes.find((n) => n.id === id);
    if (!node) return;
    const origin = dataRef.current;
    const startRect = nodeRect(node);
    const start = toBoard(e.clientX, e.clientY);
    let moved = false;
    attachDrag(
      (ev) => {
        const cur = toBoard(ev.clientX, ev.clientY);
        const dx = cur.x - start.x;
        const dy = cur.y - start.y;
        if (!moved && Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
        if (!moved) {
          moved = true;
          undo.push(origin);
        }
        setData(resizeNode(origin, id, applyResize(startRect, handle, dx, dy)));
      },
      () => {},
    );
  };

  const beginEdge = (id: string, side: Side, e: React.PointerEvent): void => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const from = dataRef.current.nodes.find((n) => n.id === id);
    if (!from) return;
    const fromRect = nodeRect(from);
    const a = sideAnchor(fromRect, side);
    let moved = false;

    attachDrag(
      (ev) => {
        const cur = toBoard(ev.clientX, ev.clientY);
        moved = moved || Math.hypot(cur.x - a.x, cur.y - a.y) > 6;
        const hit = hitTestNode(dataRef.current, cur);
        if (hit && hit.id !== id) {
          const auto = autoSides(fromRect, nodeRect(hit));
          const b = sideAnchor(nodeRect(hit), auto.toSide);
          setPending({ path: bezierPath(a, side, b, auto.toSide), toArrow: { point: b, side: auto.toSide } });
        } else {
          const bSide = oppositeSide(side);
          setPending({ path: bezierPath(a, side, cur, bSide), toArrow: { point: cur, side: bSide } });
        }
      },
      (ev) => {
        setPending(null);
        if (!moved) return;
        const cur = toBoard(ev.clientX, ev.clientY);
        const hit = hitTestNode(dataRef.current, cur);
        if (hit && hit.id !== id) {
          const auto = autoSides(fromRect, nodeRect(hit));
          const edge = makeEdge(id, side, hit.id, auto.toSide);
          commit(addEdge(dataRef.current, edge));
          setSelEdges(new Set([edge.id]));
          setSelNodes(new Set());
        } else {
          // drop on empty canvas → create a connected text card
          const node = makeTextNode(cur.x - DEFAULTS.text.width / 2, cur.y - DEFAULTS.text.height / 2, '');
          const edge = makeEdge(id, side, node.id);
          commit(addEdge(addNode(dataRef.current, node), edge));
          setSelNodes(new Set([node.id]));
          setSelEdges(new Set());
          setEditingNode(node.id);
        }
      },
    );
  };

  const openFile = (path: VaultPath, subpath: string | undefined, e: React.MouseEvent): void => {
    const opts = openOptions({ ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey, shift: e.shiftKey });
    void app.workspace.openLinkText((path + (subpath ?? '')) as string, filePath ?? '', opts);
  };

  const commitText = (id: string, value: string): void => {
    setEditingNode(null);
    const node = dataRef.current.nodes.find((n) => n.id === id);
    if (!node) return;
    const patch = node.type === 'group' ? { label: value } : { text: value };
    if ((node.type === 'group' ? node.label : node.text) === value) return; // no-op
    commit(patchNode(dataRef.current, id, patch));
  };

  const commitEdgeLabel = (id: string, value: string): void => {
    setEditingEdge(null);
    const edge = dataRef.current.edges.find((x) => x.id === id);
    if (!edge || (edge.label ?? '') === value) return;
    commit(patchEdge(dataRef.current, id, { label: value || undefined }));
  };

  const onEdgePointerDown = (id: string, e: React.PointerEvent): void => {
    e.stopPropagation();
    if (e.button !== 0) return;
    containerRef.current?.focus();
    if (e.shiftKey) {
      const s = new Set(selEdgesRef.current);
      s.has(id) ? s.delete(id) : s.add(id);
      setSelEdges(s);
    } else {
      setSelEdges(new Set([id]));
      setSelNodes(new Set());
    }
  };

  const cb: NodeCallbacks = {
    onPointerDown: beginNodeDrag,
    onDoubleClick: onNodeDoubleClick,
    onHandleDown: beginResize,
    onPortDown: beginEdge,
    onCommitText: commitText,
    onOpenFile: openFile,
  };

  /* -- creation toolbar ----------------------------------------------------- */

  const centerBoard = (): Point => {
    const el = containerRef.current;
    const r = el?.getBoundingClientRect();
    return toBoard((r?.left ?? 0) + (r?.width ?? 0) / 2, (r?.top ?? 0) + (r?.height ?? 0) / 2);
  };

  const addText = (): void => {
    const p = centerBoard();
    const node = makeTextNode(p.x - DEFAULTS.text.width / 2, p.y - DEFAULTS.text.height / 2, '');
    commit(addNode(dataRef.current, node));
    setSelNodes(new Set([node.id]));
    setEditingNode(node.id);
  };
  const addGroup = (): void => {
    const p = centerBoard();
    const node = makeGroupNode(p.x - DEFAULTS.group.width / 2, p.y - DEFAULTS.group.height / 2);
    commit(addNode(dataRef.current, node));
    setSelNodes(new Set([node.id]));
  };
  const addLink = (): void => {
    const url = window.prompt('Web page URL');
    if (!url) return;
    const p = centerBoard();
    const node = makeLinkNode(p.x - DEFAULTS.link.width / 2, p.y - DEFAULTS.link.height / 2, url);
    commit(addNode(dataRef.current, node));
    setSelNodes(new Set([node.id]));
  };

  if (!filePath) {
    return <div className="fable-view-placeholder u-muted">No canvas file in this leaf.</div>;
  }

  const hasSelection = selNodes.size > 0 || selEdges.size > 0;
  const onlyNode = selNodes.size === 1 && selEdges.size === 0 ? [...selNodes][0] : null;

  return (
    <div
      ref={containerRef}
      className={`canvas-view${spaceHeld ? ' is-space' : ''}`}
      tabIndex={0}
      onPointerDown={onBoardPointerDown}
      onDoubleClick={onBoardDoubleClick}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        className="canvas-world"
        style={{ transform: `translate(${viewport.tx}px, ${viewport.ty}px) scale(${viewport.scale})` }}
      >
        {/* groups first (bottom), then edges, then cards (top) — z-order = array order */}
        {data.nodes
          .filter((n) => n.type === 'group')
          .map((n) => (
            <NodeView
              key={n.id}
              node={n}
              scale={viewport.scale}
              sourcePath={filePath}
              selected={selNodes.has(n.id)}
              showHandles={onlyNode === n.id}
              editing={editingNode === n.id}
              cb={cb}
            />
          ))}

        <EdgeLayer data={data} scale={viewport.scale} selected={selEdges} onEdgePointerDown={onEdgePointerDown} pending={pending} />

        {data.nodes
          .filter((n) => n.type !== 'group')
          .map((n) => (
            <NodeView
              key={n.id}
              node={n}
              scale={viewport.scale}
              sourcePath={filePath}
              selected={selNodes.has(n.id)}
              showHandles={onlyNode === n.id}
              editing={editingNode === n.id}
              cb={cb}
            />
          ))}

        <EdgeLabels
          data={data}
          scale={viewport.scale}
          editingId={editingEdge}
          onStartEdit={setEditingEdge}
          onCommitLabel={commitEdgeLabel}
        />

        {marquee && (
          <div
            className="canvas-marquee"
            style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
          />
        )}
      </div>

      {/* creation toolbar (bottom-center) */}
      <div className="canvas-toolbar" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        <button title="Add text card (or double-click canvas)" onClick={addText}>
          <Type size={16} strokeWidth={1.75} />
        </button>
        <button title="Add web card" onClick={addLink}>
          <Globe size={16} strokeWidth={1.75} />
        </button>
        <button title="Add group" onClick={addGroup}>
          <span className="canvas-toolbar-group-icon" />
        </button>
        <span className="canvas-toolbar-hint">Drag a note from the file explorer for a file card</span>
      </div>

      {/* zoom + help controls (bottom-right) */}
      <div className="canvas-controls" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        <button title="Zoom in" onClick={() => zoomBy(1.2)}>
          <ZoomIn size={16} strokeWidth={1.75} />
        </button>
        <button title="Zoom out" onClick={() => zoomBy(1 / 1.2)}>
          <ZoomOut size={16} strokeWidth={1.75} />
        </button>
        <button title="Zoom to fit (Shift+1)" onClick={() => fitToContent(dataRef.current)}>
          <Maximize size={16} strokeWidth={1.75} />
        </button>
        <button title="Help" className={helpOpen ? 'is-active' : ''} onClick={() => setHelpOpen((v) => !v)}>
          <HelpCircle size={16} strokeWidth={1.75} />
        </button>
      </div>

      {/* selection controls (top-center) */}
      {hasSelection && (
        <div className="canvas-selbar" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          <div className="canvas-swatches">
            {CANVAS_PRESETS.map((c) => (
              <button
                key={c.value}
                className="canvas-swatch"
                title={c.name}
                style={{ background: canvasColorToCss(c.value) ?? undefined }}
                onClick={() => applyColor(c.value)}
              />
            ))}
            <label className="canvas-swatch canvas-swatch-custom" title="Custom color">
              <input type="color" onChange={(e) => applyColor(e.target.value)} />
            </label>
            <button className="canvas-swatch canvas-swatch-none" title="No color" onClick={() => applyColor(undefined)}>
              <Trash2 size={12} strokeWidth={1.75} />
            </button>
          </div>
          <span className="canvas-selbar-sep" />
          {selNodes.size > 0 && (
            <button title="Duplicate (Ctrl/Cmd+D)" onClick={duplicateSelection}>
              <Copy size={15} strokeWidth={1.75} />
            </button>
          )}
          <button title="Delete (Del)" onClick={deleteSelection}>
            <Trash2 size={15} strokeWidth={1.75} />
          </button>
        </div>
      )}

      {helpOpen && <HelpPanel onClose={() => setHelpOpen(false)} />}
    </div>
  );
}

function HelpPanel({ onClose }: { onClose: () => void }) {
  const rows: Array<[string, string]> = [
    ['Pan', 'Space+drag · middle-drag · scroll'],
    ['Zoom', 'Ctrl/Cmd+scroll · Space+scroll · controls'],
    ['Zoom to fit / selection', 'Shift+1 / Shift+2'],
    ['Select', 'Click · Shift+click · drag a box'],
    ['Move', 'Drag · Shift locks an axis'],
    ['Duplicate', 'Alt+drag · Ctrl/Cmd+D'],
    ['New text card', 'Double-click empty canvas'],
    ['Edit text', 'Double-click a card'],
    ['Connect', 'Drag from a card-edge dot to another card'],
    ['Edge label', 'Double-click the edge line'],
    ['Delete', 'Delete / Backspace'],
    ['Undo / Redo', 'Ctrl/Cmd+Z / Shift+Z'],
    ['File card', 'Drag a note from the file explorer'],
  ];
  return (
    <div className="canvas-help" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <div className="canvas-help-head">
        <strong>Canvas shortcuts</strong>
        <button className="canvas-help-close" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      <table>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td>{k}</td>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const canvasViewDefinition: ViewDefinition = {
  type: 'canvas',
  icon: 'layout-grid',
  displayName: 'Canvas',
  getTitle: (state) =>
    typeof state['file'] === 'string' ? pathBasename(state['file'] as string) : 'Canvas',
  component: CanvasViewComponent,
};
