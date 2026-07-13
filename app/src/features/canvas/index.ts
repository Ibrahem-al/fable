/**
 * Canvas module — OWNER: W5d canvas.
 *
 * Registers the `canvas` view (the workspace routes `.canvas` files to it) and
 * the `canvas:new-file` command (ribbon + File Explorer "New canvas"). The board
 * itself lives in canvas-view.tsx; JSON Canvas 1.0 parsing/serialization is in
 * canvas-format.ts (round-trip law: unknown keys preserved, 2-space + newline).
 */
import type { App } from '@/core/types';
import { joinPath, parentPath } from '@/core/paths';
import { serializeCanvas } from './canvas-format';
import { canvasViewDefinition } from './canvas-view';
import './canvas.css';

/** An empty but valid JSON Canvas document. */
function emptyCanvas(): string {
  return serializeCanvas({ nodes: [], edges: [] });
}

/**
 * Create `Untitled.canvas` (numeric-suffix dedupe) next to the active file, or
 * at the vault root, then open it. Valid in real Obsidian.
 */
async function createNewCanvas(app: App): Promise<void> {
  const active = app.workspace.getActiveFile();
  const folder = active ? parentPath(active) ?? '' : '';
  let path = joinPath(folder, 'Untitled.canvas');
  let n = 0;
  while (app.vault.getAbstractFileByPath(path)) {
    n += 1;
    path = joinPath(folder, `Untitled ${n}.canvas`);
  }
  try {
    const file = await app.vault.create(path, emptyCanvas());
    app.workspace.openFile(file.path, { active: true });
  } catch (err) {
    console.error('[fable] create canvas failed', err);
  }
}

export function registerCanvasModule(app: App): void {
  app.views.register(canvasViewDefinition);
  app.commands.register({
    id: 'canvas:new-file',
    name: 'Canvas: Create new canvas',
    icon: 'layout-grid',
    callback: () => void createNewCanvas(app),
  });
}
