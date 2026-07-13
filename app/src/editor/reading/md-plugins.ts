/**
 * OFM markdown-it plugins — OWNER: W3b editor.
 *
 * Extends markdown-it (CommonMark + GFM tables/strike/linkify already on) with
 * Obsidian Flavored Markdown. Output DOM contracts are FROZEN in MODULES §W3b
 * and are shared with Live Preview via the pure helpers in ../ofm/*:
 *   internal links  <a class="internal-link" data-href="Note#Head"> (+ .is-unresolved)
 *   tags            <a class="tag" data-tag="#x/y">
 *   tasks           <input class="task-list-item-checkbox" data-task=" |x|/...">
 *   callouts        <div class="callout" data-callout="tip" data-callout-fold="+|-">
 *   embeds          <div class="internal-embed" data-src="...">  (filled async)
 *   math            <span|div class="math" data-math="...">       (filled async)
 *   query           <div class="query-embed" data-query="...">    (filled async)
 *
 * Every construct here has a Live Preview counterpart; the demo-vault Guide
 * notes are the shared conformance fixtures.
 */
import type MarkdownIt from 'markdown-it';
import type StateInline from 'markdown-it/lib/rules_inline/state_inline.mjs';
import type StateBlock from 'markdown-it/lib/rules_block/state_block.mjs';
import type StateCore from 'markdown-it/lib/rules_core/state_core.mjs';
import type Token from 'markdown-it/lib/token.mjs';
import type { App } from '@/core/types';
import { isExternalDest, decodeLinkDest } from '@/core/metadata/link-resolution';
import { resolveInternalLink, escapeAttr, escapeHtml } from '../ofm/links';
import { parseCalloutHeader, calloutIcon, calloutColorKey, stripQuoteMarker } from '../ofm/callout';
import { svgIcon } from '../ofm/icons';
import { taskState } from '../ofm/tasks';
import { isImagePath } from './media';

export interface OfmEnv {
  sourcePath: string;
  /**
   * Full-file line of the rendered body's line 0. The reading renderer strips
   * the YAML frontmatter before handing markdown to markdown-it, so token maps
   * are body-relative; this offset (the number of stripped frontmatter lines)
   * is added back when emitting a task's `data-line`, so a rendered checkbox
   * maps to its EXACT source line in the on-disk file.
   */
  lineOffset?: number;
}

const TAG_CHAR = /[\p{L}\p{N}_/-]/u;

/** Install the whole OFM plugin set onto a markdown-it instance. */
export function installOfmPlugins(md: MarkdownIt, app: App): void {
  wikilinkPlugin(md);
  highlightPlugin(md);
  commentPlugin(md);
  mathPlugin(md);
  tagPlugin(md);
  calloutPlugin(md);
  taskListPlugin(md);
  blockIdPlugin(md);
  footnotePlugin(md);
  internalMarkdownLinkPlugin(md, app);
  imageSizePlugin(md);
  renderers(md, app);
}

/* -------------------------------------------------------------------------- */
/* Wikilinks & embeds: [[target|display]] and ![[target|size]]               */
/* -------------------------------------------------------------------------- */

function wikilinkPlugin(md: MarkdownIt): void {
  md.inline.ruler.before('link', 'wikilink', (state: StateInline, silent: boolean): boolean => {
    const start = state.pos;
    const src = state.src;
    let embed = false;
    let p = start;
    if (src.charCodeAt(p) === 0x21 /* ! */) {
      embed = true;
      p++;
    }
    if (src.charCodeAt(p) !== 0x5b || src.charCodeAt(p + 1) !== 0x5b) return false; // [[
    const close = src.indexOf(']]', p + 2);
    if (close === -1) return false;
    const inner = src.slice(p + 2, close);
    if (inner.includes('\n') || inner.includes('[[')) return false;
    if (!silent) {
      const token = state.push(embed ? 'embed' : 'wikilink', '', 0);
      token.content = inner;
      token.meta = { embed };
    }
    state.pos = close + 2;
    return true;
  });
}

/* -------------------------------------------------------------------------- */
/* Highlight: ==text==                                                        */
/* -------------------------------------------------------------------------- */

