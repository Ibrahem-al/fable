/**
 * Split / tab-group / leaf rendering — OWNER: W3c workspace-shell.
 *
 * Renders the main-area tree: nested splits with drag-resizable gutters, tab
 * groups with drag-reorder + drag-between-groups + drag-to-split drop zones,
 * per-tab context menus, pinned tabs, and a per-leaf view header.
 */
import { useRef, useState } from 'react';
import { Columns2, Ellipsis, Rows2 } from 'lucide-react';
import type { LeafNode, SplitNode, TabsNode, WorkspaceNode } from '@/core/types';
import { useApp } from '@/ui/app-context';
import { Icon } from '@/ui/icon';
import type { WorkspaceService } from '../index';
import { useWorkspaceStore, resizeSplitChild, findSplit } from '../workspace-store';
import type { MenuItem, SplitSide } from '../workspace-store';
import { startDrag } from '../resize';
import { menuFromEvent } from './menu';
import { ViewHeader } from './view-header';
import { ViewErrorBoundary } from './error-boundary';

/** The tab currently being dragged (module-scoped — one drag at a time). */
let dragLeafId: string | null = null;

function useWs(): WorkspaceService {
  return useApp().workspace as WorkspaceService;
}

/* -- splits ----------------------------------------------------------------- */

export function SplitView({ node }: { node: SplitNode }) {
  // 'vertical' split = vertical dividers = children side-by-side (flex row)
  const row = node.direction === 'vertical';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sizes = node.sizes && node.sizes.length === node.children.length ? node.sizes : null;

  const onGutter = (e: React.PointerEvent, index: number): void => {
    const el = containerRef.current;
    if (!el) return;
    const total = row ? el.clientWidth : el.clientHeight;
    let last = 0;
    startDrag(e, (dx, dy) => {
      const d = row ? dx : dy;
      const deltaPct = ((d - last) / Math.max(1, total)) * 100;
      last = d;
      useWorkspaceStore.getState().mutateLayout((draft) => {
        const s = findSplit(draft, node.id);
        if (s) resizeSplitChild(s, index, deltaPct);
      });
    });
  };

  return (
    <div ref={containerRef} className={`fable-split ${row ? 'is-row' : 'is-column'}`}>
      {node.children.map((child, i) => (
        <FragmentChild
          key={child.id}
          child={child}
          basis={sizes ? sizes[i] : null}
          gutter={i < node.children.length - 1 ? (e) => onGutter(e, i) : null}
          row={row}
        />
      ))}
    </div>
  );
}

function FragmentChild({
  child,
  basis,
  gutter,
  row,
}: {
  child: WorkspaceNode;
  basis: number | null;
  gutter: ((e: React.PointerEvent) => void) | null;
  row: boolean;
}) {
  const style = basis != null ? { flexGrow: 0, flexBasis: `${basis}%` } : undefined;
  return (
    <>
      <div className="fable-pane" style={style}>
        <SplitChild node={child} />
      </div>
      {gutter ? (
        <div
          className={`fable-gutter ${row ? 'is-vertical' : 'is-horizontal'}`}
          onPointerDown={gutter}
          role="separator"
          aria-orientation={row ? 'vertical' : 'horizontal'}
        />
      ) : null}
    </>
  );
}

function SplitChild({ node }: { node: WorkspaceNode }) {
  if (node.type === 'split') return <SplitView node={node} />;
  if (node.type === 'tabs') return <TabGroup node={node} />;
  return <LeafHost leaf={node} header />;
}

/* -- tab group -------------------------------------------------------------- */

