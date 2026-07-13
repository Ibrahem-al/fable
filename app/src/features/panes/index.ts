/**
 * Sidebar panes module — OWNER: W5c panes.
 *
 * Registers the four knowledge-navigation views (ids fixed by the default
 * layout / core/types.ts): `backlink`, `outgoing-link`, `tag`, `outline`.
 * Data comes exclusively through `app.metadataCache` + `app.workspace`; the only
 * vault write is the Backlinks "Link" action (via vault.process). See the
 * per-file headers and .build/reports/w5c-panes.md for the contract mapping.
 */
import type { App } from '@/core/types';
import { backlinksViewDefinition } from './backlinks-view';
import { outgoingViewDefinition } from './outgoing-view';
import { tagsViewDefinition } from './tags-view';
import { outlineViewDefinition } from './outline-view';
import './panes.css';

export function registerPanesModule(app: App): void {
  app.views.register(backlinksViewDefinition);
  app.views.register(outgoingViewDefinition);
  app.views.register(tagsViewDefinition);
  app.views.register(outlineViewDefinition);

  // Palette/command surfaces for reaching each pane. `backlink`, `outline` and
  // `tag` sit in the default right sidebar; `outgoing-link` is registered but
  // not in the default layout, so it opens in the main area (integrator request:
  // add `outgoing-link` to the default right sidebar — see report).
  app.commands.register({
    id: 'backlink:open',
    name: 'Backlinks: Show backlinks',
    icon: 'link',
    callback: () => app.workspace.revealSidebarView('backlink'),
  });
  app.commands.register({
    id: 'outgoing-link:open',
    name: 'Outgoing links: Show outgoing links',
    icon: 'arrow-right',
    callback: () => app.workspace.openView('outgoing-link'),
  });
  app.commands.register({
    id: 'tag:open',
    name: 'Tags: Show tags',
    icon: 'tag',
    callback: () => app.workspace.revealSidebarView('tag'),
  });
  app.commands.register({
    id: 'outline:open',
    name: 'Outline: Show outline',
    icon: 'list',
    callback: () => app.workspace.revealSidebarView('outline'),
  });
}
