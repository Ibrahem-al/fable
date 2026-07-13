/**
 * File explorer — OWNER: W3c workspace-shell (digest-ui §3).
 * Real vault tree with the power features: full context menu (new note/folder/
 * canvas, rename inline, delete-to-trash, duplicate, copy path/link, open in
 * new tab/split), drag-drop move (vault.rename), 6 sort orders, collapse/expand
 * all, and reveal-active-file. Live-updates via vault events.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { ArrowUpDown, ChevronsDownUp, Copy, FolderInput, Locate, SquareArrowOutUpRight } from 'lucide-react';
import type { TAbstractFile, TFile, TFolder, ViewDefinition, ViewProps } from '@/core/types';
import { joinPath, parentPath, pathExtension, pathName } from '@/core/paths';
import { useApp } from '@/ui/app-context';
import { Icon } from '@/ui/icon';
import type { App } from '@/core/types';
import type { WorkspaceService } from '../index';
import type { MenuItem } from '../workspace-store';
import { SORT_LABELS, useExplorerStore } from '../explorer-store';
import type { SortMode } from '../explorer-store';
import { renameFile } from '../rename';
import { menuFromEvent } from './menu';

/** The file/folder currently being dragged inside the tree. */
let dragNavPath: string | null = null;

/** Append feature-contributed menu items (W6 onFileMenu), separated from the built-ins. */
function appendContributedItems(items: MenuItem[], contributed: MenuItem[]): void {
  if (contributed.length === 0) return;
  items.push({ separator: true }, ...contributed);
}

function useVaultVersion(app: App): number {
  return useSyncExternalStore(
    (cb) => app.vault.on('tree-changed', cb),
    () => app.vault.treeVersion(),
  );
}

function useActiveFile(app: App): string | null {
  const [active, setActive] = useState<string | null>(app.workspace.getActiveFile());
  useEffect(() => app.workspace.on('file-open', (p) => setActive(p)), [app]);
  return active;
}

function allFolderPaths(root: TFolder, app: App): string[] {
  const out: string[] = [];
  const walk = (folder: TFolder): void => {
    for (const p of folder.children) {
      const f = app.vault.getAbstractFileByPath(p);
      if (f && f.kind === 'folder') {
        out.push(f.path);
        walk(f);
      }
    }
  };
  walk(root);
  return out;
}

function compareFiles(a: TFile, b: TFile, mode: SortMode): number {
  switch (mode) {
    case 'name-asc':
      return a.name.localeCompare(b.name);
    case 'name-desc':
      return b.name.localeCompare(a.name);
    case 'mtime-desc':
      return b.stat.mtime - a.stat.mtime || a.name.localeCompare(b.name);
    case 'mtime-asc':
      return a.stat.mtime - b.stat.mtime || a.name.localeCompare(b.name);
    case 'ctime-desc':
      return b.stat.ctime - a.stat.ctime || a.name.localeCompare(b.name);
    case 'ctime-asc':
      return a.stat.ctime - b.stat.ctime || a.name.localeCompare(b.name);
  }
}

