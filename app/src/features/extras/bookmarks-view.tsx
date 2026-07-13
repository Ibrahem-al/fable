/**
 * Bookmarks sidebar view (type `bookmarks`) — OWNER: W5g extras.
 *
 * Lists bookmarked files / folders / searches / headings / blocks / urls,
 * organised into collapsible groups. Click opens the target; a per-row menu
 * renames, reorders, moves between groups, or removes. Reordering uses explicit
 * menu actions rather than drag-and-drop (no shared DnD primitive is exposed to
 * features — see the W5g report). Data + persistence live in bookmarks-store.
 */
import { useEffect, useRef, useState } from 'react';
import type { App, ViewDefinition, ViewProps } from '@/core/types';
import { pathBasename, pathName } from '@/core/paths';
import { useApp } from '@/ui/app-context';
import { Icon } from '@/ui/icon';
import { getBookmarksStore, type BookmarkItem, type BookmarksStore } from './bookmarks-store';

/* -- labels + icons ---------------------------------------------------------- */

function subpathLabel(subpath: string | undefined): string {
  if (!subpath) return '';
  return subpath.replace(/^#\^?/, '');
}

function itemLabel(item: BookmarkItem): string {
  if (item.title && item.title.trim()) return item.title;
  switch (item.type) {
    case 'file':
      return item.path ? pathBasename(item.path) : 'File';
    case 'folder':
      return item.path ? pathName(item.path) || item.path : 'Folder';
    case 'heading':
    case 'block':
      return `${item.path ? pathBasename(item.path) : ''} › ${subpathLabel(item.subpath)}`;
    case 'search':
      return item.query ? item.query : 'Search';
    case 'url':
      return item.url ?? 'Link';
    case 'graph':
      return 'Graph';
    case 'group':
      return 'Group';
    default:
      return String(item.type);
  }
}

function itemIcon(type: string): string {
  switch (type) {
    case 'file':
      return 'file-text';
    case 'folder':
      return 'folder';
    case 'heading':
    case 'block':
      return 'hash';
    case 'search':
      return 'search';
    case 'url':
      return 'link';
    case 'graph':
      return 'network';
    case 'group':
      return 'folder';
    default:
      return 'star';
  }
}

/* -- open behaviour ---------------------------------------------------------- */

function openBookmark(app: App, item: BookmarkItem): void {
  switch (item.type) {
    case 'file':
      if (item.path) app.workspace.openFile(item.path, { active: true });
      break;
    case 'heading':
    case 'block':
      if (item.path) void app.workspace.openLinkText(`${item.path}${item.subpath ?? ''}`, '', { active: true });
      break;
    case 'folder':
      app.workspace.revealSidebarView('file-explorer');
      break;
    case 'search': {
      // Best-effort: seed the search leaf's query, then reveal it. When W5a lands
      // and reads state.query, the saved query runs; today it reveals search.
      const leaf = app.workspace.getLeavesOfType('search')[0];
      if (leaf) app.workspace.setLeafState(leaf.id, { query: item.query ?? '' });
      app.workspace.revealSidebarView('search');
      void app.commands.execute('global-search:open-with-query');
      break;
    }
    case 'graph':
      void app.commands.execute('graph:open');
      break;
    case 'url':
      if (item.url) window.open(item.url, '_blank', 'noopener');
      break;
  }
}

/* -- context menu (self-contained; features don't import the shell menu) ----- */

interface MenuAction {
  label: string;
  danger?: boolean;
  onClick: () => void;
}

interface MenuState {
  x: number;
  y: number;
  actions: MenuAction[];
}

function RowMenu({ menu, onClose }: { menu: MenuState; onClose: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    const id = window.setTimeout(() => {
      window.addEventListener('mousedown', onDown, true);
      window.addEventListener('keydown', onKey, true);
    }, 0);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);

  const left = Math.min(menu.x, window.innerWidth - 200);
  const top = Math.min(menu.y, window.innerHeight - menu.actions.length * 30 - 8);
  return (
    <div ref={ref} className="fable-bookmark-menu" style={{ left: Math.max(4, left), top: Math.max(4, top) }} role="menu">
      {menu.actions.map((a, i) => (
        <button
          key={i}
          type="button"
          role="menuitem"
          className={`fable-bookmark-menu-item${a.danger ? ' is-danger' : ''}`}
          onClick={() => {
            onClose();
            a.onClick();
          }}
        >
          {a.label}
        </button>
      ))}
    </div>
  );
}

/* -- view -------------------------------------------------------------------- */

function useStoreVersion(store: BookmarksStore | null): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!store) return;
    return store.on('change', () => setV((n) => n + 1));
  }, [store]);
  return v;
}

function useActiveFile(app: App): string | null {
  const [active, setActive] = useState<string | null>(app.workspace.getActiveFile());
  useEffect(() => app.workspace.on('file-open', (p) => setActive(p)), [app]);
  return active;
}

