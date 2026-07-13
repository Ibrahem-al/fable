/**
 * Live Preview engine — OWNER: W3b editor. THE crown jewel (ARCHITECTURE §5).
 *
 * CM6 rule: block widgets (block:true) may only come from a StateField, never a
 * ViewPlugin. So decorations are split:
 *   - blockField (StateField): callout / table / math-block / embed / frontmatter
 *     widgets. Recomputed on doc/selection change; block scan is cheap.
 *   - inlinePlugin (ViewPlugin): everything else — heading/task/code line
 *     decorations, inline marks (bold/italic/…/tag/comment), and inline widgets
 *     (checkbox, image embed, inline math). Runs over visibleRanges only.
 *
 * REVEAL RULE: a construct shows raw source iff its reveal unit intersects a
 * selection range. Reveal unit = the LINE for inline marks, the whole BLOCK for
 * block widgets. Both surfaces provide atomicRanges so the cursor steps over
 * rendered widgets cleanly. Pure scan + intersection lives in lp-reveal.ts.
 */
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view';
import type { DecorationSet, ViewUpdate } from '@codemirror/view';
import { RangeSet, StateField } from '@codemirror/state';
import type { EditorState, Extension, Range } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import type { App } from '@/core/types';
import { scanBlocks, rangeActive, type SelRange, type BlockRegion } from './lp-reveal';
import { NODE } from './ofm-language';
import {
  CheckboxWidget,
  ImageEmbedWidget,
  NoteEmbedWidget,
  CalloutWidget,
  TableWidget,
  MathWidget,
  FrontmatterWidget,
  linkMarkAttributes,
  editorLinkClickHandler,
} from './lp-widgets';
import { splitInner } from '../reading/md-plugins';
import { isImagePath } from '../reading/media';
import { isExternalDest, decodeLinkDest } from '@/core/metadata/link-resolution';

/** Region types whose lines the inline pass must not touch (widget-owned). */
const SKIP_TYPES = new Set(['frontmatter', 'callout', 'table', 'math', 'code', 'embed']);
const WIDGET_TYPES = new Set(['frontmatter', 'callout', 'table', 'math', 'embed']);
const TASK_LINE = /^(\s*)([-*+]|\d+[.)])(\s+)\[(.)\](\s)/;
const HEADING_LINE = /^(#{1,6})(\s+)/;
const MD_LINK = /^\[([^\]]*)\]\(([^)]*)\)$/;

const hideMark = Decoration.replace({});

interface DecoBundle {
  deco: DecorationSet;
  atomic: RangeSet<Decoration>;
}

export function livePreview(app: App, getSourcePath: () => string): Extension {
  // Block widgets live in a StateField (CM6 requires this for block: true).
  const blockField = StateField.define<DecoBundle>({
    create: (state) => buildBlockDecorations(state, app, getSourcePath()),
    update: (value, tr) =>
      tr.docChanged || tr.selection ? buildBlockDecorations(tr.state, app, getSourcePath()) : value,
    provide: (field) => [
      EditorView.decorations.from(field, (v) => v.deco),
      EditorView.atomicRanges.of((view) => view.state.field(field, false)?.atomic ?? RangeSet.empty),
    ],
  });

  // Inline + line decorations run over the viewport in a ViewPlugin.
  const inlinePlugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      atomic: RangeSet<Decoration>;
      constructor(view: EditorView) {
        const built = buildInlineDecorations(view, app, getSourcePath());
        this.decorations = built.deco;
        this.atomic = built.atomic;
      }
      update(update: ViewUpdate): void {
        if (update.docChanged || update.selectionSet || update.viewportChanged) {
          const built = buildInlineDecorations(update.view, app, getSourcePath());
          this.decorations = built.deco;
          this.atomic = built.atomic;
        }
      }
    },
    {
      decorations: (v) => v.decorations,
      provide: (plug) => [
        EditorView.atomicRanges.of((view) => view.plugin(plug)?.atomic ?? RangeSet.empty),
      ],
    },
  );

  return [
    blockField,
    inlinePlugin,
    EditorView.domEventHandlers({
      mousedown: (event, view) => editorLinkClickHandler(app, getSourcePath)(event, view),
    }),
  ];
}

/* -------------------------------------------------------------------------- */
/* Shared: regions + which lines the inline pass must skip                    */
/* -------------------------------------------------------------------------- */

