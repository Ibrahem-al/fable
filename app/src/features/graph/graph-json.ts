/**
 * Graph settings model + .obsidian/graph.json (de)serialization — OWNER: W5b graph.
 *
 * The observed graph.json schema lives in digest-ui §6.6 (all keys OBSERVED,
 * numeric values ILLUSTRATIVE). We read tolerantly (coerce/ignore junk, default
 * anything missing) and write conservatively (only the keys we own; unknown keys
 * survive via ConfigStore.mergeSave). Colors round-trip through the observed
 * `{ a, rgb }` shape where rgb is a 24-bit decimal integer.
 */
import type { GraphJson } from './graph-data';

/** A color group: nodes matching `query` are painted `color` (hex "#rrggbb"). */
export interface ColorGroup {
  query: string;
  color: string;
}

/** In-memory working settings for a graph view (superset of the four panels). */
export interface GraphSettings {
  // Filters
  search: string;
  showTags: boolean;
  showAttachments: boolean;
  /** "Existing files only" — hides unresolved/ghost nodes. */
  hideUnresolved: boolean;
  showOrphans: boolean;
  // Groups
  colorGroups: ColorGroup[];
  // Display
  showArrow: boolean;
  textFadeMultiplier: number;
  nodeSizeMultiplier: number;
  lineSizeMultiplier: number;
  // Forces
  centerStrength: number;
  repelStrength: number;
  linkStrength: number;
  linkDistance: number;
  // Panel collapse state (persisted, UI-only)
  collapseFilter: boolean;
  collapseColorGroups: boolean;
  collapseDisplay: boolean;
  collapseForces: boolean;
}

/** Per-leaf transient state for a local graph (NOT persisted to graph.json). */
export interface LocalGraphState {
  depth: number; // 1..3
  incoming: boolean;
  outgoing: boolean;
}

export const DEFAULT_LOCAL_STATE: LocalGraphState = {
  depth: 1,
  incoming: true,
  outgoing: true,
};

export const DEFAULT_GRAPH_SETTINGS: GraphSettings = {
  search: '',
  showTags: false,
  showAttachments: false,
  hideUnresolved: false,
  showOrphans: true,
  colorGroups: [],
  showArrow: false,
  textFadeMultiplier: 0,
  nodeSizeMultiplier: 1,
  lineSizeMultiplier: 1,
  centerStrength: 0.5,
  repelStrength: 10,
  linkStrength: 1,
  linkDistance: 90,
  collapseFilter: false,
  collapseColorGroups: false,
  collapseDisplay: false,
  collapseForces: false,
};

/** Slider bounds (also used to clamp values read from disk). */
export const FORCE_RANGES = {
  centerStrength: { min: 0, max: 1, step: 0.01 },
  repelStrength: { min: 0, max: 20, step: 0.1 },
  linkStrength: { min: 0, max: 1, step: 0.01 },
  linkDistance: { min: 30, max: 500, step: 1 },
} as const;

export const DISPLAY_RANGES = {
  textFadeMultiplier: { min: -3, max: 3, step: 0.1 },
  nodeSizeMultiplier: { min: 0.1, max: 5, step: 0.05 },
  lineSizeMultiplier: { min: 0.1, max: 5, step: 0.05 },
} as const;

/* -- colors ----------------------------------------------------------------- */

/** 24-bit decimal int (e.g. 13193952) -> "#c953a0". */
export function rgbIntToHex(rgb: number): string {
  const n = Math.max(0, Math.min(0xffffff, Math.round(rgb))) & 0xffffff;
  return '#' + n.toString(16).padStart(6, '0');
}

/** "#c953a0" | "c953a0" | "#c5a" -> 24-bit int (0 on garbage). */
export function hexToRgbInt(hex: string): number {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = h[0]! + h[0]! + h[1]! + h[1]! + h[2]! + h[2]!;
  const n = parseInt(h, 16);
  return Number.isFinite(n) ? n & 0xffffff : 0;
}

