/**
 * Graph views (global + local) — OWNER: W5b graph.
 *
 * A thin React shell mounts a <canvas> and a settings overlay; all hot-path work
 * (force ticks, canvas draw, pointer interaction) lives in GraphController, an
 * imperative class driven by requestAnimationFrame so React never enters the
 * render loop (ARCHITECTURE §1). React only pushes settings down and reacts to
 * user chrome.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { App, OpenFileOptions, VaultPath, ViewProps } from '@/core/types';
import { useApp } from '@/ui/app-context';
import { Icon } from '@/ui/icon';
import {
  buildGraphData,
  buildMatchContexts,
  compileGraphQuery,
  type GraphBuildOptions,
} from './graph-data';
import {
  applyForceSettings,
  createSimulation,
  nodeRadius,
  setSimulationLinks,
  type GraphSimulation,
  type PhysLink,
  type PhysNode,
} from './forces';
import { GraphRenderer, type InteractionState, type Transform } from './renderer';
import {
  DEFAULT_GRAPH_SETTINGS,
  DEFAULT_LOCAL_STATE,
  settingsFromJson,
  toGraphJsonPatch,
  type GraphSettings,
  type LocalGraphState,
} from './graph-json';
import type { GraphJson } from './graph-data';
import { SettingsOverlay } from './graph-settings';
import './graph.css';

const MIN_K = 0.05;
const MAX_K = 8;
const PRETICK = 60;

interface ContextTarget {
  node: PhysNode;
  x: number;
  y: number;
}

type GraphMode = 'global' | 'local';

/* ============================================================================
 * Controller — owns canvas, simulation, renderer, interaction, rAF loop.
 * ========================================================================== */

export class GraphController {
  private renderer: GraphRenderer;
  private sim: GraphSimulation;
  private nodes: PhysNode[] = [];
  private links: PhysLink[] = [];
  private byId = new Map<string, PhysNode>();
  private adjacency = new Map<string, Set<string>>();
  private tf: Transform = { x: 0, y: 0, k: 1 };
  private ix: InteractionState = { hoverId: null, neighbors: null };
  private settings: GraphSettings;

  private rafId = 0;
  private dirty = true;
  private interacting = false;
  private disposed = false;
  private firstFitDone = false;

  // pointer bookkeeping
  private pointers = new Map<number, { x: number; y: number }>();
  private dragNode: PhysNode | null = null;
  private panning = false;
  private movedFar = false;
  private downX = 0;
  private downY = 0;
  private pinchDist = 0;

  onContextMenu: ((t: ContextTarget) => void) | null = null;

  constructor(
    private app: App,
    private canvas: HTMLCanvasElement,
    private mode: GraphMode,
    settings: GraphSettings,
  ) {
    this.settings = settings;
    this.renderer = new GraphRenderer(canvas);
    this.sim = createSimulation([], [], settings);
    this.sim.stop(); // we tick manually from the rAF loop
    this.attach();
  }

  /* -- lifecycle ----------------------------------------------------------- */

  resize(cssW: number, cssH: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.resize(cssW, cssH, dpr);
    this.dirty = true;
    this.ensureLoop();
  }

  refreshColors(): void {
    this.renderer.refreshColors();
    this.dirty = true;
    this.ensureLoop();
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.sim.stop();
    this.detach();
  }

  getScale(): number {
    return this.tf.k;
  }

  /* -- data ---------------------------------------------------------------- */

