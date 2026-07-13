/**
 * OFM single-pass scanner — OWNER: W3a vault-core (fidelity-hardened).
 *
 * Produces CachedMetadata from raw markdown WITHOUT a full AST: one line pass
 * with fence + comment tracking and per-line masking of inline code / comments.
 * This is deliberately independent from the editor's lezer grammar (W3b) and
 * the reading renderer — it is the indexing TRUTH the whole app derives from.
 *
 * OFM traps covered (see .build/digest-core §2/§3/§5 — the test spec):
 *  - `#Heading` (no space) is a TAG, not a heading; `# Heading` needs the space.
 *  - `#1984` is not a tag (all-numeric); `#y1984` is.
 *  - Inline code spans ``…`` and `%%comments%%` (inline AND multi-line) are
 *    masked, so tags/links/blockrefs inside them are NOT indexed
 *    ("links inside code blocks do not appear" — §3.8).
 *  - Escaped `\#tag`, `\[[link]]`, `\[md](x)` are rejected.
 *  - Escaped pipe `[[Note\|Alias]]` (table cells) keeps target/alias split.
 *  - Fenced code (``` / ~~~, longer-run pairing) skipped; setext headings.
 *  - List-item parent nesting by indentation; standalone `^id` lines attach to
 *    the preceding block.
 *
 * Exported signature is FROZEN: `scanMarkdown(text): CachedMetadata`.
 */
import type {
  BlockCache,
  CachedMetadata,
  EmbedCache,
  HeadingCache,
  LinkCache,
  ListItemCache,
  Loc,
  Pos,
  SectionCache,
  SectionType,
  TagCache,
} from '../types';
import { extractFrontmatter, extractFrontmatterLinks } from './frontmatter';
import { decodeLinkDest, isExternalDest, stripDisplayText } from './link-resolution';

