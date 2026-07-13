/**
 * KeymapManager — OWNER: W5f commands.
 *
 * One global keydown listener that resolves an event to a registered command's
 * effective hotkey (user override from hotkeys.json, else the command's default)
 * and executes it. Design notes:
 *
 *  - Scope. Three scopes per the digest: GLOBAL (default), EDITOR-FOCUS, MODAL.
 *    * Editor focus: single-key / Shift-only hotkeys are ignored while typing in
 *      an input / textarea / contenteditable / CM6 editor; chords with
 *      Ctrl/Meta/Alt still fire. We also bail on `e.defaultPrevented`, so any key
 *      CodeMirror already handled (Tab, list-continuation Enter, its own chords)
 *      is never re-dispatched — the listener sits in the bubble phase, after CM.
 *    * Modal: while one of our keyboard-driven modals is open (palette / switcher
 *      / hotkey capture) the global map is suppressed; the modal owns its keys.
 *  - Mod normalization: "Mod" resolves to Ctrl on Win/Linux (this platform),
 *    Cmd on macOS (hotkeys.ts).
 *  - Availability: a hotkey mapped to an unavailable command (checkCallback(true)
 *    === false) is skipped; if a chord is bound to several commands we run the
 *    first AVAILABLE one.
 *  - Persistence: overrides load from / save to .obsidian/hotkeys.json via
 *    app.config; unknown command ids in the file are preserved on save.
 */
import type { App, Command, Hotkey } from '@/core/types';
import {
  type CommandHotkeyInfo,
  type HotkeyMap,
  type KeyEventLike,
  type KeymapManager,
  eventComboId,
  hotkeyComboId,
  hotkeysEqual,
  isEditableTarget,
  parseHotkeysJson,
  serializeHotkeysJson,
} from './hotkeys';
import { isCommandAvailable } from './palette-model';
import { recordRecentCommand } from './recents';

/* ---------------------------------------------------------------------------
 * Modal keyboard scope (shared with our modal components)
 * ------------------------------------------------------------------------- */

let keyboardScopeDepth = 0;

/** Called by a keyboard-driven modal on open (and hotkey capture start). */
export function pushKeyboardScope(): void {
  keyboardScopeDepth += 1;
}

export function popKeyboardScope(): void {
  keyboardScopeDepth = Math.max(0, keyboardScopeDepth - 1);
}

export function isModalScopeActive(): boolean {
  return keyboardScopeDepth > 0;
}

/* ---------------------------------------------------------------------------
 * Pure resolution (unit-tested without a DOM)
 * ------------------------------------------------------------------------- */

function effectiveHotkeys(cmd: Command, userMap: HotkeyMap): Hotkey[] {
  if (Object.prototype.hasOwnProperty.call(userMap, cmd.id)) return userMap[cmd.id] ?? [];
  return cmd.hotkeys ?? [];
}

/** chord id -> commands bound to it (registration order). */
export function buildComboIndex(app: App, userMap: HotkeyMap): Map<string, Command[]> {
  const index = new Map<string, Command[]>();
  for (const cmd of app.commands.all()) {
    for (const hk of effectiveHotkeys(cmd, userMap)) {
      const id = hotkeyComboId(hk);
      const arr = index.get(id);
      if (arr) arr.push(cmd);
      else index.set(id, [cmd]);
    }
  }
  return index;
}

/** Resolve an event to the command that should run, honoring the editable rule. */
export function resolveFromIndex(
  index: Map<string, Command[]>,
  e: KeyEventLike,
  editable: boolean,
): Command | null {
  // In a text field, only chords with a non-Shift modifier fire (else: typing).
  if (editable && !(e.ctrlKey || e.metaKey || e.altKey)) return null;
  const list = index.get(eventComboId(e));
  if (!list) return null;
  for (const cmd of list) {
    if (isCommandAvailable(cmd)) return cmd;
  }
  return null;
}

/** Convenience resolver used by tests. */
export function resolveCommandForEvent(
  app: App,
  userMap: HotkeyMap,
  e: KeyEventLike,
  editable = false,
): Command | null {
  return resolveFromIndex(buildComboIndex(app, userMap), e, editable);
}

