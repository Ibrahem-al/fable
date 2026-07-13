/**
 * Editor module entry — OWNER: W3b editor.
 * Registers the 'markdown' view, the Reading-view renderer service, the editor
 * commands, and wires app.getActiveEditor to the focused view's handle.
 */
import type { App } from '@/core/types';
import './editor.css';
import { markdownViewDefinition } from './markdown-view';
import { FableMarkdownRenderer } from './reading/renderer';
import { editorCommands } from './commands/commands';
import { getActiveEditorHandle } from './editor-state';

export function registerEditorModule(app: App): void {
  app.renderer = new FableMarkdownRenderer(app);
  app.views.register(markdownViewDefinition);
  for (const command of editorCommands(app)) app.commands.register(command);

  app.getActiveEditor = () => {
    const handle = getActiveEditorHandle();
    if (!handle || handle.isReading() || !handle.getCM()) return null;
    return handle.context;
  };
}