function highlightPlugin(md: MarkdownIt): void {
  md.inline.ruler.before('emphasis', 'highlight', (state: StateInline, silent: boolean): boolean => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x3d || state.src.charCodeAt(start + 1) !== 0x3d) return false;
    const close = state.src.indexOf('==', start + 2);
    if (close === -1 || close === start + 2) return false;
    if (silent) return false;
    const open = state.push('mark_open', 'mark', 1);
    open.markup = '==';
    const text = state.push('text', '', 0);
    text.content = state.src.slice(start + 2, close);
    const closeTok = state.push('mark_close', 'mark', -1);
    closeTok.markup = '==';
    state.pos = close + 2;
    return true;
  });
}

/* -------------------------------------------------------------------------- */
/* Comments: %%inline%% and multi-line — hidden in Reading view              */
/* -------------------------------------------------------------------------- */

function commentPlugin(md: MarkdownIt): void {
  // Inline %% ... %% (single line): consume and emit nothing.
  md.inline.ruler.before('escape', 'comment', (state: StateInline, silent: boolean): boolean => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x25 || state.src.charCodeAt(start + 1) !== 0x25) return false;
    const close = state.src.indexOf('%%', start + 2);
    if (close === -1) return false;
    if (!silent) {
      /* emit nothing — comments are invisible in Reading view */
    }
    state.pos = close + 2;
    return true;
  });

  // Block %% ... %% spanning lines.
  md.block.ruler.before('fence', 'comment_block', (state: StateBlock, startLine, endLine, silent): boolean => {
    const startPos = state.bMarks[startLine]! + state.tShift[startLine]!;
    if (state.src.charCodeAt(startPos) !== 0x25 || state.src.charCodeAt(startPos + 1) !== 0x25) return false;
    // Find the closing %% from this line onward.
    let line = startLine;
    let closed = false;
    const firstAfter = state.src.slice(startPos + 2, state.eMarks[startLine]!);
    if (firstAfter.includes('%%')) closed = true;
    while (!closed && line < endLine) {
      line++;
      const lp = state.bMarks[line]! + state.tShift[line]!;
      const le = state.eMarks[line]!;
      if (state.src.slice(lp, le).includes('%%')) {
        closed = true;
        break;
      }
    }
    if (!closed) return false;
    if (silent) return true;
    state.line = line + 1;
    return true; // consumed, no token
  });
}

/* -------------------------------------------------------------------------- */
/* Math: $inline$ and $$block$$ — placeholder tokens filled by KaTeX later     */
/* -------------------------------------------------------------------------- */

function mathPlugin(md: MarkdownIt): void {
  md.inline.ruler.after('escape', 'math_inline', (state: StateInline, silent: boolean): boolean => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x24 /* $ */) return false;
    if (state.src.charCodeAt(start + 1) === 0x24) return false; // $$ handled as block
    // Not math if immediately followed by whitespace/nothing (currency-ish guard).
    const after = state.src.charCodeAt(start + 1);
    if (Number.isNaN(after) || after === 0x20 || after === 0x09) return false;
    let end = start + 1;
    while (end < state.posMax) {
      if (state.src.charCodeAt(end) === 0x24 && state.src.charCodeAt(end - 1) !== 0x5c) break;
      end++;
    }
    if (end >= state.posMax || state.src.charCodeAt(end) !== 0x24) return false;
    const content = state.src.slice(start + 1, end);
    if (content.trim().length === 0) return false;
    if (!silent) {
      const token = state.push('math_inline', '', 0);
      token.content = content;
    }
    state.pos = end + 1;
    return true;
  });

  md.block.ruler.before('fence', 'math_block', (state: StateBlock, startLine, endLine, silent): boolean => {
    const startPos = state.bMarks[startLine]! + state.tShift[startLine]!;
    const max = state.eMarks[startLine]!;
    if (state.src.charCodeAt(startPos) !== 0x24 || state.src.charCodeAt(startPos + 1) !== 0x24) return false;
    // Single-line $$ x $$
    const firstLine = state.src.slice(startPos + 2, max);
    let content: string;
    let nextLine = startLine;
    const closeOnFirst = firstLine.trimEnd().endsWith('$$') && firstLine.trim() !== '';
    if (closeOnFirst) {
      content = firstLine.trimEnd().slice(0, -2);
      nextLine = startLine + 1;
    } else {
      let line = startLine;
      let found = false;
      const parts: string[] = [];
      if (firstLine.trim() !== '') parts.push(firstLine);
      while (line < endLine) {
        line++;
        const lp = state.bMarks[line]! + state.tShift[line]!;
        const le = state.eMarks[line]!;
        const text = state.src.slice(state.bMarks[line]!, le);
        if (state.src.slice(lp, le).trimEnd().endsWith('$$')) {
          const trimmed = text.trimEnd();
          parts.push(trimmed.slice(0, trimmed.length - 2));
          found = true;
          break;
        }
        parts.push(text);
      }
      if (!found) return false;
      content = parts.join('\n');
      nextLine = line + 1;
    }
    if (silent) return true;
    const token = state.push('math_block', '', 0);
    token.content = content.trim();
    token.map = [startLine, nextLine];
    token.block = true;
    state.line = nextLine;
    return true;
  });
}

