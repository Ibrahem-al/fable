/**
 * Callout parsing — OWNER: W3b editor. Shared by Live Preview + Reading so the
 * two surfaces agree byte-for-byte (architect risk #2). Pure + unit-tested.
 *
 * Syntax (digest-core §2.2): a blockquote whose first line begins
 *   `> [!type](+|-)? Optional title`
 * - `[!type]` is case-insensitive; unknown types fall back to `note` styling.
 * - `+` => foldable, expanded by default; `-` => foldable, collapsed; none =>
 *   not foldable.
 * - custom title = text after `]±`; when absent the title is the type in Title
 *   Case (`info` -> "Info").
 */

/** Built-in callout types → the Lucide icon id Obsidian uses. */
export const CALLOUT_ICON: Record<string, string> = {
  note: 'pencil',
  abstract: 'clipboard-list',
  summary: 'clipboard-list',
  tldr: 'clipboard-list',
  info: 'info',
  todo: 'circle-check',
  tip: 'flame',
  hint: 'flame',
  important: 'flame',
  success: 'check',
  check: 'check',
  done: 'check',
  question: 'help-circle',
  help: 'help-circle',
  faq: 'help-circle',
  warning: 'triangle-alert',
  caution: 'triangle-alert',
  attention: 'triangle-alert',
  failure: 'x',
  fail: 'x',
  missing: 'x',
  danger: 'zap',
  error: 'zap',
  bug: 'bug',
  example: 'list',
  quote: 'quote',
  cite: 'quote',
};

/** Type → the color token name in tokens.css (`--callout-<key>`). */
const CALLOUT_COLOR_KEY: Record<string, string> = {
  note: 'note',
  abstract: 'abstract',
  summary: 'abstract',
  tldr: 'abstract',
  info: 'info',
  todo: 'todo',
  tip: 'tip',
  hint: 'tip',
  important: 'tip',
  success: 'success',
  check: 'success',
  done: 'success',
  question: 'question',
  help: 'question',
  faq: 'question',
  warning: 'warning',
  caution: 'warning',
  attention: 'warning',
  failure: 'failure',
  fail: 'failure',
  missing: 'failure',
  danger: 'danger',
  error: 'danger',
  bug: 'bug',
  example: 'example',
  quote: 'quote',
  cite: 'quote',
};

export interface CalloutHeader {
  /** Lowercased type as written, e.g. "tip". Goes into data-callout. */
  type: string;
  /** '+' expanded-foldable, '-' collapsed-foldable, or null = not foldable. */
  fold: '+' | '-' | null;
  /** Display title (custom, or Title-Cased type when no custom title). */
  title: string;
  /** True when a custom title was written (vs the derived default). */
  hasCustomTitle: boolean;
}

const HEADER_RE = /^\[!([^\]]+)\]([+-]?)[ \t]*(.*)$/;

function titleCase(type: string): string {
  return type.length === 0 ? type : type[0]!.toUpperCase() + type.slice(1);
}

/**
 * Parse a callout header from the FIRST line's inner content (the text AFTER the
 * leading `> ` blockquote marker has been stripped). Returns null when the line
 * is not a callout header.
 */
export function parseCalloutHeader(firstLineInner: string): CalloutHeader | null {
  const m = HEADER_RE.exec(firstLineInner.trimStart());
  if (!m) return null;
  const type = (m[1] ?? '').trim().toLowerCase();
  if (type.length === 0) return null;
  const fold = m[2] === '+' ? '+' : m[2] === '-' ? '-' : null;
  const custom = (m[3] ?? '').trim();
  return {
    type,
    fold,
    title: custom.length > 0 ? custom : titleCase(type),
    hasCustomTitle: custom.length > 0,
  };
}

/** Icon id for a callout type (unknown types fall back to the note icon). */
export function calloutIcon(type: string): string {
  return CALLOUT_ICON[type] ?? CALLOUT_ICON.note!;
}

/** Color token key for a callout type (unknown types fall back to note). */
export function calloutColorKey(type: string): string {
  return CALLOUT_COLOR_KEY[type] ?? 'note';
}

/**
 * Strip the leading blockquote marker from a raw source line, returning the
 * inner content. `> x` -> `x`; `>x` -> `x`; `>` -> ''. Only removes ONE level.
 */
export function stripQuoteMarker(line: string): string {
  const m = /^[ \t]{0,3}>[ ]?(.*)$/.exec(line);
  return m ? (m[1] ?? '') : line;
}
