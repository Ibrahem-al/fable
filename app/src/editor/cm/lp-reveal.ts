/**
 * Live Preview reveal logic — OWNER: W3b editor. PURE + unit-tested (no CM6
 * view / DOM), so the trickiest behavior in the app is verifiable in `node`.
 *
 * Two ideas from ARCHITECTURE §5:
 *  1. REVEAL UNIT — inline constructs reveal per LINE; block widgets reveal per
 *     BLOCK. A construct shows raw source iff its reveal unit intersects any
 *     selection range (a cursor is an empty range).
 *  2. BLOCK SCAN — a fence-aware line scan classifies the document into block
 *     regions (frontmatter / callout / table / math / code / blockquote / embed
 *     / hr). Block widgets replace their whole region; the inline pass skips
 *     lines owned by a block widget.
 */
import { parseCalloutHeader, stripQuoteMarker } from '../ofm/callout';

export interface SelRange {
  from: number;
  to: number;
}

/** True when [from,to] touches any selection range (cursor = empty range). */
export function rangeActive(from: number, to: number, ranges: readonly SelRange[]): boolean {
  for (const r of ranges) {
    if (r.from <= to && r.to >= from) return true;
  }
  return false;
}

export type BlockType =
  | 'frontmatter'
  | 'callout'
  | 'table'
  | 'math'
  | 'code'
  | 'blockquote'
  | 'hr'
  | 'embed';

export interface BlockRegion {
  type: BlockType;
  fromLine: number; // 0-based inclusive
  toLine: number; // 0-based inclusive
  from: number; // start offset
  to: number; // end offset (end of last line)
  /** Callout: { type, fold, title }. Embed: { src }. Code: { lang }. */
  data?: Record<string, unknown>;
}

const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/;
const HR = /^[ \t]{0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const DELIM_ROW = /^[ \t]{0,3}\|?[ \t]*:?-{1,}:?[ \t]*(\|[ \t]*:?-{0,}:?[ \t]*)*\|?[ \t]*$/;
const STANDALONE_EMBED = /^[ \t]*(!\[\[[^\n]+?\]\])[ \t]*$/;

/** Offsets for the start of each line in `text`. */
export function lineOffsets(lines: string[]): number[] {
  const offs: number[] = [];
  let o = 0;
  for (const l of lines) {
    offs.push(o);
    o += l.length + 1;
  }
  return offs;
}

/**
 * Classify the whole document into block regions. Only the block kinds Live
 * Preview cares about are emitted; plain paragraphs are omitted.
 */
export function scanBlocks(text: string): BlockRegion[] {
  const lines = text.split('\n');
  const offs = lineOffsets(lines);
  const regions: BlockRegion[] = [];
  const end = (i: number): number => (offs[i] ?? 0) + (lines[i]?.length ?? 0);
  const n = lines.length;

  let i = 0;

  // Frontmatter: only when line 0 is exactly '---'.
  if (lines[0]?.trim() === '---') {
    let close = -1;
    for (let j = 1; j < n; j++) {
      if (lines[j]?.trim() === '---') {
        close = j;
        break;
      }
    }
    if (close !== -1) {
      regions.push({ type: 'frontmatter', fromLine: 0, toLine: close, from: 0, to: end(close) });
      i = close + 1;
    }
  }

  for (; i < n; i++) {
    const line = lines[i] ?? '';

    // Fenced code.
    const fence = FENCE.exec(line);
    if (fence && fence[1]) {
      const marker = fence[1];
      let close = n - 1;
      for (let j = i + 1; j < n; j++) {
        const cm = FENCE.exec(lines[j] ?? '');
        if (cm && cm[1] && cm[1][0] === marker[0] && cm[1].length >= marker.length && (cm[2] ?? '').trim() === '') {
          close = j;
          break;
        }
      }
      regions.push({
        type: 'code',
        fromLine: i,
        toLine: close,
        from: offs[i] ?? 0,
        to: end(close),
        data: { lang: (fence[2] ?? '').trim() },
      });
      i = close;
      continue;
    }

    // Block math $$ ... $$
    if (/^[ \t]{0,3}\$\$/.test(line)) {
      const afterOpen = line.replace(/^[ \t]{0,3}\$\$/, '');
      const singleLine = afterOpen.trim().length > 0 && afterOpen.trimEnd().endsWith('$$');
      let close: number;
      if (singleLine) {
        close = i;
      } else {
        close = -1;
        for (let j = i + 1; j < n; j++) {
          if ((lines[j] ?? '').trimEnd().endsWith('$$')) {
            close = j;
            break;
          }
        }
        if (close === -1) close = i; // unterminated: just this line
      }
      regions.push({ type: 'math', fromLine: i, toLine: close, from: offs[i] ?? 0, to: end(close) });
      i = close;
      continue;
    }

    // Standalone note/image embed on its own line.
    const emb = STANDALONE_EMBED.exec(line);
    if (emb) {
      regions.push({
        type: 'embed',
        fromLine: i,
        toLine: i,
        from: offs[i] ?? 0,
        to: end(i),
        data: { src: emb[1] },
      });
      continue;
    }

    // Blockquote / callout.
    if (/^[ \t]{0,3}>/.test(line)) {
      const header = parseCalloutHeader(stripQuoteMarker(line));
      let close = i;
      for (let j = i + 1; j < n; j++) {
        if (/^[ \t]{0,3}>/.test(lines[j] ?? '')) close = j;
        else break;
      }
      if (header) {
        regions.push({
          type: 'callout',
          fromLine: i,
          toLine: close,
          from: offs[i] ?? 0,
          to: end(close),
          data: { calloutType: header.type, fold: header.fold, title: header.title },
        });
      } else {
        regions.push({ type: 'blockquote', fromLine: i, toLine: close, from: offs[i] ?? 0, to: end(close) });
      }
      i = close;
      continue;
    }

    // Table: a pipe row immediately followed by a delimiter row.
    if (line.includes('|') && i + 1 < n && DELIM_ROW.test(lines[i + 1] ?? '') && (lines[i + 1] ?? '').includes('-')) {
      let close = i + 1;
      for (let j = i + 2; j < n; j++) {
        const l = lines[j] ?? '';
        if (l.trim() === '' || !l.includes('|')) break;
        close = j;
      }
      regions.push({ type: 'table', fromLine: i, toLine: close, from: offs[i] ?? 0, to: end(close) });
      i = close;
      continue;
    }

    // Horizontal rule.
    if (HR.test(line)) {
      regions.push({ type: 'hr', fromLine: i, toLine: i, from: offs[i] ?? 0, to: end(i) });
      continue;
    }
  }

  return regions;
}

/** Block kinds that are replaced by an atomic block widget when inactive. */
export const WIDGET_BLOCKS: ReadonlySet<BlockType> = new Set<BlockType>([
  'callout',
  'table',
  'math',
  'embed',
  'frontmatter',
]);

/**
 * Given block regions and the selection, return the set of line numbers that
 * are "owned" by an ACTIVE-or-inactive block widget — the inline pass must skip
 * these lines (their content is either a widget or being edited as a unit).
 */
export function widgetBlockLines(regions: BlockRegion[], ranges: readonly SelRange[]): {
  active: Set<number>;
  covered: Set<number>;
} {
  const active = new Set<number>();
  const covered = new Set<number>();
  for (const r of regions) {
    if (!WIDGET_BLOCKS.has(r.type)) continue;
    const isActive = rangeActive(r.from, r.to, ranges);
    for (let l = r.fromLine; l <= r.toLine; l++) {
      covered.add(l);
      if (isActive) active.add(l);
    }
  }
  return { active, covered };
}
