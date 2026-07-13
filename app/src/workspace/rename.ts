/**
 * Shared safe-rename path — OWNER: W9 closer (P2-2).
 *
 * Single source of truth for renaming a file/folder to a new display name,
 * reused by the file-explorer inline rename, the editable inline note title,
 * and the "Rename file" palette command. Re-adds the extension for files,
 * resolves collisions case-insensitively (a case-only self-rename is allowed —
 * QF-2), then delegates to `vault.rename`, which rewrites inbound links and
 * retargets any open pane (QF-4).
 */
import type { App, TAbstractFile, VaultPath } from '@/core/types';
import { joinPath } from '@/core/paths';

/** Returns the new path on success, or null when empty / unchanged / colliding. */
export async function renameFile(app: App, file: TAbstractFile, rawName: string): Promise<VaultPath | null> {
  const value = rawName.trim();
  if (value === '') return null;
  const parent = file.parent ?? '';
  let name = value;
  if (file.kind === 'file' && file.extension === 'md' && !/\.md$/i.test(name)) name = `${name}.md`;
  else if (file.kind === 'file' && file.extension && !name.includes('.')) name = `${name}.${file.extension}`;
  const newPath = joinPath(parent, name);
  if (newPath === file.path) return null; // genuinely unchanged
  // getAbstractFileByPath is case-insensitive, so a case-only rename resolves to
  // the SAME file — a legitimate rename (QF-2). Only a DIFFERENT file collides.
  const existing = app.vault.getAbstractFileByPath(newPath);
  if (existing && existing.path !== file.path) {
    console.warn(`[fable] rename: "${name}" already exists in this folder`);
    return null;
  }
  try {
    await app.vault.rename(file, newPath);
    return newPath;
  } catch (err) {
    console.error('[fable] rename failed', err);
    return null;
  }
}

/**
 * Signal channel for the "Rename file" command → active note's inline title.
 * Each mounted markdown view registers a handler that renames ITS title only
 * when it shows the active file; the command fires them until one handles it.
 */
type RenameHandler = () => boolean;
const titleRenameHandlers = new Set<RenameHandler>();

export function onTitleRenameRequest(handler: RenameHandler): () => void {
  titleRenameHandlers.add(handler);
  return () => titleRenameHandlers.delete(handler);
}

export function requestTitleRename(): boolean {
  for (const handler of titleRenameHandlers) {
    try {
      if (handler()) return true;
    } catch {
      /* keep trying the next view */
    }
  }
  return false;
}
