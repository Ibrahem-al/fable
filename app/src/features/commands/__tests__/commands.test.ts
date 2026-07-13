/**
 * W5f command-layer tests (node env, no DOM): the fuzzy scorer as used by the
 * palette/switcher, keymap resolution + conflicts + persistence, availability
 * filtering, and quick-switcher ranking (aliases, unresolved, exclusion, dedupe).
 */
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { App, Command, Hotkey } from '@/core/types';
import { prepareFuzzySearch } from '@/core/fuzzy';
import { CommandRegistryImpl } from '@/core/registry';
import { MemoryVaultAdapter } from '@/core/vault/memory-adapter';
import { VaultImpl } from '@/core/vault/vault';
import { MetadataCacheImpl } from '@/core/metadata/cache';

import {
  canonicalKey,
  eventToHotkey,
  hotkeyMatchesEvent,
  hotkeysEqual,
  hotkeyToTokens,
  parseHotkeysJson,
  type HotkeyMap,
  type KeyEventLike,
} from '../hotkeys';
import { createKeymapManager, resolveCommandForEvent } from '../keymap';
import { isCommandAvailable, rankCommands } from '../palette-model';
import {
  buildSwitcherItems,
  computeSwitcherRows,
  rankSwitcherItems,
  recentSwitcherItems,
} from '../switcher-model';
import { clearRecentCommands, getRecentCommands, recordRecentCommand } from '../recents';

/* ---------------------------------------------------------------------------
 * Fakes
 * ------------------------------------------------------------------------- */

function ev(partial: Partial<KeyEventLike> & { key: string }): KeyEventLike {
  return { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...partial };
}

function fakeConfig(initial: Record<string, unknown> = {}) {
  const store: Record<string, unknown> = { ...initial };
  return {
    store,
    load: async <T,>(name: string): Promise<T | null> => (name in store ? (store[name] as T) : null),
    save: async (name: string, data: unknown): Promise<void> => {
      store[name] = data;
    },
    mergeSave: async (name: string, patch: Record<string, unknown>): Promise<void> => {
      store[name] = { ...((store[name] as object) ?? {}), ...patch };
    },
  };
}

function appWith(commands: Command[], config = fakeConfig()): App {
  const registry = new CommandRegistryImpl();
  for (const c of commands) registry.register(c);
  return { commands: registry, config } as unknown as App;
}

/* ---------------------------------------------------------------------------
 * Fuzzy scorer (core/fuzzy.ts, used verbatim by palette + switcher)
 * ------------------------------------------------------------------------- */

describe('fuzzy scorer', () => {
  it('matches subsequences and returns highlight ranges', () => {
    const m = prepareFuzzySearch('tglf')('Toggle left sidebar');
    expect(m).not.toBeNull();
    expect(m!.ranges.length).toBeGreaterThan(0);
    // every highlighted char is one of the query chars
    const picked = m!.ranges.flatMap(([s, e]) => 'Toggle left sidebar'.slice(s, e).split(''));
    expect(picked.join('').toLowerCase().replace(/[^a-z]/g, '')).toContain('t');
  });

  it('matches initials (scf -> Save current file)', () => {
    expect(prepareFuzzySearch('scf')('Save current file')).not.toBeNull();
  });

  it('rewards word-start / consecutive runs over scattered matches', () => {
    const wordStart = prepareFuzzySearch('tb')('Toggle bold')!; // T…b at word starts
    const scattered = prepareFuzzySearch('tb')('Contribute')!; // inside a word
    expect(wordStart.score).toBeGreaterThan(scattered.score);
  });

  it('returns null when not all query chars are present in order', () => {
    expect(prepareFuzzySearch('zzz')('Toggle bold')).toBeNull();
    expect(prepareFuzzySearch('bold toggle')('Toggle bold')).toBeNull();
  });
});

/* ---------------------------------------------------------------------------
 * Hotkey algebra
 * ------------------------------------------------------------------------- */