/* -------------------------------------------------------------------------- */
/* Tags: #tag / #parent/child (char rules + non-numeric requirement)          */
/* -------------------------------------------------------------------------- */

function tagPlugin(md: MarkdownIt): void {
  md.inline.ruler.before('text', 'tag', (state: StateInline, silent: boolean): boolean => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x23 /* # */) return false;
    // Must be at start of inline or preceded by whitespace / punctuation.
    if (start > 0) {
      const prev = state.src[start - 1]!;
      if (!/[\s([{"'>~]/.test(prev)) return false;
    }
    let end = start + 1;
    while (end < state.posMax && TAG_CHAR.test(state.src[end]!)) end++;
    let name = state.src.slice(start + 1, end).replace(/\/+$/, '');
    if (name.length === 0) return false;
    if (!/[^\d/]/.test(name)) return false; // all-numeric is not a tag
    // adjust end if we trimmed trailing slashes
    end = start + 1 + name.length;
    if (!silent) {
      const token = state.push('tag', '', 0);
      token.content = name;
    }
    state.pos = end;
    return true;
  });
}

/* -------------------------------------------------------------------------- */
/* Callouts: blockquote whose first line begins > [!type](+|-)? title         */
/* -------------------------------------------------------------------------- */

function calloutPlugin(md: MarkdownIt): void {
  md.block.ruler.before('blockquote', 'callout', (state: StateBlock, startLine, endLine, silent): boolean => {
    const startPos = state.bMarks[startLine]! + state.tShift[startLine]!;
    if (state.src.charCodeAt(startPos) !== 0x3e /* > */) return false;
    const firstInner = stripQuoteMarker(state.src.slice(startPos, state.eMarks[startLine]!));
    const header = parseCalloutHeader(firstInner);
    if (!header) return false;
    if (silent) return true;

    // Collect the extent of the blockquote (consecutive '>' lines).
    let line = startLine;
    const bodyLines: string[] = [];
    while (line <= endLine) {
      if (line >= state.lineMax) break;
      const pos = state.bMarks[line]! + state.tShift[line]!;
      const maxPos = state.eMarks[line]!;
      const raw = state.src.slice(state.bMarks[line]!, maxPos);
      if (state.src.charCodeAt(pos) !== 0x3e) {
        if (raw.trim() === '') break; // blank line ends the callout
        break;
      }
      if (line > startLine) bodyLines.push(stripQuoteMarker(raw));
      line++;
    }

    const open = state.push('callout_open', 'div', 1);
    open.meta = { type: header.type, fold: header.fold, title: header.title };
    open.map = [startLine, line];

    // Re-tokenize the callout body as markdown (enables nesting, lists, code...).
    const body = bodyLines.join('\n');
    if (body.trim().length > 0) {
      const oldParent = state.parentType;
      // @ts-expect-error markdown-it accepts custom parentType strings at runtime
      state.parentType = 'callout';
      // The child state is built over just the callout body, so every token it
      // produces carries a BODY-relative map (reset toward 0). Shift those maps
      // back into the parent's line coordinates (body line 0 == the line after
      // the callout header) so nested tasks/lists source-map to their real file
      // line. Nested callouts compose correctly: each level adds its own base.
      const firstBodyLine = startLine + 1;
      const beforeLen = state.tokens.length;
      state.md.block.tokenize(mkChildState(state, body), 0, countLines(body));
      for (let k = beforeLen; k < state.tokens.length; k++) {
        const t = state.tokens[k]!;
        if (t.map) t.map = [t.map[0] + firstBodyLine, t.map[1] + firstBodyLine];
      }
      state.parentType = oldParent;
    }

    state.push('callout_close', 'div', -1);
    state.line = line;
    return true;
  });
}

/** Build a child StateBlock over `body`, pushing tokens into the parent stream. */
function mkChildState(parent: StateBlock, body: string): StateBlock {
  const StateBlockCtor = parent.constructor as new (
    src: string,
    md: MarkdownIt,
    env: unknown,
    tokens: Token[],
  ) => StateBlock;
  const child = new StateBlockCtor(body + '\n', parent.md, parent.env, parent.tokens);
  return child;
}

function countLines(text: string): number {
  let n = 1;
  for (const ch of text) if (ch === '\n') n++;
  return n;
}

/* -------------------------------------------------------------------------- */
/* Task lists: - [ ] / - [x] / - [c] custom states                            */
/* -------------------------------------------------------------------------- */

function taskListPlugin(md: MarkdownIt): void {
  md.core.ruler.after('inline', 'task_lists', (state: StateCore): boolean => {
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i]!.type !== 'list_item_open') continue;
      // The inline content lives in the paragraph/inline right after list_item_open.
      const inlineTok = findFirstInline(tokens, i);
      if (!inlineTok) continue;
      const m = /^\[(.)\][ \t]+/.exec(inlineTok.content);
      if (!m) continue;
      const st = taskState(m[1]!);
      // Rewrite the inline content: drop the "[x] " marker.
      inlineTok.content = inlineTok.content.slice(m[0].length);
      if (inlineTok.children && inlineTok.children.length > 0) {
        stripLeadingMarker(inlineTok.children, m[0].length);
      }
      // Prepend a checkbox token to the inline children.
      const box = new state.Token('task_checkbox', 'input', 0);
      box.meta = { char: st.char, checked: st.checked };
      // Source-map the checkbox to its exact file line: markdown-it's token map
      // (made full-document by the callout offset below) + the frontmatter
      // lineOffset the reading renderer strips off the front of the body.
      const bodyLine = inlineTok.map?.[0] ?? tokens[i]!.map?.[0] ?? -1;
      const lineOffset = (state.env as OfmEnv | undefined)?.lineOffset ?? 0;
      box.attrSet('line', String(bodyLine < 0 ? bodyLine : bodyLine + lineOffset));
      inlineTok.children = [box, ...(inlineTok.children ?? [])];
      // Mark the item + list as task-styled.
      tokens[i]!.attrJoin('class', 'task-list-item');
      const listOpen = findEnclosingListOpen(tokens, i);
      if (listOpen) listOpen.attrJoin('class', 'contains-task-list');
    }
    return true;
  });
}