const HEADING = /^(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/;
const FENCE_OPEN = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/;
const WIKILINK = /(!?)\[\[([^[\]\n]+?)\]\]/g;
const MDLINK = /(!?)\[([^\]\n]*)\]\(([^()\n]*(?:\([^()\n]*\)[^()\n]*)*)\)/g;
// Tag: '#' at line-start or after whitespace/opening punctuation, then a run of
// letters/numbers/_/-/ (Unicode letters + emoji via \p{Extended_Pictographic}).
const TAG = /(^|[\s([{"'>])#([\p{L}\p{N}\p{Extended_Pictographic}_/-]+)/gu;
const BLOCK_ID_EOL = /(?:^|\s)\^([A-Za-z0-9-]+)[ \t]*$/;
const BLOCK_ID_STANDALONE = /^[ \t]*\^([A-Za-z0-9-]+)[ \t]*$/;
const LIST_ITEM = /^([ \t]*)([-*+]|\d+[.)])[ \t]+(?:\[(.)\][ \t]+)?(.*)$/;
const HR = /^[ \t]{0,3}((-[ \t]*){3,}|(\*[ \t]*){3,}|(_[ \t]*){3,})$/;
const SETEXT = /^[ \t]{0,3}(=+|-+)[ \t]*$/;
const BLANK = /^[ \t]*$/;

function loc(line: number, col: number, offset: number): Loc {
  return { line, col, offset };
}

/** Width of leading whitespace, tabs counted as advancing to the next stop-of-4. */
function indentWidth(line: string): number {
  let w = 0;
  for (const ch of line) {
    if (ch === ' ') w += 1;
    else if (ch === '\t') w += 4 - (w % 4);
    else break;
  }
  return w;
}

/** True when char at index i is escaped by an odd run of preceding backslashes. */
function isEscaped(s: string, i: number): boolean {
  let count = 0;
  for (let k = i - 1; k >= 0 && s[k] === '\\'; k--) count++;
  return count % 2 === 1;
}

/**
 * Blank out inline-code spans and `%%comments%%` on a line (preserving length,
 * so offsets stay exact), carrying multi-line comment state across lines.
 * Backslashes are intentionally NOT masked — wikilink alias escaping (`\|`) and
 * escape detection both need them intact.
 */
export function maskLine(line: string, inComment: boolean): { cleaned: string; inComment: boolean } {
  const n = line.length;
  const out = line.split('');
  const blank = (from: number, to: number): void => {
    for (let k = from; k < to && k < n; k++) out[k] = ' ';
  };

  let i = 0;
  if (inComment) {
    const close = line.indexOf('%%');
    if (close === -1) {
      blank(0, n);
      return { cleaned: out.join(''), inComment: true };
    }
    blank(0, close + 2);
    i = close + 2;
  }

  while (i < n) {
    const c = line[i];
    if (c === '\\') {
      i += 2; // skip the escaped char; leave both visible
      continue;
    }
    if (c === '%' && line[i + 1] === '%') {
      const close = line.indexOf('%%', i + 2);
      if (close === -1) {
        blank(i, n);
        return { cleaned: out.join(''), inComment: true };
      }
      blank(i, close + 2);
      i = close + 2;
      continue;
    }
    if (c === '`') {
      let j = i;
      while (j < n && line[j] === '`') j++;
      const runLen = j - i;
      // find a closing backtick run of the SAME length (CommonMark code span)
      let k = j;
      let found = -1;
      while (k < n) {
        if (line[k] === '`') {
          let m = k;
          while (m < n && line[m] === '`') m++;
          if (m - k === runLen) {
            found = k;
            k = m;
            break;
          }
          k = m;
        } else {
          k++;
        }
      }
      if (found === -1) {
        i = j; // unclosed run: literal backticks, not a code span
        continue;
      }
      blank(i, found + runLen);
      i = found + runLen;
      continue;
    }
    i++;
  }
  return { cleaned: out.join(''), inComment: false };
}

export function scanMarkdown(text: string): CachedMetadata {
  // A UTF-8 BOM is an encoding artifact, not content (digest-core §1.1): strip it
  // so the leading `---` frontmatter fence is still recognized and offsets stay
  // internally consistent (QC-5). BOM sits on line 0 col 0, so line numbers are
  // unaffected.
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const meta: CachedMetadata = {};
  const links: LinkCache[] = [];
  const embeds: EmbedCache[] = [];
  const tags: TagCache[] = [];
  const headings: HeadingCache[] = [];
  const blocks: Record<string, BlockCache> = {};
  const sections: SectionCache[] = [];
  const listItems: ListItemCache[] = [];

  const fm = extractFrontmatter(text);
  if (fm.frontmatter) {
    meta.frontmatter = fm.frontmatter;
    if (fm.position) {
      meta.frontmatterPosition = fm.position;
      sections.push({ type: 'yaml', position: fm.position });
    }
    const fmLinks = extractFrontmatterLinks(fm.frontmatter);
    if (fmLinks.length > 0) meta.frontmatterLinks = fmLinks;
  }

  const lines = text.split('\n');
  const lineOffsets: number[] = [];
  {
    let off = 0;
    for (const l of lines) {
      lineOffsets.push(off);
      off += l.length + 1;
    }
  }

  const linePos = (i: number): Pos => {
    const l = (lines[i] ?? '').replace(/\r$/, '');
    const start = lineOffsets[i] ?? 0;
    return { start: loc(i, 0, start), end: loc(i, l.length, start + l.length) };
  };

  let inFence = false;
  let fenceMarker = '';
  let fenceStartLine = 0;
  let inComment = false;
  let inIndentedCode = false;

  /**
   * Extract wikilinks/embeds, markdown links, and tags from one already-masked
   * line. Shared by the normal body pass AND by ATX/setext heading lines (a
   * link or tag written in a heading is indexed just like one in a paragraph —
   * QC-1). Tags skip any span already consumed by a link, so a `#` inside a
   * `[[#Heading]]` self-link is part of the link, never a phantom tag (QC-6).
   */
  const scanInlineConstructs = (cleaned: string, raw: string, i: number, lineStart: number): void => {
    const linkMask = cleaned.split('');
    const blankRange = (from: number, to: number): void => {
      for (let k = from; k < to && k < linkMask.length; k++) linkMask[k] = ' ';
    };

    // ---- wikilinks & embeds -------------------------------------------------
    WIKILINK.lastIndex = 0;
    for (let m = WIKILINK.exec(cleaned); m; m = WIKILINK.exec(cleaned)) {
      if (isEscaped(cleaned, m.index)) continue;
      const bang = m[1] === '!';
      const inner = m[2] ?? '';
      const { target, display } = stripDisplayText(inner);
      if (!target && !inner.startsWith('#')) continue;
      blankRange(m.index, m.index + m[0].length);
      const entry: LinkCache = {
        link: target || inner.trim(),
        original: raw.slice(m.index, m.index + m[0].length),
        position: {
          start: loc(i, m.index, lineStart + m.index),
          end: loc(i, m.index + m[0].length, lineStart + m.index + m[0].length),
        },
      };
      if (display) entry.displayText = display;
      (bang ? embeds : links).push(entry);
    }

    // ---- markdown links (internal only -> cache; external ignored) ----------
    MDLINK.lastIndex = 0;
    for (let m = MDLINK.exec(cleaned); m; m = MDLINK.exec(cleaned)) {
      if (isEscaped(cleaned, m.index)) continue;
      const bang = m[1] === '!';
      const label = m[2] ?? '';
      const destRaw = (m[3] ?? '').trim();
      if (!destRaw || isExternalDest(destRaw)) continue;
      blankRange(m.index, m.index + m[0].length);
      const dest = decodeLinkDest(destRaw.replace(/^<|>$/g, ''));
      const entry: LinkCache = {
        link: dest,
        original: raw.slice(m.index, m.index + m[0].length),
        position: {
          start: loc(i, m.index, lineStart + m.index),
          end: loc(i, m.index + m[0].length, lineStart + m.index + m[0].length),
        },
      };
      if (label) entry.displayText = label;
      (bang ? embeds : links).push(entry);
    }

    // ---- tags (non-numeric rule; '/' nests) over the link-masked line -------
    const tagSource = linkMask.join('');
    TAG.lastIndex = 0;
    for (let m = TAG.exec(tagSource); m; m = TAG.exec(tagSource)) {
      const name = (m[2] ?? '').replace(/\/+$/, '');
      if (!name) continue;
      if (!/[^\d/]/.test(name)) continue; // all-numeric is not a tag
      const prefixLen = (m[1] ?? '').length;
      const col = m.index + prefixLen;
      tags.push({
        tag: '#' + name,
        position: {
          start: loc(i, col, lineStart + col),
          end: loc(i, col + name.length + 1, lineStart + col + name.length + 1),
        },
      });
    }
  };

  // list nesting stack: entries hold indent width + index into `listItems`
  let listStack: Array<{ indent: number; index: number }> = [];

  // coarse section tracking
  let sectionStart = -1;
  let sectionType: SectionType = 'paragraph';
  let sectionBlockId: string | undefined;
  let sectionFirstLine = '';
  let lastSectionIndex = -1;

  const closeSection = (endLine: number): void => {
    if (sectionStart === -1) return;
    const endText = (lines[endLine] ?? '').replace(/\r$/, '');
    const entry: SectionCache = {
      type: sectionType,
      position: {
        start: loc(sectionStart, 0, lineOffsets[sectionStart] ?? 0),
        end: loc(endLine, endText.length, (lineOffsets[endLine] ?? 0) + endText.length),
      },
    };
    if (sectionBlockId) entry.id = sectionBlockId;
    lastSectionIndex = sections.push(entry) - 1;
    sectionStart = -1;
    sectionBlockId = undefined;
    sectionFirstLine = '';
  };

  const classify = (line: string): SectionType => {
    if (HEADING.test(line)) return 'heading';
    if (FENCE_OPEN.test(line)) return 'code';
    if (/^[ \t]{0,3}>\s*\[!/.test(line)) return 'callout';
    if (/^[ \t]{0,3}>/.test(line)) return 'blockquote';
    if (HR.test(line)) return 'thematicBreak';
    if (LIST_ITEM.test(line)) return 'list';
    if (/^[ \t]{0,3}\|/.test(line)) return 'table';
    if (/^[ \t]{0,3}\$\$/.test(line)) return 'math';
    if (/^[ \t]{0,3}%%/.test(line)) return 'comment';
    if (/^[ \t]{0,3}\[\^[^\]]+\]:/.test(line)) return 'footnoteDefinition';
    if (/^[ \t]{0,3}<\w/.test(line)) return 'html';
    return 'paragraph';
  };

  for (let i = fm.bodyStartLine; i < lines.length; i++) {
    const raw = (lines[i] ?? '').replace(/\r$/, '');
    const lineStart = lineOffsets[i] ?? 0;
    const startedInComment = inComment;

    // ---- indented code block (4-space / 1-tab, CommonMark) ------------------
    // Contents are code, so links/tags inside are NOT indexed (digest-core §3.8,
    // QC-2). A block begins only at a real block boundary (no open section, not
    // inside a list); an interior line may be blank or further-indented; the
    // first de-indented non-blank line ends it (handled here before it could be
    // mis-read as a fence/heading/paragraph). Runs before maskLine so a stray
    // `%%` inside code can't flip comment state.
    if (inIndentedCode) {
      if (BLANK.test(raw) || indentWidth(raw) >= 4) continue;
      inIndentedCode = false;
      closeSection(i - 1);
      // fall through: this de-indented line is a normal block
    } else if (
      !startedInComment &&
      sectionStart === -1 &&
      !BLANK.test(raw) &&
      indentWidth(raw) >= 4 &&
      listStack.length === 0
    ) {
      inIndentedCode = true;
      sectionStart = i;
      sectionType = 'code';
      continue;
    }

    // ---- fenced code blocks (mask nothing inside; skip extraction) ----------
    if (inFence) {
      const close = FENCE_OPEN.exec(raw);
      if (
        close &&
        close[1] &&
        close[1][0] === fenceMarker[0] &&
        close[1].length >= fenceMarker.length &&
        (close[2] ?? '').trim() === ''
      ) {
        inFence = false;
        closeSection(i);
      }
      continue;
    }
    const fence = FENCE_OPEN.exec(raw);
    if (fence && fence[1] && !startedInComment) {
      closeSection(i - 1);
      inFence = true;
      fenceMarker = fence[1];
      fenceStartLine = i;
      sectionStart = i;
      sectionType = 'code';
      listStack = [];
      continue;
    }

    // ---- mask inline code + comments (offset-preserving) --------------------
    const masked = maskLine(raw, inComment);
    const cleaned = masked.cleaned;
    inComment = masked.inComment;

    // blank line: section boundary (loose lists keep the nesting stack alive)
    if (BLANK.test(raw)) {
      closeSection(i - 1);
      continue;
    }

    // a line fully inside a comment block contributes nothing
    if (startedInComment && BLANK.test(cleaned)) {
      if (sectionStart === -1) {
        sectionStart = i;
        sectionType = 'comment';
      }
      continue;
    }

    // ---- setext heading underline (promotes the paragraph above) ------------
    if (
      !startedInComment &&
      SETEXT.test(raw) &&
      sectionStart === i - 1 &&
      sectionType === 'paragraph' &&
      sectionFirstLine.trim() !== ''
    ) {
      const level = raw.trim().startsWith('=') ? 1 : 2;
      headings.push({ heading: sectionFirstLine.trim(), level, position: linePos(i - 1) });
      sections.push({ type: 'heading', position: linePos(i - 1) });
      sectionStart = -1;
      sectionType = 'paragraph';
      sectionFirstLine = '';
      continue;
    }

    // ---- ATX heading (space after # REQUIRED; '#tag' is a tag) --------------
    const h = startedInComment ? null : HEADING.exec(raw);
    if (h && h[1] && h[2] !== undefined) {
      closeSection(i - 1);
      headings.push({ heading: h[2], level: h[1].length, position: linePos(i) });
      sections.push({ type: 'heading', position: linePos(i) });
      lastSectionIndex = sections.length - 1;
      listStack = [];
      // Links/tags/embeds written on a heading line ARE indexed (QC-1).
      scanInlineConstructs(cleaned, raw, i, lineStart);
      continue;
    }

    // ---- standalone block-id line: attach to the PREVIOUS block -------------
    const standalone = startedInComment ? null : BLOCK_ID_STANDALONE.exec(raw);
    if (standalone && standalone[1]) {
      const id = standalone[1];
      blocks[id] = { id, position: linePos(i) };
      const prev = sections[lastSectionIndex];
      if (prev && prev.id === undefined) prev.id = id;
      continue;
    }

    // begin a new section
    if (sectionStart === -1) {
      sectionStart = i;
      sectionType = classify(raw);
      sectionFirstLine = raw;
    }

    // ---- list items / tasks (with indentation-based parent) -----------------
    const li = startedInComment ? null : LIST_ITEM.exec(raw);
    if (li) {
      const width = indentWidth(li[1] ?? '');
      while (listStack.length && (listStack[listStack.length - 1]?.indent ?? -1) >= width) {
        listStack.pop();
      }
      const parent = listStack.length ? (listStack[listStack.length - 1]?.index ?? -1) : -1;
      const item: ListItemCache = { position: linePos(i), parent };
      if (li[3] !== undefined) item.task = li[3];
      const index = listItems.push(item) - 1;
      listStack.push({ indent: width, index });
    } else if (!BLANK.test(raw) && indentWidth(raw) === 0 && sectionType !== 'list') {
      listStack = [];
    }

    // ---- wikilinks / embeds / markdown links / tags (over the masked line) --
    scanInlineConstructs(cleaned, raw, i, lineStart);

    // ---- inline (end-of-line) block ids -------------------------------------
    const b = startedInComment ? null : BLOCK_ID_EOL.exec(cleaned);
    if (b && b[1]) {
      blocks[b[1]] = { id: b[1], position: linePos(i) };
      sectionBlockId = b[1];
    }
  }
  if (inFence) {
    sectionStart = Math.min(sectionStart === -1 ? fenceStartLine : sectionStart, fenceStartLine);
    sectionType = 'code';
  }
  closeSection(lines.length - 1);

  if (links.length) meta.links = links;
  if (embeds.length) meta.embeds = embeds;
  if (tags.length) meta.tags = tags;
  if (headings.length) meta.headings = headings;
  if (Object.keys(blocks).length) meta.blocks = blocks;
  if (sections.length) meta.sections = sections;
  if (listItems.length) meta.listItems = listItems;
  return meta;
}
