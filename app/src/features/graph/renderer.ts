/**
 * Canvas 2D graph renderer — OWNER: W5b graph.
 *
 * Draws the force layout to a devicePixelRatio-scaled canvas: edges, nodes, then
 * labels, with viewport culling and hover neighbour highlighting. No per-frame
 * allocations (screen coords computed inline; colors cached until theme/settings
 * change) so it holds 60fps at ~2k nodes and stays usable well beyond. ARCH §1/§10.
 */
import type { PhysLink, PhysNode } from './forces';
import type { GraphSettings } from './graph-json';

export interface Transform {
  /** Pan offset in CSS pixels. */
  x: number;
  y: number;
  /** Zoom factor (world -> screen scale). */
  k: number;
}

export interface InteractionState {
  hoverId: string | null;
  /** Ids of the hovered node + its neighbours (null => no highlight). */
  neighbors: Set<string> | null;
}

interface Colors {
  node: string;
  nodeFocused: string;
  tag: string;
  attachment: string;
  unresolved: string;
  line: string;
  lineHighlight: string;
  text: string;
}

const FALLBACK: Colors = {
  node: '#a3a3c2',
  nodeFocused: '#897af4',
  tag: '#54d1de',
  attachment: '#76d085',
  unresolved: '#4a4a5e',
  line: '#2e2e3e',
  lineHighlight: '#6d5ae0',
  text: '#9a9ab2',
};

function readVar(style: CSSStyleDeclaration, name: string, fallback: string): string {
  const v = style.getPropertyValue(name).trim();
  return v || fallback;
}

const DIM_ALPHA = 0.12;
const LABEL_NODE_LIMIT = 3200; // above this, labels only when zoomed in

