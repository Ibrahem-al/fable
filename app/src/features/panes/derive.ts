/**
 * Pane derivations — OWNER: W5c panes. PURE, framework-free, unit-tested.
 *
 * The four knowledge-navigation panes (backlinks / outgoing links / tags /
 * outline) all render structures derived from `app.metadataCache`. The tricky,
 * correctness-sensitive transforms live here as pure functions so they can be
 * tested in the node vitest env without React or a DOM:
 *
 *  - buildTagTree     : flat TagInfo[] -> nested '/'-hierarchy with rolled-up counts
 *  - buildOutline     : flat HeadingCache[] -> nested heading tree (level-driven)
 *  - makeMentionLink  : canonical [[link]] / aliased [[link|display]] for the
 *                       Backlinks "Link" action (spec digest-core §3.2/§3.8)
 *  - wrapMention      : offset-safe text edit that wraps one raw occurrence
 *  - snippetForPos    : single-line context snippet split around a match
 */
import type { HeadingCache, Pos, TagInfo } from '@/core/types';

/* ============================================================================
 * Tag tree
 * ========================================================================== */

export interface TagTreeNode {
  /** Full case-preserved tag path without '#', e.g. "fable/guide". */
  id: string;
  /** Last path segment, e.g. "guide". */
  name: string;
  /** Display tag WITH '#'. For a real tag: first-seen casing; else "#"+id. */
  display: string;
  /** Total occurrences including all descendants. */
  count: number;
  /** Occurrences of THIS exact tag (0 for pure intermediate nodes). */
  self: number;
  children: TagTreeNode[];
}

export type TagSort = 'frequency' | 'name' | 'name-rev';

interface MutableTagNode extends TagTreeNode {
  children: MutableTagNode[];
  childMap: Map<string, MutableTagNode>;
}

/**
 * Build the nested tag hierarchy from the cache's flat, case-folded tag list.
 * Segments split on '/'; counts roll up so a parent's count includes every
 * descendant (matching Obsidian's hierarchy-inclusive Tags pane). Matching is
 * case-insensitive; the first-seen casing is preserved for display.
 */
