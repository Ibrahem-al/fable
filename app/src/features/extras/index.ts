/**
 * Core-plugin extras module — OWNER: W5g extras.
 *
 * Wires four core plugins — Daily notes, Templates, Bookmarks, Page preview —
 * onto the frozen app.* surfaces. Each plugin's commands/views/hover are
 * registered ONLY while `settings.isCorePluginEnabled(id)` is true, and are
 * added/removed live when the user toggles the plugin (Settings → Core plugins),
 * mirroring Obsidian ("disabling a plugin removes its commands… re-enabling
 * restores them"). The ribbon actions for daily notes + bookmarks are part of
 * W3c's default ribbon; they light up automatically because the ribbon only
 * shows an action whose command is currently registered.
 *
 * Owned surface (see .build/MODULES.md §W5g):
 *   commands  daily-notes:goto-today | :goto-previous | :goto-next,
 *             templates:insert (+ insert-date/-time), bookmarks:open | :add
 *   view      bookmarks (default left-sidebar leaf)
 *   hover     page preview on internal links
 *   config    daily-notes.json · templates.json · bookmarks.json (+ page-preview.json)
 */
import type { App, Command } from '@/core/types';
import './extras.css';
import { openOrCreateDailyNote, gotoOffsetDailyNote } from './daily-notes';
import { openTemplateChooser } from './template-chooser';
import { loadTemplatesSettings } from './templates';
import { formatDate } from './date-format';
import { BookmarksStore, setBookmarksStore } from './bookmarks-store';
import { bookmarksViewDefinition } from './bookmarks-view';
import { installPagePreview } from './page-preview';

const DAILY_ID = 'daily-notes';
const TEMPLATES_ID = 'templates';
const BOOKMARKS_ID = 'bookmarks';
const PAGE_PREVIEW_ID = 'page-preview';

export function registerExtrasModule(app: App): void {
  const store = new BookmarksStore(app.config);
  setBookmarksStore(app, store);
  void store.load();

  const surfaces = new ExtrasSurfaces(app, store);
  surfaces.sync();
  // Toggle surfaces live when the user enables/disables a core plugin.
  app.settings.on('change', (slice) => {
    if (slice === 'core-plugins') surfaces.sync();
  });

  // File-explorer context-menu integration via the W6 onFileMenu contract: a
  // Bookmark item on files/folders (honors the bookmarks core-plugin toggle at
  // click time). Registered on the per-app workspace, so it's switch-safe.
  app.workspace.onFileMenu((menu, file) => {
    if (!app.settings.isCorePluginEnabled(BOOKMARKS_ID)) return;
    if (file.kind === 'file') {
      const on = store.isFileBookmarked(file.path);
      menu.addItem((item) =>
        item
          .setTitle(on ? 'Remove from bookmarks' : 'Bookmark…')
          .setIcon('star')
          .onClick(() => {
            store.toggleFile(file.path);
            app.workspace.revealSidebarView('bookmarks');
          }),
      );
    } else {
      menu.addItem((item) =>
        item
          .setTitle('Bookmark folder')
          .setIcon('star')
          .onClick(() => {
            store.bookmarkFolder(file.path);
            app.workspace.revealSidebarView('bookmarks');
          }),
      );
    }
  });
}

/** Register/unregister each plugin's surfaces to match its enabled state. */
class ExtrasSurfaces {
  private dailyOn = false;
  private templatesOn = false;
  private bookmarkCommandsOn = false;
  private bookmarkViewOn = false;
  private pagePreviewDispose: (() => void) | null = null;

  constructor(
    private app: App,
    private store: BookmarksStore,
  ) {}

  sync(): void {
    this.syncDaily();
    this.syncTemplates();
    this.syncBookmarks();
    this.syncPagePreview();
  }

  private enabled(id: string): boolean {
    return this.app.settings.isCorePluginEnabled(id);
  }

  private register(commands: Command[]): void {
    for (const c of commands) this.app.commands.register(c);
  }

  private unregister(ids: string[]): void {
    for (const id of ids) this.app.commands.unregister(id);
  }

