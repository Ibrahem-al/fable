/**
 * Search evaluator + planner — OWNER: W5a search.
 *
 * Pipeline (ARCHITECTURE §6): parse -> plan -> stream.
 *  1. PLAN: partition the AST. Cache-resolvable predicates on the AND spine
 *     (tag: via tagIndex, file:/path: via names) narrow the candidate set with
 *     ZERO content reads. `astNeedsContent` decides whether any file body must be
 *     read at all — a pure `tag:`/`file:`/`[property]` query never touches disk.
 *  2. STREAM: for each candidate, build a lightweight Doc (metadata always,
 *     content only when needed), evaluate the boolean AST, and — on a hit —
 *     collect highlight ranges. Cooperative: yields every CHUNK files and bails
 *     on an AbortSignal so superseded searches stop promptly.
 *
 * A file matches iff the whole boolean expression is true; highlights come only
 * from POSITIVE (non-negated) content/title leaves that actually matched.
 */
import type {
  App,
  CachedMetadata,
  Loc,
  Pos,
  TFile,
  VaultPath,
} from '@/core/types';
import { getFrontmatterTags } from '@/core/metadata/frontmatter';
import { pathExtension } from '@/core/paths';
import type {
  OperatorName,
  QueryNode,
  SearchFileResult,
  SearchMatchRange,
  SearchOptions,
  SearchSortOrder,
} from './query';
import { isEmptyQuery, parseQuery } from './query';

/* ============================================================================
 * Per-file evaluation context
 * ========================================================================== */

interface Doc {
  file: TFile;
  path: string;
  /** Display name (basename for md, full name otherwise). */
  displayName: string;
  cache: CachedMetadata | null;
  frontmatter: Record<string, unknown> | null;
  /** Tags WITH '#', inline + frontmatter union. */
  tags: string[];
  /** Full file text (null when not read — non-content queries / binaries). */
  content: string | null;
  _lineStarts?: number[];
}

interface EvalCtx {
  caseSensitive: boolean;
}

const CONTENT_OPS = new Set<OperatorName>([
  'content',
  'line',
  'block',
  'section',
  'task',
  'task-todo',
  'task-done',
]);

/* ============================================================================
 * Text helpers
 * ========================================================================== */

function contains(hay: string, needle: string, cs: boolean): boolean {
  if (needle === '') return true;
  return cs ? hay.includes(needle) : hay.toLowerCase().includes(needle.toLowerCase());
}

/** All start offsets where `needle` occurs in `hay`. */
function findAll(hay: string, needle: string, cs: boolean): number[] {
  if (needle === '') return [];
  const h = cs ? hay : hay.toLowerCase();
  const n = cs ? needle : needle.toLowerCase();
  const out: number[] = [];
  let from = 0;
  for (;;) {
    const idx = h.indexOf(n, from);
    if (idx === -1) break;
    out.push(idx);
    from = idx + n.length;
  }
  return out;
}

/** True at `i` for an unbounded quantifier (`*`, `+`, or `{n,}` with no upper bound). */
function unboundedQuantAt(source: string, i: number): boolean {
  const c = source[i];
  if (c === '*' || c === '+') return true;
  if (c === '{') return /^\{\d*,\}/.test(source.slice(i));
  return false;
}

/**
 * Conservative ReDoS guard. Search evaluates the user's regex live per keystroke
 * over every file, so a pattern with nested unbounded quantifiers — like
 * `(a+)+$` or `(([a-z]+))+` — can backtrack exponentially and freeze the whole
 * renderer for minutes (QF-1). We scan the source for a group that (directly or
 * via a nested group) contains an unbounded quantifier AND is itself followed by
 * an unbounded quantifier — the classic exponential form — and refuse to compile
 * it. Over-rejection (e.g. the polynomial `(a+b)+`) is acceptable: a rejected
 * pattern simply matches nothing rather than hanging the UI.
 */
function isCatastrophicRegex(source: string): boolean {
  const stack: boolean[] = []; // per open group: does it contain an unbounded quantifier?
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '\\') {
      i++; // skip the escaped char
      continue;
    }
    if (c === '[') {
      i++;
      while (i < source.length && source[i] !== ']') {
        if (source[i] === '\\') i++;
        i++;
      }
      continue;
    }
    if (c === '(') {
      stack.push(false);
      continue;
    }
    if (c === ')') {
      const inner = stack.pop() ?? false;
      const quantified = unboundedQuantAt(source, i + 1);
      if (inner && quantified) return true;
      // The child's content (and any unbounded quantifier on it) is part of the
      // parent group too — propagate so nested groups are still caught.
      if ((inner || quantified) && stack.length) stack[stack.length - 1] = true;
      continue;
    }
    if (unboundedQuantAt(source, i) && stack.length) stack[stack.length - 1] = true;
  }
  return false;
}