function findFirstInline(tokens: Token[], from: number): Token | null {
  for (let j = from + 1; j < tokens.length; j++) {
    if (tokens[j]!.type === 'inline') return tokens[j]!;
    if (tokens[j]!.type === 'list_item_close') return null;
  }
  return null;
}

function findEnclosingListOpen(tokens: Token[], itemIdx: number): Token | null {
  for (let j = itemIdx - 1; j >= 0; j--) {
    const t = tokens[j]!;
    if (t.type === 'bullet_list_open' || t.type === 'ordered_list_open') return t;
    if (t.type === 'list_item_close') return null;
  }
  return null;
}

function stripLeadingMarker(children: Token[], _len: number): void {
  // Remove the "[x] " prefix from the first text child.
  for (const child of children) {
    if (child.type === 'text') {
      child.content = child.content.replace(/^\[(.)\][ \t]+/, '');
      return;
    }
    if (child.type !== 'softbreak' && child.type !== 'hardbreak') return;
  }
}

/* -------------------------------------------------------------------------- */
/* Block ids: strip trailing ^id anchors from rendered text                   */
/* -------------------------------------------------------------------------- */

function blockIdPlugin(md: MarkdownIt): void {
  md.core.ruler.push('block_ids', (state: StateCore): boolean => {
    for (const token of state.tokens) {
      if (token.type !== 'inline' || !token.children) continue;
      const kids = token.children;
      const last = kids[kids.length - 1];
      if (last && last.type === 'text') {
        last.content = last.content.replace(/(?:^|\s)\^[A-Za-z0-9-]+\s*$/, '');
      }
    }
    return true;
  });
}