  /** Rebuild nodes/edges from the cache, preserving positions of surviving nodes. */
  rebuild(opts: GraphBuildOptions, fit: boolean): void {
    const data = buildGraphData(this.app, opts);

    // reconcile physics nodes (reuse objects so x/y persist across rebuilds)
    const nextById = new Map<string, PhysNode>();
    const degree = new Map<string, number>();
    for (const e of data.edges) {
      degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
      degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
    }
    const nodes: PhysNode[] = [];
    for (const gn of data.nodes) {
      const deg = degree.get(gn.id) ?? 0;
      const existing = this.byId.get(gn.id);
      const radius = nodeRadius(gn.kind, deg, this.settings.nodeSizeMultiplier);
      if (existing) {
        existing.kind = gn.kind;
        existing.label = gn.label;
        existing.weight = gn.weight;
        existing.degree = deg;
        existing.radius = radius;
        nextById.set(gn.id, existing);
        nodes.push(existing);
      } else {
        const pn: PhysNode = { id: gn.id, kind: gn.kind, label: gn.label, weight: gn.weight, degree: deg, radius };
        nextById.set(gn.id, pn);
        nodes.push(pn);
      }
    }
    this.byId = nextById;
    this.nodes = nodes;
    this.links = data.edges.map((e) => ({ source: e.source, target: e.target }));

    // adjacency (incl. self) for hover highlighting
    const adj = new Map<string, Set<string>>();
    const ensure = (id: string): Set<string> => {
      let s = adj.get(id);
      if (!s) {
        s = new Set([id]);
        adj.set(id, s);
      }
      return s;
    };
    for (const gn of data.nodes) ensure(gn.id);
    for (const e of data.edges) {
      ensure(e.source).add(e.target);
      ensure(e.target).add(e.source);
    }
    this.adjacency = adj;

    this.applyColorGroups(data.nodes);

    this.sim.nodes(nodes);
    setSimulationLinks(this.sim, this.links);
    applyForceSettings(this.sim, this.settings);
    this.resetCollide();

    if (fit || !this.firstFitDone) {
      this.sim.alpha(1);
      for (let i = 0; i < PRETICK; i++) this.sim.tick();
      this.fit();
      this.firstFitDone = true;
    }
    this.kick(0.6);
  }

  /** Push new settings: reapply forces, recompute radii + group colors, redraw. */
  setSettings(settings: GraphSettings): void {
    this.settings = settings;
    for (const n of this.nodes) n.radius = nodeRadius(n.kind, n.degree, settings.nodeSizeMultiplier);
    applyForceSettings(this.sim, settings);
    this.resetCollide();
    this.applyColorGroups();
    this.kick(0.3);
  }

  private resetCollide(): void {
    const collide = this.sim.force('collide') as { radius(fn: (d: PhysNode) => number): unknown } | undefined;
    collide?.radius((d: PhysNode) => d.radius + 2);
  }

  /** First-matching color group wins (digest §6.4 precedence UNVERIFIED). */
  private applyColorGroups(graphNodes?: { id: string; kind: PhysNode['kind']; label: string; weight: number }[]): void {
    const groups = this.settings.colorGroups.filter((g) => g.query.trim());
    if (groups.length === 0) {
      for (const n of this.nodes) n.color = undefined;
      return;
    }
    const source = graphNodes ?? this.nodes.map((n) => ({ id: n.id, kind: n.kind, label: n.label, weight: n.weight }));
    const ctxs = buildMatchContexts(this.app, source);
    const compiled = groups.map((g) => ({ match: compileGraphQuery(g.query), color: g.color }));
    for (const n of this.nodes) {
      const ctx = ctxs.get(n.id);
      n.color = undefined;
      if (!ctx) continue;
      for (const g of compiled) {
        if (g.match(ctx)) {
          n.color = g.color;
          break;
        }
      }
    }
  }

  /* -- view transform ------------------------------------------------------ */

  fit(): void {
    if (this.nodes.length === 0) {
      this.tf = { x: this.renderer.cssW / 2, y: this.renderer.cssH / 2, k: 1 };
      this.dirty = true;
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of this.nodes) {
      const x = n.x ?? 0;
      const y = n.y ?? 0;
      const r = n.radius;
      if (x - r < minX) minX = x - r;
      if (y - r < minY) minY = y - r;
      if (x + r > maxX) maxX = x + r;
      if (y + r > maxY) maxY = y + r;
    }
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    const cssW = this.renderer.cssW || 1;
    const cssH = this.renderer.cssH || 1;
    const k = clamp(Math.min(cssW / w, cssH / h) * 0.82, MIN_K, MAX_K);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    this.tf = { k, x: cssW / 2 - cx * k, y: cssH / 2 - cy * k };
    this.dirty = true;
    this.ensureLoop();
  }

