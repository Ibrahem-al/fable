/**
 * Command palette (Ctrl/Cmd+P) — OWNER: W5f commands.
 * Modal listing every registered command: fuzzy match with highlighted chars,
 * recents (and pinned) on an empty query, current-hotkey chips, availability
 * filtering, full keyboard nav. Opens through app.workspace.openModal.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { App, Command } from '@/core/types';
import { Icon } from '@/ui/icon';
import { getKeymapManager } from './keymap';
import { getRecentCommands, recordRecentCommand } from './recents';
import { rankCommands, type PaletteItem } from './palette-model';
import { HighlightedText, HotkeyChips, SuggestModal } from './suggest';

type PaletteRow = { type: 'header'; label: string } | { type: 'cmd'; item: PaletteItem };

const PINNED_CONFIG = 'command-palette';

function readPinned(cfg: unknown): string[] {
  const arr = (cfg as { pinned?: unknown } | null)?.pinned;
  return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
}

function buildRows(
  commands: Command[],
  query: string,
  recents: string[],
  pinned: string[],
): PaletteRow[] {
  const items = rankCommands(commands, query, { recents, pinned });
  if (query.trim()) return items.map((item) => ({ type: 'cmd', item }));

  const recentIds = new Set(recents);
  const pinnedRows = items.filter((i) => i.pinned);
  const recentRows = items.filter((i) => !i.pinned && recentIds.has(i.command.id));
  const restRows = items.filter((i) => !i.pinned && !recentIds.has(i.command.id));
  const rows: PaletteRow[] = [];
  if (pinnedRows.length) {
    rows.push({ type: 'header', label: 'Pinned' });
    for (const item of pinnedRows) rows.push({ type: 'cmd', item });
  }
  if (recentRows.length) {
    rows.push({ type: 'header', label: 'Recent commands' });
    for (const item of recentRows) rows.push({ type: 'cmd', item });
  }
  if ((pinnedRows.length || recentRows.length) && restRows.length) {
    rows.push({ type: 'header', label: 'All commands' });
  }
  for (const item of restRows) rows.push({ type: 'cmd', item });
  return rows;
}

function CommandPalette({ app, close }: { app: App; close: () => void }): ReactNode {
  const keymap = useMemo(() => getKeymapManager(app), [app]);
  const commands = useMemo(() => app.commands.all(), [app]);
  const [pinned, setPinned] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    void app.config
      .load<{ pinned?: unknown }>(PINNED_CONFIG)
      .then((cfg) => {
        if (alive) setPinned(readPinned(cfg));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [app]);

  const compute = useCallback(
    (query: string) => buildRows(commands, query, getRecentCommands(), pinned),
    [commands, pinned],
  );

  const togglePin = (id: string): void => {
    const next = pinned.includes(id) ? pinned.filter((p) => p !== id) : [...pinned, id];
    setPinned(next);
    void app.config.mergeSave(PINNED_CONFIG, { pinned: next }).catch(() => {});
  };

  const onChoose = (row: PaletteRow | undefined): void => {
    if (!row || row.type !== 'cmd') return;
    const id = row.item.command.id;
    recordRecentCommand(id);
    close();
    void app.commands.execute(id);
  };

  const renderRow = (row: PaletteRow, query: string): ReactNode => {
    if (row.type === 'header') return <div className="fable-suggest-section">{row.label}</div>;
    const { command, match, pinned: isPinned } = row.item;
    const hotkey = keymap.getHotkeys(command.id)[0];
    return (
      <>
        <Icon name={command.icon ?? 'command'} className="fable-suggest-icon" />
        <span className="fable-suggest-title">
          <HighlightedText text={command.name} ranges={match?.ranges} />
        </span>
        <button
          type="button"
          className={'fable-suggest-pin' + (isPinned ? ' is-pinned' : '')}
          title={isPinned ? 'Unpin command' : 'Pin command'}
          aria-label={isPinned ? 'Unpin command' : 'Pin command'}
          onClick={(e) => {
            e.stopPropagation();
            togglePin(command.id);
          }}
        >
          <Icon name="pin" size={13} />
        </button>
        {hotkey ? <HotkeyChips hotkey={hotkey} /> : null}
      </>
    );
  };

  return (
    <SuggestModal<PaletteRow>
      placeholder="Type a command…"
      inputLabel="Command palette"
      close={close}
      compute={compute}
      isSelectable={(row) => row.type === 'cmd'}
      renderRow={renderRow}
      rowKey={(row, i) => (row.type === 'cmd' ? `c:${row.item.command.id}` : `h:${row.label}:${i}`)}
      onChoose={(row) => onChoose(row)}
      emptyText="No matching commands"
    />
  );
}

/** Open the command palette over the workspace. */
export function openCommandPalette(app: App): void {
  app.workspace.openModal((close) => <CommandPalette app={app} close={close} />);
}
