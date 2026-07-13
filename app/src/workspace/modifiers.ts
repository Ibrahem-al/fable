/**
 * Modifier-click matrix — OWNER: W3c workspace-shell (digest-ui §1.6).
 *
 * Maps a mouse/keyboard event's modifier state to OpenFileOptions:
 *   (none)                     → navigate in the active tab
 *   Mod (Ctrl/Cmd)             → open in a new tab
 *   Mod+Alt                    → open in a new tab group (split right)
 *   Mod+Alt+Shift              → open in a new window (pop-out) — falls back to
 *                                a split until desktop pop-outs land (W7).
 * Used by W3c's own components; features map their own link clicks the same way.
 */
import type { OpenFileOptions } from '@/core/types';

export interface ModifierState {
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export function openOptionsFromEvent(e: ModifierState): OpenFileOptions {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.altKey) return { split: 'right', active: true };
  if (mod) return { newTab: true, active: true };
  return {};
}