/* -------------------------------------------------------------------------- */
/* Footnotes: [^ref] + [^ref]: def, and inline ^[text]                        */
/* -------------------------------------------------------------------------- */

interface FootnoteStore {
  order: string[];
  defs: Map<string, string>;
  inline: string[];
}

function footnotePlugin(md: MarkdownIt): void {
  // Block: collect [^label]: definition lines, remove them from the stream.
  md.block.ruler.before('reference', 'footnote_def', (state: StateBlock, startLine, _endLine, silent): boolean => {
    const startPos = state.bMarks[startLine]! + state.tShift[startLine]!;
    const max = state.eMarks[startLine]!;
    const text = state.src.slice(startPos, max);
    const m = /^\[\^([^\]]+)\]:[ \t]*(.*)$/.exec(text);
    if (!m) return false;
    if (silent) return true;
    const env = state.env as { footnotes?: FootnoteStore };
    if (!env.footnotes) env.footnotes = { order: [], defs: new Map(), inline: [] };
    env.footnotes.defs.set(m[1]!, m[2] ?? '');
    state.line = startLine + 1;
    return true;
  });

  // Inline ref: [^label]
  md.inline.ruler.after('emphasis', 'footnote_ref', (state: StateInline, silent: boolean): boolean => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x5b || state.src.charCodeAt(start + 1) !== 0x5e) return false;
    const close = state.src.indexOf(']', start + 2);
    if (close === -1) return false;
    const label = state.src.slice(start + 2, close);
    if (label.length === 0 || label.includes('[')) return false;
    if (!silent) {
      const env = state.env as { footnotes?: FootnoteStore };
      if (!env.footnotes) env.footnotes = { order: [], defs: new Map(), inline: [] };
      if (!env.footnotes.order.includes(label)) env.footnotes.order.push(label);
      const idx = env.footnotes.order.indexOf(label) + 1;
      const token = state.push('footnote_ref', '', 0);
      token.meta = { label, index: idx };
    }
    state.pos = close + 1;
    return true;
  });

  // Inline footnote: ^[text] (Reading-view only)
  md.inline.ruler.before('footnote_ref', 'footnote_inline', (state: StateInline, silent: boolean): boolean => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x5e || state.src.charCodeAt(start + 1) !== 0x5b) return false;
    const close = matchBracket(state.src, start + 1);
    if (close === -1) return false;
    if (!silent) {
      const env = state.env as { footnotes?: FootnoteStore };
      if (!env.footnotes) env.footnotes = { order: [], defs: new Map(), inline: [] };
      const text = state.src.slice(start + 2, close);
      env.footnotes.inline.push(text);
      const label = `inline-${env.footnotes.inline.length}`;
      env.footnotes.order.push(label);
      env.footnotes.defs.set(label, text);
      const idx = env.footnotes.order.indexOf(label) + 1;
      const token = state.push('footnote_ref', '', 0);
      token.meta = { label, index: idx };
    }
    state.pos = close + 1;
    return true;
  });

  // Core: append the collected footnote definitions at the very end.
  md.core.ruler.push('footnote_tail', (state: StateCore): boolean => {
    const env = state.env as { footnotes?: FootnoteStore };
    const store = env.footnotes;
    if (!store || store.order.length === 0) return false;
    const openTok = new state.Token('footnote_block_open', '', 1);
    const closeTok = new state.Token('footnote_block_close', '', -1);
    state.tokens.push(openTok);
    store.order.forEach((label, i) => {
      const def = store.defs.get(label) ?? '';
      const item = new state.Token('footnote_item', '', 0);
      item.meta = { label, index: i + 1, content: def };
      state.tokens.push(item);
    });
    state.tokens.push(closeTok);
    return true;
  });
}

