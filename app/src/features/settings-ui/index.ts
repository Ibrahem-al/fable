/**
 * Settings + theming UI module — OWNER: W5e settings-theming.
 *
 * Wires two things at boot:
 *  1. initTheming(app) — registers the sanctioned appearance hook that layers
 *     the active theme's theme.css and enabled CSS snippets on top of the
 *     core's scheme/accent/font application (see theme-loader.ts).
 *  2. the `app:open-settings` command (Mod+,) — opens the tabbed settings modal
 *     (Editor · Files and links · Appearance · Hotkeys · Core plugins · About)
 *     through app.workspace.openModal. Every control reads/writes app.settings.*.
 */
import { createElement } from 'react';
import type { App } from '@/core/types';
import { SettingsModal } from './settings-modal';
import { initTheming } from './theme-loader';
import './settings.css';

export function registerSettingsUiModule(app: App): void {
  // Layer theme + snippets onto the DOM (idempotent across vault switches).
  initTheming(app);

  app.commands.register({
    id: 'app:open-settings',
    name: 'Open settings',
    icon: 'settings',
    hotkeys: [{ modifiers: ['Mod'], key: ',' }],
    callback: () => {
      app.workspace.openModal((close) => createElement(SettingsModal, { close }));
    },
  });
}