  private zoomAt(cssX: number, cssY: number, factor: number): void {
    const k = clamp(this.tf.k * factor, MIN_K, MAX_K);
    const wx = (cssX - this.tf.x) / this.tf.k;
    const wy = (cssY - this.tf.y) / this.tf.k;
    this.tf = { k, x: cssX - wx * k, y: cssY - wy * k };
    this.dirty = true;
    this.ensureLoop();
  }

  /* -- rAF loop ------------------------------------------------------------ */

  private kick(alpha: number): void {
    if (this.sim.alpha() < alpha) this.sim.alpha(alpha);
    this.dirty = true;
    this.ensureLoop();
  }

  private ensureLoop(): void {
    if (!this.rafId && !this.disposed) this.rafId = requestAnimationFrame(this.loop);
  }

  private loop = (): void => {
    this.rafId = 0;
    if (this.disposed) return;
    const warm = this.sim.alpha() > this.sim.alphaMin();
    if (warm) {
      this.sim.tick();
      this.dirty = true;
    }
    if (this.dirty) {
      this.renderer.draw(this.nodes, this.links, this.tf, this.settings, this.ix);
      this.dirty = false;
    }
    if (warm || this.interacting) this.ensureLoop();
  };

  /* -- pointer interaction ------------------------------------------------- */

  private attach(): void {
    const c = this.canvas;
    c.addEventListener('pointerdown', this.onPointerDown);
    c.addEventListener('pointermove', this.onPointerMove);
    c.addEventListener('pointerup', this.onPointerUp);
    c.addEventListener('pointercancel', this.onPointerUp);
    c.addEventListener('pointerleave', this.onPointerLeave);
    c.addEventListener('wheel', this.onWheel, { passive: false });
    c.addEventListener('dblclick', this.onDblClick);
    c.addEventListener('contextmenu', this.onContextMenuEvent);
  }

