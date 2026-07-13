/**
 * JSON Canvas 1.0 format — OWNER: W5d canvas (scaffold: DONE / working).
 * REQUIRED EXTERNAL FORMAT (digest-ui §7.6, jsoncanvas.org). Read/write must
 * be byte-faithful in semantics; unknown fields are PRESERVED on round-trip.
 * The renderer (canvas-view) is W5d's; this file is the parsing truth.
 */

export type CanvasColor = string; // '1'..'6' preset | '#RRGGBB'

export interface CanvasNodeBase {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: CanvasColor;
  /** Unknown fields preserved for round-trip. */
  [key: string]: unknown;
}

export interface CanvasTextNode extends CanvasNodeBase {
  type: 'text';
  text: string;
}

export interface CanvasFileNode extends CanvasNodeBase {
  type: 'file';
  file: string; // vault-relative path
  subpath?: string; // '#Heading' | '#^blockid'
}

export interface CanvasLinkNode extends CanvasNodeBase {
  type: 'link';
  url: string;
}

export interface CanvasGroupNode extends CanvasNodeBase {
  type: 'group';
  label?: string;
  background?: string;
  backgroundStyle?: 'cover' | 'ratio' | 'repeat';
}

export type CanvasNode = CanvasTextNode | CanvasFileNode | CanvasLinkNode | CanvasGroupNode;

export interface CanvasEdge {
  id: string;
  fromNode: string;
  fromSide?: 'top' | 'right' | 'bottom' | 'left';
  fromEnd?: 'none' | 'arrow'; // default 'none'
  toNode: string;
  toSide?: 'top' | 'right' | 'bottom' | 'left';
  toEnd?: 'none' | 'arrow'; // default 'arrow'
  color?: CanvasColor;
  label?: string;
  [key: string]: unknown;
}

export interface CanvasData {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  [key: string]: unknown;
}

const NODE_TYPES = new Set(['text', 'file', 'link', 'group']);

/**
 * Tolerant parse. Never throws on bad data: malformed entries are dropped,
 * an empty/invalid document yields an empty canvas (spec: empty .canvas files
 * are valid and must render a blank editable board).
 */
export function parseCanvas(raw: string): CanvasData {
  let data: unknown;
  try {
    data = raw.trim() === '' ? {} : JSON.parse(raw);
  } catch {
    data = {};
  }
  const rec = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  const nodes: CanvasNode[] = [];
  const edges: CanvasEdge[] = [];

  if (Array.isArray(rec['nodes'])) {
    for (const n of rec['nodes'] as unknown[]) {
      if (typeof n !== 'object' || n === null) continue;
      const node = n as Record<string, unknown>;
      if (
        typeof node['id'] === 'string' &&
        typeof node['type'] === 'string' &&
        NODE_TYPES.has(node['type']) &&
        typeof node['x'] === 'number' &&
        typeof node['y'] === 'number' &&
        typeof node['width'] === 'number' &&
        typeof node['height'] === 'number'
      ) {
        nodes.push(node as unknown as CanvasNode);
      }
    }
  }
  if (Array.isArray(rec['edges'])) {
    for (const e of rec['edges'] as unknown[]) {
      if (typeof e !== 'object' || e === null) continue;
      const edge = e as Record<string, unknown>;
      if (
        typeof edge['id'] === 'string' &&
        typeof edge['fromNode'] === 'string' &&
        typeof edge['toNode'] === 'string'
      ) {
        edges.push(edge as unknown as CanvasEdge);
      }
    }
  }
  // preserve unknown top-level keys
  const out: CanvasData = { ...rec, nodes, edges };
  return out;
}

/** Serialize (2-space, trailing newline) — array order IS z-order, keep it. */
export function serializeCanvas(data: CanvasData): string {
  return JSON.stringify(data, null, 2) + '\n';
}

/** Effective arrow defaults per spec. */
export function edgeEnds(edge: CanvasEdge): { fromEnd: 'none' | 'arrow'; toEnd: 'none' | 'arrow' } {
  return { fromEnd: edge.fromEnd ?? 'none', toEnd: edge.toEnd ?? 'arrow' };
}

/** Map a canvasColor to a CSS color (presets use tokens.css --canvas-color-N). */
export function canvasColorToCss(color: CanvasColor | undefined): string | null {
  if (!color) return null;
  if (/^[1-6]$/.test(color)) return `rgb(var(--canvas-color-${color}))`;
  if (/^#[0-9a-fA-F]{6}$/.test(color)) return color;
  return null;
}
