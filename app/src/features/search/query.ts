/**
 * Search query contract + parser — OWNER: W5a search.
 *
 * This file is the module's PUBLIC surface (imported by W3b's reading renderer
 * for `renderQueryBlock`, and by W5b/graph for `parseQuery`/`runSearch`). The
 * AST node types are the frozen contract; `runSearch`/`renderQueryBlock` live in
 * `./evaluate` and `explainQuery` in `./explain`, re-exported here so consumers
 * only ever need `@/features/search/query`.
 *
 * Grammar (digest-ui §4 — REQUIRED):
 *   bare terms (AND-ed by whitespace) · "phrases" (\" escape) · OR ·
 *   -negation of a term / group / operator · (grouping, nesting) · /regex/ ·
 *   operators file: path: content: tag: line:() block:() section:()
 *     task: task-todo: task-done: match-case: ignore-case: ·
 *   property queries [name] [name:value] [name:null] [d:<5] [d:>5]
 *     [status:Draft OR Published] (value is itself a mini-query).
 * Precedence: whitespace = AND binds tighter than OR; `-` negates the following
 *   atom; parentheses set explicit precedence. `a b OR c d` = (a AND b) OR (c AND d).
 *
 * The parser is deliberately TOLERANT — it never throws on half-typed input
 * (unclosed quote/bracket/paren) so the search box can evaluate live per keystroke.
 */
import type { Pos, VaultPath } from '@/core/types';

export type OperatorName =
  | 'file'
  | 'path'
  | 'content'
  | 'tag'
  | 'line'
  | 'block'
  | 'section'
  | 'task'
  | 'task-todo'
  | 'task-done'
  | 'match-case'
  | 'ignore-case';

export type QueryNode =
  | { kind: 'and'; children: QueryNode[] }
  | { kind: 'or'; children: QueryNode[] }
  | { kind: 'not'; child: QueryNode }
  | { kind: 'term'; text: string }
  | { kind: 'phrase'; text: string }
  | { kind: 'regex'; source: string; flags: string }
  | { kind: 'op'; op: OperatorName; arg: QueryNode }
  /**
   * Property (square-bracket) query. `matchNull` = `[k:null]` (present but empty);
   * `compare`/`number` = numeric `[k:<5]`/`[k:>5]`; `value` = `[k:v]` where the
   * value is itself a QueryNode (supports OR / phrase / regex); none of these =
   * `[k]` (has the property with any value).
   */
  | {
      kind: 'property';
      name: string;
      value?: QueryNode;
      compare?: '<' | '>';
      number?: number;
      matchNull?: boolean;
    };

export interface SearchMatchRange {
  /** Absolute position in the file body (drives eState.match click-to-open). */
  position: Pos;
  /** Snippet text shown in the results list (the match line, optionally widened). */
  context: string;
  /** [start, end) ranges WITHIN `context` to wrap in <mark> highlights. */
  highlights: Array<[number, number]>;
}

export interface SearchFileResult {
  path: VaultPath;
  score: number;
  matches: SearchMatchRange[];
  /** [start, end) ranges within the file's display name to highlight (file:/path: hits). */
  titleHighlights?: Array<[number, number]>;
}

export type SearchSortOrder =
  | 'name-asc'
  | 'name-desc'
  | 'mtime-desc'
  | 'mtime-asc'
  | 'ctime-desc'
  | 'ctime-asc';

export interface SearchOptions {
  matchCase?: boolean;
  sort?: SearchSortOrder;
  /** Abort stale searches: bump generation, evaluator checks it. */
  generation?: number;
  /** Cancels a long streaming scan cooperatively (checked between chunks). */
  signal?: AbortSignal;
  /** Lines of surrounding context per snippet (0 = just the match line). */
  contextLines?: number;
  /** Cap on the number of files returned (undefined = no cap). */
  limit?: number;
}

/* ============================================================================
 * Parser: text -> QueryNode (recursive descent, tolerant)
 * ========================================================================== */

const OPERATOR_RE =
  /^(task-todo|task-done|task|file|path|content|tag|line|block|section|match-case|ignore-case):/i;

/** Characters that terminate a bare term. */
const TERM_DELIM = new Set([' ', '\t', '\n', '\r', '(', ')', '"']);

class Parser {
  private i = 0;
  constructor(private readonly src: string) {}