  private detach(): void {
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.onPointerDown);
    c.removeEventListener('pointermove', this.onPointerMove);
    c.removeEventListener('pointerup', this.onPointerUp);
    c.removeEventListener('pointercancel', this.onPointerUp);
    c.removeEventListener('pointerleave', this.onPointerLeave);
    c.removeEventListener('wheel', this.onWheel);
    c.removeEventListener('dblclick', this.onDblClick);
    c.removeEventListener('contextmenu', this.onContextMenuEvent);
  }

  private localPoint(e: PointerEvent | MouseEvent | WheelEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button === 2) return; // right-click handled by contextmenu
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* non-capturable pointer (e.g. synthetic) — dragging still works via listeners */
    }
    const p = this.localPoint(e);
    this.pointers.set(e.pointerId, p);
    this.downX = p.x;
    this.downY = p.y;
    this.movedFar = false;

    if (this.pointers.size === 2) {
      // enter pinch: cancel node/pan drags
      this.releaseDrag();
      this.panning = false;
      const [a, b] = [...this.pointers.values()];
      this.pinchDist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      this.interacting = true;
      return;
    }

    const hit = this.renderer.nodeAt(this.nodes, p.x, p.y, this.tf);
    if (hit) {
      this.dragNode = hit;
      hit.fx = hit.x;
      hit.fy = hit.y;
      this.sim.alphaTarget(0.3);
      this.kick(0.3);
    } else {
      this.panning = true;
    }
    this.interacting = true;
    this.ensureLoop();
  };

  private onPointerMove = (e: PointerEvent): void => {
    const p = this.localPoint(e);
    const prev = this.pointers.get(e.pointerId);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);

    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const midX = (a!.x + b!.x) / 2;
      const midY = (a!.y + b!.y) / 2;
      if (this.pinchDist > 0) this.zoomAt(midX, midY, dist / this.pinchDist);
      this.pinchDist = dist;
      return;
    }

    if (this.dragNode) {
      const wx = (p.x - this.tf.x) / this.tf.k;
      const wy = (p.y - this.tf.y) / this.tf.k;
      this.dragNode.fx = wx;
      this.dragNode.fy = wy;
      if (Math.hypot(p.x - this.downX, p.y - this.downY) > 4) this.movedFar = true;
      this.sim.alphaTarget(0.3);
      this.kick(0.3);
      return;
    }

    if (this.panning && prev) {
      this.tf.x += p.x - prev.x;
      this.tf.y += p.y - prev.y;
      if (Math.hypot(p.x - this.downX, p.y - this.downY) > 4) this.movedFar = true;
      this.dirty = true;
      this.ensureLoop();
      return;
    }

    // hover
    const hit = this.renderer.nodeAt(this.nodes, p.x, p.y, this.tf);
    const id = hit ? hit.id : null;
    if (id !== this.ix.hoverId) {
      this.ix = { hoverId: id, neighbors: id ? this.adjacency.get(id) ?? new Set([id]) : null };
      this.canvas.style.cursor = id ? 'pointer' : 'default';
      this.dirty = true;
      this.ensureLoop();
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    const wasDrag = this.dragNode;
    const p = this.pointers.get(e.pointerId) ?? this.localPoint(e);
    this.pointers.delete(e.pointerId);
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* not captured */
    }

    if (this.pointers.size < 2) this.pinchDist = 0;

    if (wasDrag) {
      this.releaseDrag();
      if (!this.movedFar) this.openNode(wasDrag, e);
    } else if (this.panning) {
      this.panning = false;
    }
    if (this.pointers.size === 0) {
      this.interacting = false;
      this.sim.alphaTarget(0);
      this.dirty = true;
      this.ensureLoop();
    }
    void p;
  };

  private onPointerLeave = (): void => {
    if (this.ix.hoverId !== null) {
      this.ix = { hoverId: null, neighbors: null };
      this.dirty = true;
      this.ensureLoop();
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const p = this.localPoint(e);
    const factor = Math.exp(-e.deltaY * 0.0015);
    this.zoomAt(p.x, p.y, factor);
  };

  private onDblClick = (e: MouseEvent): void => {
    const p = this.localPoint(e);
    const hit = this.renderer.nodeAt(this.nodes, p.x, p.y, this.tf);
    if (!hit) this.fit();
  };

  private onContextMenuEvent = (e: MouseEvent): void => {
    e.preventDefault();
    const p = this.localPoint(e);
    const hit = this.renderer.nodeAt(this.nodes, p.x, p.y, this.tf);
    if (hit && this.onContextMenu) this.onContextMenu({ node: hit, x: e.clientX, y: e.clientY });
  };

  private releaseDrag(): void {
    if (this.dragNode) {
      this.dragNode.fx = null;
      this.dragNode.fy = null;
      this.dragNode = null;
    }
  }

  /** Open the note behind a node, honoring the modifier-click matrix. */
  openNode(node: PhysNode, e: MouseEvent | PointerEvent): void {
    const opts = modifierOpts(e);
    if (node.kind === 'note' || node.kind === 'attachment') {
      this.app.workspace.openFile(node.id, opts);
    } else if (node.kind === 'unresolved') {
      void this.app.workspace.openLinkText(node.label, '', opts);
    } else if (node.kind === 'tag') {
      // No arg-carrying search command available; reveal the search pane.
      this.app.workspace.revealSidebarView('search');
    }
  }
}

function modifierOpts(e: MouseEvent | PointerEvent): OpenFileOptions {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.altKey) return { split: 'right' };
  if (mod) return { newTab: true };
  return {};
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/* ============================================================================
 * React view
 * ========================================================================== */

