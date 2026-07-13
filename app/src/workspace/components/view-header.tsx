/**
 * View header — OWNER: W3c workspace-shell (digest-ui §1.1/1.2).
 * Per-leaf header in the main area: back/forward nav, view title, view actions
 * (Reading/Editing toggle for markdown) and a More-options (⋯) menu. Honors the
 * appearance "show view header" setting.
 */
import { Columns2, Copy, Ellipsis, Locate, Rows2 } from 'lucide-react';
import type { LeafNode } from '@/core/types';
import { useApp } from '@/ui/app-context';
import { Icon } from '@/ui/icon';
import type { WorkspaceService } from '../index';
import { useWorkspaceStore } from '../workspace-store';
import type { MenuItem } from '../workspace-store';
import { canGoBack, canGoForward } from '../history';
import { menuFromEvent } from './menu';

export function ViewHeader({ leaf }: { leaf: LeafNode }) {
  const app = useApp();
  const ws = app.workspace as WorkspaceService;
  const history = useWorkspaceStore((s) => s.histories[leaf.id]);
  const def = app.views.get(leaf.state.type);
  const title = def?.getTitle?.(leaf.state.state) ?? def?.displayName ?? leaf.state.type;
  const filePath = typeof leaf.state.state['file'] === 'string' ? (leaf.state.state['file'] as string) : null;
  const isMarkdown = leaf.state.type === 'markdown';
  const reading = leaf.state.state['mode'] === 'preview';

  const back = canGoBack(history);
  const forward = canGoForward(history);

  const toggleMode = (): void => {
    ws.setActiveLeaf(leaf.id);
    ws.setLeafState(leaf.id, { mode: reading ? 'source' : 'preview' });
  };

  const openMore = (e: React.MouseEvent): void => {
    e.preventDefault();
    const items: MenuItem[] = [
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
      {
        label: leaf.pinned ? 'Unpin' : 'Pin',
        icon: 'pin',
        onClick: () => ws.togglePinned(leaf.id),
      },
      { separator: true },
    ];
    if (filePath) {
      items.push(
        {
          label: 'Reveal file in navigation',
          iconNode: <Locate size={15} strokeWidth={1.75} />,
          onClick: () => {
            ws.setActiveLeaf(leaf.id);
            ws.revealActiveFile();
          },
        },
        {
          label: 'Copy path',
          iconNode: <Copy size={15} strokeWidth={1.75} />,
          onClick: () => void navigator.clipboard?.writeText(filePath),
        },
        { separator: true },
      );
    }
    items.push({ label: 'Close', icon: 'x', onClick: () => ws.closeLeaf(leaf.id) });
    menuFromEvent({ clientX: e.clientX, clientY: e.clientY }, items);
  };

  return (
    <div className="fable-view-header">
      <div className="fable-view-header-nav">
        <button
          className="fable-header-btn"
          title="Navigate back"
          disabled={!back}
          onClick={() => ws.goBack(leaf.id)}
        >
          <Icon name="arrow-left" size={17} />
        </button>
        <button
          className="fable-header-btn"
          title="Navigate forward"
          disabled={!forward}
          onClick={() => ws.goForward(leaf.id)}
        >
          <Icon name="arrow-right" size={17} />
        </button>
      </div>
      <div className="fable-view-header-title" title={filePath ?? title}>
        {leaf.pinned ? (
          <span className="fable-view-header-pin" title="Pinned">
            <Icon name="pin" size={13} />
          </span>
        ) : null}
        <span className="fable-view-header-title-text">{title}</span>
      </div>
      <div className="fable-view-header-actions">
        {isMarkdown ? (
          <button
            className="fable-header-btn"
            title={reading ? 'Edit (current: Reading)' : 'Read (current: Editing)'}
            onClick={toggleMode}
          >
            <Icon name={reading ? 'square-pen' : 'book-open'} size={17} />
          </button>
        ) : null}
        <button className="fable-header-btn" title="More options" onClick={openMore}>
          <Ellipsis size={17} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