  parse(): QueryNode {
    const node = this.parseOr();
    return node ?? and([]);
  }

  /* -- cursor helpers ------------------------------------------------------- */

  private atEnd(): boolean {
    return this.i >= this.src.length;
  }
  private peek(): string {
    return this.src[this.i] ?? '';
  }
  private skipSpaces(): void {
    while (!this.atEnd() && isSpace(this.peek())) this.i++;
  }
  private rest(): string {
    return this.src.slice(this.i);
  }

  /** `OR` keyword: uppercase, at a word boundary. */
  private peekOr(): boolean {
    return /^OR(?=$|[\s()])/.test(this.rest());
  }

  /* -- grammar -------------------------------------------------------------- */

  private parseOr(): QueryNode | null {
    let left = this.parseAnd();
    if (!left) return null;
    const alts: QueryNode[] = [left];
    for (;;) {
      this.skipSpaces();
      if (!this.peekOr()) break;
      this.i += 2; // consume "OR"
      const right = this.parseAnd();
      if (!right) break;
      alts.push(right);
    }
    if (alts.length === 1) return left;
    return or(alts);
  }

  private parseAnd(): QueryNode | null {
    const children: QueryNode[] = [];
    for (;;) {
      this.skipSpaces();
      if (this.atEnd() || this.peek() === ')') break;
      if (this.peekOr()) break;
      const node = this.parseUnary();
      if (!node) break;
      children.push(node);
    }
    if (children.length === 0) return null;
    if (children.length === 1) return children[0] ?? null;
    return and(children);
  }

  private parseUnary(): QueryNode | null {
    this.skipSpaces();
    if (this.peek() === '-') {
      const next = this.src[this.i + 1] ?? '';
      if (next !== '' && !isSpace(next) && next !== ')') {
        this.i++; // consume '-'
        const child = this.parseUnary();
        return child ? not(child) : null;
      }
    }
    return this.parseAtom();
  }

  private parseAtom(): QueryNode | null {
    this.skipSpaces();
    if (this.atEnd()) return null;
    const c = this.peek();
    if (c === '(') return this.parseGroup();
    if (c === '"') return { kind: 'phrase', text: this.readPhrase() };
    if (c === '/') {
      const rx = this.readRegex();
      return rx ?? this.parseTerm();
    }
    if (c === '[') return this.parseProperty();

    const op = this.tryOperator();
    if (op) return op;
    return this.parseTerm();
  }

  private parseGroup(): QueryNode {
    this.i++; // consume '('
    const inner = this.parseOr();
    this.skipSpaces();
    if (this.peek() === ')') this.i++; // consume ')'
    return inner ?? and([]);
  }

  private tryOperator(): QueryNode | null {
    const m = OPERATOR_RE.exec(this.rest());
    if (!m) return null;
    this.i += m[0].length;
    const op = (m[1] ?? '').toLowerCase() as OperatorName;
    const arg = this.parseOpArg();
    return { kind: 'op', op, arg };
  }

  /** Argument immediately after `op:` (no space allowed before it). */
  private parseOpArg(): QueryNode {
    const c = this.peek();
    if (this.atEnd() || isSpace(c) || c === ')') return { kind: 'term', text: '' };
    if (c === '(') return this.parseGroup();
    if (c === '"') return { kind: 'phrase', text: this.readPhrase() };
    if (c === '/') {
      const rx = this.readRegex();
      if (rx) return rx;
    }
    return { kind: 'term', text: this.readOpWord() };
  }

  private parseProperty(): QueryNode {
    this.i++; // consume '['
    const raw = this.readUntilCloseBracket();
    const colon = raw.indexOf(':');
    if (colon === -1) return { kind: 'property', name: raw.trim() };
    const name = raw.slice(0, colon).trim();
    const valueSrc = raw.slice(colon + 1).trim();
    if (valueSrc === '') return { kind: 'property', name };
    if (valueSrc.toLowerCase() === 'null') return { kind: 'property', name, matchNull: true };
    const cmp = valueSrc[0];
    if (cmp === '<' || cmp === '>') {
      const n = Number(valueSrc.slice(1).trim());
      if (!Number.isNaN(n)) return { kind: 'property', name, compare: cmp, number: n };
    }
    return { kind: 'property', name, value: parseQuery(valueSrc) };
  }

  /* -- token readers -------------------------------------------------------- */