describe('hotkey algebra', () => {
  it('normalizes keys (case + Space) for comparison', () => {
    expect(canonicalKey('P')).toBe('p');
    expect(canonicalKey(' ')).toBe('space');
    expect(canonicalKey('ArrowLeft')).toBe('arrowleft');
  });

  it('Mod resolves to Ctrl off macOS: Ctrl+P fires {Mod, P}', () => {
    const hk: Hotkey = { modifiers: ['Mod'], key: 'P' };
    expect(hotkeyMatchesEvent({ ...hk }, ev({ key: 'p', ctrlKey: true }), false)).toBe(true);
    expect(hotkeyMatchesEvent({ ...hk }, ev({ key: 'p', metaKey: true }), false)).toBe(false);
    // bare 'p' (no modifier) must NOT fire a Mod hotkey
    expect(hotkeyMatchesEvent({ ...hk }, ev({ key: 'p' }), false)).toBe(false);
  });

  it('captures a portable hotkey from an event (Ctrl -> Mod off macOS)', () => {
    expect(eventToHotkey(ev({ key: 'b', ctrlKey: true }), false)).toEqual({
      modifiers: ['Mod'],
      key: 'B',
    });
    expect(eventToHotkey(ev({ key: 'Control', ctrlKey: true }), false)).toBeNull();
    expect(eventToHotkey(ev({ key: 'ArrowLeft', altKey: true }), false)).toEqual({
      modifiers: ['Alt'],
      key: 'ArrowLeft',
    });
  });

  it('equality collapses Mod and Ctrl to the same chord off macOS', () => {
    expect(hotkeysEqual({ modifiers: ['Mod'], key: 'K' }, { modifiers: ['Ctrl'], key: 'k' }, false)).toBe(true);
    expect(hotkeysEqual({ modifiers: ['Mod'], key: 'K' }, { modifiers: ['Mod', 'Shift'], key: 'K' }, false)).toBe(false);
  });

  it('parseHotkeysJson is tolerant and preserves unknown command ids', () => {
    const map = parseHotkeysJson({
      'good:cmd': [{ modifiers: ['Mod'], key: 'B' }],
      'plugin:unknown': [{ modifiers: ['Alt'], key: 'Z' }],
      'bad:entry': 'nope',
      'empty:unbound': [],
    });
    expect(map['good:cmd']).toEqual([{ modifiers: ['Mod'], key: 'B' }]);
    expect(map['plugin:unknown']).toEqual([{ modifiers: ['Alt'], key: 'Z' }]);
    expect(map['bad:entry']).toBeUndefined();
    expect(map['empty:unbound']).toEqual([]); // explicit unbind survives
  });

  it('renders display tokens', () => {
    expect(hotkeyToTokens({ modifiers: ['Mod', 'Shift'], key: 'F' }, false)).toEqual(['Ctrl', 'Shift', 'F']);
  });
});

/* ---------------------------------------------------------------------------
 * Keymap resolution + availability + scope
 * ------------------------------------------------------------------------- */

describe('keymap resolution', () => {
  let editorActive = false;
  const commands: Command[] = [
    { id: 'palette', name: 'Open command palette', hotkeys: [{ modifiers: ['Mod'], key: 'P' }], callback: () => {} },
    { id: 'single', name: 'Single key', hotkeys: [{ modifiers: [], key: 'G' }], callback: () => {} },
    {
      id: 'ed:bold',
      name: 'Toggle bold',
      hotkeys: [{ modifiers: ['Mod'], key: 'B' }],
      checkCallback: (checking) => (checking ? editorActive : (editorActive as boolean)),
    },
  ];
  const app = appWith(commands);

  it('resolves a modified chord anywhere', () => {
    const cmd = resolveCommandForEvent(app, {}, ev({ key: 'p', ctrlKey: true }), false);
    expect(cmd?.id).toBe('palette');
  });

  it('ignores single-key hotkeys while typing, honors them otherwise', () => {
    expect(resolveCommandForEvent(app, {}, ev({ key: 'g' }), true)).toBeNull(); // in a text field
    expect(resolveCommandForEvent(app, {}, ev({ key: 'g' }), false)?.id).toBe('single');
  });

  it('still fires modified chords inside inputs', () => {
    expect(resolveCommandForEvent(app, {}, ev({ key: 'p', ctrlKey: true }), true)?.id).toBe('palette');
  });

  it('skips a chord whose command is unavailable', () => {
    editorActive = false;
    expect(resolveCommandForEvent(app, {}, ev({ key: 'b', ctrlKey: true }), false)).toBeNull();
    editorActive = true;
    expect(resolveCommandForEvent(app, {}, ev({ key: 'b', ctrlKey: true }), false)?.id).toBe('ed:bold');
  });

  it('on a conflicting chord runs the first AVAILABLE command', () => {
    const conflicting: Command[] = [
      { id: 'x', name: 'X', hotkeys: [{ modifiers: ['Mod'], key: 'K' }], checkCallback: () => false },
      { id: 'y', name: 'Y', hotkeys: [{ modifiers: ['Mod'], key: 'K' }], callback: () => {} },
    ];
    const a = appWith(conflicting);
    expect(resolveCommandForEvent(a, {}, ev({ key: 'k', ctrlKey: true }), false)?.id).toBe('y');
  });

  it('applies user overrides from the map', () => {
    // rebind palette to Ctrl+Shift+P
    const userMap: HotkeyMap = { palette: [{ modifiers: ['Mod', 'Shift'], key: 'P' }] };
    expect(resolveCommandForEvent(app, userMap, ev({ key: 'p', ctrlKey: true }), false)).toBeNull();
    expect(
      resolveCommandForEvent(app, userMap, ev({ key: 'P', ctrlKey: true, shiftKey: true }), false)?.id,
    ).toBe('palette');
  });
});

