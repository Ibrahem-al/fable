/**
 * Search module — OWNER: W5a search.
 *
 * Registers the global-search sidebar view (replacing the scaffold stub) and the
 * two search commands. The query engine (parseQuery / runSearch / explainQuery /
 * renderQueryBlock) is the module's public surface in `./query`, consumed by
 * W3b's reading renderer (```query``` blocks) and W5b's graph filter.
 */
import type { App } from '@/core/types';
import { searchViewDefinition } from './search-view';
import { consumePendingLeafQuery, openGlobalSearch } from './search-store';
import './search.css';

export function registerSearchModule(app: App): void {
  app.views.register(searchViewDefinition);

  // Keep the id + default hotkey the scaffold/ribbon already reference.
  app.commands.register({
    id: 'global-search:open',
    name: 'Search: Search in all files',
    icon: 'search',
    hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'F' }],
    callback: () => openGlobalSearch(app),
  });

  // Open search seeded with a query. Two channels, in priority order:
  //  1. W5c hand-off (state.query): the caller seeds `state.query` onto the
  //     search leaf via setLeafState, then dispatches this command (the Tags
  //     pane does exactly this — see .build/reports/w5c-panes.md). The command
  //     runs synchronously BEFORE React flushes the view's effects, so it must
  //     consume the pending leaf query itself or the selection fallback below
  //     would clobber it. The view's own effect covers the command-less
  //     fallback path (setLeafState + revealSidebarView only).
  //  2. Active editor selection, when no leaf query is pending.
  app.commands.register({
    id: 'global-search:open-with-query',
    name: 'Search: Open search with the current selection',
    icon: 'search',
    callback: () => {
      const pending = consumePendingLeafQuery(app);
      if (pending !== null) {
        openGlobalSearch(app, pending);
        return;
      }
      const selection = app.getActiveEditor()?.getSelectionText()?.trim();
      openGlobalSearch(app, selection && selection.length > 0 ? selection : undefined);
    },
  });
}

// Re-export the public engine so `@/features/search` is a complete entry too.
export { parseQuery, runSearch, explainQuery, renderQueryBlock } from './query';
export { openGlobalSearch } from './search-store';