function GraphView({ mode, state, setState }: { mode: GraphMode } & Pick<ViewProps, 'state' | 'setState'>): ReactElement {
  const app = useApp();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<GraphController | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [settings, setSettings] = useState<GraphSettings>(() => ({ ...DEFAULT_GRAPH_SETTINGS, colorGroups: [] }));
  const [local, setLocal] = useState<LocalGraphState>(() => readLocalState(state));
  const [overlayOpen, setOverlayOpen] = useState(true);
  const [menu, setMenu] = useState<ContextTarget | null>(null);

  // live refs for the async 'resolved' handler (avoid stale closures)
  const settingsRef = useRef(settings);
  const localRef = useRef(local);
  // Local-graph center: prefer the file captured in view state at open time
  // (graph:open-local passes it), falling back to the current active file.
  const centerRef = useRef<VaultPath | null>(
    mode === 'local' ? ((typeof state['file'] === 'string' ? (state['file'] as string) : null) ?? app.workspace.getActiveFile()) : null,
  );
  settingsRef.current = settings;
  localRef.current = local;

  const buildOpts = useCallback(
    (s: GraphSettings, l: LocalGraphState): GraphBuildOptions => {
      const base: GraphBuildOptions = {
        showTags: s.showTags,
        showAttachments: s.showAttachments,
        showOrphans: s.showOrphans,
        hideUnresolved: s.hideUnresolved,
        filterQuery: s.search,
      };
      if (mode === 'local' && centerRef.current) {
        base.centerPath = centerRef.current;
        base.depth = l.depth;
        base.incoming = l.incoming;
        base.outgoing = l.outgoing;
      }
      return base;
    },
    [mode],
  );

  // one-time controller setup (per mounted leaf)
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let cancelled = false;
    const controller = new GraphController(app, canvas, mode, settingsRef.current);
    controllerRef.current = controller;
    controller.onContextMenu = (t) => setMenu(t);

    const ro = new ResizeObserver(() => {
      const r = container.getBoundingClientRect();
      controller.resize(r.width, r.height);
    });
    ro.observe(container);

    // initial sizing + load persisted settings, then first build
    const r = container.getBoundingClientRect();
    controller.resize(r.width, r.height);

    void (async () => {
      let loaded: GraphSettings = { ...DEFAULT_GRAPH_SETTINGS, colorGroups: [] };
      try {
        const json = await app.config.load<GraphJson>('graph');
        loaded = settingsFromJson(json);
      } catch {
        /* defaults */
      }
      if (cancelled) return;
      setSettings(loaded);
      settingsRef.current = loaded;
      controller.setSettings(loaded);
      controller.rebuild(buildOpts(loaded, localRef.current), true);
    })();

    // live rebuilds on cache changes (debounced)
    let rebuildTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRebuild = (): void => {
      if (rebuildTimer) clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(() => {
        controller.rebuild(buildOpts(settingsRef.current, localRef.current), false);
      }, 250);
    };
    const offResolved = app.metadataCache.on('resolved', scheduleRebuild);

    // theme / accent changes -> re-read graph tokens
    const offSettings = app.settings.on('change', (slice) => {
      if (slice === 'appearance') controller.refreshColors();
    });

    // local graph re-centers on the active note
    let offFileOpen: (() => void) | null = null;
    if (mode === 'local') {
      offFileOpen = app.workspace.on('file-open', (path) => {
        centerRef.current = path;
        controller.rebuild(buildOpts(settingsRef.current, localRef.current), true);
      });
    }

    return () => {
      cancelled = true;
      if (rebuildTimer) clearTimeout(rebuildTimer);
      offResolved();
      offSettings();
      offFileOpen?.();
      ro.disconnect();
      controller.dispose();
      controllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app, mode]);

  // persist global settings to graph.json (debounced)
  const persist = useCallback(
    (s: GraphSettings) => {
      if (mode !== 'global') return;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        const scale = controllerRef.current?.getScale();
        void app.config.mergeSave('graph', toGraphJsonPatch(s, scale));
      }, 500);
    },
    [app, mode],
  );

  const onSettingsChange = useCallback(
    (next: GraphSettings) => {
      const prev = settingsRef.current;
      setSettings(next);
      settingsRef.current = next;
      const controller = controllerRef.current;
      if (!controller) return;
      controller.setSettings(next);
      if (isStructural(prev, next)) controller.rebuild(buildOpts(next, localRef.current), false);
      persist(next);
    },
    [buildOpts, persist],
  );

  const onLocalChange = useCallback(
    (next: LocalGraphState) => {
      setLocal(next);
      localRef.current = next;
      setState({ depth: next.depth, incoming: next.incoming, outgoing: next.outgoing });
      controllerRef.current?.rebuild(buildOpts(settingsRef.current, next), true);
    },
    [buildOpts, setState],
  );

  const restoreDefaults = useCallback(() => {
    onSettingsChange({ ...DEFAULT_GRAPH_SETTINGS, colorGroups: [] });
  }, [onSettingsChange]);

  return (
    <div ref={containerRef} className="fable-graph">
      <canvas ref={canvasRef} className="fable-graph-canvas" />

      {!overlayOpen ? (
        <button className="fable-graph-toggle" title="Show graph settings" onClick={() => setOverlayOpen(true)}>
          <Icon name="settings" size={16} />
        </button>
      ) : null}

      {overlayOpen ? (
        <SettingsOverlay
          mode={mode}
          settings={settings}
          local={local}
          onChange={onSettingsChange}
          onLocalChange={onLocalChange}
          onRestoreDefaults={restoreDefaults}
          onClose={() => setOverlayOpen(false)}
        />
      ) : null}

      {menu ? (
        <GraphContextMenu
          target={menu}
          onClose={() => setMenu(null)}
          onOpen={(opts) => {
            const controller = controllerRef.current;
            const n = menu.node;
            if (n.kind === 'note' || n.kind === 'attachment') app.workspace.openFile(n.id, opts);
            else if (n.kind === 'unresolved') void app.workspace.openLinkText(n.label, '', opts);
            else controller?.openNode(n, new MouseEvent('click'));
            setMenu(null);
          }}
        />
      ) : null}
    </div>
  );
}

