/**
 * OFM lezer-markdown extensions — OWNER: W3b editor.
 *
 * Adds Obsidian Flavored Markdown nodes on top of GFM so BOTH Source-mode
 * highlighting and the Live Preview tree-walk (live-preview.ts) see them. Kept
 * INCREMENTAL-PARSE SAFE: every parser is a pure function of local input.
 *
 * Emitted inline nodes (names are the LP contract, see NODE.*):
 *   Highlight / HighlightMark          ==text==
 *   Wikilink / Embed / WikilinkMark    [[target|display]] , ![[target|size]]
 *   Tag                                #tag , #parent/child
 *   Comment                            %%inline comment%%
 *   InlineMath                         $x$
 *
 * NOT parsed here (by design): callouts stay Blockquote (LP inspects the first
 * line); frontmatter and $$block math$$ are detected per-block in Live Preview.
 */
import type { MarkdownConfig, InlineContext } from '@lezer/markdown';
import { tags as t } from '@lezer/highlight';

/** Node-name constants shared with the Live Preview tree walker. */
export const NODE = {
  Highlight: 'Highlight',
  HighlightMark: 'HighlightMark',
  Wikilink: 'Wikilink',
  Embed: 'Embed',
  WikilinkMark: 'WikilinkMark',
  Tag: 'Tag',
  Comment: 'HmComment',
  InlineMath: 'InlineMath',
} as const;

const CH = {
  bang: 0x21, // !
  hash: 0x23, // #
  dollar: 0x24, // $
  percent: 0x25, // %
  eq: 0x3d, // =
  lbracket: 0x5b, // [
  rbracket: 0x5d, // ]
  backslash: 0x5c, // \
  newline: 0x0a,
  tab: 0x09,
  space: 0x20,
};

/* --- Highlight: ==text== (delimiter-matched, like Strikethrough) ---------- */

const HighlightDelim = { resolve: NODE.Highlight, mark: NODE.HighlightMark };

const Highlight: MarkdownConfig = {
  defineNodes: [
    { name: NODE.Highlight, style: t.special(t.emphasis) },
    { name: NODE.HighlightMark, style: t.processingInstruction },
  ],
  parseInline: [
    {
      name: NODE.Highlight,
      parse(cx: InlineContext, next: number, pos: number): number {
        if (next !== CH.eq || cx.char(pos + 1) !== CH.eq) return -1;
        return cx.addDelimiter(HighlightDelim, pos, pos + 2, true, true);
      },
      after: 'Emphasis',
    },
  ],
};

/* --- Wikilink & Embed: [[..]] / ![[..]] ----------------------------------- */

const Wikilink: MarkdownConfig = {
  defineNodes: [
    { name: NODE.Wikilink, style: t.link },
    { name: NODE.Embed, style: t.link },
    { name: NODE.WikilinkMark, style: t.processingInstruction },
  ],
  parseInline: [
    {
      name: NODE.Wikilink,
      parse(cx: InlineContext, next: number, pos: number): number {
        const bang = next === CH.bang;
        const bracket = bang ? pos + 1 : pos;
        if (cx.char(bracket) !== CH.lbracket || cx.char(bracket + 1) !== CH.lbracket) return -1;
        let end = -1;
        for (let i = bracket + 2; i < cx.end - 1; i++) {
          const c = cx.char(i);
          if (c === CH.newline) return -1;
          if (c === CH.rbracket && cx.char(i + 1) === CH.rbracket) {
            end = i;
            break;
          }
        }
        if (end === -1) return -1;
        const node = bang ? NODE.Embed : NODE.Wikilink;
        const openMark = cx.elt(NODE.WikilinkMark, pos, bracket + 2);
        const closeMark = cx.elt(NODE.WikilinkMark, end, end + 2);
        return cx.addElement(cx.elt(node, pos, end + 2, [openMark, closeMark]));
      },
      before: 'Link',
    },
  ],
};

