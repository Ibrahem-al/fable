/**
 * Live Preview widgets — OWNER: W3b editor. Atomic rendered stand-ins swapped in
 * for raw source when a construct's reveal unit is inactive.
 *
 * eq()/updateDOM discipline (ARCHITECTURE §5, trap #2): each widget's eq()
 * compares ONLY the inputs that change its DOM (source text / src / tex). A
 * keystroke that doesn't change a widget's inputs leaves eq() true, so CM6
 * reuses the existing DOM instead of thrashing it.
 *
 * toDOM() is browser-only (needs `document`); these classes are exercised by
 * browser QA, while the reveal/scan logic they depend on is unit-tested in node.
 */
import { EditorView, WidgetType } from '@codemirror/view';
import type { App } from '@/core/types';
import { readProps, setProp, deleteProp, frontmatterBlockRange, type PropRow } from './frontmatter-edit';
import { splitInner } from '../reading/md-plugins';
import { resolveInternalLink } from '../ofm/links';
import { calloutIcon, calloutColorKey } from '../ofm/callout';
import { svgIcon } from '../ofm/icons';
import { taskState } from '../ofm/tasks';
import { isImagePath } from '../reading/media';
import { renderMathElement } from '../reading/math';
import { renderModifiersFromEvent } from '../commands/open-helpers';

/** Toggleable checkbox; dispatches a doc change flipping the bracket char. */
export class CheckboxWidget extends WidgetType {
  constructor(
    readonly char: string,
    readonly pos: number,
  ) {
    super();
  }
  override eq(other: CheckboxWidget): boolean {
    return other.char === this.char && other.pos === this.pos;
  }
  override toDOM(view: EditorView): HTMLElement {
    const st = taskState(this.char);
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'task-list-item-checkbox';
    if (st.char !== ' ') input.setAttribute('data-task', st.char);
    input.checked = st.checked;
    input.addEventListener('mousedown', (e) => e.preventDefault());
    input.addEventListener('click', (e) => {
      e.preventDefault();
      const next = st.checked ? ' ' : 'x';
      view.dispatch({ changes: { from: this.pos, to: this.pos + 1, insert: next } });
    });
    return input;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

/** Inline image embed: ![[img|size]]. */
export class ImageEmbedWidget extends WidgetType {
  constructor(
    readonly app: App,
    readonly src: string,
    readonly size: string,
    readonly sourcePath: string,
  ) {
    super();
  }
  override eq(other: ImageEmbedWidget): boolean {
    return other.src === this.src && other.size === this.size && other.sourcePath === this.sourcePath;
  }
  override toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = 'internal-embed image-embed cm-lp-embed';
    const path = this.src.split('#')[0] ?? this.src;
    const file = this.app.metadataCache.getFirstLinkpathDest(path, this.sourcePath);
    if (!file) {
      span.classList.add('is-unresolved');
      span.textContent = this.src;
      return span;
    }
    const img = document.createElement('img');
    img.alt = file.basename;
    const m = /^(\d+)(?:x(\d+))?$/.exec(this.size.trim());
    if (m) {
      img.width = Number(m[1]);
      if (m[2]) img.height = Number(m[2]);
    }
    void this.app.vault.getResourceUrl(file).then((url) => (img.src = url)).catch(() => undefined);
    span.appendChild(img);
    return span;
  }
}

/** Block-level note transclusion: ![[Note]] / ![[Note#Heading]]. */
export class NoteEmbedWidget extends WidgetType {
  constructor(
    readonly app: App,
    readonly src: string,
    readonly sourcePath: string,
  ) {
    super();
  }
  override eq(other: NoteEmbedWidget): boolean {
    return other.src === this.src && other.sourcePath === this.sourcePath;
  }
  override toDOM(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'internal-embed markdown-embed cm-lp-embed-block';
    wrap.setAttribute('data-src', this.src);
    // Reuse the renderer's embed pipeline by rendering the ![[...]] itself.
    void this.app.renderer.render(`![[${this.src}]]`, wrap, this.sourcePath);
    return wrap;
  }
  override get estimatedHeight(): number {
    return 60;
  }
}

/** Callout block rendered via the shared renderer (agreement with Reading). */
export class CalloutWidget extends WidgetType {
  constructor(
    readonly app: App,
    readonly source: string,
    readonly sourcePath: string,
  ) {
    super();
  }
  override eq(other: CalloutWidget): boolean {
    return other.source === this.source && other.sourcePath === this.sourcePath;
  }
  override toDOM(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'cm-lp-callout';
    void this.app.renderer.render(this.source, wrap, this.sourcePath);
    return wrap;
  }
  override get estimatedHeight(): number {
    return 60;
  }
}

/** Rendered GFM table (click to edit puts the cursor back into raw source). */
export class TableWidget extends WidgetType {
  constructor(
    readonly app: App,
    readonly source: string,
    readonly sourcePath: string,
  ) {
    super();
  }
  override eq(other: TableWidget): boolean {
    return other.source === this.source && other.sourcePath === this.sourcePath;
  }
  override toDOM(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'cm-lp-table';
    void this.app.renderer.render(this.source, wrap, this.sourcePath);
    return wrap;
  }
  override get estimatedHeight(): number {
    return 40;
  }
}

/** Inline or block math via lazy KaTeX. */
export class MathWidget extends WidgetType {
  constructor(
    readonly tex: string,
    readonly display: boolean,
  ) {
    super();
  }
  override eq(other: MathWidget): boolean {
    return other.tex === this.tex && other.display === this.display;
  }
  override toDOM(): HTMLElement {
    const el = document.createElement(this.display ? 'div' : 'span');
    el.className = this.display ? 'math math-block cm-lp-math' : 'math math-inline cm-lp-math';
    el.setAttribute('data-math', this.tex);
    void renderMathElement(el, this.display);
    return el;
  }
}

/** Horizontal rule. */
export class HrWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }
  override toDOM(): HTMLElement {
    const hr = document.createElement('hr');
    hr.className = 'cm-lp-hr';
    return hr;
  }
}