export class GraphRenderer {
  private ctx: CanvasRenderingContext2D;
  private colors: Colors = { ...FALLBACK };
  dpr = 1;
  cssW = 0;
  cssH = 0;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('[fable] graph: 2D canvas context unavailable');
    this.ctx = ctx;
    this.refreshColors();
  }

  /** Re-read the --graph-* design tokens (call on theme / accent change). */
  refreshColors(): void {
    const s = getComputedStyle(this.canvas);
    this.colors = {
      node: readVar(s, '--graph-node', FALLBACK.node),
      nodeFocused: readVar(s, '--graph-node-focused', FALLBACK.nodeFocused),
      tag: readVar(s, '--graph-node-tag', FALLBACK.tag),
      attachment: readVar(s, '--graph-node-attachment', FALLBACK.attachment),
      unresolved: readVar(s, '--graph-node-unresolved', FALLBACK.unresolved),
      line: readVar(s, '--graph-line', FALLBACK.line),
      lineHighlight: readVar(s, '--graph-line-highlight', FALLBACK.lineHighlight),
      text: readVar(s, '--graph-text', FALLBACK.text),
    };
  }

  resize(cssW: number, cssH: number, dpr: number): void {
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(cssW * dpr));
    this.canvas.height = Math.max(1, Math.round(cssH * dpr));
  }

  private baseColor(kind: PhysNode['kind']): string {
    switch (kind) {
      case 'tag':
        return this.colors.tag;
      case 'attachment':
        return this.colors.attachment;
      case 'unresolved':
        return this.colors.unresolved;
      default:
        return this.colors.node;
    }
  }

  draw(nodes: PhysNode[], links: PhysLink[], tf: Transform, settings: GraphSettings, ix: InteractionState): void {
    const ctx = this.ctx;
    const { k, x: panX, y: panY } = tf;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const cssW = this.cssW;
    const cssH = this.cssH;
    const highlight = ix.neighbors;

    /* --- edges --- */
    const lineWidth = Math.max(0.35, settings.lineSizeMultiplier * (0.55 + 0.35 * Math.min(k, 2)));
    ctx.lineWidth = lineWidth;
    for (let i = 0; i < links.length; i++) {
      const s = links[i]!.source as PhysNode;
      const t = links[i]!.target as PhysNode;
      const sx = s.x! * k + panX;
      const sy = s.y! * k + panY;
      const tx = t.x! * k + panX;
      const ty = t.y! * k + panY;
      // cull: both endpoints outside the same edge of the viewport
      if ((sx < 0 && tx < 0) || (sx > cssW && tx > cssW) || (sy < 0 && ty < 0) || (sy > cssH && ty > cssH)) continue;

      const active = highlight ? highlight.has(s.id) && highlight.has(t.id) : false;
      if (highlight && !active) {
        ctx.globalAlpha = DIM_ALPHA;
        ctx.strokeStyle = this.colors.line;
      } else {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = active ? this.colors.lineHighlight : this.colors.line;
      }
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      if (settings.showArrow && k > 0.35 && (!highlight || active)) {
        this.drawArrow(sx, sy, tx, ty, t.radius * k, lineWidth);
      }
    }
    ctx.globalAlpha = 1;

    /* --- nodes --- */
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      const sx = n.x! * k + panX;
      const sy = n.y! * k + panY;
      const r = n.radius * k;
      if (sx + r < 0 || sx - r > cssW || sy + r < 0 || sy - r > cssH) continue;

      const dim = highlight && !highlight.has(n.id);
      ctx.globalAlpha = dim ? DIM_ALPHA + 0.1 : 1;
      const focused = ix.hoverId === n.id;
      ctx.fillStyle = focused ? this.colors.nodeFocused : n.color ?? this.baseColor(n.kind);
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(0.75, r), 0, Math.PI * 2);
      ctx.fill();
      if (n.kind === 'unresolved' && !n.color) {
        // hollow ring look for ghosts
        ctx.globalAlpha = dim ? DIM_ALPHA : 0.9;
        ctx.lineWidth = Math.max(0.5, r * 0.28);
        ctx.strokeStyle = this.colors.unresolved;
        ctx.stroke();
        ctx.lineWidth = lineWidth;
      }
    }
    ctx.globalAlpha = 1;

    /* --- labels --- */
    const labelAlpha = clamp01((k * Math.pow(2, settings.textFadeMultiplier) - 0.4) / 0.4);
    const drawLabels = labelAlpha > 0.03 && (nodes.length <= LABEL_NODE_LIMIT || k > 1.1);
    if (drawLabels) {
      const fontPx = 11;
      ctx.font = `${fontPx}px var(--font-interface), sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = this.colors.text;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i]!;
        const sx = n.x! * k + panX;
        const sy = n.y! * k + panY;
        const r = n.radius * k;
        if (sx < -80 || sx > cssW + 80 || sy < -20 || sy > cssH + 20) continue;
        const dim = highlight && !highlight.has(n.id);
        ctx.globalAlpha = (dim ? 0.25 : 1) * labelAlpha;
        ctx.fillText(n.label, sx, sy + r + 2);
      }
      ctx.globalAlpha = 1;
    }
  }

  private drawArrow(sx: number, sy: number, tx: number, ty: number, targetR: number, lineWidth: number): void {
    const dx = tx - sx;
    const dy = ty - sy;
    const len = Math.hypot(dx, dy);
    if (len < targetR + 4) return;
    const ux = dx / len;
    const uy = dy / len;
    // tip sits just outside the target node
    const tipX = tx - ux * (targetR + 1);
    const tipY = ty - uy * (targetR + 1);
    const size = 4 + lineWidth * 1.5;
    const ctx = this.ctx;
    ctx.fillStyle = this.colors.lineHighlight;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - ux * size - uy * size * 0.5, tipY - uy * size + ux * size * 0.5);
    ctx.lineTo(tipX - ux * size + uy * size * 0.5, tipY - uy * size - ux * size * 0.5);
    ctx.closePath();
    ctx.fill();
  }

  /** Hit-test a screen point (CSS px) against nodes; topmost (last drawn) wins. */
  nodeAt(nodes: PhysNode[], screenX: number, screenY: number, tf: Transform): PhysNode | null {
    const wx = (screenX - tf.x) / tf.k;
    const wy = (screenY - tf.y) / tf.k;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i]!;
      const dx = (n.x ?? 0) - wx;
      const dy = (n.y ?? 0) - wy;
      const hit = n.radius + 3 / tf.k; // a little slop, constant in screen px
      if (dx * dx + dy * dy <= hit * hit) return n;
    }
    return null;
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
