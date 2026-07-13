/**
 * Editor commands — OWNER: W3b editor. Registered from index.ts via
 * app.commands.register. Ids + default hotkeys are the MODULES §W3b contract.
 *
 * Mode commands act on the active markdown view's handle (editor-state.ts);
 * formatting commands act on its live CM6 view and no-op in Reading view.
 */
import type { EditorView } from '@codemirror/view';
import { foldAll, unfoldAll } from '@codemirror/language';
import type { App, Command } from '@/core/types';
import { getActiveEditorHandle } from '../editor-state';
import { frontmatterBlockRange } from '../cm/frontmatter-edit';

function activeCM(): EditorView | null {
  return getActiveEditorHandle()?.getCM() ?? null;
}

/**
 * Ensure the note has a Properties (frontmatter) block, move the caret into the
 * body so the Live Preview Properties widget renders, then open its inline
 * "add property" row (typed key + value inputs). Creating the block is the
 * robust core; opening the row is best-effort (a no-op in Reading/Source mode,
 * where the widget's own "+ Add property" button remains available).
 */
function addFileProperty(view: EditorView): void {
  let range = frontmatterBlockRange(view.state.doc.toString());
  if (!range) {
    view.dispatch({ changes: { from: 0, to: 0, insert: '---\n---\n' } });
    range = frontmatterBlockRange(view.state.doc.toString());
  }
  if (!range) return;
  const after = Math.min(range.to + 1, view.state.doc.length);
  view.dispatch({ selection: { anchor: after } });
  // Reveal the Properties widget (caret now in the body) then open its inline
  // add-row. Poll briefly: the widget paints a frame or two after the dispatch.
  const tryOpen = (attempts: number): void => {
    const btn = view.dom.querySelector('.cm-lp-frontmatter .metadata-add-property');
    if (btn instanceof HTMLElement) btn.click();
    else if (attempts > 0) setTimeout(() => tryOpen(attempts - 1), 30);
    else view.focus();
  };
  setTimeout(() => tryOpen(6), 30);
}

/** Wrap/unwrap the selection (or word at cursor) with a symmetric marker. */
function toggleWrap(view: EditorView, marker: string): void {
  const { state } = view;
  const sel = state.selection.main;
  const from = sel.from;
  const to = sel.to;
  const mlen = marker.length;
  const before = state.sliceDoc(Math.max(0, from - mlen), from);
  const after = state.sliceDoc(to, Math.min(state.doc.length, to + mlen));
  if (before === marker && after === marker) {
    // Unwrap: drop the surrounding markers.
    view.dispatch({
      changes: [
        { from: from - mlen, to: from, insert: '' },
        { from: to, to: to + mlen, insert: '' },
      ],
      selection: { anchor: from - mlen, head: to - mlen },
      userEvent: 'input.format',
    });
    return;
  }
  const inner = state.sliceDoc(from, to);
  view.dispatch({
    changes: { from, to, insert: `${marker}${inner}${marker}` },
    selection: { anchor: from + mlen, head: to + mlen },
    userEvent: 'input.format',
  });
}

function insertWikilink(view: EditorView): void {
  const sel = view.state.selection.main;
  const inner = view.state.sliceDoc(sel.from, sel.to);
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert: `[[${inner}]]` },
    selection: { anchor: sel.from + 2 + inner.length },
    userEvent: 'input',
  });
}

/** Toggle checkbox/task state across all lines touched by the selection. */
function toggleCheckbox(view: EditorView): void {
  const { state } = view;
  const sel = state.selection.main;
  const startLine = state.doc.lineAt(sel.from).number;
  const endLine = state.doc.lineAt(sel.to).number;
  const changes: Array<{ from: number; to: number; insert: string }> = [];
  for (let n = startLine; n <= endLine; n++) {
    const line = state.doc.line(n);
    const text = line.text;
    const task = /^(\s*(?:[-*+]|\d+[.)])\s+)\[(.)\]/.exec(text);
    if (task) {
      const done = task[2] !== ' ';
      const at = line.from + task[1]!.length + 1;
      changes.push({ from: at, to: at + 1, insert: done ? ' ' : 'x' });
      continue;
    }
    const bullet = /^(\s*)([-*+]|\d+[.)])(\s+)/.exec(text);
    if (bullet) {
      const at = line.from + bullet[1]!.length + bullet[2]!.length + bullet[3]!.length;
      changes.push({ from: at, to: at, insert: '[ ] ' });
      continue;
    }
    const indent = /^(\s*)/.exec(text)?.[1] ?? '';
    changes.push({ from: line.from + indent.length, to: line.from + indent.length, insert: '- [ ] ' });
  }
  if (changes.length > 0) view.dispatch({ changes, userEvent: 'input' });
}