function GraphContextMenu({
  target,
  onClose,
  onOpen,
}: {
  target: ContextTarget;
  onClose: () => void;
  onOpen: (opts: OpenFileOptions) => void;
}): ReactElement {
  const isFile = target.node.kind === 'note' || target.node.kind === 'attachment';
  const isGhost = target.node.kind === 'unresolved';
  useEffect(() => {
    const close = (): void => onClose();
    window.addEventListener('pointerdown', close, { capture: true });
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', close, { capture: true });
      window.removeEventListener('blur', close);
    };
  }, [onClose]);
  return (
    <div className="fable-graph-menu" style={{ left: target.x, top: target.y }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="fable-graph-menu-title">{target.node.label}</div>
      {isFile || isGhost ? (
        <>
          <button onClick={() => onOpen({})}>{isGhost ? 'Create and open' : 'Open'}</button>
          <button onClick={() => onOpen({ newTab: true })}>Open in new tab</button>
          <button onClick={() => onOpen({ split: 'right' })}>Open to the right</button>
        </>
      ) : (
        <button onClick={() => onOpen({})}>Search for tag</button>
      )}
    </div>
  );
}

function readLocalState(state: Record<string, unknown>): LocalGraphState {
  const depth = typeof state['depth'] === 'number' ? Math.max(1, Math.min(3, state['depth'] as number)) : DEFAULT_LOCAL_STATE.depth;
  return {
    depth,
    incoming: typeof state['incoming'] === 'boolean' ? (state['incoming'] as boolean) : DEFAULT_LOCAL_STATE.incoming,
    outgoing: typeof state['outgoing'] === 'boolean' ? (state['outgoing'] as boolean) : DEFAULT_LOCAL_STATE.outgoing,
  };
}

/** Fields that change graph structure (require a rebuild, not just a redraw). */
function isStructural(a: GraphSettings, b: GraphSettings): boolean {
  return (
    a.search !== b.search ||
    a.showTags !== b.showTags ||
    a.showAttachments !== b.showAttachments ||
    a.hideUnresolved !== b.hideUnresolved ||
    a.showOrphans !== b.showOrphans
  );
}

/* -- exported view components ------------------------------------------------ */

export function GlobalGraphView(props: ViewProps): ReactElement {
  return <GraphView mode="global" state={props.state} setState={props.setState} />;
}

export function LocalGraphView(props: ViewProps): ReactElement {
  return <GraphView mode="local" state={props.state} setState={props.setState} />;
}
