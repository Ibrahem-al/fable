/**
 * Active-editor registry — OWNER: W3b editor.
 *
 * The focused markdown view registers a handle here; editor commands
 * (commands.ts) and app.getActiveEditor() (index.ts) read it. A handle abstracts
 * over the current presentation: `getCM()` is null while a note is in Reading
 * view, so getActiveEditor() correctly reports "no editor" there.
 */
import type { EditorView } from '@codemirror/view';
import type { EditorContext } from '@/core/types';

export interface ActiveEditorHandle {
  leafId: string;
  filePath: string | null;
  /** The live CM view, or null when the note is in Reading view. */
  getCM(): EditorView | null;
  /** EditorContext for commands/panes; only meaningful while getCM() != null. */
  context: EditorContext;
  /** Toggle Editing <-> Reading (Ctrl/Cmd+E). */
  toggleReading(): void;
  /** Switch Live Preview <-> Source within Editing. */
  setSourceMode(source: boolean): void;
  isReading(): boolean;
  isSourceMode(): boolean;
}

let current: ActiveEditorHandle | null = null;

export function setActiveEditorHandle(handle: ActiveEditorHandle): void {
  current = handle;
}

export function clearActiveEditorHandle(handle: ActiveEditorHandle): void {
  if (current === handle) current = null;
}

export function getActiveEditorHandle(): ActiveEditorHandle | null {
  return current;
}

/** Adapt a CM6 view to the frozen EditorContext shape. */
export function makeEditorContext(getView: () => EditorView | null, filePath: string | null): EditorContext {
  const req = (): EditorView => {
    const v = getView();
    if (!v) throw new Error('[fable] editor context used without a live view');
    return v;
  };
  return {
    filePath,
    getValue: () => getView()?.state.doc.toString() ?? '',
    getSelectionText: () => {
      const v = getView();
      if (!v) return '';
      const s = v.state.selection.main;
      return v.state.sliceDoc(s.from, s.to);
    },
    replaceSelection: (text: string) => {
      const v = req();
      const s = v.state.selection.main;
      v.dispatch({ changes: { from: s.from, to: s.to, insert: text }, selection: { anchor: s.from + text.length } });
    },
    insertAtCursor: (text: string) => {
      const v = req();
      const s = v.state.selection.main;
      v.dispatch({ changes: { from: s.from, to: s.from, insert: text }, selection: { anchor: s.from + text.length } });
    },
  };
}
