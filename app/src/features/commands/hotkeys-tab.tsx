/**
 * Hotkeys settings tab CONTENT — OWNER: W5f commands.
 * W5e hosts this inside the Settings modal's "Hotkeys" tab:
 *   import { HotkeysTab } from '@/features/commands/hotkeys-tab';
 *   <HotkeysTab app={app} />
 *
 * Lets the user filter commands, add/remove hotkeys (live capture), reset to
 * defaults, and flags conflicts. All persistence goes through the KeymapManager
 * (hotkeys.json). During capture we push a keyboard scope + swallow the event in
 * the capture phase so the global keymap can't fire (e.g. pressing Ctrl+P while
 * rebinding must not open the palette).
 */
import { useEffect, useMemo, useReducer, useState } from 'react';
import type { ReactNode } from 'react';
import type { App, Hotkey } from '@/core/types';
import { prepareFuzzySearch } from '@/core/fuzzy';
import { eventToHotkey, hotkeysEqual, hotkeyToTokens, type CommandHotkeyInfo } from './hotkeys';
import { getKeymapManager, popKeyboardScope, pushKeyboardScope } from './keymap';

interface Pending {
  commandId: string;
  hotkey: Hotkey;
  conflicts: string[];
}

function KeyChips({ hotkey }: { hotkey: Hotkey }): ReactNode {
  return (
    <span className="fable-hk-chip">
      {hotkeyToTokens(hotkey).map((tok, i) => (
        <kbd key={i} className="fable-kbd">
          {tok}
        </kbd>
      ))}
    </span>
  );
}

export function HotkeysTab({ app }: { app: App }): ReactNode {
  const keymap = useMemo(() => getKeymapManager(app), [app]);
  const [query, setQuery] = useState('');
  const [capturing, setCapturing] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [, bump] = useReducer((n: number) => n + 1, 0);

  const commands = keymap.listCommands();
  const rows: CommandHotkeyInfo[] = useMemo(() => {
    const q = query.trim();
    if (!q) return commands;
    const matcher = prepareFuzzySearch(q);
    return commands
      .map((c) => ({ c, m: matcher(c.name) }))
      .filter((x) => x.m)
      .sort((a, b) => (b.m?.score ?? 0) - (a.m?.score ?? 0))
      .map((x) => x.c);
    // commands is rebuilt each render; query is the real dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, capturing, pending]);

  const nameOf = (id: string): string => app.commands.get(id)?.name ?? id;

  // Live capture: swallow keydowns in the capture phase (pre-empt global keymap).
  useEffect(() => {
    if (!capturing) return;
    pushKeyboardScope();
    const onKey = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setCapturing(null);
        return;
      }
      const hotkey = eventToHotkey(e);
      if (!hotkey) return; // modifier-only: keep waiting
      const conflicts = keymap.findConflicts(hotkey, capturing);
      if (conflicts.length === 0) {
        void keymap.setHotkeys(capturing, [...keymap.getHotkeys(capturing), hotkey]).then(bump);
        setCapturing(null);
      } else {
        setPending({ commandId: capturing, hotkey, conflicts });
        setCapturing(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      popKeyboardScope();
    };
  }, [capturing, keymap]);

  const applyPending = (): void => {
    if (!pending) return;
    void keymap.setHotkeys(pending.commandId, [...keymap.getHotkeys(pending.commandId), pending.hotkey]).then(bump);
    setPending(null);
  };

  const removeHotkey = (id: string, hotkey: Hotkey): void => {
    const next = keymap.getHotkeys(id).filter((h) => !hotkeysEqual(h, hotkey));
    void keymap.setHotkeys(id, next).then(bump);
  };

  const resetHotkeys = (id: string): void => {
    void keymap.resetHotkeys(id).then(bump);
  };

  return (
    <div className="fable-hotkeys-tab">
      <input
        className="fable-hotkeys-search"
        type="text"
        spellCheck={false}
        placeholder="Filter commands…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="fable-hotkeys-list">
        {rows.map((row) => (
          <div className="fable-hotkeys-row" key={row.id}>
            <div className="fable-hotkeys-name">
              {row.name}
              {row.isCustomized ? <span className="fable-hotkeys-custom" title="Customized">•</span> : null}
            </div>
            <div className="fable-hotkeys-keys">
              {row.hotkeys.length === 0 ? <span className="fable-hotkeys-blank">Blank</span> : null}
              {row.hotkeys.map((hk, i) => (
                <span className="fable-hotkeys-assigned" key={i}>
                  <KeyChips hotkey={hk} />
                  <button
                    type="button"
                    className="fable-hotkeys-x"
                    title="Remove"
                    aria-label={`Remove hotkey for ${row.name}`}
                    onClick={() => removeHotkey(row.id, hk)}
                  >
                    ×
                  </button>
                </span>
              ))}

              {capturing === row.id ? (
                <span className="fable-hotkeys-capture">Press a hotkey… (Esc to cancel)</span>
              ) : (
                <button
                  type="button"
                  className="fable-hotkeys-add"
                  title="Add hotkey"
                  aria-label={`Add hotkey for ${row.name}`}
                  onClick={() => {
                    setPending(null);
                    setCapturing(row.id);
                  }}
                >
                  +
                </button>
              )}
              {row.isCustomized ? (
                <button
                  type="button"
                  className="fable-hotkeys-reset"
                  title="Restore default"
                  onClick={() => resetHotkeys(row.id)}
                >
                  Reset
                </button>
              ) : null}
            </div>

            {pending && pending.commandId === row.id ? (
              <div className="fable-hotkeys-conflict">
                <KeyChips hotkey={pending.hotkey} /> is already assigned to{' '}
                <strong>{pending.conflicts.map(nameOf).join(', ')}</strong>.
                <button type="button" className="fable-hotkeys-confirm" onClick={applyPending}>
                  Assign anyway
                </button>
                <button type="button" className="fable-hotkeys-cancel" onClick={() => setPending(null)}>
                  Cancel
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

export default HotkeysTab;
