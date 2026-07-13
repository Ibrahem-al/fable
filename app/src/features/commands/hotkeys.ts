/**
 * Hotkeys model — OWNER: W5f commands.
 *
 * SCAFFOLD STATUS: hotkeys.json (de)serialization is DONE (it is a REQUIRED
 * format); this file now also carries the pure hotkey algebra the KeymapManager
 * (keymap.ts) is built on. The manager implementation + `createKeymapManager`
 * live in ./keymap; the `KeymapManager` SHAPE stays frozen here.
 *
 * hotkeys.json (digest-core §1.5): { "<command-id>": [{ "modifiers": ["Mod"],
 * "key": "B" }, ...], ... } — {} when nothing customized. An entry REPLACES the
 * command's default hotkeys (empty array = explicitly unbound).
 *
 * Modifier vocabulary (types.ts): "Mod" (Cmd on macOS, Ctrl on Win/Linux),
 * "Ctrl", "Meta", "Alt", "Shift". Keys compare case-insensitively against
 * KeyboardEvent.key using ArrowLeft-style names; Space is normalized from ' '.
 */
import type { Hotkey, Modifier } from '@/core/types';

export type HotkeyMap = Record<string, Hotkey[]>;

const VALID_MODIFIERS = new Set<string>(['Mod', 'Ctrl', 'Meta', 'Alt', 'Shift']);

/** Tolerant hotkeys.json reader (never throws; drops malformed entries, keeps
 *  unknown command ids so foreign / plugin bindings survive a round-trip). */
export function parseHotkeysJson(raw: unknown): HotkeyMap {
  const out: HotkeyMap = {};
  if (typeof raw !== 'object' || raw === null) return out;
  for (const [commandId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(value)) continue;
    const hotkeys: Hotkey[] = [];
    for (const entry of value) {
      if (typeof entry !== 'object' || entry === null) continue;
      const rec = entry as Record<string, unknown>;
      const key = rec['key'];
      if (typeof key !== 'string' || key.length === 0) continue;
      const rawMods = Array.isArray(rec['modifiers']) ? rec['modifiers'] : [];
      const modifiers = rawMods.filter(
        (m): m is Modifier => typeof m === 'string' && VALID_MODIFIERS.has(m),
      );
      hotkeys.push({ modifiers, key });
    }
    out[commandId] = hotkeys; // empty array = explicitly unbound
  }
  return out;
}

export function serializeHotkeysJson(map: HotkeyMap): Record<string, Hotkey[]> {
  return { ...map };
}

/* ---------------------------------------------------------------------------
 * Platform + key normalization
 * ------------------------------------------------------------------------- */

/** True on macOS-family platforms (drives Mod = Cmd). Defaults false off-DOM. */
export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const s = `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`;
  return /Mac|iPhone|iPad|iPod/.test(s);
}

/** Minimal shape shared by DOM KeyboardEvent and synthetic test events. */
export interface KeyEventLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

interface ModState {
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
}

/** Resolve a hotkey's abstract modifiers to concrete Ctrl/Meta/Alt/Shift flags
 *  for the current platform (Mod -> Ctrl on Win/Linux, Meta on macOS). */
export function resolveHotkeyModifiers(mods: Modifier[], mac = isMacPlatform()): ModState {
  const s: ModState = { ctrl: false, meta: false, alt: false, shift: false };
  for (const m of mods) {
    if (m === 'Mod') mac ? (s.meta = true) : (s.ctrl = true);
    else if (m === 'Ctrl') s.ctrl = true;
    else if (m === 'Meta') s.meta = true;
    else if (m === 'Alt') s.alt = true;
    else if (m === 'Shift') s.shift = true;
  }
  return s;
}

function eventMods(e: KeyEventLike): ModState {
  return { ctrl: !!e.ctrlKey, meta: !!e.metaKey, alt: !!e.altKey, shift: !!e.shiftKey };
}

function modsEqual(a: ModState, b: ModState): boolean {
  return a.ctrl === b.ctrl && a.meta === b.meta && a.alt === b.alt && a.shift === b.shift;
}

/** Case-fold a key for comparison; Space is unified across ' ' / 'Spacebar'. */
export function canonicalKey(key: string): string {
  if (key === ' ' || key === 'Spacebar' || key === 'Space') return 'space';
  return key.toLowerCase();
}

/** Does this event fire the given hotkey on the current platform? */
export function hotkeyMatchesEvent(hotkey: Hotkey, e: KeyEventLike, mac = isMacPlatform()): boolean {
  if (canonicalKey(hotkey.key) !== canonicalKey(e.key)) return false;
  return modsEqual(resolveHotkeyModifiers(hotkey.modifiers, mac), eventMods(e));
}

/** Do two hotkeys collapse to the same physical chord (Mod resolved)? */
export function hotkeysEqual(a: Hotkey, b: Hotkey, mac = isMacPlatform()): boolean {
  if (canonicalKey(a.key) !== canonicalKey(b.key)) return false;
  return modsEqual(resolveHotkeyModifiers(a.modifiers, mac), resolveHotkeyModifiers(b.modifiers, mac));
}

function comboId(m: ModState, key: string): string {
  return `${m.ctrl ? 'c' : ''}${m.meta ? 'm' : ''}${m.alt ? 'a' : ''}${m.shift ? 's' : ''}|${key}`;
}