/* ---------------------------------------------------------------------------
 * Manager
 * ------------------------------------------------------------------------- */

class KeymapManagerImpl implements KeymapManager {
  private readonly app: App;
  private userMap: HotkeyMap = {};
  private index: Map<string, Command[]> | null = null;
  private indexKey = '';
  private userVersion = 0;
  private readonly loadPromise: Promise<void>;

  constructor(app: App) {
    this.app = app;
    this.loadPromise = this.load();
  }

  private async load(): Promise<void> {
    try {
      const raw = await this.app.config.load<Record<string, unknown>>('hotkeys');
      this.userMap = parseHotkeysJson(raw);
    } catch {
      this.userMap = {};
    }
    this.index = null;
  }

  private getIndex(): Map<string, Command[]> {
    const key = `${this.app.commands.all().length}:${this.userVersion}`;
    if (!this.index || key !== this.indexKey) {
      this.index = buildComboIndex(this.app, this.userMap);
      this.indexKey = key;
    }
    return this.index;
  }

  attach(): () => void {
    if (typeof window === 'undefined') return () => {};
    const handler = (e: KeyboardEvent): void => this.handleKeydown(e);
    // Bubble phase (default): CodeMirror / inputs get first crack and may
    // preventDefault keys they own; we check that below.
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }

  private handleKeydown(e: KeyboardEvent): void {
    if (isModalScopeActive()) return;
    if (e.defaultPrevented) return;
    const editable = isEditableTarget(e.target);
    const cmd = resolveFromIndex(this.getIndex(), e, editable);
    if (!cmd) return;
    e.preventDefault();
    recordRecentCommand(cmd.id);
    void this.app.commands.execute(cmd.id);
  }

  getHotkeys(commandId: string): Hotkey[] {
    if (Object.prototype.hasOwnProperty.call(this.userMap, commandId)) {
      return this.userMap[commandId] ?? [];
    }
    return this.app.commands.get(commandId)?.hotkeys ?? [];
  }

  async setHotkeys(commandId: string, hotkeys: Hotkey[]): Promise<void> {
    await this.loadPromise;
    this.userMap[commandId] = hotkeys;
    this.invalidate();
    await this.persist();
  }

  async resetHotkeys(commandId: string): Promise<void> {
    await this.loadPromise;
    delete this.userMap[commandId];
    this.invalidate();
    await this.persist();
  }

  isCustomized(commandId: string): boolean {
    return Object.prototype.hasOwnProperty.call(this.userMap, commandId);
  }

  findConflicts(hotkey: Hotkey, exceptCommandId?: string): string[] {
    const out: string[] = [];
    for (const cmd of this.app.commands.all()) {
      if (cmd.id === exceptCommandId) continue;
      if (this.getHotkeys(cmd.id).some((h) => hotkeysEqual(h, hotkey))) out.push(cmd.id);
    }
    return out;
  }

  listCommands(): CommandHotkeyInfo[] {
    return this.app.commands.all().map((cmd) => ({
      id: cmd.id,
      name: cmd.name,
      hotkeys: this.getHotkeys(cmd.id),
      defaultHotkeys: cmd.hotkeys ?? [],
      isCustomized: this.isCustomized(cmd.id),
    }));
  }

  private invalidate(): void {
    this.userVersion += 1;
    this.index = null;
  }

  private async persist(): Promise<void> {
    try {
      await this.app.config.save('hotkeys', serializeHotkeysJson(this.userMap));
    } catch (err) {
      console.warn('[fable] failed to save hotkeys.json', err);
    }
  }
}

/* ---------------------------------------------------------------------------
 * Factory + per-app registry (hotkeys-tab reads the live manager)
 * ------------------------------------------------------------------------- */

const managers = new WeakMap<App, KeymapManager>();

export function createKeymapManager(app: App): KeymapManager {
  const manager = new KeymapManagerImpl(app);
  managers.set(app, manager);
  return manager;
}

/** The KeymapManager for `app`, creating a detached one if none exists yet. */
export function getKeymapManager(app: App): KeymapManager {
  let manager = managers.get(app);
  if (!manager) {
    manager = new KeymapManagerImpl(app);
    managers.set(app, manager);
  }
  return manager;
}
