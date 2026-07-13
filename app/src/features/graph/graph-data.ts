/**
 * Graph data contract + builder — OWNER: W5b graph.
 *
 * Derives nodes/edges from the metadata cache (resolvedLinks + unresolvedLinks
 * ghosts + tags + attachments), applies the Filters panel (search/tags/
 * attachments/existing-files-only/orphans), and prunes to a local neighborhood
 * for the local-graph view. Pure and synchronous so it is unit-testable from
 * cache fixtures and cheap to re-run on `resolved` events.
 *
 * The exported types are the module contract (frozen); `buildGraphData` is the
 * implementation. Node `weight` is the inbound reference count; the renderer
 * sizes nodes by their total degree (computed from `edges`) so hub notes read
 * as largest.
 */
import type { App, CachedMetadata, VaultPath } from '@/core/types';

export type GraphNodeKind = 'note' | 'tag' | 'attachment' | 'unresolved';

export interface GraphNode {
  id: string; // path for files, 'tag:#x' for tags, 'ghost:<target>' for unresolved
  kind: GraphNodeKind;
  label: string;
  /** Inbound reference count (see file header). */
  weight: number;
}

export interface GraphEdge {
  source: string;
  target: string;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphBuildOptions {
  showTags?: boolean;
  showAttachments?: boolean;
  showOrphans?: boolean;
  hideUnresolved?: boolean;
  /** Full search-grammar filter (evaluated via W5a parser). */
  filterQuery?: string;
  /** Local-graph mode: center + hop depth. */
  centerPath?: VaultPath;
  depth?: number;
  incoming?: boolean;
  outgoing?: boolean;
}

/** Observed .obsidian/graph.json shape (digest-ui §6.6, UNVERIFIED keys). */
export interface GraphJson {
  search?: string;
  showTags?: boolean;
  showAttachments?: boolean;
  hideUnresolved?: boolean;
  showOrphans?: boolean;
  colorGroups?: Array<{ query: string; color: { a: number; rgb: number } }>;
  showArrow?: boolean;
  textFadeMultiplier?: number;
  nodeSizeMultiplier?: number;
  lineSizeMultiplier?: number;
  centerStrength?: number;
  repelStrength?: number;
  linkStrength?: number;
  linkDistance?: number;
  scale?: number;
  close?: boolean;
  [key: string]: unknown; // preserve unknown keys on round-trip
}

/* ============================================================================
 * Builder
 * ========================================================================== */

const GHOST = 'ghost:';
const TAG = 'tag:';

export function buildGraphData(app: App, opts: GraphBuildOptions): GraphData {
  const cache = app.metadataCache;
  const vault = app.vault;
  const filters = app.settings.app.userIgnoreFilters ?? [];

  const showTags = opts.showTags === true;
  const showAttachments = opts.showAttachments === true;
  const hideUnresolved = opts.hideUnresolved === true;
  const showOrphans = opts.showOrphans !== false;

  const nodes = new Map<string, GraphNode>();
  const add = (n: GraphNode): void => {
    if (!nodes.has(n.id)) nodes.set(n.id, n);
  };

  // 1. markdown note nodes
  const mdFiles = vault.getMarkdownFiles().filter((f) => !isExcludedFromGraph(f.path, filters));
  for (const f of mdFiles) add({ id: f.path, kind: 'note', label: f.basename, weight: 0 });

  // attachment nodes (all non-md vault files) when toggled
  if (showAttachments) {
    for (const f of vault.getFiles()) {
      if (f.extension === 'md') continue;
      if (isExcludedFromGraph(f.path, filters)) continue;
      add({ id: f.path, kind: 'attachment', label: f.name, weight: 0 });
    }
  }

  // 2. edges — resolved links (only when both endpoints are graph nodes)
  let edges: GraphEdge[] = [];
  const resolved = cache.resolvedLinks;
  for (const src in resolved) {
    if (!nodes.has(src)) continue;
    const dests = resolved[src];
    if (!dests) continue;
    for (const dest in dests) {
      if (dest === src) continue; // no self-loops
      if (!nodes.has(dest)) continue; // e.g. attachment target while attachments hidden
      edges.push({ source: src, target: dest });
    }
  }

  // 3. ghost (unresolved) nodes + edges
  if (!hideUnresolved) {
    const unresolved = cache.unresolvedLinks;
    for (const src in unresolved) {
      if (!nodes.has(src)) continue;
      const targets = unresolved[src];
      if (!targets) continue;
      for (const target of Object.keys(targets)) {
        const gid = GHOST + target.toLowerCase();
        add({ id: gid, kind: 'unresolved', label: ghostLabel(target), weight: 0 });
        edges.push({ source: src, target: gid });
      }
    }
  }

  // 4. tag nodes + note→tag edges
  if (showTags) {
    for (const f of mdFiles) {
      const meta = cache.getFileCache(f);
      if (!meta) continue;
      for (const tag of collectFileTags(meta)) {
        const tid = TAG + tag.toLowerCase();
        add({ id: tid, kind: 'tag', label: tag, weight: 0 });
        edges.push({ source: f.path, target: tid });
      }
    }
  }

  // 5. search filter (metadata-only; keeps the local-graph center)
  if (opts.filterQuery && opts.filterQuery.trim()) {
    edges = applyFilter(app, nodes, edges, opts.filterQuery, opts.centerPath);
  }

  // 6. local-graph neighborhood
  if (opts.centerPath) {
    ensureCenter(app, nodes, opts.centerPath);
    edges = localSubgraph(
      nodes,
      edges,
      opts.centerPath,
      Math.max(1, Math.min(3, opts.depth ?? 1)),
      opts.incoming !== false,
      opts.outgoing !== false,
    );
  } else if (!showOrphans) {
    // 6b. drop orphans (degree 0) in global mode
    const degree = degreeMap(edges);
    for (const id of [...nodes.keys()]) if ((degree.get(id) ?? 0) === 0) nodes.delete(id);
  }

  // 7. weights = inbound reference count over the final edge set
  for (const n of nodes.values()) n.weight = 0;
  for (const e of edges) {
    const t = nodes.get(e.target);
    if (t) t.weight += 1;
  }

  return { nodes: [...nodes.values()], edges };
}

/* -- helpers ---------------------------------------------------------------- */

function ghostLabel(target: string): string {
  // strip a #subpath so "Note#Heading" shows as "Note"
  const hash = target.indexOf('#');
  const base = hash >= 0 ? target.slice(0, hash) : target;
  const slash = base.lastIndexOf('/');
  const name = slash >= 0 ? base.slice(slash + 1) : base;
  return name.replace(/\.md$/i, '') || target;
}

function degreeMap(edges: GraphEdge[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of edges) {
    m.set(e.source, (m.get(e.source) ?? 0) + 1);
    m.set(e.target, (m.get(e.target) ?? 0) + 1);
  }
  return m;
}

/** Inline + frontmatter tags for a file as display strings (with '#'), deduped. */
export function collectFileTags(meta: CachedMetadata): string[] {
  const out = new Map<string, string>(); // lower(no #) -> display(with #)
  for (const t of meta.tags ?? []) {
    const key = t.tag.replace(/^#/, '').toLowerCase();
    if (!out.has(key)) out.set(key, t.tag.startsWith('#') ? t.tag : '#' + t.tag);
  }
  const fm = meta.frontmatter;
  if (fm) {
    for (const t of normalizeFrontmatterTags(fm['tags'] ?? fm['tag'])) {
      const key = t.replace(/^#/, '').toLowerCase();
      if (!out.has(key)) out.set(key, '#' + t.replace(/^#/, ''));
    }
  }
  return [...out.values()];
}

function normalizeFrontmatterTags(raw: unknown): string[] {
  if (raw == null) return [];
  const list: string[] = [];
  const push = (v: unknown): void => {
    if (typeof v === 'string') {
      for (const part of v.split(/[,\s]+/)) if (part) list.push(part);
    } else if (typeof v === 'number') {
      list.push(String(v));
    }
  };
  if (Array.isArray(raw)) for (const v of raw) push(v);
  else push(raw);
  return list;
}

/** Excluded-files matcher (settings.app.userIgnoreFilters): substrings + /regex/. */
function isExcludedFromGraph(path: VaultPath, filters: string[]): boolean {
  for (const raw of filters) {
    const f = raw.trim();
    if (!f) continue;
    if (f.length > 1 && f.startsWith('/') && f.endsWith('/')) {
      try {
        if (new RegExp(f.slice(1, -1)).test(path)) return true;
      } catch {
        /* invalid user regex: ignore */
      }
    } else if (path.toLowerCase().includes(f.toLowerCase())) {
      return true;
    }
  }
  return false;
}

function ensureCenter(app: App, nodes: Map<string, GraphNode>, centerPath: VaultPath): void {
  if (nodes.has(centerPath)) return;
  const file = app.vault.getFileByPath(centerPath);
  if (!file) return;
  nodes.set(centerPath, {
    id: centerPath,
    kind: file.extension === 'md' ? 'note' : 'attachment',
    label: file.extension === 'md' ? file.basename : file.name,
    weight: 0,
  });
}

/** Directed BFS from `center`, keeping nodes within `depth` hops. */
function localSubgraph(
  nodes: Map<string, GraphNode>,
  edges: GraphEdge[],
  center: string,
  depth: number,
  incoming: boolean,
  outgoing: boolean,
): GraphEdge[] {
  const out = new Map<string, string[]>();
  const inc = new Map<string, string[]>();
  const push = (m: Map<string, string[]>, k: string, v: string): void => {
    const arr = m.get(k);
    if (arr) arr.push(v);
    else m.set(k, [v]);
  };
  for (const e of edges) {
    push(out, e.source, e.target);
    push(inc, e.target, e.source);
  }

  const keep = new Set<string>([center]);
  let frontier = new Set<string>([center]);
  for (let d = 0; d < depth; d++) {
    const next = new Set<string>();
    for (const id of frontier) {
      if (outgoing) for (const t of out.get(id) ?? []) if (!keep.has(t)) next.add(t);
      if (incoming) for (const s of inc.get(id) ?? []) if (!keep.has(s)) next.add(s);
    }
    for (const id of next) keep.add(id);
    if (next.size === 0) break;
    frontier = next;
  }

  for (const id of [...nodes.keys()]) if (!keep.has(id)) nodes.delete(id);
  return edges.filter((e) => keep.has(e.source) && keep.has(e.target));
}

/* ============================================================================
 * Search-filter / color-group query matching (metadata-only, synchronous).
 *
 * buildGraphData is synchronous but W5a's runSearch is async, so graph filtering
 * and color groups use this self-contained matcher over the metadata cache
 * (path:/file:/tag:/bare-term, AND/OR/-, parens). Content-scanning operators
 * degrade to a name/path term match (noted). When richer filtering is needed the
 * sanctioned `@/features/search/query` import is available for a future pass.
 * ========================================================================== */

export interface MatchCtx {
  id: string;
  kind: GraphNodeKind;
  labelLower: string;
  pathLower: string;
  nameLower: string;
  tags: string[]; // display with '#'
}

export type NodeMatcher = (c: MatchCtx) => boolean;

export function buildMatchContexts(app: App, nodes: GraphNode[]): Map<string, MatchCtx> {
  const cache = app.metadataCache;
  const out = new Map<string, MatchCtx>();
  for (const n of nodes) {
    let pathLower = n.id.toLowerCase();
    let nameLower = n.label.toLowerCase();
    let tags: string[] = [];
    if (n.kind === 'note' || n.kind === 'attachment') {
      pathLower = n.id.toLowerCase();
      const file = app.vault.getFileByPath(n.id);
      nameLower = (file ? file.name : n.label).toLowerCase();
      if (file && file.extension === 'md') {
        const meta = cache.getFileCache(file);
        if (meta) tags = collectFileTags(meta);
      }
    } else if (n.kind === 'tag') {
      tags = [n.label];
      pathLower = n.label.toLowerCase();
      nameLower = n.label.toLowerCase();
    }
    out.set(n.id, { id: n.id, kind: n.kind, labelLower: n.label.toLowerCase(), pathLower, nameLower, tags });
  }
  return out;
}

interface Tok {
  type: 'op' | 'term' | 'phrase' | 'or' | 'not' | 'lparen' | 'rparen';
  value: string;
  op?: string;
}

function tokenize(q: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  const n = q.length;
  const isSpace = (c: string): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r';
  while (i < n) {
    const c = q[i]!;
    if (isSpace(c)) {
      i++;
      continue;
    }
    if (c === '(') {
      toks.push({ type: 'lparen', value: '(' });
      i++;
      continue;
    }
    if (c === ')') {
      toks.push({ type: 'rparen', value: ')' });
      i++;
      continue;
    }
    if (c === '-' && (i + 1 < n) && !isSpace(q[i + 1]!)) {
      toks.push({ type: 'not', value: '-' });
      i++;
      continue;
    }
    // read a bareword / operator / quoted chunk (up to whitespace or paren)
    let op: string | undefined;
    let val = '';
    // possible "op:" prefix
    const opMatch = /^([a-zA-Z-]+):/.exec(q.slice(i));
    if (opMatch) {
      op = opMatch[1]!.toLowerCase();
      i += opMatch[0].length;
    }
    if (q[i] === '"') {
      i++;
      while (i < n && q[i] !== '"') {
        val += q[i];
        i++;
      }
      if (q[i] === '"') i++;
      toks.push(op ? { type: 'op', op, value: val } : { type: 'phrase', value: val });
      continue;
    }
    while (i < n && !isSpace(q[i]!) && q[i] !== '(' && q[i] !== ')') {
      val += q[i];
      i++;
    }
    if (op) toks.push({ type: 'op', op, value: val });
    else if (val === 'OR') toks.push({ type: 'or', value: 'OR' });
    else if (val) toks.push({ type: 'term', value: val });
  }
  return toks;
}

const TRUE: NodeMatcher = () => true;

/** Compile a graph query string into a synchronous node matcher. */
export function compileGraphQuery(query: string): NodeMatcher {
  const toks = tokenize(query);
  let pos = 0;
  const peek = (): Tok | undefined => toks[pos];
  const next = (): Tok | undefined => toks[pos++];

  function parseOr(): NodeMatcher {
    let left = parseAnd();
    while (peek()?.type === 'or') {
      next();
      const right = parseAnd();
      const l = left;
      left = (c) => l(c) || right(c);
    }
    return left;
  }
  function parseAnd(): NodeMatcher {
    const preds: NodeMatcher[] = [];
    for (let t = peek(); t && t.type !== 'or' && t.type !== 'rparen'; t = peek()) {
      preds.push(parseUnary());
    }
    if (preds.length === 0) return TRUE;
    if (preds.length === 1) return preds[0]!;
    return (c) => preds.every((p) => p(c));
  }
  function parseUnary(): NodeMatcher {
    if (peek()?.type === 'not') {
      next();
      const p = parseAtom();
      return (c) => !p(c);
    }
    return parseAtom();
  }
  function parseAtom(): NodeMatcher {
    const t = next();
    if (!t) return TRUE;
    if (t.type === 'lparen') {
      const p = parseOr();
      if (peek()?.type === 'rparen') next();
      return p;
    }
    if (t.type === 'op') return opMatcher(t.op!, t.value);
    return termMatcher(t.value);
  }

  const matcher = parseOr();
  return toks.length === 0 ? TRUE : matcher;
}

function termMatcher(raw: string): NodeMatcher {
  const v = raw.toLowerCase();
  if (!v) return TRUE;
  return (c) => c.labelLower.includes(v) || c.pathLower.includes(v) || c.tags.some((t) => t.toLowerCase().includes(v));
}

function tagMatcher(raw: string): NodeMatcher {
  const norm = raw.replace(/^#/, '').toLowerCase();
  if (!norm) return TRUE;
  return (c) =>
    c.tags.some((t) => {
      const tl = t.replace(/^#/, '').toLowerCase();
      return tl === norm || tl.startsWith(norm + '/');
    });
}

function opMatcher(op: string, arg: string): NodeMatcher {
  const v = arg.toLowerCase();
  switch (op) {
    case 'path':
      return (c) => c.pathLower.includes(v);
    case 'file':
      return (c) => c.nameLower.includes(v);
    case 'tag':
      return tagMatcher(arg);
    // content-scanning operators can't run synchronously here — degrade to a
    // name/path term match rather than nuking the graph (documented limitation).
    case 'content':
    case 'line':
    case 'block':
    case 'section':
    case 'task':
    case 'task-todo':
    case 'task-done':
    case 'match-case':
    case 'ignore-case':
      return termMatcher(arg);
    default:
      return termMatcher(op + ':' + arg);
  }
}

/**
 * Keep nodes matching `query` plus any tag/ghost/attachment satellites connected
 * to a kept file node; always keep `centerPath` (local-graph focus). Mutates
 * `nodes` (deletes non-kept) and returns the surviving edges.
 */
function applyFilter(
  app: App,
  nodes: Map<string, GraphNode>,
  edges: GraphEdge[],
  query: string,
  centerPath: VaultPath | undefined,
): GraphEdge[] {
  const ctxs = buildMatchContexts(app, [...nodes.values()]);
  const pred = compileGraphQuery(query);

  const keep = new Set<string>();
  for (const n of nodes.values()) {
    if (centerPath && n.id === centerPath) {
      keep.add(n.id);
      continue;
    }
    const ctx = ctxs.get(n.id);
    if (ctx && pred(ctx)) keep.add(n.id);
  }
  // pull in satellites (tags/ghosts/attachments) attached to a kept file node
  for (const e of edges) {
    const s = nodes.get(e.source);
    const t = nodes.get(e.target);
    if (!s || !t) continue;
    if (keep.has(e.source) && (t.kind === 'tag' || t.kind === 'unresolved' || t.kind === 'attachment')) keep.add(e.target);
    if (keep.has(e.target) && (s.kind === 'tag' || s.kind === 'unresolved' || s.kind === 'attachment')) keep.add(e.source);
  }

  for (const id of [...nodes.keys()]) if (!keep.has(id)) nodes.delete(id);
  return edges.filter((e) => keep.has(e.source) && keep.has(e.target));
}