/* ---------------------------------------------------------------------------
 * KeymapManager persistence + conflicts
 * ------------------------------------------------------------------------- */

describe('KeymapManager persistence', () => {
  const commands: Command[] = [
    { id: 'a:save', name: 'Save current file', callback: () => {} },
    { id: 'b:new', name: 'New tab', hotkeys: [{ modifiers: ['Mod'], key: 'T' }], callback: () => {} },
  ];

  it('writes overrides to hotkeys.json and reflects them, preserving foreign ids', async () => {
    const config = fakeConfig({ hotkeys: { 'plugin:foreign': [{ modifiers: ['Alt'], key: 'Z' }] } });
    const app = appWith(commands, config);
    const keymap = createKeymapManager(app);

    await keymap.setHotkeys('a:save', [{ modifiers: ['Mod'], key: 'S' }]);
    expect(keymap.getHotkeys('a:save')).toEqual([{ modifiers: ['Mod'], key: 'S' }]);
    expect(keymap.isCustomized('a:save')).toBe(true);

    const saved = config.store['hotkeys'] as Record<string, unknown>;
    expect(saved['a:save']).toEqual([{ modifiers: ['Mod'], key: 'S' }]);
    expect(saved['plugin:foreign']).toEqual([{ modifiers: ['Alt'], key: 'Z' }]); // unknown preserved
  });

  it('reset removes the override and restores the default', async () => {
    const config = fakeConfig();
    const app = appWith(commands, config);
    const keymap = createKeymapManager(app);

    await keymap.setHotkeys('b:new', [{ modifiers: ['Mod'], key: 'N' }]);
    expect(keymap.getHotkeys('b:new')).toEqual([{ modifiers: ['Mod'], key: 'N' }]);
    await keymap.resetHotkeys('b:new');
    expect(keymap.isCustomized('b:new')).toBe(false);
    expect(keymap.getHotkeys('b:new')).toEqual([{ modifiers: ['Mod'], key: 'T' }]); // default
  });

  it('finds conflicts for a chord', async () => {
    const app = appWith(commands);
    const keymap = createKeymapManager(app);
    expect(keymap.findConflicts({ modifiers: ['Mod'], key: 'T' })).toContain('b:new');
    expect(keymap.findConflicts({ modifiers: ['Mod'], key: 'T' }, 'b:new')).not.toContain('b:new');
    expect(keymap.findConflicts({ modifiers: ['Mod'], key: 'J' })).toEqual([]);
  });
});

/* ---------------------------------------------------------------------------
 * Palette ranking + availability filtering
 * ------------------------------------------------------------------------- */

describe('command palette ranking', () => {
  let editorActive = false;
  const commands: Command[] = [
    { id: 'toggle-left', name: 'Toggle left sidebar', callback: () => {} },
    { id: 'save', name: 'Save current file', callback: () => {} },
    { id: 'switcher', name: 'Open quick switcher', callback: () => {} },
    { id: 'ed:bold', name: 'Toggle bold', checkCallback: (checking) => (checking ? editorActive : true) },
  ];

  it('hides commands that are unavailable in the active context', () => {
    editorActive = false;
    const shown = rankCommands(commands, '', { recents: [], pinned: [] }).map((i) => i.command.id);
    expect(shown).not.toContain('ed:bold'); // no editor -> hidden
    editorActive = true;
    const shown2 = rankCommands(commands, '', { recents: [], pinned: [] }).map((i) => i.command.id);
    expect(shown2).toContain('ed:bold');
  });

  it('orders empty query pinned -> recents -> the rest', () => {
    editorActive = true;
    const items = rankCommands(commands, '', { recents: ['save'], pinned: ['switcher'] });
    expect(items[0]!.command.id).toBe('switcher');
    expect(items[0]!.pinned).toBe(true);
    expect(items[1]!.command.id).toBe('save');
  });

  it('fuzzy-filters and highlights on a query', () => {
    const items = rankCommands(commands, 'tglf', { recents: [], pinned: [] });
    expect(items[0]!.command.id).toBe('toggle-left');
    expect(items[0]!.match?.ranges.length).toBeGreaterThan(0);
  });

  it('isCommandAvailable: checkCallback(true)===false hides; plain callback shows', () => {
    expect(isCommandAvailable({ id: 'a', name: 'a', callback: () => {} })).toBe(true);
    expect(isCommandAvailable({ id: 'b', name: 'b', checkCallback: () => false })).toBe(false);
    expect(isCommandAvailable({ id: 'c', name: 'c' })).toBe(false); // inert
  });
});