/* --- Tag: #tag (char rules + at-least-one-non-numeric) -------------------- */

const TAG_RE = /^#([\p{L}\p{N}_/-]+)/u;

function isTagBoundary(code: number): boolean {
  // start-of-inline handled by caller; here: whitespace or common punctuation
  return (
    code === CH.space ||
    code === CH.tab ||
    code === CH.newline ||
    code === 0x28 || // (
    code === 0x5b || // [
    code === 0x7b || // {
    code === 0x22 || // "
    code === 0x27 || // '
    code === 0x3e || // >
    code === 0x7e // ~
  );
}

const Tag: MarkdownConfig = {
  defineNodes: [{ name: NODE.Tag, style: t.tagName }],
  parseInline: [
    {
      name: NODE.Tag,
      parse(cx: InlineContext, next: number, pos: number): number {
        if (next !== CH.hash) return -1;
        if (pos > cx.offset && !isTagBoundary(cx.char(pos - 1))) return -1;
        const m = TAG_RE.exec(cx.slice(pos, cx.end));
        if (!m) return -1;
        const name = (m[1] ?? '').replace(/\/+$/, '');
        if (name.length === 0 || !/[^\d/]/.test(name)) return -1;
        return cx.addElement(cx.elt(NODE.Tag, pos, pos + 1 + name.length));
      },
      before: 'Link',
    },
  ],
};

/* --- Comment: %%inline%% -------------------------------------------------- */

const Comment: MarkdownConfig = {
  defineNodes: [{ name: NODE.Comment, style: t.lineComment }],
  parseInline: [
    {
      name: NODE.Comment,
      parse(cx: InlineContext, next: number, pos: number): number {
        if (next !== CH.percent || cx.char(pos + 1) !== CH.percent) return -1;
        const rest = cx.slice(pos, cx.end);
        const close = rest.indexOf('%%', 2);
        if (close === -1) return -1;
        return cx.addElement(cx.elt(NODE.Comment, pos, pos + close + 2));
      },
      before: 'Escape',
    },
  ],
};

/* --- Inline math: $x$ ----------------------------------------------------- */

const Math: MarkdownConfig = {
  defineNodes: [{ name: NODE.InlineMath, style: t.special(t.string) }],
  parseInline: [
    {
      name: NODE.InlineMath,
      parse(cx: InlineContext, next: number, pos: number): number {
        if (next !== CH.dollar) return -1;
        // Inline display math: $$…$$ on one line (e.g. inside a list item). A
        // whole-line $$…$$ is handled as a block widget; this covers the mid-line
        // case so the delimiters aren't left as stray literal `$` (QF-6).
        if (cx.char(pos + 1) === CH.dollar) {
          for (let i = pos + 2; i < cx.end - 1; i++) {
            const c = cx.char(i);
            if (c === CH.newline) return -1;
            if (c === CH.dollar && cx.char(i + 1) === CH.dollar && cx.char(i - 1) !== CH.backslash) {
              return i <= pos + 2 ? -1 : cx.addElement(cx.elt(NODE.InlineMath, pos, i + 2));
            }
          }
          return -1;
        }
        const after = cx.char(pos + 1);
        if (after === CH.space || after === CH.tab || after === CH.newline || after < 0) return -1;
        let end = -1;
        for (let i = pos + 1; i < cx.end; i++) {
          const c = cx.char(i);
          if (c === CH.newline) return -1;
          if (c === CH.dollar && cx.char(i - 1) !== CH.backslash) {
            end = i;
            break;
          }
        }
        if (end === -1 || end === pos + 1) return -1;
        return cx.addElement(cx.elt(NODE.InlineMath, pos, end + 1));
      },
      before: 'Escape',
    },
  ],
};

export function ofmMarkdownExtensions(): MarkdownConfig[] {
  return [Highlight, Wikilink, Tag, Comment, Math];
}