export function buildTagTree(tags: TagInfo[], sort: TagSort = 'frequency'): TagTreeNode[] {
  const roots = new Map<string, MutableTagNode>();

  const ensure = (map: Map<string, MutableTagNode>, seg: string, id: string): MutableTagNode => {
    const key = seg.toLowerCase();
    let node = map.get(key);
    if (!node) {
      node = { id, name: seg, display: '#' + id, count: 0, self: 0, children: [], childMap: new Map() };
      map.set(key, node);
    }
    return node;
  };

  for (const { tag, count } of tags) {
    const path = tag.replace(/^#/, '');
    if (!path) continue;
    const segs = path.split('/');
    let map = roots;
    let acc = '';
    let node: MutableTagNode | null = null;
    for (const seg of segs) {
      if (!seg) continue;
      acc = acc ? `${acc}/${seg}` : seg;
      node = ensure(map, seg, acc);
      node.count += count;
      map = node.childMap;
    }
    if (node) {
      node.self += count;
      node.display = tag; // exact first-seen casing WITH '#'
    }
  }

  const finalize = (map: Map<string, MutableTagNode>): TagTreeNode[] => {
    const arr = [...map.values()];
    sortTagNodes(arr, sort);
    return arr.map((n) => ({
      id: n.id,
      name: n.name,
      display: n.self > 0 ? n.display : '#' + n.id,
      count: n.count,
      self: n.self,
      children: finalize(n.childMap),
    }));
  };
  return finalize(roots);
}

function sortTagNodes(arr: MutableTagNode[], sort: TagSort): void {
  if (sort === 'name') arr.sort((a, b) => a.name.localeCompare(b.name));
  else if (sort === 'name-rev') arr.sort((a, b) => b.name.localeCompare(a.name));
  else arr.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Flatten a tag tree to every node id (used for expand/collapse-all state). */
export function allTagIds(nodes: TagTreeNode[]): string[] {
  const out: string[] = [];
  const walk = (list: TagTreeNode[]): void => {
    for (const n of list) {
      if (n.children.length) {
        out.push(n.id);
        walk(n.children);
      }
    }
  };
  walk(nodes);
  return out;
}

/* ============================================================================
 * Outline (heading tree)
 * ========================================================================== */

export interface OutlineNode {
  heading: string;
  level: number;
  /** 0-based source line of the heading (metadata Loc). */
  line: number;
  children: OutlineNode[];
}

/**
 * Build a nested heading tree from the cache's flat heading list. A heading
 * nests under the nearest preceding heading of a strictly lower level, so
 * non-monotonic jumps (an h3 directly after an h1) still parent correctly.
 */
export function buildOutline(headings: HeadingCache[]): OutlineNode[] {
  const roots: OutlineNode[] = [];
  const stack: OutlineNode[] = [];
  for (const h of headings) {
    const node: OutlineNode = {
      heading: h.heading,
      level: h.level,
      line: h.position.start.line,
      children: [],
    };
    while (stack.length && (stack[stack.length - 1]?.level ?? 0) >= h.level) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(node);
    else roots.push(node);
    stack.push(node);
  }
  return roots;
}

/* ============================================================================
 * Mention linking (Backlinks "Link" action)
 * ========================================================================== */

/**
 * Produce the wikilink text for linking an unlinked mention. `linktext` is the
 * canonical target (from metadataCache.fileToLinktext); `rawMatch` is the exact
 * text found in the source. When they differ (an alias or different casing) the
 * aliased form `[[target|display]]` is emitted, preserving the original text as
 * display — matching Obsidian (digest-core §3.2: "canonical target + alias
 * display, NOT [[alias]]"). Identical text collapses to a plain `[[target]]`.
 */
export function makeMentionLink(linktext: string, rawMatch: string): string {
  return rawMatch === linktext ? `[[${linktext}]]` : `[[${linktext}|${rawMatch}]]`;
}

/**
 * Offset-safe single-occurrence wrap. Returns the new document text with the
 * `[start,end)` occurrence replaced by `replacement`. If the offsets are stale
 * (the document shifted since the mention was computed) it re-locates the exact
 * `rawExpected` near the original offset; returns null when it cannot be applied
 * safely (caller then skips the edit rather than corrupting the file).
 */
export function wrapMention(
  text: string,
  start: number,
  end: number,
  rawExpected: string,
  replacement: string,
): string | null {
  if (start >= 0 && end <= text.length && text.slice(start, end) === rawExpected) {
    return text.slice(0, start) + replacement + text.slice(end);
  }
  const from = text.indexOf(rawExpected, Math.max(0, start - 64));
  if (from === -1) return null;
  return text.slice(0, from) + replacement + text.slice(from + rawExpected.length);
}

/* ============================================================================
 * Context snippets
 * ========================================================================== */

export interface Snippet {
  /** 0-based line of the match. */
  line: number;
  before: string;
  match: string;
  after: string;
  /** True when the before/after was elided to fit maxLen. */
  truncated: boolean;
}

/**
 * Extract a single-line context snippet around `pos`, split into the text
 * before, the matched text, and the text after — for highlight rendering. When
 * the line is longer than `maxLen` the surrounding context is elided with an
 * ellipsis, keeping the match centred. Leading indentation on the line is
 * trimmed for readability.
 */
export function snippetForPos(text: string, pos: Pos, maxLen = 140): Snippet {
  const startOff = clamp(pos.start.offset, 0, text.length);
  const endOff = clamp(pos.end.offset, startOff, text.length);
  const lineStart = text.lastIndexOf('\n', startOff - 1) + 1;
  let lineEnd = text.indexOf('\n', endOff);
  if (lineEnd === -1) lineEnd = text.length;
  const lineText = text.slice(lineStart, lineEnd);

  const relStart = startOff - lineStart;
  const relEnd = endOff - lineStart;
  let before = lineText.slice(0, relStart).replace(/^\s+/, '');
  const match = lineText.slice(relStart, relEnd);
  let after = lineText.slice(relEnd).replace(/\s+$/, '');

  const budget = Math.max(24, Math.floor((maxLen - match.length) / 2));
  let truncated = false;
  if (before.length > budget) {
    before = '…' + before.slice(before.length - budget);
    truncated = true;
  }
  if (after.length > budget) {
    after = after.slice(0, budget) + '…';
    truncated = true;
  }
  return { line: pos.start.line, before, match, after, truncated };
}

/** The 0-based lines immediately above/below the match line (for "more context"). */
export function neighborLines(text: string, line: number, radius = 1): { above: string[]; below: string[] } {
  const lines = text.split('\n');
  const above: string[] = [];
  const below: string[] = [];
  for (let i = Math.max(0, line - radius); i < line; i++) above.push((lines[i] ?? '').trim());
  for (let i = line + 1; i <= Math.min(lines.length - 1, line + radius); i++) below.push((lines[i] ?? '').trim());
  return { above, below };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}