/** Compile a /regex/ AST node; case follows the toggle unless an `i` flag is explicit. */
function compileRegex(source: string, flags: string, cs: boolean): RegExp | null {
  // Refuse catastrophic-backtracking patterns before they can freeze the UI.
  if (isCatastrophicRegex(source)) {
    if (!warnedPatterns.has(source)) {
      warnedPatterns.add(source);
      console.warn(`[fable] search: skipping expensive regex /${source}/ (possible catastrophic backtracking)`);
    }
    return null;
  }
  const set = new Set<string>();
  for (const f of flags) if (f !== 'g' && f !== 'y') set.add(f);
  set.add('g');
  if (!cs || flags.includes('i')) set.add('i');
  try {
    return new RegExp(source, [...set].join(''));
  } catch {
    return null;
  }
}

/** Sources already warned about, so the console isn't spammed per keystroke/file. */
const warnedPatterns = new Set<string>();

function regexRanges(re: RegExp, text: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  re.lastIndex = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const start = m.index;
    const end = start + (m[0]?.length ?? 0);
    out.push([start, end]);
    if (m[0] === '') re.lastIndex++; // avoid zero-width infinite loop
  }
  return out;
}

function lineStartsOf(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return starts;
}

function offsetToLoc(lineStarts: number[], offset: number): Loc {
  let lo = 0;
  let hi = lineStarts.length - 1;
  let line = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((lineStarts[mid] ?? 0) <= offset) {
      line = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return { line, col: offset - (lineStarts[line] ?? 0), offset };
}

/* ============================================================================
 * Boolean evaluation
 * ========================================================================== */

function evalNode(node: QueryNode, doc: Doc, ctx: EvalCtx): boolean {
  switch (node.kind) {
    case 'and':
      return node.children.every((c) => evalNode(c, doc, ctx));
    case 'or':
      return node.children.some((c) => evalNode(c, doc, ctx));
    case 'not':
      return !evalNode(node.child, doc, ctx);
    case 'term':
    case 'phrase':
      return matchTextLeaf(node.text, doc, ctx);
    case 'regex':
      return matchRegexLeaf(node, doc, ctx);
    case 'op':
      return evalOp(node.op, node.arg, doc, ctx);
    case 'property':
      return evalProperty(node, doc, ctx);
  }
}

/** Bare term/phrase: matches file content OR path (path includes the name). */
function matchTextLeaf(text: string, doc: Doc, ctx: EvalCtx): boolean {
  if (text === '') return true;
  if (doc.content != null && contains(doc.content, text, ctx.caseSensitive)) return true;
  return contains(doc.path, text, ctx.caseSensitive);
}

function matchRegexLeaf(
  node: Extract<QueryNode, { kind: 'regex' }>,
  doc: Doc,
  ctx: EvalCtx,
): boolean {
  const re = compileRegex(node.source, node.flags, ctx.caseSensitive);
  if (!re) return false;
  if (doc.content != null && re.test(doc.content)) return true;
  re.lastIndex = 0;
  return re.test(doc.path);
}

function evalOp(op: OperatorName, arg: QueryNode, doc: Doc, ctx: EvalCtx): boolean {
  switch (op) {
    case 'file':
      return evalTextScope(arg, doc.file.name, ctx);
    case 'path':
      return evalTextScope(arg, doc.path, ctx);
    case 'content':
      return evalTextScope(arg, doc.content ?? '', ctx);
    case 'tag':
      return evalTagNode(arg, doc.tags);
    case 'match-case':
      return evalNode(arg, doc, { caseSensitive: true });
    case 'ignore-case':
      return evalNode(arg, doc, { caseSensitive: false });
    case 'line':
      return contentLines(doc).some((l) => evalTextScope(arg, l.text, ctx));
    case 'block':
      return contentBlocks(doc).some((b) => evalTextScope(arg, b.text, ctx));
    case 'section':
      return contentSections(doc).some((s) => evalTextScope(arg, s.text, ctx));
    case 'task':
      return taskUnits(doc, 'any').some((t) => evalTextScope(arg, t.text, ctx));
    case 'task-todo':
      return taskUnits(doc, 'todo').some((t) => evalTextScope(arg, t.text, ctx));
    case 'task-done':
      return taskUnits(doc, 'done').some((t) => evalTextScope(arg, t.text, ctx));
  }
}

/** Evaluate a sub-query where term/phrase/regex match as substrings of `text`. */
function evalTextScope(node: QueryNode, text: string, ctx: EvalCtx): boolean {
  switch (node.kind) {
    case 'and':
      return node.children.every((c) => evalTextScope(c, text, ctx));
    case 'or':
      return node.children.some((c) => evalTextScope(c, text, ctx));
    case 'not':
      return !evalTextScope(node.child, text, ctx);
    case 'term':
    case 'phrase':
      return contains(text, node.text, ctx.caseSensitive);
    case 'regex': {
      const re = compileRegex(node.source, node.flags, ctx.caseSensitive);
      return re ? re.test(text) : false;
    }
    case 'op':
      if (node.op === 'match-case') return evalTextScope(node.arg, text, { caseSensitive: true });
      if (node.op === 'ignore-case') return evalTextScope(node.arg, text, { caseSensitive: false });
      return false;
    case 'property':
      return false;
  }
}

/** tag: sub-query against a file's tag list (hierarchy-inclusive). */
function evalTagNode(node: QueryNode, tags: string[]): boolean {
  switch (node.kind) {
    case 'and':
      return node.children.every((c) => evalTagNode(c, tags));
    case 'or':
      return node.children.some((c) => evalTagNode(c, tags));
    case 'not':
      return !evalTagNode(node.child, tags);
    case 'term':
    case 'phrase': {
      const needle = node.text.replace(/^#/, '');
      if (needle === '') return tags.length > 0;
      return tags.some((t) => tagMatches(t, needle));
    }
    case 'regex': {
      const re = compileRegex(node.source, node.flags, false);
      return re ? tags.some((t) => re.test(t)) : false;
    }
    default:
      return false;
  }
}

function tagMatches(tag: string, needle: string): boolean {
  const t = tag.replace(/^#/, '').toLowerCase();
  const n = needle.toLowerCase();
  return t === n || t.startsWith(n + '/');
}

/* ============================================================================
 * Property ([...]) evaluation
 * ========================================================================== */

function evalProperty(node: Extract<QueryNode, { kind: 'property' }>, doc: Doc, ctx: EvalCtx): boolean {
  const fm = doc.frontmatter;
  if (!fm) return false;
  const values = getPropertyValues(fm, node.name);
  if (values === null) return false; // property absent
  if (node.matchNull) return values.length === 0 || values.every((v) => v.trim() === '');
  if (node.compare && node.number !== undefined) {
    return values.some((v) => {
      const n = Number(v);
      return !Number.isNaN(n) && (node.compare === '<' ? n < node.number! : n > node.number!);
    });
  }
  if (node.value) return matchPropertyValue(node.value, values, ctx);
  return true; // [name] — present with any value
}

function matchPropertyValue(node: QueryNode, values: string[], ctx: EvalCtx): boolean {
  switch (node.kind) {
    case 'or':
      return node.children.some((c) => matchPropertyValue(c, values, ctx));
    case 'and':
      return node.children.every((c) => matchPropertyValue(c, values, ctx));
    case 'not':
      return !matchPropertyValue(node.child, values, ctx);
    case 'term':
    case 'phrase': {
      const target = node.text.trim();
      return values.some((v) =>
        ctx.caseSensitive
          ? v.trim() === target
          : v.trim().toLowerCase() === target.toLowerCase(),
      );
    }
    case 'regex': {
      const re = compileRegex(node.source, node.flags, ctx.caseSensitive);
      return re ? values.some((v) => re.test(v)) : false;
    }
    default:
      return false;
  }
}

/** Values for a frontmatter property (case-insensitive key; merges tag/tags, alias/aliases). null when absent. */
function getPropertyValues(fm: Record<string, unknown>, name: string): string[] | null {
  const lname = name.toLowerCase();
  const synonyms =
    lname === 'tags' || lname === 'tag'
      ? ['tags', 'tag']
      : lname === 'aliases' || lname === 'alias'
        ? ['aliases', 'alias']
        : [lname];
  let found = false;
  const out: string[] = [];
  for (const [key, value] of Object.entries(fm)) {
    if (!synonyms.includes(key.toLowerCase())) continue;
    found = true;
    collectScalars(value, out);
  }
  return found ? out : null;
}

function collectScalars(value: unknown, out: string[]): void {
  if (value === null || value === undefined) return;
  if (Array.isArray(value)) {
    for (const v of value) collectScalars(v, out);
  } else if (typeof value === 'object') {
    // nested map — stringify leaves
    for (const v of Object.values(value as Record<string, unknown>)) collectScalars(v, out);
  } else {
    out.push(String(value));
  }
}

/* ============================================================================
 * Content unit extractors (line / block / section / task) — lazy per doc
 * ========================================================================== */

interface Unit {
  text: string;
  /** Absolute offset of `text[0]` in the file content. */
  offset: number;
}

function contentLines(doc: Doc): Unit[] {
  const text = doc.content ?? '';
  const starts = lineStarts(doc);
  const out: Unit[] = [];
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i] ?? 0;
    const end = i + 1 < starts.length ? (starts[i + 1] ?? text.length) - 1 : text.length;
    out.push({ text: text.slice(start, end), offset: start });
  }
  return out;
}

function contentBlocks(doc: Doc): Unit[] {
  const text = doc.content ?? '';
  const sections = doc.cache?.sections;
  if (!sections || sections.length === 0) return contentLines(doc);
  return sections.map((s) => ({
    text: text.slice(s.position.start.offset, s.position.end.offset),
    offset: s.position.start.offset,
  }));
}

function contentSections(doc: Doc): Unit[] {
  const text = doc.content ?? '';
  const headings = doc.cache?.headings;
  if (!headings || headings.length === 0) return [{ text, offset: 0 }];
  const out: Unit[] = [];
  // content before the first heading
  const firstStart = headings[0]!.position.start.offset;
  if (firstStart > 0) out.push({ text: text.slice(0, firstStart), offset: 0 });
  for (let i = 0; i < headings.length; i++) {
    const start = headings[i]!.position.start.offset;
    const end = i + 1 < headings.length ? headings[i + 1]!.position.start.offset : text.length;
    out.push({ text: text.slice(start, end), offset: start });
  }
  return out;
}

function taskUnits(doc: Doc, kind: 'any' | 'todo' | 'done'): Unit[] {
  const text = doc.content ?? '';
  const items = doc.cache?.listItems;
  if (!items) return [];
  const out: Unit[] = [];
  for (const it of items) {
    if (it.task === undefined) continue;
    const done = it.task === 'x' || it.task === 'X';
    if (kind === 'todo' && it.task !== ' ') continue;
    if (kind === 'done' && !done) continue;
    out.push({
      text: text.slice(it.position.start.offset, it.position.end.offset),
      offset: it.position.start.offset,
    });
  }
  return out;
}

function lineStarts(doc: Doc): number[] {
  if (!doc._lineStarts) doc._lineStarts = lineStartsOf(doc.content ?? '');
  return doc._lineStarts;
}

/* ============================================================================
 * Highlight collection (positive leaves only)
 * ========================================================================== */

interface RangeSink {
  content: Array<[number, number]>;
  title: Array<[number, number]>;
}

function collectRanges(node: QueryNode, doc: Doc, ctx: EvalCtx, sink: RangeSink): void {
  switch (node.kind) {
    case 'and':
    case 'or':
      for (const c of node.children) collectRanges(c, doc, ctx, sink);
      return;
    case 'not':
      return; // negated matches are never highlighted
    case 'term':
    case 'phrase': {
      if (doc.content != null) {
        for (const s of findAll(doc.content, node.text, ctx.caseSensitive)) {
          sink.content.push([s, s + node.text.length]);
        }
      }
      for (const s of findAll(doc.displayName, node.text, ctx.caseSensitive)) {
        sink.title.push([s, s + node.text.length]);
      }
      return;
    }
    case 'regex': {
      const re = compileRegex(node.source, node.flags, ctx.caseSensitive);
      if (!re) return;
      if (doc.content != null) for (const r of regexRanges(re, doc.content)) sink.content.push(r);
      for (const r of regexRanges(re, doc.displayName)) sink.title.push(r);
      return;
    }
    case 'op':
      collectOpRanges(node.op, node.arg, doc, ctx, sink);
      return;
    case 'property':
      return;
  }
}

function collectOpRanges(
  op: OperatorName,
  arg: QueryNode,
  doc: Doc,
  ctx: EvalCtx,
  sink: RangeSink,
): void {
  switch (op) {
    case 'file':
      for (const r of scopeRanges(arg, doc.displayName, ctx)) sink.title.push(r);
      return;
    case 'path':
      // highlight only the portion falling inside the display name
      for (const r of scopeRanges(arg, doc.displayName, ctx)) sink.title.push(r);
      return;
    case 'content':
      if (doc.content != null) for (const r of scopeRanges(arg, doc.content, ctx)) sink.content.push(r);
      return;
    case 'tag': {
      for (const t of doc.cache?.tags ?? []) {
        if (evalTagNode(arg, [t.tag])) sink.content.push([t.position.start.offset, t.position.end.offset]);
      }
      return;
    }
    case 'match-case':
      collectRanges(arg, doc, { caseSensitive: true }, sink);
      return;
    case 'ignore-case':
      collectRanges(arg, doc, { caseSensitive: false }, sink);
      return;
    case 'line':
    case 'block':
    case 'section':
    case 'task':
    case 'task-todo':
    case 'task-done': {
      const units =
        op === 'line'
          ? contentLines(doc)
          : op === 'block'
            ? contentBlocks(doc)
            : op === 'section'
              ? contentSections(doc)
              : taskUnits(doc, op === 'task-todo' ? 'todo' : op === 'task-done' ? 'done' : 'any');
      for (const u of units) {
        if (!evalTextScope(arg, u.text, ctx)) continue;
        const inner = scopeRanges(arg, u.text, ctx);
        if (inner.length === 0) {
          // presence-only (e.g. empty task arg): highlight the whole unit's first line
          const nl = u.text.indexOf('\n');
          sink.content.push([u.offset, u.offset + (nl === -1 ? u.text.length : nl)]);
        } else {
          for (const [s, e] of inner) sink.content.push([u.offset + s, u.offset + e]);
        }
      }
      return;
    }
  }
}

/** Ranges within `text` for a scoped sub-query (term/phrase/regex, union over OR/AND). */
function scopeRanges(node: QueryNode, text: string, ctx: EvalCtx): Array<[number, number]> {
  switch (node.kind) {
    case 'and':
    case 'or': {
      const out: Array<[number, number]> = [];
      for (const c of node.children) out.push(...scopeRanges(c, text, ctx));
      return out;
    }
    case 'not':
      return [];
    case 'term':
    case 'phrase':
      return findAll(text, node.text, ctx.caseSensitive).map((s) => [s, s + node.text.length]);
    case 'regex': {
      const re = compileRegex(node.source, node.flags, ctx.caseSensitive);
      return re ? regexRanges(re, text) : [];
    }
    case 'op':
      if (node.op === 'match-case') return scopeRanges(node.arg, text, { caseSensitive: true });
      if (node.op === 'ignore-case') return scopeRanges(node.arg, text, { caseSensitive: false });
      return [];
    default:
      return [];
  }
}

/* -- ranges -> snippet SearchMatchRange[] ------------------------------------ */

function mergeRanges(ranges: Array<[number, number]>): Array<[number, number]> {
  if (ranges.length <= 1) return ranges;
  const sorted = [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: Array<[number, number]> = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

const MAX_SNIPPETS_PER_FILE = 40;
const LONG_LINE = 240;
const WINDOW_PAD = 120;

function rangesToMatches(
  content: string,
  starts: number[],
  ranges: Array<[number, number]>,
  contextLines: number,
): SearchMatchRange[] {
  const merged = mergeRanges(ranges);
  if (merged.length === 0) return [];
  // group by line of the range start
  const byLine = new Map<number, Array<[number, number]>>();
  const lineOf = (offset: number): number => offsetToLoc(starts, offset).line;
  for (const r of merged) {
    const line = lineOf(r[0]);
    const arr = byLine.get(line);
    if (arr) arr.push(r);
    else byLine.set(line, [r]);
  }
  const lastLine = starts.length - 1;
  const out: SearchMatchRange[] = [];
  for (const line of [...byLine.keys()].sort((a, b) => a - b)) {
    if (out.length >= MAX_SNIPPETS_PER_FILE) break;
    const lineRanges = byLine.get(line)!;
    const startLine = Math.max(0, line - contextLines);
    const endLine = Math.min(lastLine, line + contextLines);
    let ctxStart = starts[startLine] ?? 0;
    let ctxEnd =
      endLine + 1 < starts.length ? (starts[endLine + 1] ?? content.length) - 1 : content.length;
    let context = content.slice(ctxStart, ctxEnd);
    let highlights: Array<[number, number]> = lineRanges.map((r) => [r[0] - ctxStart, r[1] - ctxStart]);

    // window very long single lines around the first match
    if (contextLines === 0 && context.length > LONG_LINE) {
      const first = highlights[0]!;
      const winStart = Math.max(0, first[0] - WINDOW_PAD);
      const winEnd = Math.min(context.length, first[1] + WINDOW_PAD);
      const prefix = winStart > 0 ? '…' : '';
      const suffix = winEnd < context.length ? '…' : '';
      context = prefix + context.slice(winStart, winEnd) + suffix;
      const shift = prefix.length - winStart;
      highlights = highlights
        .map(([s, e]): [number, number] => [s + shift, e + shift])
        .filter(([s, e]) => e > prefix.length && s < context.length - suffix.length);
      ctxStart += winStart - prefix.length;
    }

    const primary = lineRanges[0]!;
    out.push({
      position: {
        start: offsetToLoc(starts, primary[0]),
        end: offsetToLoc(starts, primary[1]),
      },
      context,
      highlights: mergeRanges(highlights).sort((a, b) => a[0] - b[0]),
    });
  }
  return out;
}

/* ============================================================================
 * Planner
 * ========================================================================== */

function astNeedsContent(node: QueryNode): boolean {
  switch (node.kind) {
    case 'and':
    case 'or':
      return node.children.some(astNeedsContent);
    case 'not':
      return astNeedsContent(node.child);
    case 'term':
    case 'phrase':
    case 'regex':
      return true;
    case 'op':
      if (CONTENT_OPS.has(node.op)) return true;
      if (node.op === 'match-case' || node.op === 'ignore-case') return astNeedsContent(node.arg);
      return false; // file / path / tag
    case 'property':
      return false;
  }
}

interface Required {
  tags: string[];
  paths: string[];
  names: string[];
}

/** Predicates guaranteed true for any match (AND spine, positive only). */
function collectRequired(node: QueryNode): Required {
  const req: Required = { tags: [], paths: [], names: [] };
  const walk = (n: QueryNode): void => {
    if (n.kind === 'and') {
      for (const c of n.children) walk(c);
    } else if (n.kind === 'op') {
      const text = simpleText(n.arg);
      if (text === null || text === '') return;
      if (n.op === 'tag') req.tags.push(text);
      else if (n.op === 'path') req.paths.push(text);
      else if (n.op === 'file') req.names.push(text);
    }
  };
  walk(node);
  return req;
}

function simpleText(arg: QueryNode): string | null {
  return arg.kind === 'term' || arg.kind === 'phrase' ? arg.text : null;
}

function candidateFiles(app: App, query: QueryNode): TFile[] {
  const req = collectRequired(query);
  // Narrow by every required tag via the cache index — zero content reads. The
  // paths from getFilesWithTag share one casing (same index), so intersection is
  // exact.
  let paths: Set<string> | null = null;
  for (const tag of req.tags) {
    const set = new Set(app.metadataCache.getFilesWithTag(tag));
    paths = paths ? intersect(paths, set) : set;
  }
  let files: TFile[] = paths
    ? [...paths].map((p) => app.vault.getFileByPath(p)).filter((f): f is TFile => f !== null)
    : app.vault.getFiles();

  // Required file:/path: substrings — a case-insensitive superset filter, so it
  // never drops a genuine (even match-case) hit, but skips reading files that
  // cannot possibly match.
  if (req.paths.length || req.names.length) {
    files = files.filter((f) => {
      for (const p of req.paths) if (!f.path.toLowerCase().includes(p.toLowerCase())) return false;
      for (const n of req.names) if (!f.name.toLowerCase().includes(n.toLowerCase())) return false;
      return true;
    });
  }
  return files;
}

function intersect(a: Set<string>, b: Set<string>): Set<string> {
  const out = new Set<string>();
  for (const x of a) if (b.has(x)) out.add(x);
  return out;
}

/* ============================================================================
 * Doc construction
 * ========================================================================== */

async function buildDoc(app: App, file: TFile, needContent: boolean): Promise<Doc> {
  const cache = app.metadataCache.getCache(file.path);
  const frontmatter = cache?.frontmatter ?? null;
  const tags = collectDocTags(cache);
  let content: string | null = null;
  if (needContent) {
    const ext = file.extension;
    if (ext === 'md') {
      content = await safeRead(app, file);
    } else if (ext === 'canvas') {
      content = extractCanvasText(await safeRead(app, file));
    }
  }
  return {
    file,
    path: file.path,
    displayName: file.extension === 'md' ? file.basename : file.name,
    cache,
    frontmatter,
    tags,
    content,
  };
}

function collectDocTags(cache: CachedMetadata | null): string[] {
  if (!cache) return [];
  const out: string[] = [];
  for (const t of cache.tags ?? []) out.push(t.tag);
  if (cache.frontmatter) for (const t of getFrontmatterTags(cache.frontmatter)) out.push('#' + t);
  return out;
}

async function safeRead(app: App, file: TFile): Promise<string> {
  try {
    return await app.vault.cachedRead(file);
  } catch {
    return '';
  }
}

/** Pull searchable text out of a .canvas file (text cards + node/edge labels). */
function extractCanvasText(json: string): string {
  try {
    const data = JSON.parse(json) as {
      nodes?: Array<{ text?: string; file?: string; url?: string; label?: string }>;
      edges?: Array<{ label?: string }>;
    };
    const parts: string[] = [];
    for (const n of data.nodes ?? []) {
      if (n.text) parts.push(n.text);
      if (n.file) parts.push(n.file);
      if (n.url) parts.push(n.url);
      if (n.label) parts.push(n.label);
    }
    for (const e of data.edges ?? []) if (e.label) parts.push(e.label);
    return parts.join('\n');
  } catch {
    return '';
  }
}

/* ============================================================================
 * runSearch — the public streaming entry
 * ========================================================================== */

const CHUNK = 50;

export async function runSearch(
  app: App,
  query: QueryNode,
  opts: SearchOptions = {},
): Promise<SearchFileResult[]> {
  if (isEmptyQuery(query)) return [];
  const ctx: EvalCtx = { caseSensitive: !!opts.matchCase };
  const needContent = astNeedsContent(query);
  const contextLines = opts.contextLines ?? 0;
  const signal = opts.signal;
  const files = candidateFiles(app, query);

  const results: SearchFileResult[] = [];
  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) break;
    const file = files[i]!;
    const doc = await buildDoc(app, file, needContent);
    if (!evalNode(query, doc, ctx)) {
      if (i % CHUNK === CHUNK - 1) await Promise.resolve();
      continue;
    }
    const sink: RangeSink = { content: [], title: [] };
    collectRanges(query, doc, ctx, sink);
    const matches =
      doc.content != null
        ? rangesToMatches(doc.content, lineStarts(doc), sink.content, contextLines)
        : [];
    const titleHighlights = mergeRanges(sink.title);
    const score = matches.length + (titleHighlights.length ? 5 : 0) + 0.001;
    const result: SearchFileResult = { path: file.path, score, matches };
    if (titleHighlights.length) result.titleHighlights = titleHighlights.sort((a, b) => a[0] - b[0]);
    results.push(result);
    if (i % CHUNK === CHUNK - 1) await Promise.resolve();
  }

  sortResults(results, app, opts.sort);
  return opts.limit != null ? results.slice(0, opts.limit) : results;
}

function sortResults(results: SearchFileResult[], app: App, order?: SearchSortOrder): void {
  const nameOf = (p: VaultPath): string => app.vault.getFileByPath(p)?.name ?? p;
  const statOf = (p: VaultPath) => app.vault.getFileByPath(p)?.stat;
  results.sort((a, b) => {
    switch (order) {
      case 'name-asc':
        return nameOf(a.path).localeCompare(nameOf(b.path));
      case 'name-desc':
        return nameOf(b.path).localeCompare(nameOf(a.path));
      case 'mtime-desc':
        return (statOf(b.path)?.mtime ?? 0) - (statOf(a.path)?.mtime ?? 0) || nameOf(a.path).localeCompare(nameOf(b.path));
      case 'mtime-asc':
        return (statOf(a.path)?.mtime ?? 0) - (statOf(b.path)?.mtime ?? 0) || nameOf(a.path).localeCompare(nameOf(b.path));
      case 'ctime-desc':
        return (statOf(b.path)?.ctime ?? 0) - (statOf(a.path)?.ctime ?? 0) || nameOf(a.path).localeCompare(nameOf(b.path));
      case 'ctime-asc':
        return (statOf(a.path)?.ctime ?? 0) - (statOf(b.path)?.ctime ?? 0) || nameOf(a.path).localeCompare(nameOf(b.path));
      default:
        return b.score - a.score || nameOf(a.path).localeCompare(nameOf(b.path));
    }
  });
}

/* ============================================================================
 * Embedded ```query``` block rendering (W3b reading renderer calls this)
 * ========================================================================== */

export function renderQueryBlock(app: App, source: string, el: HTMLElement): () => void {
  el.classList.add('fable-query-result');
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let generation = 0;

  const run = async (): Promise<void> => {
    const myGen = ++generation;
    const query = parseQuery(source);
    if (isEmptyQuery(query)) {
      el.textContent = '';
      el.appendChild(muted('Empty query'));
      return;
    }
    let results: SearchFileResult[];
    try {
      results = await runSearch(app, query, { contextLines: 0, limit: 200 });
    } catch (err) {
      el.textContent = `Query error: ${String(err)}`;
      return;
    }
    if (disposed || myGen !== generation) return;
    renderQueryResults(el, app, results, source);
  };

  const schedule = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (!disposed) void run();
    }, 250);
  };

  void run();
  const offResolved = app.metadataCache.on('resolved', schedule);
  const offDelete = app.vault.on('delete', schedule);

  return () => {
    disposed = true;
    if (timer) clearTimeout(timer);
    offResolved();
    offDelete();
  };
}