  private parseTerm(): QueryNode | null {
    const start = this.i;
    while (!this.atEnd() && !TERM_DELIM.has(this.peek())) this.i++;
    const text = this.src.slice(start, this.i);
    if (text === '') {
      // A stray delimiter we couldn't start an atom from: consume 1 char to
      // guarantee forward progress (keeps the tolerant parser from looping).
      if (!this.atEnd()) this.i++;
      return null;
    }
    return { kind: 'term', text: unescape(text) };
  }

  private readOpWord(): string {
    const start = this.i;
    while (!this.atEnd()) {
      const c = this.peek();
      if (isSpace(c) || c === ')' || c === '"') break;
      this.i++;
    }
    return unescape(this.src.slice(start, this.i));
  }

  /** Read a `"..."` phrase (leading quote already at cursor). Tolerant of no close. */
  private readPhrase(): string {
    this.i++; // consume opening '"'
    let out = '';
    while (!this.atEnd()) {
      const c = this.peek();
      if (c === '\\') {
        const next = this.src[this.i + 1];
        if (next !== undefined) {
          out += next;
          this.i += 2;
          continue;
        }
      }
      if (c === '"') {
        this.i++; // consume closing '"'
        break;
      }
      out += c;
      this.i++;
    }
    return out;
  }

  /** Read a `/regex/flags` token. Returns null (leaving cursor) if not a valid close. */
  private readRegex(): QueryNode | null {
    const save = this.i;
    this.i++; // consume opening '/'
    let src = '';
    let closed = false;
    while (!this.atEnd()) {
      const c = this.peek();
      if (c === '\\') {
        const next = this.src[this.i + 1];
        if (next !== undefined) {
          src += c + next;
          this.i += 2;
          continue;
        }
      }
      if (c === '/') {
        this.i++; // consume closing '/'
        closed = true;
        break;
      }
      if (c === '\n') break; // regex never spans lines here
      src += c;
      this.i++;
    }
    if (!closed || src === '') {
      this.i = save; // not a regex after all (e.g. a lone '/')
      return null;
    }
    let flags = '';
    while (!this.atEnd() && /[a-z]/i.test(this.peek())) {
      flags += this.peek();
      this.i++;
    }
    return { kind: 'regex', source: src, flags };
  }

  private readUntilCloseBracket(): string {
    const start = this.i;
    let depth = 0;
    while (!this.atEnd()) {
      const c = this.peek();
      if (c === '[') depth++;
      else if (c === ']') {
        if (depth === 0) break;
        depth--;
      }
      this.i++;
    }
    const raw = this.src.slice(start, this.i);
    if (this.peek() === ']') this.i++; // consume ']'
    return raw;
  }
}

/* -- node constructors (flatten same-kind children) -------------------------- */

function and(children: QueryNode[]): QueryNode {
  const flat: QueryNode[] = [];
  for (const c of children) {
    if (c.kind === 'and') flat.push(...c.children);
    else flat.push(c);
  }
  return { kind: 'and', children: flat };
}
function or(children: QueryNode[]): QueryNode {
  const flat: QueryNode[] = [];
  for (const c of children) {
    if (c.kind === 'or') flat.push(...c.children);
    else flat.push(c);
  }
  return { kind: 'or', children: flat };
}
function not(child: QueryNode): QueryNode {
  return { kind: 'not', child };
}

function isSpace(c: string): boolean {
  return c === ' ' || c === '\t' || c === '\n' || c === '\r';
}

/** Unescape backslash escapes in bare terms/words (e.g. `\(` -> `(`). */
function unescape(s: string): string {
  if (!s.includes('\\')) return s;
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length) {
      out += s[i + 1];
      i++;
    } else {
      out += s[i];
    }
  }
  return out;
}

/** Parse a search query string into an AST. Never throws (tolerant of partial input). */
export function parseQuery(source: string): QueryNode {
  return new Parser(source).parse();
}

/** True when the query has no meaningful predicates (empty / whitespace). */
export function isEmptyQuery(node: QueryNode): boolean {
  if (node.kind === 'and' || node.kind === 'or') {
    return node.children.length === 0 || node.children.every(isEmptyQuery);
  }
  if (node.kind === 'term' || node.kind === 'phrase') return node.text === '';
  return false;
}

export { runSearch, renderQueryBlock } from './evaluate';
export { explainQuery } from './explain';
