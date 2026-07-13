/**
 * Sidebar — OWNER: W3c workspace-shell.
 * One sidebar region: an icon tab strip + the active panel, drag-resizable via
 * an edge handle (SidebarResizeHandle, mounted by the app shell).
 */
import type { SidebarNode } from '@/core/types';
import { useApp } from '@/ui/app-context';
import { Icon } from '@/ui/icon';
import { PanelLeftClose, PanelRightClose } from 'lucide-react';
import type { WorkspaceService } from '../index';
import { firstTabsNode, useWorkspaceStore } from '../workspace-store';
import { startDrag } from '../resize';
import { LeafHost } from './pane-host';

function useWs(): WorkspaceService {
  return useApp().workspace as WorkspaceService;
}

export function Sidebar({ side, node }: { side: 'left' | 'right'; node: SidebarNode }) {
  const ws = useWs();
  const app = useApp();
  const tabs = firstTabsNode(node);
  if (!tabs) return null;
  const current = tabs.children[tabs.currentTab] ?? tabs.children[0] ?? null;
  const CollapseIcon = side === 'left' ? PanelLeftClose : PanelRightClose;
  return (
    <aside className={`fable-sidebar mod-${side}`} style={{ width: node.width }}>
      <div className="fable-sidebar-tabs" role="tablist">
        {side === 'right' ? (
          <button
            className="fable-sidebar-collapse"
            title="Collapse right sidebar"
            onClick={() => ws.toggleSidebar(side)}
          >
            <CollapseIcon size={16} strokeWidth={1.75} />
          </button>
        ) : null}
        {tabs.children.map((leaf) => {
          const def = app.views.get(leaf.state.type);
          const isCurrent = current?.id === leaf.id;
          return (
            <button
              key={leaf.id}
              role="tab"
              aria-selected={isCurrent}
              // Stable accessible name: leaf.state.type is always defined, so the
              // label never flickers to null while the view def resolves (P2-3).
              aria-label={def?.displayName ?? leaf.state.type}
              className={`fable-sidebar-tab${isCurrent ? ' is-active' : ''}`}
              title={def?.displayName ?? leaf.state.type}
              onClick={() => ws.setActiveLeaf(leaf.id)}
            >
              <Icon name={def?.icon ?? 'file'} size={16} />
            </button>
          );
        })}
        <span className="fable-sidebar-spacer" />
        {side === 'left' ? (
          <button
            className="fable-sidebar-collapse"
            title="Collapse left sidebar"
            onClick={() => ws.toggleSidebar(side)}
          >
            <CollapseIcon size={16} strokeWidth={1.75} />
          </button>
        ) : null}
      </div>
      <div className="fable-sidebar-content">{current ? <LeafHost leaf={current} /> : null}</div>
    </aside>
  );
}

/** Drag handle on a sidebar's inner edge; mounted between sidebar and main. */
export function SidebarResizeHandle({ side }: { side: 'left' | 'right' }) {
  const ws = useWs();
  const node = useWorkspaceStore((s) => (side === 'left' ? s.layout.left : s.layout.right));
  const onDown = (e: React.PointerEvent): void => {
    const startWidth = node.width;
    startDrag(e, (dx) => {
      const delta = side === 'left' ? dx : -dx;
      ws.setSidebarWidth(side, startWidth + delta);
    });
  };
  return (
    <div
      className={`fable-resize-handle mod-${side}`}
      onPointerDown={onDown}
      role="separator"
      aria-orientation="vertical"
      title="Drag to resize"
    />
  );
}

/** Thin rail shown when a sidebar is collapsed; click to reopen it. */
export function CollapsedSidebarRail({ side }: { side: 'left' | 'right' }) {
  const ws = useWs();
  const Chevron = side === 'left' ? PanelLeftClose : PanelRightClose;
  return (
    <button
      className={`fable-sidebar-rail mod-${side}`}
      title={`Expand ${side} sidebar`}
      onClick={() => ws.toggleSidebar(side)}
    >
      <Chevron size={16} strokeWidth={1.75} />
    </button>
  );
}
