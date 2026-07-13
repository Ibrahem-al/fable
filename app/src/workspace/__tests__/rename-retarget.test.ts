/**
 * QF-4 — renaming an open note retargets its pane(s).
 *
 * A leaf tracks a FILE, not a path string: when a note open in one or more panes
 * is renamed (or moved), the workspace must repoint every showing leaf to the
 * new path so the tab keeps editing the same note instead of orphaning on a dead
 * path. Drives the real WorkspaceService + VaultImpl through an app-initiated
 * rename and asserts the layout follows.
 */
import { describe, it, expect, afterEach } from 'vitest';
import type { App, WorkspaceAPI } from '@/core/types';
import { createApp } from '@/core/app';
import { MemoryVaultAdapter } from '@/core/vault/memory-adapter';
import { createWorkspaceService, type WorkspaceService } from '../index';
import { useWorkspaceStore } from '../workspace-store';
import { createDefaultLayout } from '../tree-ops';

let service: WorkspaceService | null = null;

afterEach(() => {
  service?.dispose();
  service = null;
});

async function makeApp(files: Record<string, string>): Promise<App> {
  useWorkspaceStore.getState().setLayout(createDefaultLayout()); // isolate the shared store
  const app = createApp(new MemoryVaultAdapter('t', files));
  await app.settings.load();
  await app.vault.load();
  await app.metadataCache.initialize();
  service = createWorkspaceService(app);
  (app as unknown as { workspace: WorkspaceAPI }).workspace = service;
  return app;
}

describe('rename retargets open leaves (QF-4)', () => {
  it('repoints the active pane from the old path to the new path', async () => {
    const app = await makeApp({ 'MyNote.md': '# My Note\nhello\n' });
    const ws = service!;
    ws.openFile('MyNote.md', { active: true });
    expect(ws.getActiveLeaf()?.state.state['file']).toBe('MyNote.md');

    await app.vault.rename(app.vault.getFileByPath('MyNote.md')!, 'RenamedAway.md');

    expect(ws.getActiveLeaf()?.state.state['file']).toBe('RenamedAway.md');
    expect(ws.getActiveFile()).toBe('RenamedAway.md');
  });

  it('repoints EVERY pane showing the note (multi-pane same-note)', async () => {
    const app = await makeApp({ 'Shared.md': '# Shared\n' });
    const ws = service!;
    ws.openFile('Shared.md', { active: true });
    ws.splitActiveLeaf('right'); // a second pane on the same note
    const before = ws
      .getLeavesOfType('markdown')
      .filter((l) => l.state.state['file'] === 'Shared.md');
    expect(before.length).toBe(2);

    await app.vault.rename(app.vault.getFileByPath('Shared.md')!, 'Renamed Shared.md');

    const stillOld = ws.getLeavesOfType('markdown').filter((l) => l.state.state['file'] === 'Shared.md');
    const nowNew = ws.getLeavesOfType('markdown').filter((l) => l.state.state['file'] === 'Renamed Shared.md');
    expect(stillOld.length).toBe(0);
    expect(nowNew.length).toBe(2);
  });

  it('a folder rename repoints panes for each moved descendant', async () => {
    const app = await makeApp({ 'notes/a.md': '# A\n', 'notes/b.md': '# B\n' });
    const ws = service!;
    ws.openFile('notes/a.md', { active: true });

    await app.vault.rename(app.vault.getFolderByPath('notes')!, 'archive');

    expect(ws.getActiveLeaf()?.state.state['file']).toBe('archive/a.md');
  });
});
