/**
 * Command palette + quick switcher + hotkeys module — OWNER: W5f commands.
 *
 * Registers the two modal commands and ATTACHES the global keymap. The attach
 * happens here, from our sanctioned register*(app) boot entry (already called by
 * app-init.ts), rather than via an edit to the integrator-owned composition root
 * — so hotkeys work the moment this module lands and no shared file is touched.
 * The integrator therefore does NOT need to add an attach line; doing so would
 * double-dispatch. (See .build/reports/w5f-commands.md → integrator requests.)
 *
 * Deliverables live in sibling files:
 *  - palette.tsx / palette-model.ts  — command palette (Ctrl/Cmd+P)
 *  - quick-switcher.tsx / switcher-model.ts — quick switcher (Ctrl/Cmd+O)
 *  - keymap.ts / hotkeys.ts          — KeymapManager + hotkeys.json + key algebra
 *  - hotkeys-tab.tsx                 — Hotkeys settings-tab content (W5e hosts it)
 */
import type { App } from '@/core/types';
import './modals.css';
import { createKeymapManager } from './keymap';
import { openCommandPalette } from './palette';
import { openQuickSwitcher } from './quick-switcher';

/** Detach of the keymap for the previous App (tidied on a vault-switch re-init). */
let detachKeymap: (() => void) | null = null;

export function registerCommandsModule(app: App): void {
  app.commands.register({
    id: 'command-palette:open',
    name: 'Open command palette',
    icon: 'command',
    hotkeys: [{ modifiers: ['Mod'], key: 'P' }],
    callback: () => openCommandPalette(app),
  });
  app.commands.register({
    id: 'switcher:open',
    name: 'Open quick switcher',
    icon: 'search',
    hotkeys: [{ modifiers: ['Mod'], key: 'O' }],
    callback: () => openQuickSwitcher(app),
  });

  // Global hotkey dispatch. Re-init (vault switch) builds a fresh App, so detach
  // the prior window listener first to avoid a leak / double-fire.
  detachKeymap?.();
  const keymap = createKeymapManager(app); // stored per-App; hotkeys-tab reads it live
  detachKeymap = keymap.attach();
}

export { createKeymapManager, getKeymapManager } from './keymap';
export { HotkeysTab } from './hotkeys-tab';