function computeRegions(text: string): { regions: BlockRegion[]; skipLines: Set<number> } {
  const regions = scanBlocks(text);
  const skipLines = new Set<number>();
  for (const r of regions) {
    if (SKIP_TYPES.has(r.type)) {
      for (let l = r.fromLine; l <= r.toLine; l++) skipLines.add(l);
    }
  }
  return { regions, skipLines };
}

/* -------------------------------------------------------------------------- */
/* Block widgets (StateField)                                                 */
/* -------------------------------------------------------------------------- */

export function buildBlockDecorations(state: EditorState, app: App, sourcePath: string): DecoBundle {
  const text = state.doc.toString();
  const ranges: SelRange[] = state.selection.ranges.map((r) => ({ from: r.from, to: r.to }));
  const { regions } = computeRegions(text);
  const decos: Array<Range<Decoration>> = [];

  for (const r of regions) {
    if (!WIDGET_TYPES.has(r.type)) continue;
    if (rangeActive(r.from, r.to, ranges)) continue; // active -> raw source
    const widget = makeBlockWidget(app, r, text, sourcePath);
    if (widget) decos.push(Decoration.replace({ widget, block: true }).range(r.from, r.to));
  }
  decos.sort((a, b) => a.from - b.from || a.to - b.to);
  return {
    deco: Decoration.set(decos, true),
    atomic: RangeSet.of(decos.map((d) => d), true),
  };
}

/* -------------------------------------------------------------------------- */
/* Inline + line decorations (ViewPlugin, viewport-limited)                   */
/* -------------------------------------------------------------------------- */