describe('recents MRU', () => {
  beforeEach(() => clearRecentCommands());
  it('moves used commands to the front and dedupes', () => {
    recordRecentCommand('a');
    recordRecentCommand('b');
    recordRecentCommand('a');
    expect(getRecentCommands()).toEqual(['a', 'b']);
  });
});

/* ---------------------------------------------------------------------------
 * Quick switcher ranking (needs a real vault + metadata cache)
 * ------------------------------------------------------------------------- */

describe('quick switcher', () => {
  const FILES: Record<string, string> = {
    'Welcome.md':
      '---\naliases:\n  - Home\n  - Start Here\n  - Welcome Guide\n---\n# Welcome\n\nSee [[Roadmap 2027]] and [[Getting Started]].\n',
    'Getting Started.md': '# Getting Started\n',
    'Notes.md': '# Notes\n',
    'Archive/Old Note.md': '# Old Note\n',
  };
  let app: App;

  beforeAll(async () => {
    const vault = new VaultImpl(new MemoryVaultAdapter('t', FILES));
    await vault.load();
    const cache = new MetadataCacheImpl(vault);
    await cache.initialize();
    app = {
      vault,
      metadataCache: cache,
      settings: { app: { userIgnoreFilters: ['Archive/'] } },
      workspace: { getLayout: () => ({ lastOpenFiles: ['Getting Started.md'] }) },
    } as unknown as App;
  });

  it('builds items: files, labeled aliases, labeled unresolved names', () => {
    const items = buildSwitcherItems(app);
    const files = items.filter((i) => i.kind === 'file').map((i) => i.display);
    expect(files).toEqual(expect.arrayContaining(['Welcome', 'Getting Started', 'Notes', 'Old Note']));

    const aliases = items.filter((i) => i.kind === 'alias');
    expect(aliases.map((a) => a.display)).toEqual(expect.arrayContaining(['Home', 'Start Here']));
    expect(aliases.every((a) => a.target === 'Welcome.md')).toBe(true);

    const unresolved = items.filter((i) => i.kind === 'unresolved').map((i) => i.display);
    expect(unresolved).toContain('Roadmap 2027');
  });

  it('opens a note by alias (home -> Welcome)', () => {
    const ranked = rankSwitcherItems(buildSwitcherItems(app), 'home');
    expect(ranked[0]!.kind).toBe('alias');
    expect(ranked[0]!.target).toBe('Welcome.md');
  });

  it('matches a note by basename (wel -> Welcome)', () => {
    const ranked = rankSwitcherItems(buildSwitcherItems(app), 'wel');
    expect(ranked[0]!.target).toBe('Welcome.md');
    expect(ranked[0]!.kind).toBe('file');
  });

  it('shows at most one row per file (basename + alias dedupe)', () => {
    const ranked = rankSwitcherItems(buildSwitcherItems(app), 'welcome');
    const welcomeRows = ranked.filter((r) => r.file?.path === 'Welcome.md');
    expect(welcomeRows.length).toBe(1);
  });

  it('down-ranks excluded files instead of hiding them', () => {
    const ranked = rankSwitcherItems(buildSwitcherItems(app), 'note');
    const excludedIdx = ranked.findIndex((r) => r.file?.path === 'Archive/Old Note.md');
    const notesIdx = ranked.findIndex((r) => r.file?.path === 'Notes.md');
    expect(excludedIdx).toBeGreaterThan(-1); // present, not hidden
    expect(ranked[excludedIdx]!.excluded).toBe(true);
    expect(excludedIdx).toBeGreaterThan(notesIdx); // sinks below the non-excluded match
  });

  it('recents on empty query come from lastOpenFiles', () => {
    const recents = recentSwitcherItems(app);
    expect(recents[0]!.target).toBe('Getting Started.md');
  });

  it('appends a create row only when there is no exact match', () => {
    const base = buildSwitcherItems(app);
    const withCreate = computeSwitcherRows(app, base, 'Zettelkasten');
    expect(withCreate.some((r) => r.kind === 'create' && r.target === 'Zettelkasten')).toBe(true);

    const exact = computeSwitcherRows(app, base, 'Welcome');
    expect(exact.some((r) => r.kind === 'create')).toBe(false);
  });
});