function matchBracket(src: string, openPos: number): number {
  let depth = 0;
  for (let i = openPos; i < src.length; i++) {
    if (src[i] === '[') depth++;
    else if (src[i] === ']') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/* -------------------------------------------------------------------------- */
/* Internal markdown links: [text](Note.md) => internal-link                  */
/* -------------------------------------------------------------------------- */

function internalMarkdownLinkPlugin(md: MarkdownIt, app: App): void {
  const defaultRender =
    md.renderer.rules.link_open ??
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx]!;
    const hrefIdx = token.attrIndex('href');
    if (hrefIdx >= 0) {
      const href = token.attrs![hrefIdx]![1];
      if (!isExternalDest(href) && !href.startsWith('#')) {
        const sourcePath = (env as OfmEnv)?.sourcePath ?? '';
        const decoded = decodeLinkDest(href).replace(/\.md$/i, '');
        const rl = resolveInternalLink(app, decoded, undefined, sourcePath);
        token.attrSet('href', '#');
        token.attrSet('class', rl.resolved ? 'internal-link' : 'internal-link is-unresolved');
        token.attrSet('data-href', rl.href);
        return self.renderToken(tokens, idx, options);
      }
      // External link hardening.
      token.attrJoin('class', 'external-link');
      token.attrSet('target', '_blank');
      token.attrSet('rel', 'noopener nofollow');
    }
    return defaultRender(tokens, idx, options, env, self);
  };
}

/* -------------------------------------------------------------------------- */
/* External image sizing: ![alt|100](url) / ![alt|100x80](url)                */
/* -------------------------------------------------------------------------- */

function imageSizePlugin(md: MarkdownIt): void {
  const defaultRender =
    md.renderer.rules.image ??
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx]!;
    const altToken = token.children && token.children.length > 0 ? token : null;
    const alt = token.content;
    const sizeMatch = /^(\d+)(?:x(\d+))?$/.exec(alt.trim());
    if (sizeMatch) {
      token.attrSet('width', sizeMatch[1]!);
      if (sizeMatch[2]) token.attrSet('height', sizeMatch[2]);
      // Clear the alt so the number isn't shown as text.
      if (altToken?.children) altToken.children = [];
      token.content = '';
    }
    return defaultRender(tokens, idx, options, env, self);
  };
}

/* -------------------------------------------------------------------------- */
/* Renderer rules for the custom tokens                                       */
/* -------------------------------------------------------------------------- */

