/**
 * Hotkeys settings tab (→ hotkeys.json) — OWNER: W5e settings-theming.
 *
 * Searchable command list with current bindings, key-capture rebinding, conflict
 * badges and restore-defaults. The KeymapManager ENGINE is W5f's; W5f landed it
 * mid-wave and exposes `getKeymapManager(app)` (the live per-app manager) plus
 * `listCommands` / `setHotkeys` / `resetHotkeys` / `findConflicts` and the
 * keyboard-scope helpers — this tab is built against those frozen surfaces.
 * (W5f exposed the engine rather than a prebuilt component, so we host our own
 * UI over it; see the report for the coordination note.) During a rebind we push
 * the modal keyboard scope so the global keymap doesn't eat the captured combo.
 */
import { useEffect, useMemo, useState } from 'react';
import type { App, Hotkey } from '@/core/types';
import { eventToHotkey, formatHotkey, hotkeyComboId } from '@/features/commands/hotkeys';
import {
  getKeymapManager,
  popKeyboardScope,
  pushKeyboardScope,
} from '@/features/commands/keymap';
import { prepareFuzzySearch } from '@/core/fuzzy';
import { SettingItem, TextButton, useSettingsTick } from '../components';

export function HotkeysTab({ app }: { app: App }) {
  useSettingsTick(app);
  const manager = useMemo(() => getKeymapManager(app), [app]);
  const [query, setQuery] = useState('');
  const [capturingId, setCapturingId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const bump = (): void => setVersion((n) => n + 1);

  const commands = useMemo(() => {
    void version; // re-read live effective bindings after each edit
    return [...manager.listCommands()].sort((a, b) => a.name.localeCompare(b.name));
  }, [manager, version]);

  // Conflict set: a command id is flagged when one of its effective bindings is
  // shared by another command.
  const conflicts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of commands) {
      for (const hk of c.hotkeys) {
        const id = hotkeyComboId(hk);
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    const flagged = new Set<string>();
    for (const c of commands) {
      for (const hk of c.hotkeys) {
        if ((counts.get(hotkeyComboId(hk)) ?? 0) > 1) flagged.add(c.id);
      }
    }
    return flagged;
  }, [commands]);

  const setBinding = async (id: string, hotkeys: Hotkey[]): Promise<void> => {
    await manager.setHotkeys(id, hotkeys);
    bump();
  };
  const reset = async (id: string): Promise<void> => {
    await manager.resetHotkeys(id);
    bump();
  };
  const removeBinding = (id: string, hk: Hotkey): void => {
    const remaining = manager.getHotkeys(id).filter((h) => hotkeyComboId(h) !== hotkeyComboId(hk));
    void setBinding(id, remaining);
  };

  // Key capture while rebinding — modal scope suppresses the global keymap, and
  // capture-phase + stopImmediatePropagation keeps the combo out of everything.
  useEffect(() => {
    if (!capturingId) return;
    pushKeyboardScope();
    const onKey = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') {
        setCapturingId(null);
        return;
      }
      const hk = eventToHotkey(e);
      if (!hk) return; // lone modifier — keep waiting
      void setBinding(capturingId, [hk]);
      setCapturingId(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      popKeyboardScope();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capturingId]);

  const matcher = prepareFuzzySearch(query);
  const filtered = query.trim()
    ? commands
        .map((c) => ({ c, m: matcher(c.name) ?? matcher(c.id) }))
        .filter((x) => x.m !== null)
        .sort((a, b) => (b.m?.score ?? 0) - (a.m?.score ?? 0))
        .map((x) => x.c)
    : commands;

  return (
    <div className="fable-hotkeys">
      <div className="fable-notice">
        Select a command and press a key combination to rebind it; Esc cancels. Bindings persist to{' '}
        <code>hotkeys.json</code>. Single-key bindings are ignored while typing in a note.
      </div>

      <input
        type="search"
        className="fable-hotkeys-search"
        placeholder="Filter commands…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="fable-hotkeys-count u-faint">
        {filtered.length} command{filtered.length === 1 ? '' : 's'}
      </div>

      <div className="fable-hotkeys-list">
        {filtered.map((cmd) => {
          const conflict = conflicts.has(cmd.id) && cmd.hotkeys.length > 0;
          return (
            <SettingItem
              key={cmd.id}
              name={cmd.name}
              description={cmd.id}
              control={
                <div className="fable-hotkey-controls">
                  {cmd.hotkeys.length > 0 ? (
                    cmd.hotkeys.map((hk, i) => (
                      <span
                        key={i}
                        className={`fable-hotkey-chip${conflict ? ' is-conflict' : ''}`}
                        title={conflict ? 'This binding conflicts with another command' : undefined}
                      >
                        {formatHotkey(hk)}
                        {conflict ? <span className="fable-hotkey-conflict">⚠</span> : null}
                        <button
                          type="button"
                          className="fable-chip-remove"
                          aria-label="Remove binding"
                          onClick={() => removeBinding(cmd.id, hk)}
                        >
                          ×
                        </button>
                      </span>
                    ))
                  ) : (
                    <span className="fable-hotkey-chip is-blank">Blank</span>
                  )}
                  {capturingId === cmd.id ? (
                    <TextButton label="Press keys… (Esc)" onClick={() => setCapturingId(null)} />
                  ) : (
                    <button
                      type="button"
                      className="fable-icon-btn"
                      aria-label="Rebind"
                      title="Rebind"
                      onClick={() => setCapturingId(cmd.id)}
                    >
                      ✎
                    </button>
                  )}
                  {cmd.isCustomized ? (
                    <button
                      type="button"
                      className="fable-icon-btn"
                      aria-label="Restore default"
                      title="Restore default"
                      onClick={() => void reset(cmd.id)}
                    >
                      ↺
                    </button>
                  ) : null}
                </div>
              }
            />
          );
        })}
      </div>
    </div>
  );
}