export function editorCommands(_app: App): Command[] {
  const withCM = (fn: (view: EditorView) => void): ((checking: boolean) => boolean | void) => {
    return (checking: boolean) => {
      const view = activeCM();
      if (checking) return view != null;
      if (!view) return false;
      fn(view);
      view.focus();
      return true;
    };
  };
  const hasMarkdownView = (): boolean => getActiveEditorHandle() != null;

  return [
    {
      id: 'markdown:toggle-preview',
      name: 'Toggle reading view',
      icon: 'book-open',
      hotkeys: [{ modifiers: ['Mod'], key: 'E' }],
      checkCallback: (checking) => {
        const handle = getActiveEditorHandle();
        if (checking) return handle != null;
        if (!handle) return false;
        handle.toggleReading();
        return true;
      },
    },
    {
      id: 'markdown:toggle-source',
      name: 'Toggle Live Preview/Source mode',
      icon: 'code',
      checkCallback: (checking) => {
        const handle = getActiveEditorHandle();
        if (checking) return handle != null && !handle.isReading();
        if (!handle || handle.isReading()) return false;
        handle.setSourceMode(!handle.isSourceMode());
        return true;
      },
    },
    {
      id: 'editor:toggle-bold',
      name: 'Toggle bold',
      hotkeys: [{ modifiers: ['Mod'], key: 'B' }],
      checkCallback: withCM((v) => toggleWrap(v, '**')),
    },
    {
      id: 'editor:toggle-italic',
      name: 'Toggle italic',
      hotkeys: [{ modifiers: ['Mod'], key: 'I' }],
      checkCallback: withCM((v) => toggleWrap(v, '*')),
    },
    {
      id: 'editor:toggle-highlight',
      name: 'Toggle highlight',
      checkCallback: withCM((v) => toggleWrap(v, '==')),
    },
    {
      id: 'editor:toggle-strikethrough',
      name: 'Toggle strikethrough',
      checkCallback: withCM((v) => toggleWrap(v, '~~')),
    },
    {
      id: 'editor:toggle-code',
      name: 'Toggle inline code',
      checkCallback: withCM((v) => toggleWrap(v, '`')),
    },
    {
      id: 'editor:insert-wikilink',
      name: 'Insert wikilink',
      hotkeys: [{ modifiers: ['Mod'], key: 'K' }],
      checkCallback: withCM((v) => insertWikilink(v)),
    },
    {
      id: 'editor:toggle-checkbox',
      name: 'Toggle checkbox status',
      hotkeys: [{ modifiers: ['Mod'], key: 'L' }],
      checkCallback: withCM((v) => toggleCheckbox(v)),
    },
    {
      id: 'editor:add-file-property',
      name: 'Add file property',
      icon: 'plus',
      checkCallback: (checking) => {
        const handle = getActiveEditorHandle();
        const view = activeCM();
        if (checking) return view != null && handle != null && !handle.isReading();
        if (!view || !handle || handle.isReading()) return false;
        addFileProperty(view);
        return true;
      },
    },
    {
      id: 'editor:fold-all',
      name: 'Fold all headings and lists',
      checkCallback: withCM((v) => foldAll(v)),
    },
    {
      id: 'editor:unfold-all',
      name: 'Unfold all headings and lists',
      checkCallback: withCM((v) => unfoldAll(v)),
    },
    {
      id: 'editor:focus',
      name: 'Focus editor',
      checkCallback: (checking) => {
        if (checking) return hasMarkdownView();
        activeCM()?.focus();
        return true;
      },
    },
  ];
}