/* -- (de)serialization ------------------------------------------------------- */

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}
function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}
function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** Tolerant read: coerce a parsed graph.json (or null) into GraphSettings. */
export function settingsFromJson(json: GraphJson | null | undefined): GraphSettings {
  const d = DEFAULT_GRAPH_SETTINGS;
  if (!json || typeof json !== 'object') return { ...d, colorGroups: [] };

  const colorGroups: ColorGroup[] = [];
  if (Array.isArray(json.colorGroups)) {
    for (const g of json.colorGroups) {
      if (!g || typeof g !== 'object') continue;
      const query = typeof g.query === 'string' ? g.query : '';
      const rgb = g.color && typeof g.color === 'object' ? num((g.color as { rgb?: unknown }).rgb, 0) : 0;
      colorGroups.push({ query, color: rgbIntToHex(rgb) });
    }
  }

  return {
    search: typeof json.search === 'string' ? json.search : d.search,
    showTags: bool(json.showTags, d.showTags),
    showAttachments: bool(json.showAttachments, d.showAttachments),
    hideUnresolved: bool(json.hideUnresolved, d.hideUnresolved),
    showOrphans: bool(json.showOrphans, d.showOrphans),
    colorGroups,
    showArrow: bool(json.showArrow, d.showArrow),
    textFadeMultiplier: clamp(
      num(json.textFadeMultiplier, d.textFadeMultiplier),
      DISPLAY_RANGES.textFadeMultiplier.min,
      DISPLAY_RANGES.textFadeMultiplier.max,
    ),
    nodeSizeMultiplier: clamp(
      num(json.nodeSizeMultiplier, d.nodeSizeMultiplier),
      DISPLAY_RANGES.nodeSizeMultiplier.min,
      DISPLAY_RANGES.nodeSizeMultiplier.max,
    ),
    lineSizeMultiplier: clamp(
      num(json.lineSizeMultiplier, d.lineSizeMultiplier),
      DISPLAY_RANGES.lineSizeMultiplier.min,
      DISPLAY_RANGES.lineSizeMultiplier.max,
    ),
    centerStrength: clamp(num(json.centerStrength, d.centerStrength), FORCE_RANGES.centerStrength.min, FORCE_RANGES.centerStrength.max),
    repelStrength: clamp(num(json.repelStrength, d.repelStrength), FORCE_RANGES.repelStrength.min, FORCE_RANGES.repelStrength.max),
    linkStrength: clamp(num(json.linkStrength, d.linkStrength), FORCE_RANGES.linkStrength.min, FORCE_RANGES.linkStrength.max),
    linkDistance: clamp(num(json.linkDistance, d.linkDistance), FORCE_RANGES.linkDistance.min, FORCE_RANGES.linkDistance.max),
    // Observed collapse keys are kebab-case.
    collapseFilter: bool(json['collapse-filter'], d.collapseFilter),
    collapseColorGroups: bool(json['collapse-color-groups'], d.collapseColorGroups),
    collapseDisplay: bool(json['collapse-display'], d.collapseDisplay),
    collapseForces: bool(json['collapse-forces'], d.collapseForces),
  };
}

/**
 * Conservative write: the known-keys patch for ConfigStore.mergeSave, using the
 * exact OBSERVED key names + `scale`/`close`. Unknown keys already on disk are
 * preserved by mergeSave; we never touch them.
 */
export function toGraphJsonPatch(s: GraphSettings, scale?: number, close?: boolean): Record<string, unknown> {
  const patch: Record<string, unknown> = {
    'collapse-filter': s.collapseFilter,
    search: s.search,
    showTags: s.showTags,
    showAttachments: s.showAttachments,
    hideUnresolved: s.hideUnresolved,
    showOrphans: s.showOrphans,
    'collapse-color-groups': s.collapseColorGroups,
    colorGroups: s.colorGroups.map((g) => ({ query: g.query, color: { a: 1, rgb: hexToRgbInt(g.color) } })),
    'collapse-display': s.collapseDisplay,
    showArrow: s.showArrow,
    textFadeMultiplier: s.textFadeMultiplier,
    nodeSizeMultiplier: s.nodeSizeMultiplier,
    lineSizeMultiplier: s.lineSizeMultiplier,
    'collapse-forces': s.collapseForces,
    centerStrength: s.centerStrength,
    repelStrength: s.repelStrength,
    linkStrength: s.linkStrength,
    linkDistance: s.linkDistance,
  };
  if (typeof scale === 'number' && Number.isFinite(scale)) patch['scale'] = scale;
  if (typeof close === 'boolean') patch['close'] = close;
  return patch;
}
