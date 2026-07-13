/**
 * Link-open modifier matrix — OWNER: W3b editor (digest-ui §1.6).
 *
 * Maps a click/keyboard event's modifiers to OpenFileOptions so every surface
 * that renders internal links (Reading view, Live Preview, embeds) opens them
 * consistently:
 *   (none)                 navigate in the active tab
 *   Mod                    open in a new tab
 *   Mod+Alt                open in a new split (tab group)
 *   Mod+Alt+Shift          (pop-out window; P1/desktop) → falls back to split
 * Mod = Cmd on macOS, Ctrl on Windows/Linux.
 */
import type { OpenFileOptions } from '@/core/types';

export function isMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

interface ModifierState {
  mod: boolean;
  alt: boolean;
  shift: boolean;
}

function readModifiers(ev: { ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): ModifierState {
  return {
    mod: isMac() ? ev.metaKey : ev.ctrlKey,
    alt: ev.altKey,
    shift: ev.shiftKey,
  };
}

/** Build OpenFileOptions from a mouse event (link click). */
export function renderModifiersFromEvent(ev: MouseEvent): OpenFileOptions {
  const m = readModifiers(ev);
  if (m.mod && m.alt) return { split: 'right', active: true };
  if (m.mod) return { newTab: true, active: true };
  return {};
}