function renderers(md: MarkdownIt, app: App): void {
  md.renderer.rules.wikilink = (tokens, idx, _o, env) => {
    const token = tokens[idx]!;
    const { target, display } = splitInner(token.content);
    const sourcePath = (env as OfmEnv)?.sourcePath ?? '';
    const rl = resolveInternalLink(app, target, display, sourcePath);
    const cls = rl.resolved ? 'internal-link' : 'internal-link is-unresolved';
    return `<a class="${cls}" data-href="${escapeAttr(rl.href)}" href="#">${escapeHtml(rl.display)}</a>`;
  };

  md.renderer.rules.embed = (tokens, idx, _o, env) => {
    const token = tokens[idx]!;
    const { target, display } = splitInner(token.content);
    const sourcePath = (env as OfmEnv)?.sourcePath ?? '';
    const isImg = isImagePath(target.split('#')[0] ?? target);
    const cls = isImg ? 'internal-embed image-embed' : 'internal-embed';
    // display carries the size token for images (e.g. 120 or 120x80).
    const sizeAttr = display && /^\d+(x\d+)?$/.test(display) ? ` data-size="${escapeAttr(display)}"` : '';
    return (
      `<span class="${cls}" data-src="${escapeAttr(target)}"${sizeAttr}` +
      ` data-source-path="${escapeAttr(sourcePath)}"><span class="embed-placeholder">${escapeHtml(display || target)}</span></span>`
    );
  };

  md.renderer.rules.tag = (tokens, idx) => {
    const name = tokens[idx]!.content;
    return `<a class="tag" data-tag="#${escapeAttr(name)}" href="#">#${escapeHtml(name)}</a>`;
  };

  md.renderer.rules.math_inline = (tokens, idx) => {
    const content = tokens[idx]!.content;
    return `<span class="math math-inline" data-math="${escapeAttr(content)}">${escapeHtml(content)}</span>`;
  };

  md.renderer.rules.math_block = (tokens, idx) => {
    const content = tokens[idx]!.content;
    return `<div class="math math-block" data-math="${escapeAttr(content)}">${escapeHtml(content)}</div>`;
  };

  md.renderer.rules.task_checkbox = (tokens, idx) => {
    const meta = tokens[idx]!.meta as { char: string; checked: boolean };
    const line = tokens[idx]!.attrGet('line') ?? '-1';
    const checked = meta.checked ? ' checked' : '';
    const dataTask = meta.char === ' ' ? '' : ` data-task="${escapeAttr(meta.char)}"`;
    return `<input class="task-list-item-checkbox" type="checkbox"${dataTask} data-line="${escapeAttr(line)}"${checked}> `;
  };

  md.renderer.rules.callout_open = (tokens, idx) => {
    const meta = tokens[idx]!.meta as { type: string; fold: '+' | '-' | null; title: string };
    const foldAttr = meta.fold ? ` data-callout-fold="${meta.fold}"` : '';
    const foldedClass = meta.fold === '-' ? ' is-collapsed' : '';
    const colorKey = calloutColorKey(meta.type);
    const icon = svgIcon(calloutIcon(meta.type));
    const foldIcon = meta.fold ? `<div class="callout-fold">${svgIcon('chevron-right', 16)}</div>` : '';
    return (
      `<div class="callout${foldedClass}" data-callout="${escapeAttr(meta.type)}"${foldAttr}` +
      ` style="--callout-color: var(--callout-${colorKey});">` +
      `<div class="callout-title">` +
      `<div class="callout-icon">${icon}</div>` +
      `<div class="callout-title-inner">${escapeHtml(meta.title)}</div>` +
      foldIcon +
      `</div>` +
      `<div class="callout-content">`
    );
  };
  md.renderer.rules.callout_close = () => `</div></div>`;

  md.renderer.rules.footnote_ref = (tokens, idx) => {
    const meta = tokens[idx]!.meta as { label: string; index: number };
    const id = escapeAttr(meta.label);
    return (
      `<sup class="footnote-ref" id="fnref-${id}">` +
      `<a href="#fn-${id}" data-footref="${id}">[${meta.index}]</a></sup>`
    );
  };
  md.renderer.rules.footnote_block_open = () =>
    `<hr class="footnote-divider"><section class="footnotes"><ol>`;
  md.renderer.rules.footnote_block_close = () => `</ol></section>`;
  md.renderer.rules.footnote_item = (tokens, idx) => {
    const meta = tokens[idx]!.meta as { label: string; content: string };
    const id = escapeAttr(meta.label);
    const body = md.renderInline(meta.content, { sourcePath: '' });
    return (
      `<li id="fn-${id}" class="footnote-item">${body} ` +
      `<a href="#fnref-${id}" class="footnote-backref" data-footback="${id}">↩</a></li>`
    );
  };
}

/** Split a wikilink/embed inner "target|display", tolerating escaped \|. */
export function splitInner(inner: string): { target: string; display?: string } {
  let idx = -1;
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '|' && inner[i - 1] !== '\\') {
      idx = i;
      break;
    }
  }
  if (idx === -1) return { target: inner.replace(/\\\|/g, '|').trim() };
  const target = inner.slice(0, idx).replace(/\\\|/g, '|').trim();
  const display = inner.slice(idx + 1).replace(/\\\|/g, '|').trim();
  return display ? { target, display } : { target };
}
