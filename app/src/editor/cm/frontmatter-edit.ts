/**
 * Frontmatter property editing — OWNER: W9 closer (P1-2).
 *
 * Pure, write-conservative YAML edits behind the Live Preview Properties widget.
 * Built on `yaml`'s Document (CST) model so key ORDER, UNKNOWN keys and inline
 * COMMENTS survive an edit and only the touched key's representation changes
 * (verified round-trip-identical on the demo vault's frontmatter). The widget
 * dispatches the returned block as ONE CM6 change over just the frontmatter
 * range, so the note BODY stays byte-identical (the sacred write-back guarantee).
 *
 * No new deps: `yaml` already backs frontmatter parsing (frontmatter.ts).
 */
import { parseDocument, isMap } from 'yaml';

export type PropType = 'text' | 'number' | 'checkbox' | 'date' | 'datetime' | 'list';

export interface PropRow {
  key: string;
  /** JS value: string | number | boolean | unknown[]. */
  value: unknown;
  type: PropType;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;

/** Infer the editing control from a parsed value. */
export function inferType(value: unknown): PropType {
  if (typeof value === 'boolean') return 'checkbox';
  if (typeof value === 'number') return 'number';
  if (Array.isArray(value)) return 'list';
  if (typeof value === 'string') {
    if (DATE_RE.test(value)) return 'date';
    if (DATETIME_RE.test(value)) return 'datetime';
  }
  return 'text';
}

interface Fences {
  open: string;
  inner: string;
  close: string;
}

/** Split a frontmatter block (incl. `---` fences) into open/inner/close parts. */
function splitBlock(block: string): Fences {
  const lines = block.split('\n');
  const open = lines[0] ?? '---';
  let close = lines.length - 1;
  while (close > 0) {
    const t = (lines[close] ?? '').replace(/\r$/, '');
    if (t === '---' || t === '...') break;
    close--;
  }
  const inner = lines.slice(1, close).join('\n');
  return { open, inner, close: lines[close] ?? '---' };
}

/** Serialize a yaml Document to inner text, collapsing the empty map to '' (not '{}'). */
function serializeInner(doc: ReturnType<typeof parseDocument>): string {
  if (isMap(doc.contents) && doc.contents.items.length === 0) return '';
  return doc.toString().replace(/\n$/, '');
}

function rebuild(f: Fences, inner: string): string {
  return inner.length ? `${f.open}\n${inner}\n${f.close}` : `${f.open}\n${f.close}`;
}

/** Read the typed property rows from a frontmatter block, in source order. */
export function readProps(block: string): PropRow[] {
  const { inner } = splitBlock(block);
  let obj: Record<string, unknown> = {};
  try {
    const js = parseDocument(inner).toJS() as unknown;
    if (js && typeof js === 'object' && !Array.isArray(js)) obj = js as Record<string, unknown>;
  } catch {
    return [];
  }
  return Object.entries(obj).map(([key, raw]) => {
    const value = raw instanceof Date ? isoFromDate(raw) : raw;
    return { key, value, type: inferType(value) };
  });
}

function isoFromDate(d: Date): string {
  const iso = d.toISOString();
  return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso.slice(0, 19);
}

/** Set a key to a JS value, preserving order/comments/unknown keys. New keys append. */
export function setProp(block: string, key: string, value: unknown): string {
  const f = splitBlock(block);
  let doc = parseDocument(f.inner);
  if (doc.contents != null && !isMap(doc.contents)) doc = parseDocument(''); // non-map -> fresh
  doc.set(key, value);
  return rebuild(f, serializeInner(doc));
}

/** Delete a key, preserving everything else. */
export function deleteProp(block: string, key: string): string {
  const f = splitBlock(block);
  const doc = parseDocument(f.inner);
  if (isMap(doc.contents)) doc.delete(key);
  return rebuild(f, serializeInner(doc));
}

/** True when `key` already exists in the block (case-sensitive, YAML semantics). */
export function hasProp(block: string, key: string): boolean {
  return readProps(block).some((r) => r.key === key);
}

/**
 * Character offsets of the frontmatter block in a document, fence-to-fence
 * (`from` = 0, `to` = end of the closing `---`/`...` line, before its newline),
 * or null when there is no frontmatter. Pure fence-scan — does NOT parse the
 * YAML, so it still locates the block while the body is mid-edit / malformed.
 */
export function frontmatterBlockRange(text: string): { from: number; to: number } | null {
  const lines = text.split('\n');
  // Match the Live Preview block scanner (lp-reveal scanBlocks) exactly so the
  // commit replaces precisely the widget's region: open/close = a line whose
  // trimmed text is '---'.
  if ((lines[0] ?? '').trim() !== '---') return null;
  let close = -1;
  for (let i = 1; i < lines.length; i++) {
    if ((lines[i] ?? '').trim() === '---') {
      close = i;
      break;
    }
  }
  if (close === -1) return null;
  let off = 0;
  for (let i = 0; i < close; i++) off += (lines[i]?.length ?? 0) + 1;
  return { from: 0, to: off + (lines[close]?.length ?? 0) };
}
