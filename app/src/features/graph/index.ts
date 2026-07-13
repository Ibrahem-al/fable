/**
 * Graph module — OWNER: W5b graph.
 *
 * Registers the global `graph` and `localgraph` views (d3-force + canvas 2D,
 * data contract in graph-data.ts) and their open commands. The graph ribbon
 * action is already in the workspace default ribbon, keyed to `graph:open`.
 */
import type { App } from '@/core/types';
import { GlobalGraphViewLazy, LocalGraphViewLazy } from './lazy-views';

export function registerGraphModule(app: App): void {
  app.views.register({
    type: 'graph',
    icon: 'network',
    displayName: 'Graph view',
    component: GlobalGraphViewLazy,
  });
  app.views.register({
    type: 'localgraph',
    icon: 'network',
    displayName: 'Local graph',
    component: LocalGraphViewLazy,
  });

  app.commands.register({
    id: 'graph:open',
    name: 'Graph view: Open graph view',
    icon: 'network',
    callback: () => app.workspace.openView('graph'),
  });
  app.commands.register({
    id: 'graph:open-local',
    name: 'Graph view: Open local graph',
    icon: 'network',
    // Capture the active file NOW: once the localgraph leaf is focused it becomes
    // the active leaf and getActiveFile() would return null.
    callback: () => app.workspace.openView('localgraph', { file: app.workspace.getActiveFile() }),
  });
}
