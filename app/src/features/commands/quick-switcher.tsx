/**
 * Quick switcher (Ctrl/Cmd+O) — OWNER: W5f commands.
 * Fuzzy over note names + aliases (labeled) + unresolved link names (labeled
 * "Not created"); recents on empty. Enter opens (create-on-Enter for a typed
 * name / unresolved selection); Shift+Enter force-creates; Ctrl/Cmd+Enter opens
 * in a new tab; Ctrl/Cmd+Alt+Enter opens in a split. Excluded files sink.
 */
import { useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';
import type { App, OpenFileOptions, VaultPath } from '@/core/types';
import { Icon } from '@/ui/icon';
import {
  buildSwitcherItems,
  computeSwitcherRows,
  type SwitcherItem,
} from './switcher-model';
import { HighlightedText, SuggestModal, type ChooseContext } from './suggest';

function optionsFor(ctx: ChooseContext): OpenFileOptions {
  const opts: OpenFileOptions = { active: true };
  if (ctx.newTab) opts.newTab = true;
  if (ctx.split) opts.split = 'right';
  return opts;
}

/** Force-create a brand-new note named `name` (unique on collision), then open. */
async function forceCreateNote(app: App, name: string, opts: OpenFileOptions): Promise<void> {
  const base = name.trim();
  if (!base) return;
  let path: VaultPath = `${base}.md`;
  let n = 0;
  while (app.vault.getAbstractFileByPath(path)) {
    n += 1;
    path = `${base} ${n}.md`;
  }
  const file = await app.vault.create(path, '');
  app.workspace.openFile(file.path, opts);
}

const ICON_FOR: Record<SwitcherItem['kind'], string> = {
  file: 'file-text',
  alias: 'arrow-right',
  unresolved: 'file-plus',
  create: 'file-plus',
};

function QuickSwitcher({ app, close }: { app: App; close: () => void }): ReactNode {
  const base = useMemo(() => buildSwitcherItems(app), [app]);
  const compute = useCallback((query: string) => computeSwitcherRows(app, base, query), [app, base]);

  const onChoose = (item: SwitcherItem | undefined, ctx: ChooseContext): void => {
    const source = app.workspace.getActiveFile() ?? '';
    const opts = optionsFor(ctx);

    // Shift+Enter: always create a NEW note with the exact typed name.
    if (ctx.forceCreate) {
      const name = ctx.query.trim();
      if (name) {
        close();
        void forceCreateNote(app, name, opts);
      }
      return;
    }

    // Enter with no selection: create-on-Enter for the typed name.
    if (!item) {
      const name = ctx.query.trim();
      if (!name) return;
      close();
      void app.workspace.openLinkText(name, source, opts);
      return;
    }

    close();
    if (item.kind === 'file' || item.kind === 'alias') {
      app.workspace.openFile(item.target, opts);
    } else {
      // unresolved / create: openLinkText creates the note then opens it.
      void app.workspace.openLinkText(item.target, source, opts);
    }
  };

  const renderRow = (item: SwitcherItem, _query: string): ReactNode => (
    <>
      <Icon name={ICON_FOR[item.kind]} className="fable-suggest-icon" />
      <span className="fable-suggest-title">
        {item.kind === 'create' ? (
          <>
            <span className="fable-suggest-dim">Create </span>
            {item.display}
          </>
        ) : (
          <HighlightedText text={item.display} ranges={item.match?.ranges} />
        )}
      </span>
      {item.kind === 'alias' ? <span className="fable-suggest-badge">alias</span> : null}
      {item.kind === 'unresolved' ? <span className="fable-suggest-badge">not created</span> : null}
      {item.sub ? <span className="fable-suggest-sub">{item.sub}</span> : null}
    </>
  );

  return (
    <SuggestModal<SwitcherItem>
      placeholder="Find or create a note by name or alias…"
      inputLabel="Quick switcher"
      close={close}
      compute={compute}
      renderRow={renderRow}
      rowKey={(item, i) => `${item.kind}:${item.target}:${i}`}
      onChoose={onChoose}
      chooseOnEmpty
      emptyText="No notes yet"
    />
  );
}

/** Open the quick switcher over the workspace. */
export function openQuickSwitcher(app: App): void {
  app.workspace.openModal((close) => <QuickSwitcher app={app} close={close} />);
}
