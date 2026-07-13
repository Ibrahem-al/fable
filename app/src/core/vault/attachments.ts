/**
 * Attachment handling — OWNER: W3a vault-core.
 *
 * Pure helpers for the paste/drop flow (consumed by the editor W3b and the
 * file-explorer W3c). Resolves the target folder per the four documented modes
 * of Settings → Files and links → "Default location for new attachments"
 * (digest-core §1.4) and generates a unique, de-duplicated file name.
 *
 * AppSettings.attachmentFolderPath encoding (see core/types.ts):
 *   '/'        -> vault root                        ("Vault folder")
 *   'folder'   -> that fixed folder                 ("In the folder specified below")
 *   './'       -> same folder as the current note   ("Same folder as current file")
 *   './name'   -> subfolder next to the note        ("In subfolder under current folder")
 */
import type { VaultPath } from '../types';
import { joinPath, normalizePath, parentPath } from '../paths';

/** Resolve the destination folder for a new attachment created from `sourcePath`. */
export function resolveAttachmentFolder(setting: string, sourcePath: VaultPath): VaultPath {
  const s = (setting ?? '').trim();
  const sourceFolder = parentPath(normalizePath(sourcePath)) ?? '';
  if (s === '' || s === '/') return ''; // vault root
  if (s === './') return sourceFolder; // same folder as the note
  if (s.startsWith('./')) return joinPath(sourceFolder, s.slice(2)); // subfolder under the note
  if (s.startsWith('../')) return joinPath(sourceFolder, s); // relative escape (tolerated)
  return normalizePath(s); // fixed folder from the vault root
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** `YYYYMMDDHHMMSS` local-time stamp used in pasted-image names. */
export function formatTimestamp(date: Date = new Date()): string {
  return (
    String(date.getFullYear()) +
    pad2(date.getMonth() + 1) +
    pad2(date.getDate()) +
    pad2(date.getHours()) +
    pad2(date.getMinutes()) +
    pad2(date.getSeconds())
  );
}

/**
 * Default name for a pasted image (observed template `Pasted image YYYYMMDDHHMMSS.png`;
 * exact template is UNVERIFIED — digest-core §9.5).
 */
export function pastedImageName(extension = 'png', date: Date = new Date()): string {
  return `Pasted image ${formatTimestamp(date)}.${extension}`;
}

/** Split "name.ext" into base + extension (no dot); handles dotless names. */
export function splitFileName(filename: string): { base: string; extension: string } {
  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return { base: filename, extension: '' };
  return { base: filename.slice(0, dot), extension: filename.slice(dot + 1) };
}

/** Minimal vault surface needed to place an attachment (VaultImpl satisfies it). */
export interface AttachmentHost {
  getAvailablePath(folder: VaultPath, baseName: string, extension: string): VaultPath;
  getFolderByPath(path: VaultPath): unknown | null;
  createFolder(path: VaultPath): Promise<unknown>;
}

/**
 * Compute a unique, collision-free path for a new attachment, creating the
 * destination folder on demand (Obsidian creates missing attachment folders).
 */
export async function getAvailablePathForAttachment(
  host: AttachmentHost,
  filename: string,
  sourcePath: VaultPath,
  setting: string,
): Promise<VaultPath> {
  const folder = resolveAttachmentFolder(setting, sourcePath);
  if (folder && !host.getFolderByPath(folder)) await host.createFolder(folder);
  const { base, extension } = splitFileName(filename);
  return host.getAvailablePath(folder, base, extension);
}
