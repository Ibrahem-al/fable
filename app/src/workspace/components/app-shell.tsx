/**
 * App shell — OWNER: W3c workspace-shell.
 * The window frame: ribbon | left sidebar | main splits | right sidebar, with
 * a status bar below and the modal + context-menu layers on top. Collapsed
 * sidebars leave a thin rail to reopen them; sidebar edges are drag-resizable.
 */
import { useEffect, useState } from 'react';
import type { App } from '@/core/types';
import { AppProvider, useApp } from '@/ui/app-context';
import { Ribbon } from './ribbon';
import { CollapsedSidebarRail, Sidebar, SidebarResizeHandle } from './sidebar';
import { SplitView } from './pane-host';
import { StatusBar } from './status-bar';
import { ContextMenuLayer } from './menu';
import { useWorkspaceStore } from '../workspace-store';
import '../workspace.css';

export function AppShell({ app }: { app: App }) {
  return (
    <AppProvider app={app}>
      <ShellInner />
    </AppProvider>
  );
}

/** Re-render on settings changes (view-header visibility, readable line length…). */
function useSettingsVersion(app: App): number {
  const [v, setV] = useState(0);
  useEffect(() => app.settings.on('change', () => setV((n) => n + 1)), [app]);
  return v;
}

function ShellInner() {
  const layout = useWorkspaceStore((s) => s.layout);
  const modals = useWorkspaceStore((s) => s.modals);
  const removeModal = useWorkspaceStore((s) => s.removeModal);
  const app = useApp();
  useSettingsVersion(app);

  return (
    <div className="fable-app">
      <div className="fable-workspace">
        <Ribbon />
        {layout.left.collapsed ? (
          <CollapsedSidebarRail side="left" />
        ) : (
          <>
            <Sidebar side="left" node={layout.left} />
            <SidebarResizeHandle side="left" />
          </>
        )}
        <main className="fable-main">
          <SplitView node={layout.main} />
        </main>
        {layout.right.collapsed ? (
          <CollapsedSidebarRail side="right" />
        ) : (
          <>
            <SidebarResizeHandle side="right" />
            <Sidebar side="right" node={layout.right} />
          </>
        )}
      </div>
      <StatusBar />
      <ContextMenuLayer />
      {modals.map((m) => (
        <div key={m.id} className="fable-modal-scrim" onClick={() => removeModal(m.id)}>
          <div className="fable-modal" onClick={(e) => e.stopPropagation()}>
            {m.render(() => removeModal(m.id))}
          </div>
        </div>
      ))}
    </div>
  );
}
