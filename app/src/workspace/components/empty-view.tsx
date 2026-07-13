/**
 * Empty / new-tab view + unsupported-file view — OWNER: W3c workspace-shell.
 * The new-tab landing: recent files + quick actions (digest-ui §1, "No file is
 * open" empty state).
 */
import type { ViewDefinition, ViewProps } from '@/core/types';
import { pathBasename, pathName } from '@/core/paths';
import { useApp } from '@/ui/app-context';
import { Icon } from '@/ui/icon';
import { useWorkspaceStore } from '../workspace-store';

function EmptyView(_props: ViewProps) {
  const app = useApp();
  const recent = useWorkspaceStore((s) => s.layout.lastOpenFiles)
    .filter((p) => app.vault.getFileByPath(p))
    .slice(0, 6);

  return (
    <div className="fable-empty-view">
      <div className="fable-empty-title u-muted">No file is open</div>
      <div className="fable-empty-actions">
        <button onClick={() => void app.commands.execute('file-explorer:new-file')}>
          <Icon name="file-plus" size={15} /> Create new note
        </button>
        <button onClick={() => void app.commands.execute('switcher:open')}>
          <Icon name="search" size={15} /> Open quick switcher
        </button>
        <button onClick={() => void app.commands.execute('command-palette:open')}>
          <Icon name="command" size={15} /> Command palette
        </button>
      </div>
      {/* Vault switching (W4 integrator): buttons appear only when available —
          "Open vault folder" needs Chromium FSA (command registered then), and
          "Back to demo vault" only shows while a real vault is open. */}
      {(app.commands.get('app:open-vault-folder') || app.vault.adapter.id !== 'memory') && (
        <div className="fable-empty-actions">
          {app.commands.get('app:open-vault-folder') && (
            <button onClick={() => void app.commands.execute('app:open-vault-folder')}>
              <Icon name="folder-open" size={15} /> Open vault folder
            </button>
          )}
          {app.vault.adapter.id !== 'memory' && (
            <button onClick={() => void app.commands.execute('app:open-demo-vault')}>
              <Icon name="book-open" size={15} /> Back to demo vault
            </button>
          )}
        </div>
      )}
      {recent.length > 0 && (
        <div className="fable-empty-recent">
          <div className="fable-empty-recent-label u-faint">Recent files</div>
          {recent.map((p) => (
            <button key={p} className="fable-empty-recent-item" onClick={() => app.workspace.openFile(p)}>
              <Icon name="file-text" size={14} />
              <span>{pathBasename(p)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export const emptyViewDefinition: ViewDefinition = {
  type: 'empty',
  icon: 'file',
  displayName: 'New tab',
  component: EmptyView,
};

function UnsupportedFileView({ state }: ViewProps) {
  const file = typeof state['file'] === 'string' ? (state['file'] as string) : '';
  return (
    <div className="fable-empty-view">
      <div className="fable-empty-title u-muted">
        {file ? pathName(file) : 'This file type'} has no viewer yet
      </div>
      <div className="u-faint">
        Media/PDF viewers arrive with their owning modules (see .build/MODULES.md).
      </div>
    </div>
  );
}

export const unsupportedViewDefinition: ViewDefinition = {
  type: 'file-unsupported',
  icon: 'file',
  displayName: 'File',
  getTitle: (state) => (typeof state['file'] === 'string' ? pathName(state['file'] as string) : 'File'),
  component: UnsupportedFileView,
};