export function buildInlineDecorations(view: EditorView, app: App, sourcePath: string): DecoBundle {
  const { state } = view;
  const doc = state.doc;
  const text = doc.toString();
  const ranges: SelRange[] = state.selection.ranges.map((r) => ({ from: r.from, to: r.to }));
  const { regions, skipLines } = computeRegions(text);

  const decos: Array<Range<Decoration>> = [];
  const atomics: Array<Range<Decoration>> = [];

  // Line styling for code / blockquote / hr (not block-widget-replaced).
  for (const r of regions) {
    if (r.type === 'code') {
      for (let l = r.fromLine; l <= r.toLine; l++) {
        const line = doc.line(l + 1);
        decos.push(Decoration.line({ class: 'HyperMD-codeblock cm-codeblock' }).range(line.from));
      }
    } else if (r.type === 'blockquote') {
      for (let l = r.fromLine; l <= r.toLine; l++) {
        const line = doc.line(l + 1);
        decos.push(Decoration.line({ class: 'HyperMD-quote cm-blockquote' }).range(line.from));
      }
    } else if (r.type === 'hr' && !rangeActive(r.from, r.to, ranges)) {
      decos.push(Decoration.line({ class: 'cm-hr-line' }).range(doc.line(r.fromLine + 1).from));
    }
  }

  // Per-visible-line: headings + task checkboxes.
  for (const { from, to } of view.visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      const lineIdx = line.number - 1;
      pos = line.to + 1;
      if (skipLines.has(lineIdx)) continue;
      const active = rangeActive(line.from, line.to, ranges);

      const h = HEADING_LINE.exec(line.text);
      if (h) {
        const level = h[1]!.length;
        decos.push(
          Decoration.line({ class: `HyperMD-header HyperMD-header-${level} cm-header cm-header-${level}` }).range(line.from),
        );
        if (!active) decos.push(hideMark.range(line.from, line.from + h[0].length));
        continue;
      }

      const task = TASK_LINE.exec(line.text);
      if (task) {
        const indent = task[1]!.length;
        const bracketOpen = line.from + indent + task[2]!.length + task[3]!.length;
        const charPos = bracketOpen + 1;
        decos.push(Decoration.line({ class: 'HyperMD-task-line cm-task-line' }).range(line.from));
        if (!active) {
          const deco = Decoration.replace({ widget: new CheckboxWidget(task[4]!, charPos) }).range(
            line.from + indent,
            bracketOpen + 3,
          );
          decos.push(deco);
          atomics.push(deco);
        }
      }
    }
  }

  // Inline tree walk over visible ranges.
  const lineActiveCache = new Map<number, boolean>();
  const isActiveAt = (posFrom: number): boolean => {
    const line = doc.lineAt(posFrom);
    const cached = lineActiveCache.get(line.number);
    if (cached !== undefined) return cached;
    const a = rangeActive(line.from, line.to, ranges);
    lineActiveCache.set(line.number, a);
    return a;
  };
  const lineSkipped = (posFrom: number): boolean => skipLines.has(doc.lineAt(posFrom).number - 1);

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter: (node) => {
        const name = node.name;
        if (name === 'FencedCode' || name === 'CodeBlock' || name === 'HTMLBlock' || name === 'Table') {
          return false;
        }
        if (name === 'Blockquote') return !lineSkipped(node.from);

        switch (name) {
          case 'StrongEmphasis':
            return styledContainer(decos, node.from, node.to, 'cm-strong', lineSkipped(node.from));
          case 'Emphasis':
            return styledContainer(decos, node.from, node.to, 'cm-em', lineSkipped(node.from));
          case 'Strikethrough':
            return styledContainer(decos, node.from, node.to, 'cm-strikethrough', lineSkipped(node.from));
          case NODE.Highlight:
            return styledContainer(decos, node.from, node.to, 'cm-highlight', lineSkipped(node.from));
          case 'InlineCode':
            return styledContainer(decos, node.from, node.to, 'cm-inline-code', lineSkipped(node.from));

          case 'EmphasisMark':
          case 'StrikethroughMark':
          case NODE.HighlightMark:
          case 'CodeMark':
            if (!lineSkipped(node.from) && !isActiveAt(node.from)) decos.push(hideMark.range(node.from, node.to));
            return false;

          case NODE.Tag: {
            if (lineSkipped(node.from)) return false;
            decos.push(
              Decoration.mark({
                class: 'cm-hashtag tag',
                attributes: { 'data-tag': text.slice(node.from, node.to) },
              }).range(node.from, node.to),
            );
            return false;
          }

          case NODE.Comment:
            if (!lineSkipped(node.from)) {
              decos.push(Decoration.mark({ class: 'cm-comment cm-lp-comment' }).range(node.from, node.to));
            }
            return false;

          case NODE.InlineMath: {
            if (lineSkipped(node.from) || isActiveAt(node.from)) return false;
            const raw = text.slice(node.from, node.to);
            // $$…$$ inline (e.g. in a list item) is display math; $…$ is inline.
            const display = raw.startsWith('$$') && raw.endsWith('$$') && raw.length >= 4;
            const tex = display ? raw.slice(2, -2) : raw.slice(1, -1);
            const deco = Decoration.replace({ widget: new MathWidget(tex, display) }).range(node.from, node.to);
            decos.push(deco);
            atomics.push(deco);
            return false;
          }

          case NODE.Wikilink:
            handleWikilink(decos, app, text, node.from, node.to, sourcePath, isActiveAt, lineSkipped);
            return false;
          case NODE.Embed:
            handleEmbed(decos, atomics, app, text, node.from, node.to, sourcePath, isActiveAt, lineSkipped);
            return false;
          case 'Link':
            handleMarkdownLink(decos, app, text, node.from, node.to, sourcePath, isActiveAt, lineSkipped);
            return false;

          default:
            return undefined;
        }
      },
    });
  }

  atomics.sort((a, b) => a.from - b.from || a.to - b.to);
  return {
    deco: Decoration.set(decos, true),
    atomic: RangeSet.of(atomics.map((d) => d), true),
  };
}

/* -------------------------------------------------------------------------- */

function styledContainer(
  decos: Array<Range<Decoration>>,
  from: number,
  toPos: number,
  cls: string,
  skipped: boolean,
): boolean {
  if (skipped) return false;
  // W6: defensive empty-range guard (mark decorations may not be empty).
  if (from < toPos) decos.push(Decoration.mark({ class: cls }).range(from, toPos));
  return true;
}

function makeBlockWidget(app: App, r: BlockRegion, text: string, sourcePath: string) {
  const source = text.slice(r.from, r.to);
  switch (r.type) {
    case 'callout':
      return new CalloutWidget(app, source, sourcePath);
    case 'table':
      return new TableWidget(app, source, sourcePath);
    case 'frontmatter':
      return new FrontmatterWidget(app, source, sourcePath);
    case 'math': {
      const tex = source.replace(/^[ \t]{0,3}\$\$/, '').replace(/\$\$\s*$/, '').trim();
      return new MathWidget(tex, true);
    }
    case 'embed': {
      const src = String((r.data?.src as string) ?? '')
        .replace(/^!\[\[/, '')
        .replace(/\]\]$/, '');
      const { target, display } = splitInner(src);
      const path = target.split('#')[0] ?? target;
      return isImagePath(path)
        ? new ImageEmbedWidget(app, target, display ?? '', sourcePath)
        : new NoteEmbedWidget(app, target, sourcePath);
    }
    default:
      return null;
  }
}