/**
 * Editable, typed Properties panel for frontmatter (Obsidian-style rows).
 *
 * Rendered from `this.source` — the LIVE frontmatter text sliced from the doc,
 * NOT the metadata cache — so a typed/pasted `---` block reflects immediately
 * (P2-1) and edits round-trip without a save. Each value is an ISOLATED input:
 * clicks/keys never fall through to the raw editor (ignoreEvent), so the old
 * Ctrl+A "replace the whole note" foot-gun is gone (P1-2). Commits rewrite ONLY
 * the frontmatter block via a single CM6 change, leaving the body byte-identical.
 */
export class FrontmatterWidget extends WidgetType {
  constructor(
    readonly app: App,
    readonly source: string,
    readonly sourcePath: string,
  ) {
    super();
  }
  override eq(other: FrontmatterWidget): boolean {
    return other.source === this.source && other.sourcePath === this.sourcePath;
  }
  // The panel is interactive: the editor must ignore every event that originates
  // inside it (that was the P1-2 foot-gun — a click fell through to the raw
  // editor and a following Ctrl+A selected the whole note).
  override ignoreEvent(): boolean {
    return true;
  }
  override toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'metadata-container cm-lp-frontmatter';
    const rows = document.createElement('div');
    rows.className = 'metadata-properties';
    wrap.appendChild(rows);

    let props: PropRow[] = [];
    try {
      props = readProps(this.source);
    } catch {
      props = [];
    }
    if (props.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'metadata-property-empty u-muted';
      empty.textContent = 'No properties';
      rows.appendChild(empty);
    }
    for (const p of props) rows.appendChild(this.buildRow(view, p));