function FileExplorerComponent(_props: ViewProps) {
  const app = useApp();
  const ws = app.workspace as WorkspaceService;
  useVaultVersion(app);
  const activeFile = useActiveFile(app);
  const sort = useExplorerStore((s) => s.sort);
  const setSort = useExplorerStore((s) => s.setSort);
  const revealNonce = useExplorerStore((s) => s.revealNonce);
  const collapseNonce = useExplorerStore((s) => s.collapseNonce);
  const expandNonce = useExplorerStore((s) => s.expandNonce);

  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [rename, setRename] = useState<{ path: string; value: string } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const treeRef = useRef<HTMLDivElement | null>(null);

  const toggle = (path: string): void =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  // Collapse-all / expand-all signals.
  useEffect(() => {
    if (collapseNonce > 0) setCollapsed(new Set(allFolderPaths(app.vault.getRoot(), app)));
  }, [collapseNonce, app]);
  useEffect(() => {
    if (expandNonce > 0) setCollapsed(new Set());
  }, [expandNonce]);

  // Reveal-active-file: expand ancestors then scroll into view.
  const revealPath = useExplorerStore((s) => s.revealPath);
  useEffect(() => {
    if (revealNonce === 0 || !revealPath) return;
    const ancestors: string[] = [];
    let p = parentPath(revealPath);
    while (p && p !== '') {
      ancestors.push(p);
      p = parentPath(p);
    }
    setCollapsed((prev) => {
      const next = new Set(prev);
      for (const a of ancestors) next.delete(a);
      return next;
    });
    requestAnimationFrame(() => {
      const el = treeRef.current?.querySelector<HTMLElement>(
        `[data-path="${CSS.escape(revealPath)}"]`,
      );
      el?.scrollIntoView({ block: 'nearest' });
    });
  }, [revealNonce, revealPath]);

  /* -- operations ----------------------------------------------------------- */

  const startRename = (file: TAbstractFile): void => {
    const display = file.kind === 'file' && file.extension === 'md' ? file.basename : file.name;
    setRename({ path: file.path, value: display });
  };

  const commitRename = async (): Promise<void> => {
    if (!rename) return;
    const file = app.vault.getAbstractFileByPath(rename.path);
    const value = rename.value;
    setRename(null);
    // Shared safe-rename path (extension re-add, case-only self-rename allowed,
    // link update + pane retarget). Same helper the inline title + palette use.
    if (file) await renameFile(app, file, value);
  };

  const duplicate = async (file: TFile): Promise<void> => {
    const parent = file.parent ?? '';
    const stem = file.extension ? file.basename : file.name;
    const ext = file.extension ? `.${file.extension}` : '';
    let candidate = joinPath(parent, `${stem} 1${ext}`);
    let n = 1;
    while (app.vault.getAbstractFileByPath(candidate)) {
      n += 1;
      candidate = joinPath(parent, `${stem} ${n}${ext}`);
    }
    try {
      const content = await app.vault.read(file);
      await app.vault.create(candidate, content);
    } catch (err) {
      console.error('[fable] duplicate failed', err);
    }
  };

  const newNoteIn = async (folder: string): Promise<void> => {
    let base = joinPath(folder, 'Untitled.md');
    let n = 0;
    while (app.vault.getAbstractFileByPath(base)) {
      n += 1;
      base = joinPath(folder, `Untitled ${n}.md`);
    }
    const file = await app.vault.create(base, '');
    app.workspace.openFile(file.path, { active: true });
    startRename(file);
  };

  const newFolderIn = async (folder: string): Promise<void> => {
    let base = joinPath(folder, 'Untitled');
    let n = 0;
    while (app.vault.getAbstractFileByPath(base)) {
      n += 1;
      base = joinPath(folder, `Untitled ${n}`);
    }
    const created = await app.vault.createFolder(base);
    startRename(created);
  };

  const moveInto = async (sourcePath: string, destFolder: string): Promise<void> => {
    const file = app.vault.getAbstractFileByPath(sourcePath);
    if (!file) return;
    if ((file.parent ?? '') === destFolder) return; // already there
    // Guard: never move a folder into itself or a descendant.
    if (file.kind === 'folder' && (destFolder === file.path || destFolder.startsWith(file.path + '/')))
      return;
    const newPath = joinPath(destFolder, file.name);
    if (app.vault.getAbstractFileByPath(newPath)) return;
    try {
      await app.vault.rename(file, newPath);
    } catch (err) {
      console.error('[fable] move failed', err);
    }
  };

  const copyLink = (file: TFile): void => {
    const linktext = app.metadataCache.fileToLinktext(file, '', true);
    void navigator.clipboard?.writeText(`[[${linktext}]]`);
  };

  /* -- context menus -------------------------------------------------------- */

  const fileMenu = (e: React.MouseEvent, file: TFile): void => {
    e.preventDefault();
    const items: MenuItem[] = [
      {
        label: 'Open in new tab',
        iconNode: <SquareArrowOutUpRight size={15} strokeWidth={1.75} />,
        onClick: () => app.workspace.openFile(file.path, { newTab: true, active: true }),
      },
      {
        label: 'Open to the right',
        onClick: () => app.workspace.openFile(file.path, { split: 'right', active: true }),
      },
      { separator: true },
      { label: 'Rename…', icon: 'square-pen', onClick: () => startRename(file) },
      { label: 'Make a copy', iconNode: <Copy size={15} strokeWidth={1.75} />, onClick: () => void duplicate(file) },
      { label: 'Delete', icon: 'trash-2', danger: true, onClick: () => void app.vault.delete(file) },
      { separator: true },
      { label: 'Copy link', icon: 'link', onClick: () => copyLink(file) },
      { label: 'Copy path', iconNode: <Copy size={15} strokeWidth={1.75} />, onClick: () => void navigator.clipboard?.writeText(file.path) },
    ];
    appendContributedItems(items, ws.buildFileMenuItems(file, 'file-explorer'));
    menuFromEvent({ clientX: e.clientX, clientY: e.clientY }, items);
  };

  const folderMenu = (e: React.MouseEvent, folder: TFolder): void => {
    e.preventDefault();
    const items: MenuItem[] = [
      { label: 'New note', icon: 'file-plus', onClick: () => void newNoteIn(folder.path) },
      { label: 'New folder', icon: 'folder-plus', onClick: () => void newFolderIn(folder.path) },
      { label: 'New canvas', icon: 'layout-grid', onClick: () => void app.commands.execute('canvas:new-file') },
      { separator: true },
      { label: 'Rename…', icon: 'square-pen', onClick: () => startRename(folder) },
      { label: 'Delete', icon: 'trash-2', danger: true, onClick: () => void app.vault.delete(folder) },
      { separator: true },
      { label: 'Copy path', iconNode: <FolderInput size={15} strokeWidth={1.75} />, onClick: () => void navigator.clipboard?.writeText(folder.path) },
    ];
    appendContributedItems(items, ws.buildFileMenuItems(folder, 'file-explorer'));
    menuFromEvent({ clientX: e.clientX, clientY: e.clientY }, items);
  };

  const sortMenu = (e: React.MouseEvent): void => {
    e.preventDefault();
    const items: MenuItem[] = (Object.keys(SORT_LABELS) as SortMode[]).map((m) => ({
      label: SORT_LABELS[m],
      checked: sort === m,
      onClick: () => setSort(m),
    }));
    menuFromEvent({ clientX: e.clientX, clientY: e.clientY }, items);
  };

  /* -- rendering ------------------------------------------------------------ */

  const renameInput = (file: TAbstractFile): ReactNode => (
    <input
      className="fable-nav-rename"
      autoFocus
      value={rename?.value ?? ''}
      onChange={(ev) => setRename((r) => (r ? { ...r, value: ev.target.value } : r))}
      onClick={(ev) => ev.stopPropagation()}
      onKeyDown={(ev) => {
        if (ev.key === 'Enter') void commitRename();
        else if (ev.key === 'Escape') setRename(null);
      }}
      onBlur={() => void commitRename()}
      onFocus={(ev) => {
        const dot = file.kind === 'file' && file.extension === 'md' ? -1 : ev.target.value.lastIndexOf('.');
        ev.target.setSelectionRange(0, dot === -1 ? ev.target.value.length : dot);
      }}
    />
  );

  const renderFolder = (folder: TFolder, depth: number): ReactNode => {
    const children = folder.children
      .map((p) => app.vault.getAbstractFileByPath(p))
      .filter((f): f is TAbstractFile => f !== null);
    const folders = children
      .filter((c): c is TFolder => c.kind === 'folder')
      .sort((a, b) => (sort === 'name-desc' ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name)));
    const files = children.filter((c): c is TFile => c.kind === 'file').sort((a, b) => compareFiles(a, b, sort));
    const isRoot = folder.path === '';
    const isDropTarget = dropTarget === folder.path;

    return (
      <div key={folder.path || '/'}>
        {!isRoot && (
          <div
            className={`fable-nav-item is-folder${isDropTarget ? ' is-drop-target' : ''}`}
            style={{ paddingInlineStart: depth * 14 }}
            data-path={folder.path}
            draggable={rename?.path !== folder.path}
            onClick={() => toggle(folder.path)}
            onContextMenu={(e) => folderMenu(e, folder)}
            onDragStart={(e) => {
              dragNavPath = folder.path;
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', folder.path);
            }}
            onDragEnd={() => {
              dragNavPath = null;
            }}
            onDragOver={(e) => {
              if (dragNavPath && dragNavPath !== folder.path) {
                e.preventDefault();
                e.stopPropagation();
                setDropTarget(folder.path);
              }
            }}
            onDragLeave={() => setDropTarget((t) => (t === folder.path ? null : t))}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDropTarget(null);
              if (dragNavPath) void moveInto(dragNavPath, folder.path);
            }}
          >
            <span className="fable-nav-chevron">
              <Icon name={collapsed.has(folder.path) ? 'chevron-right' : 'chevron-down'} size={14} />
            </span>
            {rename?.path === folder.path ? (
              renameInput(folder)
            ) : (
              <span className="fable-nav-name">{folder.name}</span>
            )}
          </div>
        )}
        {(isRoot || !collapsed.has(folder.path)) && (
          <div>
            {folders.map((f) => renderFolder(f, depth + 1))}
            {files.map((f) => {
              const isActive = activeFile === f.path;
              return (
                <div
                  key={f.path}
                  className={`fable-nav-item is-file${isActive ? ' is-active' : ''}`}
                  style={{ paddingInlineStart: depth * 14 + 16 }}
                  data-path={f.path}
                  draggable={rename?.path !== f.path}
                  onClick={(e) =>
                    app.workspace.openFile(f.path, e.ctrlKey || e.metaKey ? { newTab: true, active: true } : {})
                  }
                  onContextMenu={(e) => fileMenu(e, f)}
                  onDragStart={(e) => {
                    dragNavPath = f.path;
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', f.path);
                  }}
                  onDragEnd={() => {
                    dragNavPath = null;
                  }}
                  title={f.path}
                >
                  {rename?.path === f.path ? (
                    renameInput(f)
                  ) : (
                    <>
                      <span className="fable-nav-name">{f.extension === 'md' ? f.basename : f.name}</span>
                      {f.extension !== 'md' && <span className="fable-nav-tag">{f.extension}</span>}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const rootDropProps = {
    onDragOver: (e: React.DragEvent) => {
      if (dragNavPath) {
        e.preventDefault();
        setDropTarget('');
      }
    },
    onDragLeave: () => setDropTarget((t) => (t === '' ? null : t)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDropTarget(null);
      if (dragNavPath) void moveInto(dragNavPath, '');
    },
  };

  return (
    <div className="fable-file-explorer">
      <div className="fable-pane-header">
        <span className="fable-pane-title">Files</span>
        <div className="fable-pane-actions">
          <button className="fable-icon-btn" title="New note" onClick={() => void newNoteIn('')}>
            <Icon name="file-plus" size={16} />
          </button>
          <button className="fable-icon-btn" title="New folder" onClick={() => void newFolderIn('')}>
            <Icon name="folder-plus" size={16} />
          </button>
          <button className="fable-icon-btn" title="Change sort order" onClick={sortMenu}>
            <ArrowUpDown size={15} strokeWidth={1.75} />
          </button>
          <button
            className="fable-icon-btn"
            title="Collapse all"
            onClick={() => useExplorerStore.getState().collapseAll()}
          >
            <ChevronsDownUp size={15} strokeWidth={1.75} />
          </button>
          <button className="fable-icon-btn" title="Reveal active file" onClick={() => ws.revealActiveFile()}>
            <Locate size={15} strokeWidth={1.75} />
          </button>
        </div>
      </div>
      <div
        className={`fable-nav-tree${dropTarget === '' ? ' is-root-drop' : ''}`}
        ref={treeRef}
        {...rootDropProps}
      >
        {renderFolder(app.vault.getRoot(), 0)}
      </div>
    </div>
  );
}

export const fileExplorerViewDefinition: ViewDefinition = {
  type: 'file-explorer',
  icon: 'folder',
  displayName: 'Files',
  component: FileExplorerComponent,
};
