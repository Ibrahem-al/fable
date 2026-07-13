/**
 * Workspace commands — OWNER: W3c workspace-shell.
 * Registers the frame's commands (splits, tabs, navigation, sidebars, file
 * explorer). Default hotkeys are declared here; W5f's KeymapManager owns
 * dispatch and user overrides (hotkeys.json).
 */
import type { App, Hotkey } from '@/core/types';
import type { WorkspaceService } from './index';
import { requestTitleRename } from './rename';

function ws(app: App): WorkspaceService {
  return app.workspace as WorkspaceService;
}

/** Generate a unique "Untitled" markdown path (root or inside `folder`). */
export function uniqueUntitled(app: App, folder = '', ext = 'md'): string {
  const base = folder ? `${folder}/Untitled` : 'Untitled';
  let candidate = `${base}.${ext}`;
  let n = 0;
  while (app.vault.getAbstractFileByPath(candidate)) {
    n += 1;
    candidate = `${base} ${n}.${ext}`;
  }
  return candidate;
}

export function registerWorkspaceCommands(app: App): void {
  const mod = (key: string, ...extra: Array<'Shift' | 'Alt' | 'Ctrl' | 'Meta'>): Hotkey[] => [
    { modifiers: ['Mod', ...extra], key },
  ];

  app.commands.register({
    id: 'workspace:split-right',
    name: 'Split right',
    icon: 'columns-2',
    callback: () => ws(app).splitActiveLeaf('right'),
  });
  app.commands.register({
    id: 'workspace:split-down',
    name: 'Split down',
    icon: 'rows-2',
    callback: () => ws(app).splitActiveLeaf('down'),
  });
  app.commands.register({
    id: 'workspace:new-tab',
    name: 'New tab',
    icon: 'plus',
    hotkeys: mod('T'),
    callback: () => ws(app).newTab(),
  });
  app.commands.register({
    id: 'workspace:close-tab',
    name: 'Close current tab',
    icon: 'x',
    hotkeys: mod('W'),
    checkCallback: (checking) => {
      const active = app.workspace.getActiveLeaf();
      if (checking) return !!active;
      if (active) ws(app).closeLeaf(active.id);
      return true;
    },
  });
  app.commands.register({
    id: 'workspace:close-others',
    name: 'Close all other tabs',
    callback: () => {
      const active = app.workspace.getActiveLeaf();
      if (active) ws(app).closeOthers(active.id);
    },
  });
  app.commands.register({
    id: 'workspace:reopen-closed-tab',
    name: 'Reopen closed tab',
    hotkeys: mod('T', 'Shift'),
    callback: () => ws(app).reopenClosedTab(),
  });
  app.commands.register({
    id: 'workspace:toggle-pin',
    name: 'Toggle pin',
    icon: 'pin',
    callback: () => {
      const active = app.workspace.getActiveLeaf();
      if (active) ws(app).togglePinned(active.id);
    },
  });
  app.commands.register({
    id: 'workspace:next-tab',
    name: 'Go to next tab',
    hotkeys: [{ modifiers: ['Ctrl'], key: 'Tab' }],
    callback: () => ws(app).nextTab(),
  });
  app.commands.register({
    id: 'workspace:previous-tab',
    name: 'Go to previous tab',
    hotkeys: [{ modifiers: ['Ctrl', 'Shift'], key: 'Tab' }],
    callback: () => ws(app).previousTab(),
  });
  app.commands.register({
    id: 'workspace:go-back',
    name: 'Navigate back',
    icon: 'arrow-left',
    hotkeys: [{ modifiers: ['Alt'], key: 'ArrowLeft' }],
    checkCallback: (checking) => {
      if (checking) return ws(app).canGoBack();
      ws(app).goBack();
      return true;
    },
  });
  app.commands.register({
    id: 'workspace:go-forward',
    name: 'Navigate forward',
    icon: 'arrow-right',
    hotkeys: [{ modifiers: ['Alt'], key: 'ArrowRight' }],
    checkCallback: (checking) => {
      if (checking) return ws(app).canGoForward();
      ws(app).goForward();
      return true;
    },
  });

  // Go to tab 1..8 + last (Mod+1..8 / Mod+9).
  for (let i = 1; i <= 8; i++) {
    app.commands.register({
      id: `app:go-to-tab-${i}`,
      name: `Go to tab #${i}`,
      hotkeys: mod(String(i)),
      callback: () => ws(app).goToTab(i - 1),
    });
  }
  app.commands.register({
    id: 'app:go-to-tab-last',
    name: 'Go to last tab',
    hotkeys: mod('9'),
    callback: () => ws(app).goToLastTab(),
  });

  // Sidebars.
  app.commands.register({
    id: 'workspace:toggle-left-sidebar',
    name: 'Toggle left sidebar',
    icon: 'panel-left',
    callback: () => app.workspace.toggleSidebar('left'),
  });
  app.commands.register({
    id: 'workspace:toggle-right-sidebar',
    name: 'Toggle right sidebar',
    icon: 'panel-right',
    callback: () => app.workspace.toggleSidebar('right'),
  });

  // File explorer.
  app.commands.register({
    id: 'file-explorer:new-file',
    name: 'Create new note',
    icon: 'file-plus',
    callback: async () => {
      const path = uniqueUntitled(app);
      const file = await app.vault.create(path, '');
      app.workspace.openFile(file.path, { active: true });
    },
  });
  app.commands.register({
    id: 'file-explorer:new-folder',
    name: 'Create new folder',
    icon: 'folder-plus',
    callback: async () => {
      let path = 'Untitled';
      let n = 0;
      while (app.vault.getAbstractFileByPath(path)) {
        n += 1;
        path = `Untitled ${n}`;
      }
      await app.vault.createFolder(path);
    },
  });
  app.commands.register({
    id: 'file-explorer:reveal-active-file',
    name: 'Reveal active file in navigation',
    icon: 'locate',
    callback: () => ws(app).revealActiveFile(),
  });
  app.commands.register({
    id: 'workspace:rename-file',
    name: 'Rename file',
    icon: 'pencil',
    checkCallback: (checking) => {
      // Renames the active note by opening its inline-title editor (same safe
      // path as the explorer's inline rename + the file-explorer right-click).
      if (checking) return app.workspace.getActiveFile() != null;
      if (requestTitleRename()) return true;
      // Fallback (e.g. inline title hidden): reveal in the explorer to rename there.
      ws(app).revealActiveFile();
      return true;
    },
  });

  // Appearance quick toggle.
  app.commands.register({
    id: 'theme:toggle-color-scheme',
    name: 'Toggle light/dark color scheme',
    icon: 'layers',
    callback: async () => {
      const dark = app.settings.appearance.baseColorScheme !== 'light';
      await app.settings.updateAppearance({ baseColorScheme: dark ? 'light' : 'dark' });
    },
  });
}
