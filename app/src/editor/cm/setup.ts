/**
 * CM6 editor setup — OWNER: W3b editor.
 *
 * Assembles the extension stack for the two EDITING modes (Live Preview and
 * Source). Reactive settings live behind Compartments so toggles (line numbers,
 * readable width, tab size, vim...) reconfigure without rebuilding the view;
 * the LP extension sits in its own compartment so Ctrl+E-style mode switches
 * are a single dispatch. Also wires list continuation, markdown auto-pairing,
 * folding, and the paste pipeline.
 */
import { Compartment } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, drawSelection } from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands';
import { markdown, markdownLanguage, markdownKeymap } from '@codemirror/lang-markdown';
import {
  bracketMatching,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
  defaultHighlightStyle,
  foldGutter,
  codeFolding,
  foldKeymap,
} from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap, autocompletion } from '@codemirror/autocomplete';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import type { App } from '@/core/types';
import { ofmMarkdownExtensions } from './ofm-language';
import { livePreview } from './live-preview';
import { ofmCompletionSource } from '../autocomplete';
import { handleEditorPaste } from './paste';

/** Reconfigurable compartments (module-level keys, safe to reuse per view). */
export const modeCompartment = new Compartment();
export const settingsCompartment = new Compartment();

const fableEditorTheme = EditorView.theme({
  '&': {
    height: '100%',
    backgroundColor: 'transparent',
    color: 'var(--text-normal)',
  },
  '.cm-scroller': {
    fontFamily: 'var(--font-text)',
    fontSize: 'var(--font-text-size)',
    lineHeight: 'var(--line-height-normal)',
    padding: 'var(--size-4-4) 0',
    overflow: 'auto',
  },
  '.cm-content': {
    caretColor: 'var(--text-normal)',
    maxWidth: 'var(--editor-max-width, none)',
    margin: '0 auto',
    padding: '0 var(--size-4-8)',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-line': { padding: '0' },
  '.cm-selectionBackground': { backgroundColor: 'var(--text-selection) !important' },
  '.cm-cursor': { borderLeftColor: 'var(--text-normal)' },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    color: 'var(--text-faint)',
    border: 'none',
  },
});

/** Extensions that depend on reactive AppSettings (rebuilt on settings change). */
export function settingsExtensions(app: App): Extension {
  const s = app.settings.app;
  const ext: Extension[] = [indentUnit.of(s.useTab ? '\t' : ' '.repeat(s.tabSize))];
  if (s.showLineNumber) ext.push(lineNumbers());
  if (s.autoPairBrackets) ext.push(closeBrackets());
  return ext;
}

/** The Live Preview extension, or nothing in raw Source mode. */
export function modeExtension(app: App, sourcePath: () => string, source: boolean): Extension {
  return source ? [] : livePreview(app, sourcePath);
}

/** Markdown auto-pairing: wrap a selection with the typed formatting char. */
function markdownAutoPair(app: App): Extension {
  const PAIRS: Record<string, string> = { '*': '*', _: '_', '`': '`', '"': '"', '=': '=', '~': '~' };
  return EditorView.inputHandler.of((view, from, to, text) => {
    if (!app.settings.app.autoPairMarkdown) return false;
    const close = PAIRS[text];
    if (!close || from === to) return false; // only wrap non-empty selections
    const selected = view.state.sliceDoc(from, to);
    view.dispatch({
      changes: { from, to, insert: `${text}${selected}${close}` },
      selection: { anchor: from + text.length, head: from + text.length + selected.length },
      userEvent: 'input.type.wrap',
    });
    return true;
  });
}

export interface EditorSetupOptions {
  sourcePath: () => string;
  source: boolean;
}

/** Full extension stack for an editing-mode CM view. */
export function createEditorExtensions(app: App, opts: EditorSetupOptions): Extension[] {
  return [
    history(),
    drawSelection(),
    indentOnInput(),
    bracketMatching(),
    highlightSelectionMatches(),
    codeFolding(),
    foldGutter(),
    settingsCompartment.of(settingsExtensions(app)),
    keymap.of([
      ...closeBracketsKeymap,
      ...markdownKeymap, // list continuation + smart backspace over markup
      ...defaultKeymap,
      ...historyKeymap,
      ...foldKeymap,
      ...searchKeymap,
      indentWithTab,
    ]),
    markdown({
      base: markdownLanguage, // GFM: tables, task lists, strikethrough, autolinks
      extensions: ofmMarkdownExtensions(),
      addKeymap: false, // we add markdownKeymap ourselves above
    }),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    autocompletion({ override: [ofmCompletionSource(app)], icons: false }),
    markdownAutoPair(app),
    EditorView.domEventHandlers({
      paste: (event, view) => handleEditorPaste(event, view, app, opts.sourcePath()),
    }),
    EditorView.lineWrapping,
    modeCompartment.of(modeExtension(app, opts.sourcePath, opts.source)),
    fableEditorTheme,
  ];
}

/** Backwards-compatible base (Source mode, no LP) used by earlier callers. */
export function createBaseExtensions(app: App): Extension[] {
  return createEditorExtensions(app, { sourcePath: () => '', source: true });
}