function handleWikilink(
  decos: Array<Range<Decoration>>,
  app: App,
  text: string,
  from: number,
  toPos: number,
  sourcePath: string,
  isActiveAt: (p: number) => boolean,
  lineSkipped: (p: number) => boolean,
): void {
  if (lineSkipped(from)) return;
  const innerFrom = from + 2;
  const innerTo = toPos - 2;
  const inner = text.slice(innerFrom, innerTo);
  const { target, display } = splitInner(inner);
  const mark = linkMarkAttributes(app, target, display, sourcePath);
  const pipeIdx = findUnescapedPipe(inner);
  const displayStart = pipeIdx === -1 ? innerFrom : innerFrom + pipeIdx + 1;

  // W6 fix: an empty display range (a half-typed `[[]]`, `[[|]]`, or `[[x|]]`)
  // must not produce a zero-width Mark decoration — CodeMirror throws
  // "Mark decorations may not be empty", crashing LP mid-keystroke. Guard every
  // range so typing `[[` to trigger autocomplete stays crash-free.
  if (displayStart < innerTo) {
    decos.push(Decoration.mark({ class: mark.class, attributes: mark.attributes }).range(displayStart, innerTo));
  }
  if (!isActiveAt(from)) {
    if (from < displayStart) decos.push(hideMark.range(from, displayStart));
    if (innerTo < toPos) decos.push(hideMark.range(innerTo, toPos));
  }
}

function handleEmbed(
  decos: Array<Range<Decoration>>,
  atomics: Array<Range<Decoration>>,
  app: App,
  text: string,
  from: number,
  toPos: number,
  sourcePath: string,
  isActiveAt: (p: number) => boolean,
  lineSkipped: (p: number) => boolean,
): void {
  if (lineSkipped(from) || isActiveAt(from)) return;
  const inner = text.slice(from + 3, toPos - 2);
  const { target, display } = splitInner(inner);
  const path = target.split('#')[0] ?? target;
  // Only IMAGE embeds are inline widgets here; note embeds on their own line
  // are handled as block widgets in the field.
  if (!isImagePath(path)) return;
  const widget = new ImageEmbedWidget(app, target, display ?? '', sourcePath);
  const deco = Decoration.replace({ widget }).range(from, toPos);
  decos.push(deco);
  atomics.push(deco);
}

function handleMarkdownLink(
  decos: Array<Range<Decoration>>,
  app: App,
  text: string,
  from: number,
  toPos: number,
  sourcePath: string,
  isActiveAt: (p: number) => boolean,
  lineSkipped: (p: number) => boolean,
): void {
  if (lineSkipped(from)) return;
  const m = MD_LINK.exec(text.slice(from, toPos));
  if (!m) return;
  const label = m[1] ?? '';
  const url = m[2] ?? '';
  const textFrom = from + 1;
  const textTo = textFrom + label.length;
  const internal = !isExternalDest(url) && !url.startsWith('#');
  const cls = internal ? classForInternal(app, url, sourcePath) : 'cm-link external-link';
  const attributes: Record<string, string> = internal
    ? { 'data-href': decodeLinkDest(url).replace(/\.md$/i, '') }
    : {};
  // W6 fix: same empty-range guard as wikilinks — `[](url)` has an empty label,
  // which would make a zero-width Mark decoration and crash LP.
  if (textFrom < textTo) {
    decos.push(Decoration.mark({ class: cls, attributes }).range(textFrom, textTo));
  }
  if (!isActiveAt(from)) {
    if (from < textFrom) decos.push(hideMark.range(from, textFrom));
    if (textTo < toPos) decos.push(hideMark.range(textTo, toPos));
  }
}

function classForInternal(app: App, url: string, sourcePath: string): string {
  const decoded = decodeLinkDest(url).replace(/\.md$/i, '');
  return linkMarkAttributes(app, decoded, undefined, sourcePath).class;
}

function findUnescapedPipe(inner: string): number {
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '|' && inner[i - 1] !== '\\') return i;
  }
  return -1;
}