function renderQueryResults(
  el: HTMLElement,
  app: App,
  results: SearchFileResult[],
  sourcePath: string,
): void {
  el.textContent = '';
  const count = document.createElement('div');
  count.className = 'search-result-count';
  count.textContent = results.length === 0 ? 'No results' : `${results.length} result${results.length === 1 ? '' : 's'}`;
  el.appendChild(count);

  const list = document.createElement('div');
  list.className = 'search-result-children';
  for (const r of results) {
    const file = app.vault.getFileByPath(r.path);
    const title = file ? (file.extension === 'md' ? file.basename : file.name) : r.path;
    const item = document.createElement('div');
    item.className = 'search-result-file';

    const titleEl = document.createElement('a');
    titleEl.className = 'search-result-file-title internal-link';
    titleEl.textContent = title;
    if (r.matches.length) {
      const badge = document.createElement('span');
      badge.className = 'search-result-count-badge';
      badge.textContent = String(r.matches.length);
      titleEl.appendChild(badge);
    }
    titleEl.addEventListener('click', (e) => {
      e.preventDefault();
      void app.workspace.openLinkText(r.path, sourcePath, { active: true });
    });
    item.appendChild(titleEl);

    for (const m of r.matches.slice(0, 3)) {
      const mEl = document.createElement('div');
      mEl.className = 'search-result-file-match';
      appendHighlighted(mEl, m.context, m.highlights);
      mEl.addEventListener('click', (e) => {
        e.preventDefault();
        void app.workspace.openLinkText(r.path, sourcePath, { active: true, eState: { match: m.position } });
      });
      item.appendChild(mEl);
    }
    list.appendChild(item);
  }
  el.appendChild(list);
}

function appendHighlighted(parent: HTMLElement, text: string, highlights: Array<[number, number]>): void {
  if (highlights.length === 0) {
    parent.textContent = text.trim();
    return;
  }
  let cursor = 0;
  for (const [s, e] of highlights) {
    const start = Math.max(0, Math.min(s, text.length));
    const end = Math.max(start, Math.min(e, text.length));
    if (start > cursor) parent.appendChild(document.createTextNode(text.slice(cursor, start)));
    const mark = document.createElement('span');
    mark.className = 'search-result-match-highlight';
    mark.textContent = text.slice(start, end);
    parent.appendChild(mark);
    cursor = end;
  }
  if (cursor < text.length) parent.appendChild(document.createTextNode(text.slice(cursor)));
}

function muted(text: string): HTMLElement {
  const span = document.createElement('span');
  span.className = 'u-muted';
  span.textContent = text;
  return span;
}
