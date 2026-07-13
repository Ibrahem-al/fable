/**
 * "Insert template" chooser — OWNER: W5g extras.
 *
 * A switcher-style modal (fuzzy filter over the template folder) mounted through
 * app.workspace.openModal. Selecting a template reads it, substitutes
 * {{title}}/{{date}}/{{time}} (+ {{date:FMT}}) via the Templates engine, and
 * inserts the result at the cursor through the frozen EditorContext.
 */
import { useMemo, useRef, useState } from 'react';
import type { App, TFile } from '@/core/types';
import { prepareFuzzySearch } from '@/core/fuzzy';
import { Icon } from '@/ui/icon';
import {
  applyTemplateVariables,
  listTemplateFiles,
  loadTemplatesSettings,
  titleForPath,
  type TemplatesSettings,
} from './templates';

/** Command entry: resolve settings + templates, then mount the chooser. */
export async function openTemplateChooser(app: App): Promise<void> {
  const editor = app.getActiveEditor();
  const settings = await loadTemplatesSettings(app);
  const files = listTemplateFiles(app, settings.folder);

  app.workspace.openModal((close) => {
    if (!editor) {
      return (
        <div className="fable-suggest-modal">
          <div className="fable-suggest-empty">
            Open a note in editing mode to insert a template.
          </div>
        </div>
      );
    }
    return (
      <TemplateChooser app={app} files={files} settings={settings} folder={settings.folder} onClose={close} />
    );
  });
}

/** Read `file`, substitute variables against the active note, insert at cursor. */
export async function insertTemplate(app: App, file: TFile, settings: TemplatesSettings): Promise<void> {
  const editor = app.getActiveEditor();
  if (!editor) {
    console.warn('[fable] templates: no active editor to insert into');
    return;
  }
  const raw = await app.vault.cachedRead(file).catch(() => '');
  const out = applyTemplateVariables(raw, {
    title: titleForPath(editor.filePath),
    date: new Date(),
    dateFormat: settings.dateFormat,
    timeFormat: settings.timeFormat,
  });
  editor.insertAtCursor(out);
}

interface ChooserProps {
  app: App;
  files: TFile[];
  settings: TemplatesSettings;
  folder: string;
  onClose: () => void;
}

function TemplateChooser({ app, files, settings, folder, onClose }: ChooserProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const results = useMemo(() => {
    const matcher = prepareFuzzySearch(query);
    const scored = files
      .map((file) => ({ file, match: matcher(file.basename) }))
      .filter((r): r is { file: TFile; match: NonNullable<ReturnType<typeof matcher>> } => r.match !== null)
      .sort((a, b) => b.match.score - a.match.score);
    return scored;
  }, [files, query]);

  const clampedSelected = Math.min(selected, Math.max(0, results.length - 1));

  const choose = (file: TFile | undefined): void => {
    if (!file) return;
    void insertTemplate(app, file, settings).finally(onClose);
  };

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelected((s) => Math.min(s + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelected((s) => Math.max(s - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[clampedSelected]?.file);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div className="fable-suggest-modal">
      <input
        ref={inputRef}
        autoFocus
        className="fable-suggest-input"
        placeholder="Insert template…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setSelected(0);
        }}
        onKeyDown={onKeyDown}
      />
      {results.length === 0 ? (
        <div className="fable-suggest-empty">
          {files.length === 0
            ? `No templates found${folder ? ` in "${folder}"` : ''}. Set the template folder in Settings.`
            : 'No matching templates.'}
        </div>
      ) : (
        <div className="fable-suggest-list" role="listbox">
          {results.map((r, i) => (
            <button
              key={r.file.path}
              type="button"
              role="option"
              aria-selected={i === clampedSelected}
              className={`fable-suggest-item${i === clampedSelected ? ' is-selected' : ''}`}
              onMouseEnter={() => setSelected(i)}
              onClick={() => choose(r.file)}
            >
              <Icon name="file-text" size={15} className="fable-suggest-icon" />
              <span className="fable-suggest-title">
                {highlight(r.file.basename, r.match.ranges)}
              </span>
              {r.file.parent ? <span className="fable-suggest-note">{r.file.parent}</span> : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Render fuzzy-matched ranges as <mark>-highlighted spans. */
function highlight(text: string, ranges: Array<[number, number]>): React.ReactNode {
  if (ranges.length === 0) return text;
  const out: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach(([start, end], i) => {
    if (start > cursor) out.push(text.slice(cursor, start));
    out.push(<mark key={i}>{text.slice(start, end)}</mark>);
    cursor = end;
  });
  if (cursor < text.length) out.push(text.slice(cursor));
  return out;
}
