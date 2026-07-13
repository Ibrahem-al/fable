/**
 * Markdown view — OWNER: W3b editor. Hosts the THREE presentations for a
 * markdown leaf and switches between them per-tab:
 *   state.mode === 'preview'                 -> Reading view (ReadingSurface)
 *   state.mode === 'source', source === false -> Live Preview  (CM6 + livePreview)
 *   state.mode === 'source', source === true  -> raw Source     (CM6, no LP)
 *
 * Ctrl/Cmd+E ('markdown:toggle-preview') flips view; 'markdown:toggle-source'
 * flips the LP/Source sub-mode. Both go through the leaf's ActiveEditorHandle so
 * they update leaf state and persist for the tab's lifetime. External vault
 * edits are dispatched into the buffer when the editor isn't focused.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { App, EphemeralState, ViewDefinition, ViewProps, TFile } from '@/core/types';
import { pathBasename } from '@/core/paths';
import { renameFile, onTitleRenameRequest } from '@/workspace/rename';
import { useApp } from '@/ui/app-context';
import { createEditorExtensions, modeCompartment, settingsCompartment, modeExtension, settingsExtensions } from './cm/setup';
import { applyLineEnding, detectLineEnding } from './cm/line-endings';
import { ReadingSurface } from './reading/reading-view';
import {
  makeEditorContext,
  setActiveEditorHandle,
  clearActiveEditorHandle,
  type ActiveEditorHandle,
} from './editor-state';

/**
 * In-flight editor content handed across a rename-driven remount (QF-4). When a
 * note open in the editor is renamed, the workspace repoints the leaf to the new
 * path, which remounts the editor (keyed on the path). Without this, the fresh
 * mount would read the pre-rename bytes from disk and drop edits typed within the
 * last debounce window. The old view stashes its live buffer here (and flushes it
 * to the new path); the remounted view consumes it. Keyed by lower-cased path.
 */
const renameContentStash = new Map<string, string>();

/**
 * Editable inline note title (P2-2). Click (or the "Rename file" command) turns
 * the display title into an isolated input; Enter/blur commit through the shared
 * safe-rename path (renameFile → vault.rename, with link update + pane retarget),
 * Escape cancels. Shown in both Editing and Reading views.
 */
function InlineTitle({ app, filePath }: { app: App; filePath: string }) {
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    // Respond to the palette command only when THIS view shows the active file.
    return onTitleRenameRequest(() => {
      if (app.workspace.getActiveFile() !== filePath) return false;
      setEditing(true);
      return true;
    });
  }, [app, filePath]);

  if (editing) return <InlineTitleInput app={app} filePath={filePath} onDone={() => setEditing(false)} />;
  return (
    <div className="inline-title" title="Rename" onClick={() => setEditing(true)}>
      {pathBasename(filePath)}
    </div>
  );
}

function InlineTitleInput({
  app,
  filePath,
  onDone,
}: {
  app: App;
  filePath: string;
  onDone: () => void;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  const doneRef = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.focus();
      el.select();
    }
  }, []);
  const finish = (write: boolean): void => {
    if (doneRef.current) return;
    doneRef.current = true;
    const value = ref.current?.value ?? '';
    onDone();
    if (write) {
      const file = app.vault.getFileByPath(filePath);
      if (file) void renameFile(app, file, value);
    }
  };
  return (
    <input
      ref={ref}
      className="inline-title inline-title-input"
      defaultValue={pathBasename(filePath)}
      spellCheck={false}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finish(false);
        }
      }}
      onBlur={() => finish(true)}
    />
  );
}

/**
 * Apply an EphemeralState to a CodeMirror view: scroll to (and place the cursor
 * at) a target line, or select + scroll a match range. `line` is a 0-based
 * source line (metadata Loc); CM6 doc lines are 1-based.
 */
function applyEState(view: EditorView, eState: EphemeralState): void {
  const doc = view.state.doc;
  if (typeof eState.line === 'number') {
    const lineNo = Math.max(1, Math.min(eState.line + 1, doc.lines));
    const pos = doc.line(lineNo).from;
    view.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 40 }),
    });
    view.focus();
  } else if (eState.match) {
    const from = Math.max(0, Math.min(eState.match.start.offset, doc.length));
    const to = Math.max(from, Math.min(eState.match.end.offset, doc.length));
    view.dispatch({
      selection: { anchor: from, head: to },
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
    });
    view.focus();
  }
}