  /* -- daily notes ---------------------------------------------------------- */

  private syncDaily(): void {
    const want = this.enabled(DAILY_ID);
    if (want === this.dailyOn) return;
    if (want) {
      const app = this.app;
      this.register([
        {
          id: 'daily-notes:goto-today',
          name: "Open today's daily note",
          icon: 'calendar',
          callback: () => void openOrCreateDailyNote(app, new Date()),
        },
        {
          id: 'daily-notes:goto-previous',
          name: 'Open previous daily note',
          icon: 'arrow-left',
          callback: () => void gotoOffsetDailyNote(app, -1),
        },
        {
          id: 'daily-notes:goto-next',
          name: 'Open next daily note',
          icon: 'arrow-right',
          callback: () => void gotoOffsetDailyNote(app, 1),
        },
      ]);
    } else {
      this.unregister(['daily-notes:goto-today', 'daily-notes:goto-previous', 'daily-notes:goto-next']);
    }
    this.dailyOn = want;
  }

  /* -- templates ------------------------------------------------------------ */

  private syncTemplates(): void {
    const want = this.enabled(TEMPLATES_ID);
    if (want === this.templatesOn) return;
    if (want) {
      const app = this.app;
      this.register([
        {
          id: 'templates:insert',
          name: 'Insert template',
          icon: 'file-plus',
          callback: () => void openTemplateChooser(app),
        },
        {
          id: 'templates:insert-date',
          name: 'Insert current date',
          icon: 'calendar',
          callback: () => void insertNow(app, 'date'),
        },
        {
          id: 'templates:insert-time',
          name: 'Insert current time',
          icon: 'calendar',
          callback: () => void insertNow(app, 'time'),
        },
      ]);
    } else {
      this.unregister(['templates:insert', 'templates:insert-date', 'templates:insert-time']);
    }
    this.templatesOn = want;
  }

  /* -- bookmarks ------------------------------------------------------------ */

  private syncBookmarks(): void {
    const want = this.enabled(BOOKMARKS_ID);
    // The view registry has no unregister; register once when first enabled so
    // the default-layout bookmarks leaf renders (Obsidian enables it by default).
    if (want && !this.bookmarkViewOn) {
      this.app.views.register(bookmarksViewDefinition);
      this.bookmarkViewOn = true;
    }
    if (want === this.bookmarkCommandsOn) return;
    if (want) {
      const app = this.app;
      const store = this.store;
      this.register([
        {
          id: 'bookmarks:open',
          name: 'Show bookmarks',
          icon: 'star',
          callback: () => app.workspace.revealSidebarView('bookmarks'),
        },
        {
          id: 'bookmarks:add',
          name: 'Bookmark current file',
          icon: 'star',
          callback: () => bookmarkCurrentFile(app, store),
        },
      ]);
    } else {
      this.unregister(['bookmarks:open', 'bookmarks:add']);
    }
    this.bookmarkCommandsOn = want;
  }

  /* -- page preview --------------------------------------------------------- */

  private syncPagePreview(): void {
    const want = this.enabled(PAGE_PREVIEW_ID);
    if (want && !this.pagePreviewDispose) {
      this.pagePreviewDispose = installPagePreview(this.app);
    } else if (!want && this.pagePreviewDispose) {
      this.pagePreviewDispose();
      this.pagePreviewDispose = null;
    }
  }
}

/* -- command helpers --------------------------------------------------------- */

async function insertNow(app: App, kind: 'date' | 'time'): Promise<void> {
  const editor = app.getActiveEditor();
  if (!editor) return;
  const settings = await loadTemplatesSettings(app);
  const fmt = kind === 'date' ? settings.dateFormat : settings.timeFormat;
  editor.insertAtCursor(formatDate(fmt, new Date()));
}

function bookmarkCurrentFile(app: App, store: BookmarksStore): void {
  const path = app.workspace.getActiveFile();
  if (!path) return;
  store.bookmarkFile(path);
  app.workspace.revealSidebarView('bookmarks');
}
