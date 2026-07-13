/**
 * Status bar — OWNER: W3c workspace-shell (digest-ui §1.1).
 * Registration-based segments (addStatusBarItem) + built-in contextual info:
 * word/char count, backlink count, an interactive editing-mode indicator
 * (click to toggle Reading/Editing), and the vault/notes badges.
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { create } from 'zustand';
import { useApp } from '@/ui/app-context';
import type { WorkspaceService } from '../index';

/* -- registration store ----------------------------------------------------- */

export interface StatusBarItem {
  id: string;
  side?: 'left' | 'right';
  order?: number;
  render: () => ReactNode;
}

interface StatusBarStore {
  items: StatusBarItem[];
  add: (item: StatusBarItem) => void;
  remove: (id: string) => void;
}

const useStatusBarStore = create<StatusBarStore>()((set) => ({
  items: [],
  add: (item) => set((s) => ({ items: [...s.items.filter((i) => i.id !== item.id), item] })),
  remove: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));

/** Register a status-bar segment (mirrors Obsidian's addStatusBarItem). */
export function addStatusBarItem(item: StatusBarItem): () => void {
  useStatusBarStore.getState().add(item);
  return () => useStatusBarStore.getState().remove(item.id);
}

/* -- component -------------------------------------------------------------- */

interface Counts {
  words: number;
  chars: number;
  backlinks: number;
}

type Mode = 'preview' | 'live' | 'source' | null;

function readMode(app: ReturnType<typeof useApp>): Mode {
  const leaf = app.workspace.getActiveLeaf();
  if (!leaf || leaf.state.type !== 'markdown') return null;
  if (leaf.state.state['mode'] === 'preview') return 'preview';
  return leaf.state.state['source'] === true ? 'source' : 'live';
}

const MODE_LABEL: Record<'preview' | 'live' | 'source', string> = {
  preview: 'Reading view',
  live: 'Live Preview',
  source: 'Source mode',
};

export function StatusBar() {
  const app = useApp();
  const ws = app.workspace as WorkspaceService;
  const items = useStatusBarStore((s) => s.items);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [noteCount, setNoteCount] = useState(() => app.vault.getMarkdownFiles().length);

  useEffect(() => {
    let cancelled = false;

    const recompute = async (): Promise<void> => {
      if (!cancelled) setMode(readMode(app));
      const path = app.workspace.getActiveFile();
      const file = path ? app.vault.getFileByPath(path) : null;
      if (!file || file.extension !== 'md') {
        if (!cancelled) setCounts(null);
        return;
      }
      try {
        const text = await app.vault.cachedRead(file);
        const words = text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
        const backlinks = app.metadataCache.getBacklinksForFile(file).size;
        if (!cancelled) setCounts({ words, chars: text.length, backlinks });
      } catch {
        if (!cancelled) setCounts(null);
      }
    };

    const offs = [
      app.workspace.on('file-open', () => void recompute()),
      app.workspace.on('layout-change', () => setMode(readMode(app))),
      app.vault.on('modify', () => void recompute()),
      app.metadataCache.on('resolved', () => void recompute()),
      app.vault.on('tree-changed', () => setNoteCount(app.vault.getMarkdownFiles().length)),
    ];
    void recompute();
    return () => {
      cancelled = true;
      for (const off of offs) off();
    };
  }, [app]);

  const cycleMode = (): void => {
    const leaf = app.workspace.getActiveLeaf();
    if (!leaf || leaf.state.type !== 'markdown') return;
    // Reading -> Editing (Live Preview) -> Reading, matching the Ctrl/Cmd+E toggle.
    const next = leaf.state.state['mode'] === 'preview' ? { mode: 'source' } : { mode: 'preview' };
    ws.setActiveLeaf(leaf.id);
    ws.setLeafState(leaf.id, next);
  };

  const left = items.filter((i) => i.side === 'left');
  const right = items.filter((i) => i.side !== 'left');

  return (
    <footer className="fable-status-bar">
      <span className="fable-status-item" title="Storage backend">
        {app.vault.adapter.id === 'memory' ? 'Demo vault (in-memory)' : app.vault.name}
      </span>
      {left.map((i) => (
        <span key={i.id} className="fable-status-item">
          {i.render()}
        </span>
      ))}
      <span className="fable-status-spacer" />
      {mode ? (
        <button className="fable-status-item is-interactive" title="Toggle reading / editing view" onClick={cycleMode}>
          {MODE_LABEL[mode]}
        </button>
      ) : null}
      {counts && (
        <>
          <span className="fable-status-item">{counts.backlinks} backlinks</span>
          <span className="fable-status-item">{counts.words} words</span>
          <span className="fable-status-item">{counts.chars} characters</span>
        </>
      )}
      {right.map((i) => (
        <span key={i.id} className="fable-status-item">
          {i.render()}
        </span>
      ))}
      <span className="fable-status-item">{noteCount} notes</span>
    </footer>
  );
}