function MarkdownViewComponent({ leafId, state, setState, active }: ViewProps) {
  const app = useApp();
  const filePath = typeof state['file'] === 'string' ? (state['file'] as string) : null;
  const isReading = state['mode'] === 'preview';
  const sourceMode = state['source'] === true;

  const viewRef = useRef<EditorView | null>(null);
  const modeRef = useRef({ isReading, sourceMode });
  modeRef.current = { isReading, sourceMode };
  const setStateRef = useRef(setState);
  setStateRef.current = setState;

  // Ephemeral state (scroll/highlight target) written by the workspace on
  // openFile/openLinkText; consumed once by the active surface, then cleared.
  const eState = state['eState'] as EphemeralState | undefined;
  const consumeEState = useCallback(() => setStateRef.current({ eState: undefined }), []);

  // Stable per-(leaf,file) handle so commands can target this editor.
  const handle = useMemo<ActiveEditorHandle>(() => {
    return {
      leafId,
      filePath,
      getCM: () => (modeRef.current.isReading ? null : viewRef.current),
      context: makeEditorContext(() => viewRef.current, filePath),
      toggleReading: () =>
        setStateRef.current({ mode: modeRef.current.isReading ? 'source' : 'preview' }),
      setSourceMode: (src: boolean) => setStateRef.current({ mode: 'source', source: src }),
      isReading: () => modeRef.current.isReading,
      isSourceMode: () => modeRef.current.sourceMode,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leafId, filePath]);

  // Register as the active editor while this leaf is focused.
  useEffect(() => {
    if (active) setActiveEditorHandle(handle);
    return () => clearActiveEditorHandle(handle);
  }, [active, handle]);

  if (!filePath) {
    return <div className="fable-view-placeholder u-muted">No file in this markdown leaf.</div>;
  }
  if (isReading) {
    return (
      <ReadingMode
        key={filePath}
        filePath={filePath}
        eState={eState}
        onEStateConsumed={consumeEState}
        onFocus={() => setActiveEditorHandle(handle)}
      />
    );
  }
  return (
    <EditingMode
      key={filePath}
      filePath={filePath}
      sourceMode={sourceMode}
      viewRef={viewRef}
      eState={eState}
      onEStateConsumed={consumeEState}
      onFocus={() => setActiveEditorHandle(handle)}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Editing (Live Preview / Source)                                            */
/* -------------------------------------------------------------------------- */

function EditingMode({
  filePath,
  sourceMode,
  viewRef,
  eState,
  onEStateConsumed,
  onFocus,
}: {
  filePath: string;
  sourceMode: boolean;
  viewRef: React.MutableRefObject<EditorView | null>;
  eState?: EphemeralState;
  onEStateConsumed: () => void;
  onFocus: () => void;
}) {
  const app = useApp();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const lastSavedRef = useRef<string>('');
  const eolRef = useRef<'\n' | '\r\n'>('\n');
  const appliedEStateRef = useRef<EphemeralState | undefined>(undefined);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let saveTimer: number | undefined;
    const view = new EditorView({ parent: host });
    viewRef.current = view;

    // CM6's Text is LF-only; restore the file's original ending on write (QC-9).
    const currentText = (): string => applyLineEnding(view.state.doc.toString(), eolRef.current);

    const save = (): void => {
      const f = app.vault.getFileByPath(filePath);
      if (!f) return;
      const content = currentText();
      lastSavedRef.current = content;
      void app.vault.modify(f, content);
    };

    void (async () => {
      // A rename remounts this editor; consume any buffer stashed by the old view
      // so in-flight edits survive rather than being re-read (stale) from disk.
      const stashKey = filePath.toLowerCase();
      const stashed = renameContentStash.get(stashKey);
      let text = '';
      if (stashed !== undefined) {
        renameContentStash.delete(stashKey);
        text = stashed;
      } else {
        const file = app.vault.getFileByPath(filePath);
        if (file) {
          try {
            text = await app.vault.cachedRead(file);
          } catch (err) {
            console.error('[fable] failed to read', filePath, err);
          }
        }
      }
      if (disposed) return;
      lastSavedRef.current = text;
      eolRef.current = detectLineEnding(text); // remember CRLF/LF to restore on save (QC-9)
      view.setState(
        EditorState.create({
          doc: text,
          extensions: [
            ...createEditorExtensions(app, { sourcePath: () => filePath, source: sourceMode }),
            EditorView.updateListener.of((update) => {
              if (update.docChanged) {
                window.clearTimeout(saveTimer);
                saveTimer = window.setTimeout(save, 400);
              }
              if (update.focusChanged && update.view.hasFocus) onFocus();
            }),
          ],
        }),
      );
      setReady(true);
    })();

    // External-edit intake: refresh the buffer when the change wasn't ours.
    const off = app.vault.on('modify', (f) => {
      if (f.path !== filePath || view.hasFocus) return;
      void app.vault.cachedRead(f).then((content) => {
        if (disposed || content === view.state.doc.toString() || content === lastSavedRef.current) return;
        lastSavedRef.current = content;
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: content } });
      });
    });

    // Rename follow-through (QF-4): when THIS file is renamed, flush the live
    // buffer to the new path and stash it for the remounted editor, so unsaved
    // in-flight edits land in the new file instead of the vanished old path.
    const offRename = app.vault.on('rename', (f, oldPath) => {
      if (oldPath !== filePath || f.kind !== 'file') return;
      const content = currentText();
      if (content === lastSavedRef.current) return; // nothing unsaved; rename moved the bytes
      window.clearTimeout(saveTimer);
      saveTimer = undefined;
      renameContentStash.set(f.path.toLowerCase(), content);
      lastSavedRef.current = content;
      void app.vault.modify(f, content);
    });

    return () => {
      disposed = true;
      off();
      offRename();
      if (saveTimer !== undefined) {
        window.clearTimeout(saveTimer);
        save();
      }
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app, filePath]);

  // Reconfigure LP <-> Source without rebuilding the view.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: modeCompartment.reconfigure(modeExtension(app, () => filePath, sourceMode)),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceMode, filePath]);

  // Reactive settings (line numbers, readable width, tab size...).
  useEffect(() => {
    const apply = (): void => {
      const view = viewRef.current;
      if (view) view.dispatch({ effects: settingsCompartment.reconfigure(settingsExtensions(app)) });
    };
    const off = app.settings.on('change', (slice) => {
      if (slice === 'app') apply();
    });
    return off;
  }, [app]);

  // Ephemeral-state consumption (W3c → W3b contract): once the document is
  // loaded, scroll/select to the link target, then clear it so it neither
  // re-fires nor persists to workspace.json. Runs on a fresh open (ready flips
  // true post-load) and on same-file subpath jumps (eState identity changes).
  useEffect(() => {
    const view = viewRef.current;
    if (!ready || !view || !eState) return;
    if (appliedEStateRef.current === eState) return;
    appliedEStateRef.current = eState;
    applyEState(view, eState);
    onEStateConsumed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, eState]);

  const readable = app.settings.app.readableLineLength ? ' is-readable-line-width' : '';
  const showTitle = app.settings.appearance.showInlineTitle;
  return (
    <div className={`markdown-source-view mod-cm6${sourceMode ? ' is-source' : ' is-live-preview'}${readable}`}>
      {showTitle && <InlineTitle app={app} filePath={filePath} />}
      <div ref={hostRef} className="markdown-editor-host" />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

function ReadingMode({
  filePath,
  eState,
  onEStateConsumed,
  onFocus,
}: {
  filePath: string;
  eState?: EphemeralState;
  onEStateConsumed: () => void;
  onFocus: () => void;
}) {
  const app = useApp();
  const [markdown, setMarkdown] = useState<string>('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const appliedEStateRef = useRef<EphemeralState | undefined>(undefined);
  const eStateRef = useRef(eState);
  eStateRef.current = eState;

  useEffect(() => {
    let disposed = false;
    const load = (): void => {
      const file = app.vault.getFileByPath(filePath);
      if (!file) return;
      void app.vault.cachedRead(file).then((text) => {
        if (!disposed) setMarkdown(text);
      });
    };
    load();
    const off = app.vault.on('modify', (f) => {
      if (f.path === filePath) load();
    });
    return () => {
      disposed = true;
      off();
    };
  }, [app, filePath]);

  // eState consumption (W3c → W3b contract). Reading view now scrolls precisely
  // to a heading target (eState.line, mapped to the Nth rendered heading), then
  // clears it. Match-based (search snippet) targets have no text→DOM map yet, so
  // they consume-then-clear without a precise scroll (documented, W6 report).
  const applyReadingEState = useCallback(() => {
    const el = containerRef.current;
    const es = eStateRef.current;
    if (!el || !es || appliedEStateRef.current === es) return;
    appliedEStateRef.current = es;
    scrollReadingToLine(app, el, filePath, es);
    onEStateConsumed();
  }, [app, filePath, onEStateConsumed]);

  // Runs after each render (fresh open / markdown change).
  const handleAfterRender = useCallback(
    (el: HTMLDivElement) => {
      containerRef.current = el;
      applyReadingEState();
    },
    [applyReadingEState],
  );

  // Runs when eState arrives on an already-rendered note (e.g. an outline click
  // on the open note, which doesn't change `markdown`).
  useEffect(() => {
    applyReadingEState();
  }, [eState, applyReadingEState]);

  const file = app.vault.getFileByPath(filePath);
  const cssclasses = readCssClasses(app, file);
  const readable = app.settings.app.readableLineLength ? ' is-readable-line-width' : '';
  const showTitle = app.settings.appearance.showInlineTitle;
  const frontmatter =
    app.settings.app.propertiesInDocument !== 'hidden' && file
      ? app.metadataCache.getFileCache(file)?.frontmatter
      : undefined;
  return (
    <div
      className={`markdown-reading-view${readable}${cssclasses}`}
      tabIndex={-1}
      onMouseDown={onFocus}
    >
      {showTitle && <InlineTitle app={app} filePath={filePath} />}
      {frontmatter && Object.keys(frontmatter).length > 0 && <PropertiesPanel frontmatter={frontmatter} />}
      <ReadingSurface markdown={markdown} sourcePath={filePath} onAfterRender={handleAfterRender} />
    </div>
  );
}

/**
 * Precise Reading-view scroll for a heading target. `eState.line` is a 0-based
 * source line; the Nth cache heading at/above it maps to the Nth rendered
 * heading (both are document-order, and OFM/markdown-it agree on what counts as
 * a heading), so we scroll to that element. Degrades to a no-op on any mismatch.
 */
function scrollReadingToLine(
  app: ReturnType<typeof useApp>,
  container: HTMLElement,
  filePath: string,
  eState: EphemeralState,
): void {
  if (typeof eState.line !== 'number') return; // match-based target: no text→DOM map
  const file = app.vault.getFileByPath(filePath);
  const headings = (file && app.metadataCache.getFileCache(file)?.headings) || [];
  if (headings.length === 0) return;
  // Index of the last heading starting at or before the target line.
  let idx = -1;
  for (let i = 0; i < headings.length; i++) {
    if (headings[i]!.position.start.line <= eState.line) idx = i;
    else break;
  }
  if (idx === -1) return;
  const rendered = container.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6');
  const target = rendered[idx];
  target?.scrollIntoView({ block: 'start' });
}

/** Reading-view Properties panel (agrees with the LP FrontmatterWidget). */
function PropertiesPanel({ frontmatter }: { frontmatter: Record<string, unknown> }) {
  return (
    <div className="metadata-container">
      {Object.entries(frontmatter).map(([key, value]) => (
        <div className="metadata-property" key={key}>
          <span className="metadata-property-key">{key}</span>
          <span className="metadata-property-value">
            {Array.isArray(value) ? value.join(', ') : String(value)}
          </span>
        </div>
      ))}
    </div>
  );
}

function readCssClasses(app: ReturnType<typeof useApp>, file: TFile | null): string {
  if (!file) return '';
  const fm = app.metadataCache.getFileCache(file)?.frontmatter;
  const raw = fm?.['cssclasses'] ?? fm?.['cssclass'];
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.length ? ' ' + list.map((c) => String(c)).join(' ') : '';
}

export const markdownViewDefinition: ViewDefinition = {
  type: 'markdown',
  icon: 'file-text',
  displayName: 'Markdown',
  getTitle: (state) =>
    typeof state['file'] === 'string' ? pathBasename(state['file'] as string) : 'Untitled',
  component: MarkdownViewComponent,
};