function BookmarksComponent(_props: ViewProps) {
  const app = useApp();
  const store = getBookmarksStore(app);
  useStoreVersion(store);
  const activeFile = useActiveFile(app);

  const [collapsed, setCollapsed] = useState<ReadonlySet<BookmarkItem>>(new Set());
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [renaming, setRenaming] = useState<{ item: BookmarkItem; value: string } | null>(null);
  const [creatingGroup, setCreatingGroup] = useState<string | null>(null);

  if (!store) {
    return <div className="fable-view-placeholder"><span className="u-muted">Bookmarks unavailable</span></div>;
  }

  const items = store.getItems();
  const isActiveBookmarked = activeFile ? store.isFileBookmarked(activeFile) : false;

  const toggleCollapse = (group: BookmarkItem): void =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });

  const commitRename = (): void => {
    if (renaming) {
      const value = renaming.value.trim();
      if (value) store.rename(renaming.item, value);
      setRenaming(null);
    }
  };

  const openMenu = (e: React.MouseEvent, item: BookmarkItem): void => {
    e.preventDefault();
    e.stopPropagation();
    const groups = store.getGroups().filter((g) => g !== item);
    const actions: MenuAction[] = [
      { label: 'Open', onClick: () => openBookmark(app, item) },
      { label: 'Rename', onClick: () => setRenaming({ item, value: itemLabel(item) }) },
      { label: 'Move up', onClick: () => store.reorder(item, -1) },
      { label: 'Move down', onClick: () => store.reorder(item, 1) },
      ...groups.map((g) => ({ label: `Move to "${itemLabel(g)}"`, onClick: () => store.moveToGroup(item, g) })),
      { label: 'Move to top level', onClick: () => store.moveToGroup(item, null) },
      { label: 'Remove', danger: true, onClick: () => store.remove(item) },
    ];
    setMenu({ x: e.clientX, y: e.clientY, actions });
  };

  const renderRow = (item: BookmarkItem, depth: number): React.ReactNode => {
    const isGroup = item.type === 'group';
    const isCollapsed = collapsed.has(item);
    const renamingThis = renaming?.item === item;
    return (
      <div key={keyFor(item)}>
        <div
          className={`fable-nav-item fable-bookmark-item${isGroup ? ' is-group' : ''}`}
          style={{ paddingInlineStart: depth * 14 + 6 }}
          onClick={() => (isGroup ? toggleCollapse(item) : openBookmark(app, item))}
          onContextMenu={(e) => openMenu(e, item)}
          title={item.type === 'url' ? item.url : item.path}
        >
          {isGroup ? (
            <span className="fable-nav-chevron">
              <Icon name={isCollapsed ? 'chevron-right' : 'chevron-down'} size={14} />
            </span>
          ) : (
            <Icon name={itemIcon(String(item.type))} size={15} className="fable-bookmark-icon" />
          )}
          {renamingThis ? (
            <input
              className="fable-nav-rename"
              autoFocus
              value={renaming!.value}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setRenaming((r) => (r ? { ...r, value: e.target.value } : r))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
                else if (e.key === 'Escape') setRenaming(null);
              }}
              onBlur={commitRename}
            />
          ) : (
            <span className="fable-bookmark-label">{itemLabel(item)}</span>
          )}
          <button
            className="fable-bookmark-more"
            title="More options"
            onClick={(e) => openMenu(e, item)}
          >
            <Icon name="chevron-down" size={13} />
          </button>
        </div>
        {isGroup && !isCollapsed && Array.isArray(item.items) ? (
          <div>{item.items.map((child) => renderRow(child, depth + 1))}</div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="fable-bookmarks-view">
      <div className="fable-pane-header">
        <span className="fable-pane-title">Bookmarks</span>
        <div className="fable-pane-actions">
          <button
            className={`fable-icon-btn${isActiveBookmarked ? ' is-active' : ''}`}
            title={isActiveBookmarked ? 'Remove bookmark for current file' : 'Bookmark current file'}
            disabled={!activeFile}
            onClick={() => {
              if (activeFile) store.toggleFile(activeFile);
            }}
          >
            <Icon name="star" size={16} />
          </button>
          <button
            className="fable-icon-btn"
            title="New group"
            onClick={() => setCreatingGroup('')}
          >
            <Icon name="folder-plus" size={16} />
          </button>
        </div>
      </div>

      <div className="fable-nav-tree">
        {creatingGroup !== null ? (
          <div className="fable-nav-item" style={{ paddingInlineStart: 6 }}>
            <Icon name="folder" size={15} className="fable-bookmark-icon" />
            <input
              className="fable-nav-rename"
              autoFocus
              placeholder="Group name…"
              value={creatingGroup}
              onChange={(e) => setCreatingGroup(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const name = creatingGroup.trim();
                  if (name) store.createGroup(name);
                  setCreatingGroup(null);
                } else if (e.key === 'Escape') {
                  setCreatingGroup(null);
                }
              }}
              onBlur={() => {
                const name = creatingGroup.trim();
                if (name) store.createGroup(name);
                setCreatingGroup(null);
              }}
            />
          </div>
        ) : null}

        {items.length === 0 && creatingGroup === null ? (
          <div className="fable-bookmarks-empty u-faint">
            No bookmarks yet. Use the star to bookmark the current file, or bookmark a search.
          </div>
        ) : (
          items.map((item) => renderRow(item, 0))
        )}
      </div>

      {menu ? <RowMenu menu={menu} onClose={() => setMenu(null)} /> : null}
    </div>
  );
}

/** Stable-ish React key: ctime + type + target (bookmarks lack real ids). */
function keyFor(item: BookmarkItem): string {
  return `${item.type}:${item.ctime ?? ''}:${item.path ?? item.query ?? item.url ?? item.title ?? ''}`;
}

export const bookmarksViewDefinition: ViewDefinition = {
  type: 'bookmarks',
  icon: 'star',
  displayName: 'Bookmarks',
  component: BookmarksComponent,
};