    const add = document.createElement('button');
    add.className = 'metadata-add-property';
    add.type = 'button';
    add.textContent = '+ Add property';
    add.addEventListener('mousedown', (e) => e.stopPropagation());
    add.addEventListener('click', (e) => {
      e.preventDefault();
      this.beginAddRow(view, rows);
    });
    wrap.appendChild(add);
    return wrap;
  }

  /** Rewrite ONLY the frontmatter block in the live doc (body stays byte-identical). */
  private commit(view: EditorView, mutate: (block: string) => string): void {
    const text = view.state.doc.toString();
    const range = frontmatterBlockRange(text);
    if (!range) return;
    const block = text.slice(range.from, range.to);
    let next: string;
    try {
      next = mutate(block);
    } catch {
      return;
    }
    if (next === block) return;
    view.dispatch({ changes: { from: range.from, to: range.to, insert: next } });
  }

  private buildRow(view: EditorView, p: PropRow): HTMLElement {
    const row = document.createElement('div');
    row.className = 'metadata-property';
    row.dataset.propertyKey = p.key;

    const key = document.createElement('span');
    key.className = 'metadata-property-key';
    key.textContent = p.key;
    row.appendChild(key);

    const val = document.createElement('div');
    val.className = 'metadata-property-value';
    val.appendChild(this.buildControl(view, p));
    row.appendChild(val);

    const del = document.createElement('button');
    del.className = 'metadata-property-delete';
    del.type = 'button';
    del.title = `Delete property "${p.key}"`;
    del.textContent = '×';
    del.addEventListener('mousedown', (e) => e.stopPropagation());
    del.addEventListener('click', (e) => {
      e.preventDefault();
      this.commit(view, (b) => deleteProp(b, p.key));
    });
    row.appendChild(del);
    return row;
  }

  private buildControl(view: EditorView, p: PropRow): HTMLElement {
    const key = p.key;
    if (p.type === 'checkbox') {
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'metadata-input metadata-input-checkbox';
      input.checked = p.value === true;
      input.addEventListener('mousedown', (e) => e.stopPropagation());
      input.addEventListener('change', () => this.commit(view, (b) => setProp(b, key, input.checked)));
      return input;
    }

    const input = document.createElement('input');
    input.className = 'metadata-input metadata-input-text';
    input.addEventListener('mousedown', (e) => e.stopPropagation());

    let readValue: () => unknown;
    if (p.type === 'number') {
      input.type = 'number';
      input.value = String(p.value ?? '');
      readValue = () => (input.value.trim() === '' ? '' : Number(input.value));
    } else if (p.type === 'date') {
      input.type = 'date';
      input.value = String(p.value ?? '');
      readValue = () => input.value;
    } else if (p.type === 'list') {
      input.type = 'text';
      input.value = (Array.isArray(p.value) ? p.value : []).map((x) => String(x)).join(', ');
      input.placeholder = 'comma, separated';
      readValue = () => input.value.split(',').map((s) => s.trim()).filter((s) => s.length > 0);
    } else {
      input.type = 'text';
      input.value = String(p.value ?? '');
      readValue = () => input.value;
    }
    const original = input.value;

    let committed = false;
    const doCommit = (): void => {
      if (committed) return;
      committed = true;
      this.commit(view, (b) => setProp(b, key, readValue()));
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        doCommit();
        input.blur();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        committed = true; // suppress the blur commit
        input.value = original;
        view.focus();
      }
    });
    input.addEventListener('blur', doCommit);
    return input;
  }

  /** Inline "add property" row: a key + value input pair, committed on Enter/blur. */
  private beginAddRow(view: EditorView, rows: HTMLElement): void {
    if (rows.querySelector('.is-adding')) return;
    const empty = rows.querySelector('.metadata-property-empty');
    if (empty) empty.remove();

    const row = document.createElement('div');
    row.className = 'metadata-property is-adding';
    const keyInput = document.createElement('input');
    keyInput.className = 'metadata-input metadata-input-key';
    keyInput.placeholder = 'Property name';
    keyInput.addEventListener('mousedown', (e) => e.stopPropagation());
    const valInput = document.createElement('input');
    valInput.className = 'metadata-input metadata-input-text';
    valInput.type = 'text';
    valInput.placeholder = 'Value';
    valInput.addEventListener('mousedown', (e) => e.stopPropagation());

    let done = false;
    const finish = (write: boolean): void => {
      if (done) return;
      done = true;
      const k = keyInput.value.trim();
      if (write && k) this.commit(view, (b) => setProp(b, k, valInput.value));
      else row.remove();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
        view.focus();
      }
    };
    keyInput.addEventListener('keydown', onKey);
    valInput.addEventListener('keydown', onKey);
    const onBlur = (): void => {
      // Commit only when focus leaves BOTH inputs (allows key→value tabbing).
      setTimeout(() => {
        if (document.activeElement !== keyInput && document.activeElement !== valInput) finish(true);
      }, 0);
    };
    keyInput.addEventListener('blur', onBlur);
    valInput.addEventListener('blur', onBlur);

    row.append(keyInput, valInput);
    rows.appendChild(row);
    keyInput.focus();
  }
}

/** Build a resolved internal-link mark's attributes (shared with the builder). */
export function linkMarkAttributes(
  app: App,
  rawTarget: string,
  display: string | undefined,
  sourcePath: string,
): { class: string; attributes: Record<string, string> } {
  const rl = resolveInternalLink(app, rawTarget, display, sourcePath);
  return {
    class: rl.resolved ? 'cm-internal-link internal-link' : 'cm-internal-link internal-link is-unresolved',
    attributes: { 'data-href': rl.href },
  };
}

/** Delegated click handler for internal links / tags inside the editor DOM. */
export function editorLinkClickHandler(app: App, sourcePath: () => string) {
  return (event: MouseEvent, view: EditorView): boolean => {
    const target = event.target as HTMLElement;
    const linkEl = target.closest('[data-href]') as HTMLElement | null;
    if (linkEl) {
      event.preventDefault();
      void app.workspace.openLinkText(
        linkEl.getAttribute('data-href') ?? '',
        sourcePath(),
        renderModifiersFromEvent(event),
      );
      return true;
    }
    const tagEl = target.closest('[data-tag]') as HTMLElement | null;
    if (tagEl) {
      event.preventDefault();
      void app.commands.execute('global-search:open-with-query').then((ok) => {
        if (!ok) app.workspace.revealSidebarView('search');
      });
      return true;
    }
    void view;
    return false;
  };
}

export {
  splitInner,
  resolveInternalLink,
  isImagePath,
  calloutIcon,
  calloutColorKey,
  svgIcon,
};