/** Stable index key for a hotkey (platform-resolved). */
export function hotkeyComboId(hotkey: Hotkey, mac = isMacPlatform()): string {
  return comboId(resolveHotkeyModifiers(hotkey.modifiers, mac), canonicalKey(hotkey.key));
}

/** Stable index key for an event. */
export function eventComboId(e: KeyEventLike): string {
  return comboId(eventMods(e), canonicalKey(e.key));
}

const MODIFIER_ONLY_KEYS = new Set([
  'Control',
  'Shift',
  'Alt',
  'Meta',
  'OS',
  'AltGraph',
  'CapsLock',
  'Fn',
  'FnLock',
  'Hyper',
  'Super',
]);

/**
 * Capture a KeyboardEvent as a portable Hotkey (for the rebind UI). Returns null
 * for modifier-only presses (keep listening). The primary accelerator (Ctrl on
 * Win/Linux, Cmd on macOS) records as "Mod" so bindings stay cross-platform.
 */
export function eventToHotkey(e: KeyEventLike, mac = isMacPlatform()): Hotkey | null {
  if (MODIFIER_ONLY_KEYS.has(e.key)) return null;
  const modifiers: Modifier[] = [];
  if (mac ? e.metaKey : e.ctrlKey) modifiers.push('Mod');
  if (mac && e.ctrlKey) modifiers.push('Ctrl');
  if (!mac && e.metaKey) modifiers.push('Meta');
  if (e.altKey) modifiers.push('Alt');
  if (e.shiftKey) modifiers.push('Shift');
  let key = e.key;
  if (key === ' ' || key === 'Spacebar') key = 'Space';
  else if (key.length === 1) key = key.toUpperCase();
  return { modifiers, key };
}

/* ---------------------------------------------------------------------------
 * Display
 * ------------------------------------------------------------------------- */

function prettyKey(key: string): string {
  const map: Record<string, string> = {
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    Enter: '↵',
    Escape: 'Esc',
    Backspace: '⌫',
    Delete: 'Del',
    ' ': 'Space',
    Space: 'Space',
    Tab: 'Tab',
  };
  return map[key] ?? (key.length === 1 ? key.toUpperCase() : key);
}

/** Tokenized hotkey for chip rendering, e.g. ["Ctrl", "Shift", "F"]. */
export function hotkeyToTokens(hotkey: Hotkey, mac = isMacPlatform()): string[] {
  const tokens: string[] = [];
  for (const m of hotkey.modifiers) {
    if (m === 'Mod') tokens.push(mac ? '⌘' : 'Ctrl');
    else if (m === 'Meta') tokens.push(mac ? '⌘' : 'Win');
    else if (m === 'Ctrl') tokens.push(mac ? '⌃' : 'Ctrl');
    else if (m === 'Alt') tokens.push(mac ? '⌥' : 'Alt');
    else if (m === 'Shift') tokens.push(mac ? '⇧' : 'Shift');
  }
  tokens.push(prettyKey(hotkey.key));
  return tokens;
}

/** Display string, e.g. "Ctrl + Shift + F". */
export function formatHotkey(hotkey: Hotkey): string {
  return hotkeyToTokens(hotkey).join(' + ');
}

/* ---------------------------------------------------------------------------
 * Editable-target detection (keeps single-key hotkeys out of text fields)
 * ------------------------------------------------------------------------- */

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'submit',
  'reset',
  'checkbox',
  'radio',
  'range',
  'color',
  'file',
  'image',
]);

/** True when focus is in a text input, textarea, contenteditable, or CM editor. */
export function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as (HTMLElement & { type?: string }) | null;
  if (!el || typeof el.tagName !== 'string') return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return !NON_TEXT_INPUT_TYPES.has((el.type ?? 'text').toLowerCase());
  if (el.isContentEditable) return true;
  if (typeof el.closest === 'function' && el.closest('.cm-editor')) return true;
  return false;
}

/* ---------------------------------------------------------------------------
 * KeymapManager — frozen shape (impl in ./keymap)
 * ------------------------------------------------------------------------- */

/** Per-command view used by the Hotkeys settings tab. */
export interface CommandHotkeyInfo {
  id: string;
  name: string;
  /** Effective hotkeys (user override, else defaults). */
  hotkeys: Hotkey[];
  defaultHotkeys: Hotkey[];
  isCustomized: boolean;
}

export interface KeymapManager {
  /** Attach the global keydown listener. Returns detach. */
  attach(): () => void;
  /** Effective hotkeys for a command (user override or defaults). */
  getHotkeys(commandId: string): Hotkey[];
  setHotkeys(commandId: string, hotkeys: Hotkey[]): Promise<void>;
  resetHotkeys(commandId: string): Promise<void>;
  /** True when the command carries a user override (bound or explicitly unbound). */
  isCustomized(commandId: string): boolean;
  /** Command ids whose effective hotkeys collide with `hotkey` (except exceptId). */
  findConflicts(hotkey: Hotkey, exceptCommandId?: string): string[];
  /** All commands + effective/default hotkeys, for the settings UI. */
  listCommands(): CommandHotkeyInfo[];
}