export function TabGroup({ node }: { node: TabsNode }) {
  const app = useApp();
  const ws = useWs();
  const activeLeafId = useWorkspaceStore((s) => s.layout.active);
  const showHeader = app.settings.appearance.showViewHeader !== false;
  const [dropZone, setDropZone] = useState<SplitSide | 'center' | null>(null);
  const current = node.children[node.currentTab] ?? node.children[0] ?? null;

  const tabMenu = (e: React.MouseEvent, leaf: LeafNode, index: number): void => {
    e.preventDefault();
    const items: MenuItem[] = [
      { label: 'Close', icon: 'x', onClick: () => ws.closeLeaf(leaf.id) },
      {
        label: 'Close others',
        disabled: node.children.length <= 1,
        onClick: () => ws.closeOthers(leaf.id),
      },
      {
        label: 'Close tabs to the right',
        disabled: index >= node.children.length - 1,
        onClick: () => ws.closeTabsToRight(leaf.id),
      },
      { separator: true },
      { label: leaf.pinned ? 'Unpin' : 'Pin', icon: 'pin', onClick: () => ws.togglePinned(leaf.id) },
      { separator: true },
      {
        label: 'Split right',
        iconNode: <Columns2 size={15} strokeWidth={1.75} />,
        onClick: () => {
          ws.setActiveLeaf(leaf.id);
          ws.splitActiveLeaf('right');
        },
      },
      {
        label: 'Split down',
        iconNode: <Rows2 size={15} strokeWidth={1.75} />,
        onClick: () => {
          ws.setActiveLeaf(leaf.id);
          ws.splitActiveLeaf('down');
        },
      },
    ];
    menuFromEvent({ clientX: e.clientX, clientY: e.clientY }, items);
  };

  const groupMenu = (e: React.MouseEvent): void => {
    e.preventDefault();
    menuFromEvent(
      { clientX: e.clientX, clientY: e.clientY },
      [
        { label: 'New tab', icon: 'plus', onClick: () => ws.newTab() },
        {
          label: 'Split right',
          iconNode: <Columns2 size={15} strokeWidth={1.75} />,
          onClick: () => ws.splitActiveLeaf('right'),
        },
        {
          label: 'Split down',
          iconNode: <Rows2 size={15} strokeWidth={1.75} />,
          onClick: () => ws.splitActiveLeaf('down'),
        },
      ],
    );
  };

  const onTabDrop = (e: React.DragEvent, index: number): void => {
    e.preventDefault();
    e.stopPropagation();
    if (dragLeafId) ws.moveLeafTo(dragLeafId, node.id, index);
  };

  const onZoneDrop = (zone: SplitSide | 'center'): void => {
    if (!dragLeafId) return;
    if (zone === 'center') ws.moveLeafTo(dragLeafId, node.id, node.children.length);
    else ws.splitMoveLeaf(dragLeafId, node.id, zone);
    setDropZone(null);
  };

  return (
    <div className="fable-tab-group">
      <div
        className="fable-tab-bar"
        role="tablist"
        onDragOver={(e) => {
          if (dragLeafId) e.preventDefault();
        }}
        onDrop={(e) => onTabDrop(e, node.children.length)}
      >
        {node.children.map((leaf, i) => {
          const def = app.views.get(leaf.state.type);
          const title = def?.getTitle?.(leaf.state.state) ?? def?.displayName ?? leaf.state.type;
          const isCurrent = i === node.currentTab;
          return (
            <div
              key={leaf.id}
              role="tab"
              aria-selected={isCurrent}
              draggable
              className={`fable-tab${isCurrent ? ' is-active' : ''}${leaf.id === activeLeafId ? ' is-focused' : ''}${leaf.pinned ? ' is-pinned' : ''}`}
              onClick={() => ws.setActiveLeaf(leaf.id)}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  ws.closeLeaf(leaf.id);
                }
              }}
              onContextMenu={(e) => tabMenu(e, leaf, i)}
              onDragStart={(e) => {
                dragLeafId = leaf.id;
                document.body.classList.add('is-dragging-tab');
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', leaf.id);
              }}
              onDragEnd={() => {
                dragLeafId = null;
                document.body.classList.remove('is-dragging-tab');
              }}
              onDragOver={(e) => {
                if (dragLeafId) e.preventDefault();
              }}
              onDrop={(e) => onTabDrop(e, i)}
              title={title}
            >
              {def ? <Icon name={def.icon} size={14} className="fable-tab-icon" /> : null}
              <span className="fable-tab-title">{title}</span>
              {leaf.pinned ? (
                <span
                  className="fable-tab-pin"
                  title="Pinned — click to unpin"
                  onClick={(e) => {
                    e.stopPropagation();
                    ws.togglePinned(leaf.id);
                  }}
                >
                  <Icon name="pin" size={12} />
                </span>
              ) : (
                <span
                  className="fable-tab-close"
                  title="Close tab"
                  onClick={(e) => {
                    e.stopPropagation();
                    ws.closeLeaf(leaf.id);
                  }}
                >
                  <Icon name="x" size={14} />
                </span>
              )}
            </div>
          );
        })}
        <button className="fable-tab-new" title="New tab" onClick={() => ws.newTab()}>
          <Icon name="plus" size={16} />
        </button>
        <span className="fable-tab-bar-spacer" />
        <button className="fable-tab-options" title="Tab group options" onClick={groupMenu}>
          <Ellipsis size={16} strokeWidth={1.75} />
        </button>
      </div>

      <div className="fable-tab-content">
        {current ? <LeafHost leaf={current} header={showHeader} /> : null}
        <div className="fable-drop-zones" aria-hidden>
          {(['left', 'right', 'up', 'down', 'center'] as const).map((zone) => (
            <div
              key={zone}
              className={`fable-drop-zone zone-${zone}${dropZone === zone ? ' is-over' : ''}`}
              onDragOver={(e) => {
                if (!dragLeafId) return;
                e.preventDefault();
                setDropZone(zone);
              }}
              onDragLeave={() => setDropZone((z) => (z === zone ? null : z))}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onZoneDrop(zone);
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/* -- leaf host -------------------------------------------------------------- */

export function LeafHost({ leaf, header = false }: { leaf: LeafNode; header?: boolean }) {
  const app = useApp();
  const ws = useWs();
  const activeLeafId = useWorkspaceStore((s) => s.layout.active);
  const def = app.views.get(leaf.state.type);
  if (!def) {
    return (
      <div className="fable-leaf-wrap">
        {header ? <ViewHeader leaf={leaf} /> : null}
        <div className="fable-view-placeholder">
          <span className="u-muted">
            View type <code>{leaf.state.type}</code> is not registered yet
          </span>
          <span className="u-faint">Its owning module registers it via app.views.register().</span>
        </div>
      </div>
    );
  }
  const Component = def.component;
  return (
    <div
      className="fable-leaf-wrap"
      onMouseDown={() => {
        if (leaf.id !== activeLeafId) ws.setActiveLeaf(leaf.id);
      }}
    >
      {header ? <ViewHeader leaf={leaf} /> : null}
      <div className="fable-leaf" data-view-type={leaf.state.type}>
        <ViewErrorBoundary
          resetKey={`${leaf.id}:${leaf.state.type}:${String(leaf.state.state['file'] ?? '')}`}
          label={def.displayName}
        >
          <Component
            leafId={leaf.id}
            state={leaf.state.state}
            setState={(patch) => app.workspace.setLeafState(leaf.id, patch)}
            active={leaf.id === activeLeafId}
          />
        </ViewErrorBoundary>
      </div>
    </div>
  );
}
